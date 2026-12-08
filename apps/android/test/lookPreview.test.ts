/// <reference types="node" />
import assert from 'node:assert/strict';
import {it} from 'node:test';
import {GAME_LOOK_NAMES, LOOK_NAMES} from '@ambientlight/core';
import {roomOverlays, sampleColor} from '../lookPreview.js';
import {defaults, optionsFor, type LookId} from '../settings.js';
import type {TitleMatch} from '../titleLooks.js';

const options = (look: LookId, brightness = defaults.brightness) => optionsFor({...defaults, look, brightness});

it('shows the original rendered colors at baseline brightness for every look', () => {
  const looks: LookId[] = ['none', ...LOOK_NAMES.map(name => `film:${name}` as const),
    ...GAME_LOOK_NAMES.map(name => `game:${name}` as const)];
  for (const look of looks) {
    const baseline = options(look).calibration;
    assert.deepEqual(roomOverlays(baseline, baseline), [], look);
  }
});

it('adjusts exposure with the effective bulb peak and respects the bulb ceiling', () => {
  const horror = options('film:horror').calibration;
  const noLook = options('none').calibration;
  assert.deepEqual(roomOverlays(options('none', 50).calibration, noLook), [{backgroundColor: '#000', opacity: 0.05}]);
  assert.deepEqual(roomOverlays({...horror, maxDimming: 67.5}, horror), [{backgroundColor: '#fff', opacity: 0.05}]);
  assert.deepEqual(roomOverlays(options('film:action', 150).calibration, options('film:action').calibration), []);
  assert.deepEqual(roomOverlays({...horror, maxDimming: 100}, horror), [{backgroundColor: '#fff', opacity: 0.10}]);
});

it('reflects the staged title brightness and warmth and shows vividness in the swatches', () => {
  const look = 'film:thriller';
  const base = options(look);
  const match: TitleMatch = {
    kind: 'film', look,
    info: {title: 'Sample', genres: 'Horror', source: 'Test fixture', url: 'https://example.com/sample'},
  };
  const tune = (brightness: 0 | 1, warmth: -1 | 0 | 1, vividness: 0 | 1) => optionsFor({
    ...defaults, look, titleMatch: {...match, tuning: {brightness, warmth, vividness, reason: 'Fixture', by: 'Test fixture'}},
  });
  const warm = tune(1, 1, 0);
  assert.deepEqual(roomOverlays(warm.calibration, base.calibration), [
    {backgroundColor: '#fff', opacity: 0.10 * (14 / 55)},
    {backgroundColor: '#ffb176', opacity: 0.05 * (1100 / 1600)},
  ]);
  assert.deepEqual(roomOverlays(tune(0, -1, 0).calibration, base.calibration), [{backgroundColor: '#83baff', opacity: 0.025}]);
  const vivid = tune(0, 0, 1);
  const swatch = {r: 211, g: 151, b: 218};
  assert.deepEqual(roomOverlays(vivid.calibration, base.calibration), []);
  assert.notDeepEqual(sampleColor(swatch, vivid), sampleColor(swatch, base));
});
