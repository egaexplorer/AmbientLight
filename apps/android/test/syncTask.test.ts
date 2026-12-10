/// <reference types="node" />
import assert from 'node:assert/strict';
import {it} from 'node:test';
import {Buffer} from 'buffer';
import {IdleBulbBrightness, type PilotState, SCREEN_QUADRANTS, type ScreenLayout, type SetPilotParams, wizPower} from '@ambientlight/core';
import {FakeSocket, QUADRANT_COLORS, quadrantFrame} from '../../../packages/core/test/helpers.js';
import {defaults} from '../settings.js';
import {runSync} from '../syncTask.js';

const hosts = ['192.168.1.40', '192.168.1.41', '192.168.1.42', '192.168.1.43'];
const states: PilotState[] = [
  {state: false},
  {state: true, temp: 3300, dimming: 61},
  {state: true, r: 0, g: 80, b: 210, dimming: 40},
  {state: true, sceneId: 10, speed: 50, dimming: 75},
];
const rgba = Buffer.from([255, 0, 0, 255]).toString('base64');
const reason = 'Screen sharing ended.';

function setup(mode: 'normal' | 'restore fails' | 'snapshot missing' | 'startup cancelled',
  idle?: {dimming: number} | {powerOff: string}, layout?: ScreenLayout) {
  const socket = new FakeSocket();
  const originals = new Map(hosts.map((host, index) => [host, states[index]!]));
  const current = new Map(originals);
  const live = new Map<string, SetPilotParams>();
  const restores = new Map<string, SetPilotParams>();
  const initialReads = new Set<string>();
  let frames = 0;
  let finish: Parameters<Parameters<typeof runSync>[1]['finishSync']> | undefined;
  const {promise: stop, resolve} = Promise.withResolvers<string>();
  const deadline = setTimeout(() => resolve('Timed out waiting for sync.'), 3000);

  socket.responder = packet => {
    const {address, message} = packet;
    const {method, params} = JSON.parse(message) as {method: string; params: SetPilotParams};
    if (method === 'getPilot') {
      if (mode === 'snapshot missing' && address === hosts[3]) return;
      if (!live.size) initialReads.add(address);
      if (mode === 'startup cancelled') resolve(reason);
      return [{address, text: JSON.stringify({method, result: current.get(address)})}];
    }
    if (params.dimming !== undefined && Object.keys(params).length === 1) {
      current.set(address, {...current.get(address), dimming: params.dimming});
      return [{address, text: JSON.stringify({method, result: {success: true}})}];
    }
    if (params.state === undefined) {
      assert.equal(initialReads.size, hosts.length);
      live.set(address, params);
      current.set(address, {state: true, ...params});
      if (layout && frames === 2 && address === hosts[0]) resolve(reason);
    } else {
      restores.set(address, params);
      if (mode !== 'restore fails' || address !== hosts[2]) current.set(address, params);
    }
  };

  const [red, green, blue] = QUADRANT_COLORS;
  const initialFrame = quadrantFrame(7, 5, layout === 'halves' ? [red, green, red, green] : QUADRANT_COLORS, 4);
  const nextFrame = quadrantFrame(7, 5, layout === 'halves' ? [blue, green, blue, green] : [green, ...QUADRANT_COLORS.slice(1)], 4);
  const settings = layout ? JSON.stringify({
    ...defaults, hosts, bulbAreas: Object.fromEntries(hosts.map((host, index) => [host, SCREEN_QUADRANTS[index]])),
    screenLayout: layout, bulbHalfAreas: Object.fromEntries(hosts.map((host, i) => [host, i === 0 ? 'left' : 'right'])),
  }) : null;
  const sentColors: string[] = [];
  const run = () => runSync({runId: 1, hosts, settings}, {
    waitForStop: () => stop,
    latestFrame: async () => {
      frames++;
      if (layout) {
        const frame = frames === 1 ? initialFrame : nextFrame;
        return {width: frame.width, height: frame.height, rgba: Buffer.from(frame.data).toString('base64')};
      }
      return {width: 1, height: 1, rgba};
    },
    updateSync(_runId, _phase, _detail, color) {
      if (color) {
        sentColors.push(color);
        if (!layout) resolve(reason);
      }
    },
    async finishSync(...result) { finish = result; },
  }, async () => socket);
  const finished = (async () => {
    if (idle && 'dimming' in idle) {
      const idleSocket = new FakeSocket();
      idleSocket.responder = socket.responder;
      const brightness = new IdleBulbBrightness(async () => idleSocket);
      const adjustment = brightness.change(hosts, idle.dimming);
      await brightness.finish();
      const levels = await adjustment;
      assert.equal(levels.filter(level => level.status === 'on' && level.value === idle.dimming).length, 3);
    } else if (idle && 'powerOff' in idle) {
      const idleSocket = new FakeSocket();
      idleSocket.responder = packet => {
        const {method, params} = JSON.parse(packet.message) as {method: string; params: SetPilotParams};
        if (method === 'getPilot') return socket.responder?.(packet);
        current.set(packet.address, {...current.get(packet.address), ...params});
        return [{address: packet.address, text: JSON.stringify({method, result: {success: true}})}];
      };
      assert.deepEqual(await wizPower([idle.powerOff], async () => idleSocket, false), [{host: idle.powerOff, state: false}]);
    }
    await run();
  })().finally(() => clearTimeout(deadline));

  return {socket, originals, current, live, restores, sentColors, finished, get frames() { return frames; }, get finish() { return finish; }};
}

