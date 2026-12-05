import {
  applyLook, applyPace, DEFAULT_CALIBRATION, DEFAULT_SYNC_OPTIONS, FILM_LOOKS, GAME_LOOKS,
  tuneLook, scaleBrightness, type GameLookName, type LookName, type FilmLook, type GamePace,
} from '@ambientlight/core';

import {readMatch, type TitleMatch} from './titleLooks';

export type Group = 'film' | 'game';
export type LookId = 'none' | `film:${LookName}` | `game:${GameLookName}`;
export type Settings = {host: string; brightness: number; response: number; look: LookId; titleMatch?: TitleMatch | undefined};
export const defaults: Settings = {host: '', brightness: 100, response: 70, look: 'none'};

export function validHost(ip: string) {
  const parts = ip.split('.');
  return parts.length === 4 && parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255)
    && Number(parts[0]) > 0 && Number(parts[0]) < 224 && parts[3] !== '255';
}

function definition(id: string): (FilmLook & {pace?: GamePace}) | undefined {
  const [group, name, extra] = id.split(':');
  if (!name || extra !== undefined) return undefined;
  if (group === 'film' && Object.prototype.hasOwnProperty.call(FILM_LOOKS, name)) return FILM_LOOKS[name as LookName];
  if (group === 'game' && Object.prototype.hasOwnProperty.call(GAME_LOOKS, name)) return GAME_LOOKS[name as GameLookName];
  return undefined;
}

export function readSettings(stored: string | null): Settings {
  let raw: Partial<Settings> | null;
  try { raw = JSON.parse(stored ?? '{}'); } catch { return {...defaults}; }
  const percent = (n: unknown, min: number, fallback: number) =>
    typeof n === 'number' && Number.isInteger(n) && n >= min && n <= 100 ? n : fallback;
  const match = readMatch(raw?.titleMatch);
  return {
    ...(match && match.look === raw?.look ? {titleMatch: match} : {}),
    host: typeof raw?.host === 'string' && validHost(raw.host) ? raw.host : '',
    brightness: percent(raw?.brightness, 10, defaults.brightness),
    response: percent(raw?.response, 1, defaults.response),
    look: typeof raw?.look === 'string' && definition(raw.look) ? raw.look : 'none',
  };
}

export function optionsFor(settings: Settings) {
  const base = definition(settings.look);
  const tuning = settings.titleMatch?.look === settings.look ? settings.titleMatch.tuning : undefined;
  const look = base && tuning ? tuneLook(base, tuning) : base;
  const calibration = look ? applyLook(DEFAULT_CALIBRATION, look) : DEFAULT_CALIBRATION;
  const cap = Math.min(settings.brightness, calibration.maxDimming);
  const response = {smoothing: settings.response / 100, sceneCut: DEFAULT_SYNC_OPTIONS.sceneCut};
  return {
    fps: 10,
    ...applyPace(response, look?.pace ?? 'normal'),
    calibration: {...scaleBrightness(calibration, cap / calibration.maxDimming), maxDimming: cap},
    // update() merges options, so clearing a previous hue must be explicit.
    hueTarget: look?.hue,
  };
}
