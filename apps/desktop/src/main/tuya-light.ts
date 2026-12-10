import { clamp, previewRgb, rgbToHsv, type SessionLight, type WizColor } from "@ambientlight/core";
import { UserError } from "@ambientlight/node";
import { type DataPoints, TuyaClient } from "./tuya-client";

// 5 Hz was steady on the BARDI 12W. At 10 Hz, some writes overran their slots.
const UPDATE_INTERVAL = 200;
const RECONNECT_DELAY = 1000;

type BulbMode = "white" | "colour";
type BulbState = { "20": boolean; "21": string; "22": number; "23": number; "24": string };

function word(n: number): string {
  return Math.round(n).toString(16).padStart(4, "0");
}

export function tuyaColor(color: WizColor, paleWhite: number): { mode: BulbMode; value: string } {
  const brightness = clamp(color.dimming * 10, 10, 1000);
  if (color.temp !== undefined) {
    const temperature = clamp((color.temp - 2700) * 1000 / (6500 - 2700), 0, 1000);
    return { mode: "white", value: `1000000000000${word(brightness)}${word(temperature)}` };
  }
  const hsv = rgbToHsv(previewRgb(color, paleWhite));
  return { mode: "colour", value: `0${word(hsv.h)}${word(hsv.s * 1000)}${word(brightness)}00000000` };
}

/** Keeps one Tuya write in flight and discards colors superseded before their send time. */
export class TuyaLight implements SessionLight {
  private pending: WizColor | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<void> | undefined;
  private nextWrite = 0;
  private ready = false;
  private blocked = false;
  private mode: string | undefined;

  constructor(
    private readonly client: Pick<TuyaClient, "host" | "status" | "set" | "close">,
    private readonly paleWhite: number,
    private readonly onError: (error: unknown) => void,
  ) {}

  get host(): string { return this.client.host; }

  async power(on?: boolean): Promise<boolean | null> {
    if (on !== undefined) await this.client.set({ "20": on }).catch(() => undefined);
    const power = (await this.client.status())[20];
    return typeof power === "boolean" ? power : null;
  }

  async readState(): Promise<BulbState> {
    const p = await this.client.status();
    if (typeof p[20] !== "boolean" || typeof p[21] !== "string" || typeof p[22] !== "number" ||
        typeof p[23] !== "number" || typeof p[24] !== "string" || !/^[a-f\d]{12}$/i.test(p[24])) {
      throw new UserError(`BARDI bulb at ${this.host} did not report the expected 12W RGBWW settings.`);
    }
    return { "20": p[20], "21": p[21], "22": p[22], "23": p[23], "24": p[24] };
  }

  async captureRestore(): Promise<() => Promise<void>> {
    this.blocked = true;
    const state = await this.readState();
    this.ready = state[20];
    this.mode = state[21];
    this.blocked = false;
    return async () => {
      await this.pause();
      try {
        await this.restore(state);
      } catch {
        this.client.close();
        await this.restore(state);
      }
    };
  }

  async setColor(color: WizColor): Promise<void> {
    if (this.blocked) return;
    this.pending = color;
    this.schedule();
  }

  async close(): Promise<void> {
    await this.pause();
    this.client.close();
    this.ready = false;
    this.mode = undefined;
    this.blocked = false;
    this.nextWrite = 0;
  }

  private schedule(): void {
    if (this.timer || this.writing || !this.pending) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const color = this.pending!;
      this.pending = undefined;
      this.nextWrite = performance.now() + UPDATE_INTERVAL;
      this.writing = this.write(color).catch((error: unknown) => {
        this.client.close();
        this.ready = false;
        this.mode = undefined;
        this.nextWrite = performance.now() + RECONNECT_DELAY;
        this.onError(error);
      }).finally(() => {
        this.writing = undefined;
        this.schedule();
      });
    }, Math.max(0, Math.ceil(this.nextWrite - performance.now())));
  }

  private async write(color: WizColor): Promise<void> {
    if (!this.ready) {
      await this.client.set({ "20": true });
      this.ready = true;
    }
    const { mode, value } = tuyaColor(color, this.paleWhite);
    if (mode !== this.mode) {
      await this.client.set({ "21": mode });
      this.mode = mode;
    }
    await this.client.set({ "28": value });
  }

  private async pause(): Promise<void> {
    this.pending = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.writing;
  }

  private async restore(state: BulbState): Promise<void> {
    const point = (dp: keyof BulbState): DataPoints => ({ [dp]: state[dp] });
    let actual: BulbState | undefined;
    try {
      // Reapplying the stored mode and data resets the send-only live adjustment.
      await this.client.set(point("21"));
      if (state[21] === "white") {
        await this.client.set(point("22"));
        await this.client.set(point("23"));
      } else if (state[21] === "colour") {
        await this.client.set(point("24"));
      }
    } finally {
      // A failed mode or color write must still let an initially off bulb turn off.
      if (!state[20]) {
        await this.client.set(point("20"));
        actual = await this.readState();
        if (actual[20]) throw new UserError(`BARDI bulb at ${this.host} did not confirm it turned off.`);
      }
    }
    actual ??= await this.readState();
    if (actual[20] !== state[20] || actual[21] !== state[21] || actual[22] !== state[22] || actual[23] !== state[23] || actual[24] !== state[24]) {
      throw new UserError(`BARDI bulb at ${this.host} did not confirm its previous settings.`);
    }
  }
}
