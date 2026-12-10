import {activeBulbAreas, previewRgb, SyncSession, WizLight, type ScreenCapturer, type UdpSocket, type WizColor} from '@ambientlight/core';
import {Buffer} from 'buffer';
import {snapshot, verifyBulbRestore} from './bulbState';
import type {capture, CaptureStatus} from './screenCapture';
import {optionsFor, readSettings, type Settings} from './settings';

class CaptureStopped extends Error {}

// Hermes exposes the monotonic performance clock in both activity and headless tasks.
declare const performance: {now(): number};

// The activity and Headless JS task share the application's ReactHost. Only this task owns the session.
let current: {runId: number; session: SyncSession} | undefined;
export async function updateRunning(runId: number, settings: Settings) {
  if (current?.runId === runId && current.session.state === 'running') {
    await current.session.update({sync: optionsFor(settings)});
  }
}

export async function runSync(
  {runId, hosts, settings}: {runId: number; hosts: readonly string[]; settings: string | null},
  bridge: Pick<typeof capture, 'waitForStop' | 'latestFrame' | 'updateSync' | 'finishSync'>,
  openSocket: () => Promise<UdpSocket>,
) {
  const target = hosts.length === 1 ? hosts[0] : `${hosts.length} WiZ bulbs`;
  let stopping = false;
  let colorAttempted = false;
  let detail = 'Screen sync stopped.';
  let restoration: CaptureStatus['restoration'] = 'none';
  let unconfirmed: readonly string[] = [];
  const stop = bridge.waitForStop(runId).then(reason => {
    stopping = true;
    if (current?.runId === runId) current = undefined;
    detail = reason;
  });
  const capturer: ScreenCapturer = {
    async capture() {
      if (stopping) throw new CaptureStopped();
      const frame = await bridge.latestFrame(runId);
      if (!frame || stopping) throw new CaptureStopped();
      return {data: Buffer.from(frame.rgba, 'base64'), width: frame.width, height: frame.height, channels: 4};
    },
  };

  let socket: UdpSocket | undefined;
  let session: SyncSession | undefined;
  let frames = 0;
  let sends = 0;
  let errors = 0;
  let maxGap = 0;
  let firstAt = 0;
  let lastAt = 0;
  let reportedAt = 0;
  let lastColor: string | null = null;

  function reportFrame() {
    const now = performance.now();
    if (!frames) firstAt = now;
    else maxGap = Math.max(maxGap, now - lastAt);
    lastAt = now;
    frames++;
    if (frames === 1 || now - reportedAt >= 1000) {
      reportedAt = now;
      const fps = frames > 1 && now > firstAt ? ((frames - 1) * 1000 / (now - firstAt)).toFixed(2) : '…';
      bridge.updateSync(runId, 'running',
        `Syncing ${target} · ${fps} FPS · frames=${frames} sends=${sends} errors=${errors} maxGap=${Math.round(maxGap)}ms time=${Math.round(now - firstAt)}ms`, lastColor);
    }
  }

  try {
    const opened = await openSocket();
    socket = opened;
    if (!stopping) {
      const lights = hosts.map(host => new class extends WizLight {
        override async setColor(color: WizColor) {
          if (stopping) throw new CaptureStopped();
          colorAttempted = true;
          await super.setColor(color);
          sends++;
          if (host === hosts[0]) {
            const {r, g, b} = previewRgb(color);
            lastColor = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
          }
        }
        override async captureRestore() {
          const original = snapshot(await this.getPilot());
          if (stopping) throw new CaptureStopped();
          return async () => {
            if (!colorAttempted) return;
            // Read back even when sending reported an error. The bulb may already be in its original state.
            await this.setPilot(original).catch(() => {});
            await verifyBulbRestore(this, original);
          };
        }
      }(host, opened));
      const saved = readSettings(settings).settings;
      session = new SyncSession({capturer, lights, bulbAreas: activeBulbAreas(saved), sync: optionsFor(saved)}, {
        onState(state) {
          if (state === 'running' && !stopping) bridge.updateSync(runId, state, `Syncing ${target} · Waiting for first update…`, null);
        },
        onFrame: reportFrame,
        onError(error) { if (!(error instanceof CaptureStopped)) errors++; },
        onRestoreUnavailable(host, error) {
          if (stopping) throw new CaptureStopped();
          throw new Error(`Could not read the original state of ${host}. Check the bulb and try again. ${String(error)}`);
        },
      });
      await session.start();
      if (!stopping) current = {runId, session};
      await stop;
    }
  } catch (error) {
    if (!(error instanceof CaptureStopped)) {
      detail = error instanceof Error ? error.message : String(error);
    }
  } finally {
    if (current?.runId === runId) current = undefined;
    try {
      if (session?.state === 'running') {
        if (colorAttempted) {
          restoration = 'unconfirmed';
          unconfirmed = hosts;
        }
        const {restored} = await session.stop();
        if (colorAttempted) {
          unconfirmed = hosts.filter(host => !restored.includes(host));
          restoration = unconfirmed.length ? 'unconfirmed' : 'verified';
        }
      }
    } catch (error) {
      detail += ` ${error instanceof Error ? error.message : String(error)}`;
    }
    if (restoration === 'verified') detail += ' Original bulb settings restored and verified.';
    if (unconfirmed.length) detail += ` Could not verify restoration for ${unconfirmed.join(', ')}. Check the WiZ app.`;
    try {
      await socket?.close();
    } catch (error) {
      detail += ` Could not close the bulb connection. ${String(error)}`;
    }
    // React Native retires the headless task when its promise resolves.
    await bridge.finishSync(runId, detail, restoration, unconfirmed);
  }
}
