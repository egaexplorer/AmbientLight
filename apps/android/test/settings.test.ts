/// <reference types="node" />
import assert from 'node:assert/strict';
import {it} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {FILM_LOOKS, MAX_WIZ_BULBS, SyncSession, WizLight} from '@ambientlight/core';
import {DEFAULT_CONFIG, syncOptionsFor} from '@ambientlight/node';
import {FakeCapturer, FakeSocket, solidFrame} from '../../../packages/core/test/helpers.js';
import {defaults, optionsFor, readSettings, type LookId} from '../settings.js';

it('loads valid preferences individually and falls back on missing or invalid data', () => {
  for (const raw of [null, '{', 'null', '"old"', '{"host":"224.0.0.1","look":"film:constructor","brightness":9,"response":0}']) {
    assert.deepEqual(readSettings(raw).settings, defaults);
  }
  for (const look of ['film:horror','game:horror']) {
    const record = {...defaults, hosts: ['192.168.1.42'], look, response: 1};
    assert.deepEqual(readSettings(JSON.stringify(record)), {settings: record, needsMigration: false});
  }
  assert.equal(readSettings('{"brightness":65,"look":"film:horror:typo"}').settings.look, 'none');
});

it('migrates a saved ceiling once and preserves the selected look, bulb and response', () => {
  const saved = {host: '192.168.1.42', response: 64, look: 'film:horror'};
  const old = JSON.stringify({...saved, brightness: 35});
  const converted = {...defaults, hosts: [saved.host], response: saved.response, look: saved.look, brightness: 78};
  assert.deepEqual(readSettings(old), {settings: converted, needsMigration: true});
  assert.deepEqual(readSettings(JSON.stringify(converted)), {settings: converted, needsMigration: false});

  assert.equal(readSettings(JSON.stringify({...saved, brightness: 100})).settings.brightness, 100);
  assert.equal(readSettings(JSON.stringify({...saved, brightness: 10})).settings.brightness, 22);
  assert.equal(readSettings('{"brightness":65,"look":"none"}').settings.brightness, 65);
});

it('converts version 1 brightness and migrates version 2 without rescaling brightness', () => {
  for (const [old, brightness] of [[35, 50], [70, 100], [100, 143]] as const) {
    const saved = {...defaults, version: 1, brightness: old, response: 80};
    const converted = {...defaults, brightness, response: 80};
    assert.deepEqual(readSettings(JSON.stringify(saved)), {settings: converted, needsMigration: true});
    assert.deepEqual(readSettings(JSON.stringify(converted)), {settings: converted, needsMigration: false});
  }
  const legacy = {version: 2, host: '192.168.1.42', brightness: 150, response: 80, look: 'game:cozy'};
  const custom = {...defaults, hosts: [legacy.host], brightness: 150, response: legacy.response, look: legacy.look};
  assert.deepEqual(readSettings(JSON.stringify(legacy)), {settings: custom, needsMigration: true});
  assert.deepEqual(readSettings(JSON.stringify(custom)), {settings: custom, needsMigration: false});
  const invalid = readSettings(JSON.stringify({...defaults, brightness: 151, response: 120}));
  assert.deepEqual(invalid.settings, defaults);
});

it('loads four selected bulbs and keeps valid unique addresses within the selection limit', () => {
  const hosts = Array.from({length: MAX_WIZ_BULBS + 1}, (_, index) => `192.168.1.${40 + index}`);
  const four = {...defaults, hosts: hosts.slice(0, 4)};
  assert.deepEqual(readSettings(JSON.stringify(four)), {settings: four, needsMigration: false});
  assert.deepEqual(readSettings(JSON.stringify({...defaults, hosts: [hosts[0], 42, '999.0.0.1', ...hosts]})).settings.hosts,
    hosts.slice(0, MAX_WIZ_BULBS));
  assert.deepEqual(readSettings(JSON.stringify({...defaults, host: hosts[0]})).settings.hosts, []);
});

it('reloads the active layout and keeps only valid assignments for both layouts', () => {
  const hosts = ['192.168.1.40', '192.168.1.41', '192.168.1.42'];
  const stored = {...defaults, hosts, screenLayout: 'halves', bulbAreas: {
    [hosts[0]!]: 'bottom-right', [hosts[1]!]: 'full', [hosts[2]!]: 'middle', '192.168.1.99': 'top-left',
  }, bulbHalfAreas: {
    [hosts[0]!]: 'left', [hosts[1]!]: 'bottom-left', [hosts[2]!]: 'right', '192.168.1.99': 'left',
  }};
  const saved = readSettings(JSON.stringify(stored)).settings;
  assert.equal(saved.screenLayout, 'halves');
  assert.deepEqual(saved.bulbAreas, {[hosts[0]!]: 'bottom-right'});
  assert.deepEqual(saved.bulbHalfAreas, {[hosts[0]!]: 'left', [hosts[2]!]: 'right'});
  const corners = readSettings(JSON.stringify({...saved, screenLayout: 'corners'})).settings;
  assert.deepEqual(corners, {...saved, screenLayout: 'corners'});
});

it('matches Windows brightness scaling for Horror and No look', () => {
  for (const [brightness, peak] of [[50, 23], [100, 45], [150, 68]] as const) {
    const horror = optionsFor({...defaults, brightness, look: 'film:horror'});
    const noLook = optionsFor({...defaults, brightness});
    const windows = {...DEFAULT_CONFIG, brightness};
    assert.deepEqual(horror.calibration, syncOptionsFor(windows, FILM_LOOKS.horror).calibration);
    assert.equal(Math.round(horror.calibration.maxDimming), peak);
    assert.deepEqual(noLook.calibration, syncOptionsFor(windows).calibration);
  }
});

it('applies game pace and removes every override for No look', () => {
  const opts = (look: LookId) => optionsFor({...defaults, look});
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
