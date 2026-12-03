import {
  bulbKindFromModule, isSignedResponse, pilotToRestoreParams, WizLight, WizResponseError, WizTimeoutError,
  WIZ_ERROR_INVALID_PARAMS, WIZ_ERROR_SECURITY, type PilotState, type SetPilotParams,
} from '@ambientlight/core';
import {validHost} from './settings';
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
  if (!validHost(ip)) throw Error('Enter the IPv4 address of one bulb.');
  return ip;
}

export async function testBulb(ip: string, report: (text: string) => void) {
  validateBulbIp(ip);
  const socket = await openSocket();
  try {
    const light = new WizLight(ip, socket);
    report('Reading bulb…');
    const reply = await light.request('getPilot');
    if (reply.error) throw new WizResponseError(ip, reply);
    const original = snapshot(reply.result ?? {});
    const system = await light.getSystemConfig().catch(() => undefined);
    const kind = bulbKindFromModule(system?.moduleName);
    if (kind !== 'color' && kind !== 'unknown') throw Error('Screen sync needs a color WiZ bulb. Choose another bulb.');
    // Power-only for an off bulb preserves its remembered color.
    const change: SetPilotParams = original.state
      ? {state: true, temp: original.temp === 4000 ? 5000 : 4000, dimming: 45}
      : {state: true};
    try {
      report('Testing light…');
      try {
        await light.setPilotConfirmed(change);
      } catch (error) {
        if (error instanceof WizTimeoutError) throw Error('The bulb didn’t confirm the test. Check its Wi-Fi and try again.');
        if (error instanceof WizResponseError) {
          if (error.code === WIZ_ERROR_SECURITY || (error.code === WIZ_ERROR_INVALID_PARAMS && isSignedResponse(reply))) {
            throw Error('In WiZ, open Settings → Security and enable Allow local communication and Allow All Control.');
          }
          throw Error('The bulb rejected the change. Check its local control settings in WiZ.');
        }
        throw error;
      }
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
  } catch (error) {
    if (error instanceof WizTimeoutError) throw Error('No reply. Check bulb power, the IP address and that both devices are on the same Wi-Fi.');
    throw error;
  } finally {
    await socket.close();
  }
}
