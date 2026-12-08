import {calibrate, previewRgb, turnHue, type CalibrationOptions, type Rgb} from '@ambientlight/core';
import type {optionsFor} from './settings';

type SampleOptions = Pick<ReturnType<typeof optionsFor>, 'calibration' | 'hueTarget'>;

export function sampleColor(input: Rgb, {calibration, hueTarget}: SampleOptions): Rgb {
  const output = calibrate(hueTarget === undefined ? input : turnHue(input, hueTarget), calibration);
  return previewRgb(output, calibration.paleWhite);
}

type RoomLighting = Pick<CalibrationOptions, 'maxDimming' | 'whiteTemp'>;
const FULL_TINT_KELVIN = 1600;

export function roomOverlays(current: RoomLighting, photo: RoomLighting) {
  const peakChange = (current.maxDimming - photo.maxDimming) / photo.maxDimming;
  const warmth = (photo.whiteTemp - current.whiteTemp) / FULL_TINT_KELVIN;
  return [
    {backgroundColor: peakChange < 0 ? '#000' : '#fff', opacity: 0.10 * Math.min(1, Math.abs(peakChange))},
    {backgroundColor: warmth < 0 ? '#83baff' : '#ffb176', opacity: 0.05 * Math.min(1, Math.abs(warmth))},
  ].filter(layer => layer.opacity > 0);
}
