import {pilotToRestoreParams, WizLight, type PilotState, type SetPilotParams} from '@ambientlight/core';
import {openSocket} from './udp';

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

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function verifyBulbRestore(light: WizLight, original: SetPilotParams): Promise<void> {
  await wait(350);
  try {
    const restored = snapshot(await light.getPilot());
    if (JSON.stringify(restored) === JSON.stringify(original)) return;
  } catch {
    // A timeout or invalid reply also leaves restoration unverified.
  }
  throw Error('Could not verify the original bulb state. Check the bulb in the WiZ app.');
}

export function validateBulbIp(ip: string): string {
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some(p => !/^(0|[1-9]\d{0,2})$/.test(p) || Number(p) > 255)
    || Number(parts[0]) === 0 || Number(parts[0]) >= 224 || parts[3] === '255')
    throw Error('Enter the IPv4 address of one bulb.');
  return ip;
}

export async function testBulb(ip: string, report: (text: string) => void) {
  validateBulbIp(ip);
  const socket = await openSocket();
  try {
    const light = new WizLight(ip, socket);
    report('Reading bulb…');
    const original = snapshot(await light.getPilot());
    // Power-only for an off bulb preserves its remembered color.
    const change: SetPilotParams = original.state
      ? {state: true, temp: original.temp === 4000 ? 5000 : 4000, dimming: 45}
      : {state: true};
    try {
      report('Testing light…');
      await light.setPilotConfirmed(change);
      await wait(800);
      const observed = await light.getPilot();
      if (!Object.entries(change).every(([key, value]) => observed[key as keyof PilotState] === value))
        throw Error('The bulb did not report the test change.');
    } finally {
      report('Restoring bulb…');
      try {
        await light.setPilotConfirmed(original);
      } catch {
        // A lost acknowledgement can still mean the bulb applied the command.
      }
      await verifyBulbRestore(light, original);
    }
    report('Test passed. Original state restored and verified.');
  } finally {
    await socket.close();
  }
}
