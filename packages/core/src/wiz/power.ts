import { WizLight } from "./light.js";
import type { UdpSocket } from "./socket.js";

export type BulbPower = { host: string; state: boolean | null };

/** Reads power, optionally setting it first. Readback decides the outcome even if the write reply was lost. */
export async function wizPower(
  hosts: readonly string[], openSocket: () => Promise<UdpSocket>, on?: boolean,
): Promise<BulbPower[]> {
  if (!hosts.length) return [];
  const socket = await openSocket().catch(() => undefined);
  if (!socket) return hosts.map((host) => ({ host, state: null }));
  try {
    return await Promise.all(hosts.map(async (host) => {
      const light = new WizLight(host, socket);
      if (on !== undefined) {
        await light.setPilotConfirmed({ state: on }, { retransmitAfterMs: 0 }).catch(() => undefined);
      }
      const pilot = await light.getPilot().catch(() => undefined);
      return { host, state: typeof pilot?.state === "boolean" ? pilot.state : null };
    }));
  } finally {
    await socket.close().catch(() => undefined);
  }
}

export function bulbPowerLabel(state: boolean | null | undefined): string {
  return state === true ? "On" : state === false ? "Off" : "Unknown";
}

export function bulbPowerSummary(bulbs: readonly BulbPower[]): string {
  const on = bulbs.filter((bulb) => bulb.state === true).length;
  const off = bulbs.filter((bulb) => bulb.state === false).length;
  const unknown = bulbs.length - on - off;
  if (!bulbs.length) return "";
  if (bulbs.length === 1) return bulbPowerLabel(bulbs[0]?.state);
  if (on === bulbs.length) return "All on";
  if (off === bulbs.length) return "All off";
  return [`${on} on`, `${off} off`, ...(unknown ? [`${unknown} unknown`] : [])].join(" · ");
}