it('fans one captured frame out to four bulbs and verifies each original state on Stop', async () => {
  const run = setup('normal');
  await run.finished;
  assert.equal(run.frames, 1);
  assert.deepEqual([...run.live.keys()], hosts);
  assert.equal(run.live.get(hosts[0]!)?.r, 255);
  for (const color of run.live.values()) assert.deepEqual(color, run.live.get(hosts[0]!));
  assert.deepEqual(run.restores, run.originals);
  assert.deepEqual(run.current, run.originals);
  assert.deepEqual(run.finish, [1, `${reason} Original bulb settings restored and verified.`, 'verified', []]);
  assert.equal(run.socket.listenerCount, 0);
  assert.equal(run.socket.closed, true);
});

for (const layout of ['corners', 'halves'] as const) it(`routes Android capture in ${layout} and updates only the changed bulb`, async () => {
  const run = setup('normal', undefined, layout);
  await run.finished;
  const live = run.socket.sent.flatMap(({address, message}) => {
    const {method, params} = JSON.parse(message) as {method: string; params: SetPilotParams};
    return method === 'setPilot' && params.state === undefined ? [{address, rgb: [params.r, params.g, params.b]}] : [];
  });
  const [red, green, blue] = QUADRANT_COLORS;
  const colors = layout === 'halves' ? [red, green, green, green] : QUADRANT_COLORS;
  assert.deepEqual(live, [
    ...hosts.map((address, index) => ({address, rgb: colors[index]})),
    {address: hosts[0], rgb: layout === 'halves' ? blue : green},
  ]);
  assert.equal(run.frames, 2);
  assert.equal(run.sentColors[0], 'rgb(255,0,0)');
  assert.deepEqual(run.current, run.originals);
  assert.equal(run.finish?.[2], 'verified');
});

it('restores the last idle adjustment when screen sync stops', async () => {
  const run = setup('normal', {dimming: 82});
  await run.finished;
  const expected = new Map(hosts.map((host, index) => {
    const state = states[index]!;
    return [host, state.state ? {...state, dimming: 82} : state];
  }));
  assert.deepEqual(run.current, expected);
  assert.equal(run.finish?.[2], 'verified');
});

it('restores a bulb that was manually powered off before screen sync', async () => {
  const run = setup('normal', {powerOff: hosts[1]!});
  await run.finished;
  assert.deepEqual(run.restores.get(hosts[1]!), {state: false});
  assert.equal(run.current.get(hosts[1]!)?.state, false);
  assert.equal(run.finish?.[2], 'verified');
});

it('finishes all four restore attempts and reports the bulb whose readback still differs', async () => {
  const run = setup('restore fails');
  await run.finished;
  assert.deepEqual(run.restores, run.originals);
  for (const host of hosts.filter(address => address !== hosts[2])) {
    assert.deepEqual(run.current.get(host), run.originals.get(host));
  }
  assert.notDeepEqual(run.current.get(hosts[2]!), run.originals.get(hosts[2]!));
  assert.deepEqual(run.finish?.slice(2), ['unconfirmed', [hosts[2]]]);
  assert.match(run.finish![1], /192\.168\.1\.42/);
  assert.equal(run.socket.closed, true);
});

it('rejects a missing starting snapshot with zero writes and names the missing bulb', async () => {
  const run = setup('snapshot missing');
  await run.finished;
  assert.equal(run.frames, 0);
  assert.ok(run.socket.sent.every(packet => JSON.parse(packet.message).method === 'getPilot'));
  assert.deepEqual(run.finish?.slice(2), ['none', []]);
  assert.match(run.finish![1], /192\.168\.1\.43/);
  assert.equal(run.socket.closed, true);
});

it('cancels startup while reading bulb states with zero color or restore writes', async () => {
  const run = setup('startup cancelled');
  await run.finished;
  assert.equal(run.frames, 0);
  assert.ok(run.socket.sent.every(packet => JSON.parse(packet.message).method === 'getPilot'));
  assert.deepEqual(run.finish, [1, reason, 'none', []]);
  assert.equal(run.socket.closed, true);
});
