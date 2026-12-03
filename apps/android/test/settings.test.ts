/// <reference types="node" />
import assert from 'node:assert/strict';
import {it} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {SyncSession, WizLight} from '@ambientlight/core';
import {FakeCapturer, FakeSocket, solidFrame} from '../../../packages/core/test/helpers.js';
import {defaults, optionsFor, readSettings, type LookId} from '../settings.js';

it('loads valid preferences individually and falls back on missing or invalid data', () => {
  for (const raw of [null, '{', 'null', '"old"', '{"host":"224.0.0.1","look":"film:constructor","brightness":9,"response":0}']) {
    assert.deepEqual(readSettings(raw), defaults);
  }
  for (const look of ['film:horror','game:horror']) {
    const record = {...defaults, host: '192.168.1.42', look, response: 1};
    assert.deepEqual(readSettings(JSON.stringify(record)), record);
  }
  assert.equal(readSettings('{"brightness":65,"look":"film:horror:typo"}').brightness, 65);
});

it('keeps the Android ceiling, applies game pace and removes every override for No look', () => {
  const opts = (look: LookId, brightness = 100) => optionsFor({...defaults, look, brightness});
  assert.equal(opts('film:scifi', 90).calibration.maxDimming, 85);
  assert.equal(opts('film:scifi', 60).calibration.maxDimming, 60);
  assert.equal(opts('film:scifi', 10).calibration.maxDimming, 10);
  assert.equal(opts('game:racing').smoothing, 0.95);
  assert.equal(opts('game:racing').sceneCut, 25);
  assert.equal(opts('game:cozy').smoothing, 0.4);
  assert.equal(opts('none').smoothing, 0.7);
  assert.equal(opts('none').sceneCut, 40);
  assert.equal(opts('none').hueTarget, undefined);
});

it('queues preset changes and Stop on one snapshot and stops sending after readback', async () => {
  const socket = new FakeSocket();
  const baseline = {state: true, temp: 3300, dimming: 61};
  let pilot = {...baseline};
  let reads = 0;
  socket.responder = packet => {
    const {method, params} = JSON.parse(packet.message);
    if (method === 'getPilot') reads++;
    if (method === 'setPilot') pilot = {...params};
    return [{address: packet.address, text: JSON.stringify({method, result: method === 'getPilot' ? pilot : {success: true}})}];
  };
  const light = new WizLight('10.0.2.2', socket);
  const session = new SyncSession({capturer: new FakeCapturer(solidFrame(255, 0, 0)), lights: [light], sync: optionsFor(defaults)});
  await session.start();
  const looks: LookId[] = ['film:scifi', 'game:racing', 'game:cozy', 'none'];
  await Promise.all([...looks.map(look => session.update({sync: optionsFor({...defaults, look})})), session.stop()]);
  assert.equal(reads, 1);
  assert.deepEqual(await light.getPilot(), baseline);
  const count = socket.sent.length;
  await delay(120);
  assert.equal(socket.sent.length, count);
  assert.equal(session.state, 'idle');
});
