import {calibrate, previewRgb, turnHue, type CalibrationOptions, type Rgb} from '@ambientlight/core';
import type {optionsFor} from './settings';

type SampleOptions = Pick<ReturnType<typeof optionsFor>, 'calibration' | 'hueTarget'>;

export function sampleColor(input: Rgb, {calibration, hueTarget}: SampleOptions): Rgb {
  const output = calibrate(hueTarget === undefined ? input : turnHue(input, hueTarget), calibration);
  return previewRgb(output, calibration.paleWhite);
}

export {roomOverlays} from '@ambientlight/core';
