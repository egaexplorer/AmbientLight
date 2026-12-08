import {pilotToRestoreParams, type PilotState, type SetPilotParams, type WizLight} from '@ambientlight/core';

export function snapshot(state: PilotState) {
  const params = pilotToRestoreParams(state);
  const byte = (n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 255;
  if (typeof state.state !== 'boolean' || (state.state && (
    !Number.isInteger(state.dimming) || state.dimming! < 1 || state.dimming! > 100 ||
    !(Number.isInteger(params.sceneId) || Number.isInteger(params.temp) ||
      [params.r, params.g, params.b].every(byte))
  ))) throw Error('The bulb returned an incomplete state.');
  return params;
}

export async function verifyBulbRestore(light: WizLight, original: SetPilotParams): Promise<void> {
  await new Promise<void>(resolve => setTimeout(resolve, 350));
  try {
    const restored = snapshot(await light.getPilot());
    if (JSON.stringify(restored) === JSON.stringify(original)) return;
  } catch {
    // A timeout or invalid reply also leaves restoration unverified.
  }
  throw Error(`Could not verify the original state of ${light.host}. Check the bulb in the WiZ app.`);
}
