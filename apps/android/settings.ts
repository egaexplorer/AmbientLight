import {
  applyLook, applyPace, DEFAULT_CALIBRATION, DEFAULT_SYNC_OPTIONS, DESIGN_BRIGHTNESS, FILM_LOOKS, GAME_LOOKS,
  MAX_BRIGHTNESS_SETTING, MAX_WIZ_BULBS, migrateBrightnessSetting, MIN_BRIGHTNESS_SETTING, tuneLook, scaleBrightness,
  selectedBulbAreas, type BulbLayoutSettings, type GameLookName, type LookName, type FilmLook, type GamePace,
} from '@ambientlight/core';

import {readMatch, type TitleMatch} from './titleLooks';

export type Group = 'film' | 'game';
export type LookId = 'none' | `film:${LookName}` | `game:${GameLookName}`;
const SETTINGS_VERSION = 3;
export type Settings = BulbLayoutSettings & {
  version: number; hosts: readonly string[]; brightness: number; response: number;
  look: LookId; titleMatch?: TitleMatch | undefined;
};
export const defaults: Settings = {version: SETTINGS_VERSION, hosts: [], brightness: DESIGN_BRIGHTNESS, response: 70, look: 'none'};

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

function selectedLook(settings: Settings) {
  const base = definition(settings.look);
  const tuning = settings.titleMatch?.look === settings.look ? settings.titleMatch.tuning : undefined;
  return base && tuning ? tuneLook(base, tuning) : base;
}

function lookCalibration(look: FilmLook | undefined) {
  return look ? applyLook(DEFAULT_CALIBRATION, look) : DEFAULT_CALIBRATION;
}

function migrateBrightness(settings: Settings): number {
  if (settings.brightness === 100) return DESIGN_BRIGHTNESS;

  const calibration = lookCalibration(selectedLook(settings));
  const previousPeak = Math.min(settings.brightness, calibration.maxDimming);
  let nearest = DESIGN_BRIGHTNESS;
  let smallestDifference = Infinity;
  for (let value = MIN_BRIGHTNESS_SETTING; value <= MAX_BRIGHTNESS_SETTING; value++) {
    const nextPeak = scaleBrightness(calibration, value / DESIGN_BRIGHTNESS).maxDimming;
    const difference = Math.abs(nextPeak - previousPeak);
    const tied = Math.abs(difference - smallestDifference) < 1e-9;
    if (tied ? Math.abs(value - DESIGN_BRIGHTNESS) < Math.abs(nearest - DESIGN_BRIGHTNESS) : difference < smallestDifference) {
      nearest = value;
      smallestDifference = difference;
    }
  }
  return nearest;
}

export function readSettings(stored: string | null): {settings: Settings; needsMigration: boolean} {
  let raw: (Partial<Omit<Settings, 'hosts'>> & {host?: unknown; hosts?: unknown}) | null;
  try { raw = JSON.parse(stored ?? 'null'); } catch { raw = null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {settings: {...defaults}, needsMigration: false};
  }

  const percent = (n: unknown, min: number, max: number) =>
    typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
  const match = readMatch(raw.titleMatch);
  const legacyCeiling = raw.version === undefined;
  const oldBrightness = legacyCeiling || raw.version === 1;
  const needsMigration = oldBrightness || raw.version === 2;
  const brightness = percent(raw.brightness, MIN_BRIGHTNESS_SETTING, oldBrightness ? 100 : MAX_BRIGHTNESS_SETTING);
  const hosts: unknown[] = Array.isArray(raw.hosts) ? raw.hosts : needsMigration ? [raw.host] : [];
  const settings: Settings = {
    ...defaults,
    ...(typeof raw.version === 'number' && !needsMigration ? {version: raw.version} : {}),
    ...(match && match.look === raw.look ? {titleMatch: match} : {}),
    hosts: [...new Set(hosts.filter((host): host is string => typeof host === 'string' && validHost(host)))].slice(0, MAX_WIZ_BULBS),
    brightness: brightness ?? defaults.brightness,
    response: percent(raw.response, 1, 100) ?? defaults.response,
    look: typeof raw.look === 'string' && definition(raw.look) ? raw.look : 'none',
  };
  const areas = selectedBulbAreas(raw.bulbAreas, settings.hosts);
  const halfAreas = selectedBulbAreas(raw.bulbHalfAreas, settings.hosts, 'halves');
  if (Object.keys(areas).length) settings.bulbAreas = areas;
  if (Object.keys(halfAreas).length) settings.bulbHalfAreas = halfAreas;
  if (raw.screenLayout === 'halves' || raw.screenLayout === 'corners') settings.screenLayout = raw.screenLayout;
  if (oldBrightness && brightness !== undefined) {
    settings.brightness = legacyCeiling ? migrateBrightness(settings) : migrateBrightnessSetting(brightness);
  }
  return {settings, needsMigration};
}

export function optionsFor(settings: Settings) {
  const look = selectedLook(settings);
  const calibration = lookCalibration(look);
  const response = {smoothing: settings.response / 100, sceneCut: DEFAULT_SYNC_OPTIONS.sceneCut};
  return {
    fps: 10,
    ...applyPace(response, look?.pace ?? 'normal'),
    calibration: scaleBrightness(calibration, settings.brightness / DESIGN_BRIGHTNESS),
    // update() merges options, so clearing a previous hue must be explicit.
    hueTarget: look?.hue,
  };
}
