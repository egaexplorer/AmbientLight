import { sleep } from "../platform/timers.js";
import { WIZ_MAX_DIMMING, WIZ_MIN_DIMMING } from "./constants.js";
import { WizLight } from "./light.js";
import { pilotToRestoreParams, type PilotState } from "./protocol.js";
import type { UdpSocket } from "./socket.js";

export type BulbBrightness =
  | { host: string; status: "on"; value: number }
  | { host: string; status: "off" | "unavailable" | "unconfirmed" };

function reportedBrightness(host: string, pilot: PilotState): BulbBrightness {
  if (pilot.state === false) return { host, status: "off" };
  const { dimming } = pilot;
  if (pilot.state === true && dimming !== undefined && Number.isInteger(dimming) &&
      dimming >= WIZ_MIN_DIMMING && dimming <= WIZ_MAX_DIMMING) {
    return { host, status: "on", value: dimming };
  }
  return { host, status: "unavailable" };
}

function lightingMode(pilot: PilotState): string | undefined {
  const { dimming: _dimming, ...mode } = pilotToRestoreParams(pilot);
  if (Object.keys(mode).length > 1) return JSON.stringify(mode);
}

export function summarizeBulbBrightness(bulbs: readonly BulbBrightness[]) {
  const levels = bulbs.flatMap((bulb) => bulb.status === "on" ? [bulb.value] : []);
  const off = bulbs.filter((bulb) => bulb.status === "off").map((bulb) => bulb.host);
  const unavailable = bulbs.filter((bulb) => bulb.status === "unavailable").map((bulb) => bulb.host);
  const unconfirmed = bulbs.filter((bulb) => bulb.status === "unconfirmed").map((bulb) => bulb.host);
  const notice = [
    off.length ? `Turn on in the WiZ app: ${off.join(", ")}.` : "",
    unavailable.length ? `Could not read brightness from ${unavailable.join(", ")}.` : "",
    unconfirmed.length ? `Could not confirm the adjustment for ${unconfirmed.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
  return { value: levels[0], mixed: new Set(levels).size > 1, notice };
}

/** Owns idle dimming only. The app must prevent new changes before awaiting finish() to start sync. */
export class IdleBulbBrightness {
  private adjustment?: Promise<BulbBrightness[]>;
  private pending: number | undefined;

  constructor(private readonly openSocket: () => Promise<UdpSocket>) {}

  async read(hosts: readonly string[]): Promise<BulbBrightness[]> {
    if (!hosts.length) return [];
    await this.finish();
    const socket = await this.openSocket();
    try {
      return await Promise.all(hosts.map(async (host) => {
        const pilot = await new WizLight(host, socket).getPilot().catch(() => ({}));
        return reportedBrightness(host, pilot);
      }));
    } finally {
      await socket.close();
    }
  }

  change(hosts: readonly string[], value: number): Promise<BulbBrightness[]> {
    if (!Number.isInteger(value) || value < WIZ_MIN_DIMMING || value > WIZ_MAX_DIMMING) {
      return Promise.reject(new RangeError("Bulb brightness must be a whole number from 10 to 100."));
    }
    if (!hosts.length) return Promise.resolve([]);
    this.pending = value;
    return this.adjustment ??= Promise.resolve().then(() => this.adjust(hosts));
  }

  async finish(): Promise<void> {
    await this.adjustment?.catch(() => undefined);
  }

  private async adjust(hosts: readonly string[]): Promise<BulbBrightness[]> {
    let socket: UdpSocket | undefined;
    try {
      const opened = await this.openSocket();
      socket = opened;
      const lights = hosts.map((host) => new WizLight(host, opened));
      const pilots = await Promise.all(lights.map((light) => light.getPilot().catch((): PilotState => ({}))));
      const modes = pilots.map(lightingMode);
      let results = pilots.map((pilot, index) => reportedBrightness(lights[index]!.host, pilot));
      let value = this.pending;
      while (value !== undefined) {
        this.pending = undefined;
        const dimming = value;
        [results] = await Promise.all([
          Promise.all(results.map(async (result, index): Promise<BulbBrightness> => {
            if (result.status !== "on" || result.value === dimming) return result;
            const light = lights[index]!;
            const mode = modes[index];
            if (mode !== undefined) {
              // A lost acknowledgement can still mean the write took effect. Check the reported state either way.
              await light.setPilotConfirmed({ dimming }, { retransmitAfterMs: 0 }).catch(() => undefined);
              const pilot = await light.getPilot().catch((): PilotState => ({}));
              if (pilot.state === true && pilot.dimming === dimming && lightingMode(pilot) === mode) {
                return { host: light.host, status: "on", value: dimming };
              }
            }
            return { host: light.host, status: "unconfirmed" };
          })),
          sleep(150),
        ]);
        value = this.pending;
      }
      return results;
    } finally {
      this.pending = undefined;
      this.adjustment = undefined;
      await socket?.close();
    }
  }
}
