import {SyncSession, WizLight, type FrameReport, type ScreenCapturer} from '@ambientlight/core';
import {Buffer} from 'buffer';
import {snapshot} from './testBulb';
import {capture} from './screenCapture';
import {openSocket} from './udp';

class CaptureStopped extends Error {}

export async function runSync({runId, host}: {runId: number; host: string}) {
  let stopping = false;
  const stop = capture.waitForStop(runId).then(() => { stopping = true; });
  const capturer: ScreenCapturer = {
    async capture() {
      const frame = await capture.latestFrame(runId);
      if (!frame) throw new CaptureStopped();
      return {data: Buffer.from(frame.rgba, 'base64'), width: frame.width, height: frame.height, channels: 4};
    },
  };

  let socket: Awaited<ReturnType<typeof openSocket>> | undefined;
  let session: SyncSession | undefined;
  let detail = 'Screen sync stopped.';
  let frames = 0;
  let sends = 0;
  let errors = 0;
  let maxGap = 0;
  let firstAt = 0;
  let lastAt = 0;
  let reportedAt = 0;

  function reportFrame(report: FrameReport) {
    const now = performance.now();
    if (!frames) firstAt = now;
    else maxGap = Math.max(maxGap, now - lastAt);
    lastAt = now;
    frames++;
    if (report.sent) sends++;
    if (frames === 1 || now - reportedAt >= 1000) {
      reportedAt = now;
      const fps = frames > 1 && now > firstAt ? ((frames - 1) * 1000 / (now - firstAt)).toFixed(2) : '…';
      capture.updateSync(runId, 'running',
        `Syncing ${host} · ${fps} FPS · frames=${frames} sends=${sends} errors=${errors} maxGap=${Math.round(maxGap)}ms time=${Math.round(now - firstAt)}ms`);
    }
  }

  try {
    socket = await openSocket();
    if (!stopping) {
      const light = new class extends WizLight {
        override async getPilot() {
          const state = await super.getPilot();
          if (stopping) throw new CaptureStopped();
          snapshot(state);
          return state;
        }
      }(host, socket);
      session = new SyncSession({capturer, lights: [light], sync: {fps: 10}}, {
        onState(state) {
          if (state === 'running') capture.updateSync(runId, state, `Syncing ${host} · Waiting for first update…`);
        },
        onFrame: reportFrame,
        onError(error) { if (!(error instanceof CaptureStopped)) errors++; },
        onRestoreUnavailable(_host, error) { throw error; },
      });
      await session.start();
      await stop;
    }
  } catch (error) {
    if (!(error instanceof CaptureStopped)) {
      detail = error instanceof Error ? error.message : String(error);
    }
  } finally {
    try {
      if (session?.state === 'running') {
        const result = await session.stop();
        detail = result.restored.includes(host)
          ? 'Screen sync stopped. Sent the original bulb state.'
          : 'Screen sync stopped. Could not restore the bulb.';
      }
    } catch (error) {
      detail = `Screen sync stopped. Could not restore the bulb. ${String(error)}`;
    }
    try {
      await socket?.close();
    } catch (error) {
      detail += ` Could not close the bulb connection. ${String(error)}`;
    }
    // React Native retires the headless task when its promise resolves.
    await capture.finishSync(runId, detail);
  }
}
