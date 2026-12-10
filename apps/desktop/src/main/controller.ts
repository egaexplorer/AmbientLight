import {
  activeBulbAreas,
  type BulbAreas,
  type BulbLayoutSettings,
  type BulbPower,
  discoverBulbs,
  FILM_LOOKS,
  type FilmSeriesKind,
  type FilmSeriesMatch,
  filmSeriesMatchTitle,
  type FrameReport,
  GAME_LOOKS,
  identifyBulb,
  IdleBulbBrightness,
  normalizeTitle,
  searchFilmAndSeries,
  type ScreenCapturer,
  selectedBulbAreas,
  type SessionLight,
  splitYear,
  SyncSession,
  tuneLook,
  type UdpSocket,
  WizLight,
  wizPower,
} from "@ambientlight/core";
import {
  type AppConfig,
  type ChosenLook,
  errorMessage,
  syncOptionsFor,
  TitleError,
  type TitleInfo,
  UserError,
} from "@ambientlight/node";
import type {
  AppState,
  BardiSetup,
  DiscoverResult,
  FilmSeriesSearch,
  FrameView,
  IdentifyOutcome,
  LookChoice,
  TitleKind,
  TitleResult,
} from "../shared/api";
import type { BardiSettings } from "./bardi-settings";
import { FrameViews } from "./frame-view";
import { TuyaClient } from "./tuya-client";
import { TuyaLight } from "./tuya-light";

/** Everything the controller needs from Electron, Node.js and the network, so tests can fake it. */
export interface Platform {
  loadConfig(): AppConfig;
  saveConfig(config: AppConfig): AppConfig;
  bardi?: BardiSettings;
  createSocket(options?: { broadcast?: boolean }): Promise<UdpSocket>;
  createCapturer(config: AppConfig): ScreenCapturer;
  broadcastAddresses(): string[];
  lookupTitle(kind: FilmSeriesKind, title: string): Promise<TitleInfo>;
  lookForTitle(kind: TitleKind, title: string, info?: TitleInfo, tune?: boolean): Promise<ChosenLook & { info: TitleInfo }>;
  now(): number;
  /** How long discovery listens, in ms. */
  discoverMs?: number;
}

export interface ControllerEvents {
  state(state: AppState): void;
  frame(frame: FrameView): void;
  /** Every frame, unthrottled (for the verbose log). */
  report?(report: FrameReport): void;
}

/** A problem from the sync loop stays on screen this long after the last time it happened. */
const ERROR_HOLD_MS = 3000;

/**
 * The desktop app's state in the main process: the config, the chosen look and one `SyncSession`. Every IPC call
 * ends up here; Electron itself stays in `index.ts`.
 */
export class AppController {
  private readonly platform: Platform;
  private readonly events: ControllerEvents;
  private config: AppConfig;
  private look: LookChoice | null = null;
  private filmSeriesSearch?: { title: string; matches: FilmSeriesMatch[] };
  private syncChange: Promise<unknown> = Promise.resolve();
  private previewId = 0;
  private titlePreview?: { id: number; kind: TitleKind; info: TitleInfo; genre: LookChoice; tuned?: LookChoice };
  private session: SyncSession | undefined;
  private capturer: ScreenCapturer | undefined;
  private socket: UdpSocket | undefined;
  private error: string | null = null;
  private errorAt = Number.NEGATIVE_INFINITY;
  private notRestored: string[] = [];
  private views: FrameViews | undefined;
  private starting: Promise<AppState> | undefined;
  private readonly bulbBrightness: IdleBulbBrightness;
  private powerChange: Promise<BulbPower[]> | undefined;
  private identifying = 0;
  private changingBulbs = false;
  private closing = false;
  private savingBardi = false;

  constructor(platform: Platform, events: ControllerEvents) {
    this.platform = platform;
    this.events = events;
    this.config = platform.loadConfig();
    this.bulbBrightness = new IdleBulbBrightness(() => platform.createSocket());
  }

  getState(): AppState {
    const bardiIp = this.platform.bardi?.ip;
    const bardiDeviceId = this.platform.bardi?.deviceId;
    const options = this.syncOptions();
    return {
      bulbs: [...this.config.bulbs],
      ...(this.config.bulbAreas ? { bulbAreas: { ...this.config.bulbAreas } } : {}),
      ...(this.config.bulbHalfAreas ? { bulbHalfAreas: { ...this.config.bulbHalfAreas } } : {}),
      screenLayout: this.config.screenLayout ?? "corners",
      ...(bardiIp ? { bardiIp } : {}),
      ...(bardiDeviceId ? { bardiDeviceId } : {}),
      sync: this.starting && (!this.session || this.session.state === "idle") ? "starting" : this.session?.state ?? "idle",
      look: this.look,
      error: this.error,
      notRestored: [...this.notRestored],
      brightness: this.config.brightness,
      calibration: { ...this.config.calibration },
      brightnessCap: Math.round(options.calibration?.maxDimming ?? this.config.calibration.maxDimming),
      responseSpeed: Math.round(this.config.smoothing * 100),
      effectiveResponseSpeed: Math.round((options.smoothing ?? this.config.smoothing) * 100),
    };
  }

  async discover(): Promise<DiscoverResult> {
    const via = this.platform.broadcastAddresses();
    const socket = await this.platform.createSocket({ broadcast: true });
    try {
      const found = await discoverBulbs(socket, {
        broadcastAddresses: via,
        timeoutMs: this.platform.discoverMs ?? 2000,
      });
      return {
        via,
        bulbs: found.map((bulb) => ({
          ip: bulb.address,
          ...(bulb.mac !== undefined ? { mac: bulb.mac } : {}),
          ...(bulb.rssi !== undefined ? { rssi: bulb.rssi } : {}),
          on: bulb.state.state !== false,
        })),
      };
    } finally {
      await socket.close();
    }
  }

  async identify(ip: string): Promise<IdentifyOutcome> {
    if (this.powerChange) return { ok: false, message: "Wait for the current bulb power change." };
    if (this.identifying || this.changingBulbs || this.savingBardi || this.closing) {
      return { ok: false, message: "Wait for the current bulb action to finish." };
    }
    this.identifying++;
    try {
      await this.bulbBrightness.finish();
      if (this.isRunning() && this.config.bulbs.includes(ip)) {
        return { ok: false, message: "Stop syncing first: the sync would cover the blink." };
      }
      const result = await identifyBulb(new WizLight(ip, await this.sharedSocket()));
      return result.restored ? { ok: true } : { ok: true, message: "The bulb blinked, but didn't confirm getting its color back." };
    } catch (error) {
      return { ok: false, message: `No answer from ${ip} (${errorMessage(error)})` };
    } finally {
      this.identifying--;
    }
  }

  /** Saves the bulb list. While syncing, the old bulbs are restored and the new ones take over. */
  async setBulbs(
    ips: string[],
    areas: BulbAreas | undefined = this.config.bulbAreas,
    layout: Omit<BulbLayoutSettings, "bulbAreas"> = this.config,
  ): Promise<AppState> {
    if (this.savingBardi) throw new UserError("Wait until the BARDI setup finishes.");
    if (this.changingBulbs) throw new UserError("Wait until the WiZ bulb selection is saved.");
    if (this.identifying || this.closing) throw new UserError("Wait until the current bulb action finishes.");
    if (ips.some((ip) => ip === this.platform.bardi?.ip)) throw new UserError("That IP address is already set up as a BARDI bulb.");
    const wasRunning = this.isRunning();
    this.changingBulbs = true;
    try {
      await this.finishIdleBulbChanges();
      if (wasRunning) await this.stopSync();
      const bulbAreas: BulbAreas = selectedBulbAreas(areas, ips);
      const bulbHalfAreas = selectedBulbAreas(layout.bulbHalfAreas, ips, "halves");
      this.config = this.platform.saveConfig({
        ...this.config, bulbs: [...ips], screenLayout: layout.screenLayout ?? "corners", bulbAreas, bulbHalfAreas,
      });
    } finally {
      this.changingBulbs = false;
    }
    if (wasRunning && (ips.length > 0 || this.platform.bardi?.ip)) return this.startSync();
    return this.publish();
  }

  async setBardi(setup: BardiSetup | null): Promise<AppState> {
    const settings = this.platform.bardi;
    if (!settings) throw new UserError("BARDI setup is available in the Windows app.");
    if (this.isRunning() || this.savingBardi || this.changingBulbs || this.closing) {
      throw new UserError("Stop sync and finish any current setup first.");
    }
    if (setup && this.config.bulbs.includes(setup.ip)) throw new UserError("Remove that IP from the WiZ list first.");
    this.savingBardi = true;
    try {
      await this.finishIdleBulbChanges();
      if (setup) {
        const test = this.bardiLight(setup);
        try {
          await test.readState();
        } finally {
          await test.close();
        }
      }
      await settings.save(setup);
      return this.publish();
    } finally {
      this.savingBardi = false;
    }
  }

  async searchFilmAndSeries(title: string): Promise<FilmSeriesSearch> {
    if (!normalizeTitle(splitYear(title).name)) throw new UserError("Enter a film or series title.");
    // Keep the exact metadata until selection, including when the disk cache could not be written.
    const search: { title: string; matches: FilmSeriesMatch[] } = { title, matches: [] };
    this.filmSeriesSearch = search;
    const result = await searchFilmAndSeries(async (kind) => {
      try {
        return { found: await this.platform.lookupTitle(kind, title), similar: [] };
      } catch (error) {
        if (error instanceof TitleError && error.code === "not-found") return { similar: error.similar };
        throw error;
      }
    });
    search.matches = result.matches;
    return { ...result, matches: result.matches.map((match) => ({ kind: match.kind, title: filmSeriesMatchTitle(match) })) };
  }

  async findTitle(kind: TitleKind, title: string): Promise<TitleResult> {
    const id = ++this.previewId;
    try {
      const search = this.filmSeriesSearch;
      const info = search?.title === title ? search.matches.find((match) => match.kind === kind)?.info : undefined;
      const chosen = await this.platform.lookForTitle(kind, title, info);
      const found = {
        title: chosen.info.title,
        genres: chosen.info.genres,
        source: chosen.info.source,
        url: chosen.info.url,
      };
      const look: LookChoice =
        chosen.set === "game" ? { set: "game", name: chosen.name, ...found } : { set: "film", name: chosen.name, ...found };
      if (id === this.previewId) this.titlePreview = { id, kind, info: chosen.info, genre: look };
      return { ok: true, id, look };
    } catch (error) {
      if (error instanceof TitleError) {
        return {
          ok: false,
          code: error.code,
          message: error.message,
          similar: error.similar,
          ...(error.retryAfterS !== undefined ? { retryAfterS: error.retryAfterS } : {}),
        };
      }
      return { ok: false, code: "error", message: errorMessage(error), similar: [] };
    }
  }

  private previewFor(id: number) {
    if (!this.titlePreview || this.titlePreview.id !== id || this.previewId !== id) {
      throw new UserError("Choose the title again to preview it.");
    }
    return this.titlePreview;
  }

  async tuneTitle(id: number): Promise<LookChoice> {
    const preview = this.previewFor(id);
    const chosen = await this.platform.lookForTitle(preview.kind, preview.info.title, preview.info, true);
    if (!chosen.tuning) throw new UserError(chosen.aiError ?? "Add a provider key in AI setup to tune this title.");
    preview.tuned = { ...preview.genre, tuning: chosen.tuning };
    return preview.tuned;
  }

  async applyTitle(id: number, tuned: boolean): Promise<AppState> {
    const preview = this.previewFor(id);
    if (typeof tuned !== "boolean" || (tuned && !preview.tuned)) throw new UserError("Choose an available title version.");
    return this.setLook(tuned && preview.tuned ? preview.tuned : preview.genre);
  }

  // A shortcut and a slider can arrive together. Compute each change against the last successful Apply.
  private changeSync(change: () => Promise<AppState>): Promise<AppState> {
    const next = this.syncChange.then(change);
    this.syncChange = next.catch(() => undefined);
    return next;
  }

  /** Sets the film or game look; while syncing it applies at once. */
  async setLook(look: LookChoice | null): Promise<AppState> {
    return this.changeSync(async () => {
      if (this.session) await this.session.update({ sync: this.syncOptions(look) });
      this.look = look;
      return this.publish();
    });
  }

  /** Saves the brightness setting; while syncing it applies at once. */
  async setBrightness(value: number): Promise<AppState> {
    return this.changeSync(async () => {
      this.config = this.platform.saveConfig({ ...this.config, brightness: value });
      if (this.session) await this.session.update({ sync: this.syncOptions() });
      return this.publish();
    });
  }

  async setResponseSpeed(value: number): Promise<AppState> {
    return this.changeSync(async () => {
      const smoothing = value / 100;
      if (smoothing === this.config.smoothing) return this.getState();
      const previous = this.syncOptions().smoothing;
      this.config = this.platform.saveConfig({ ...this.config, smoothing });
      const sync = this.syncOptions();
      if (this.session && previous !== sync.smoothing) await this.session.update({ sync });
      return this.publish();
    });
  }

  readBulbBrightness() {
    this.requireIdleBrightness();
    return this.bulbBrightness.read(this.config.bulbs);
  }

  setBulbBrightness(value: number) {
    this.requireIdleBrightness();
    return this.bulbBrightness.change(this.config.bulbs, value);
  }

  private requireIdleBrightness(): void {
    if (this.isRunning() || this.changingBulbs || this.closing) {
      throw new UserError("Adjust bulb brightness when sync is idle.");
    }
    if (this.powerChange) throw new UserError("Wait for the current bulb power change.");
  }

  async readBulbPower(): Promise<BulbPower[]> {
    this.requireIdlePower();
    return this.powerFor(null);
  }

  async setBulbPower(target: string | null, on: boolean): Promise<BulbPower[]> {
    this.requireIdlePower();
    if (target !== null && !this.config.bulbs.includes(target) && target !== this.platform.bardi?.ip) {
      throw new UserError("Choose a saved bulb to control its power.");
    }
    this.powerChange = this.bulbBrightness.finish().then(() => this.powerFor(target, on));
    try {
      return await this.powerChange;
    } finally {
      this.powerChange = undefined;
    }
  }

  private requireIdlePower(): void {
    if (this.isRunning()) throw new UserError("Stop sync to control bulb power.");
    if (this.powerChange || this.changingBulbs || this.savingBardi || this.closing || this.identifying) {
      throw new UserError("Wait for the current bulb action to finish.");
    }
  }

  private async powerFor(target: string | null, on?: boolean): Promise<BulbPower[]> {
    const bardiIp = this.platform.bardi?.ip;
    const wiz = target === null ? this.config.bulbs : this.config.bulbs.filter((ip) => ip === target);
    const [levels, bardi] = await Promise.all([
      wizPower(wiz, () => this.platform.createSocket(), on),
      bardiIp && (target === null || target === bardiIp) ? this.bardiPower(bardiIp, on) : undefined,
    ]);
    return bardi ? [...levels, bardi] : levels;
  }

  private async bardiPower(host: string, on?: boolean): Promise<BulbPower> {
    let light: TuyaLight | undefined;
    try {
      const setup = await this.platform.bardi?.load();
      if (setup?.ip === host) light = this.bardiLight(setup);
      return { host, state: await light?.power(on) ?? null };
    } catch {
      return { host, state: null };
    } finally {
      await light?.close();
    }
  }

  private async finishIdleBulbChanges(): Promise<void> {
    await this.bulbBrightness.finish();
    await this.powerChange?.catch(() => undefined);
  }

  async startSync(): Promise<AppState> {
    if (this.starting) return this.starting;
    if (this.isRunning()) return this.getState();
    if (this.changingBulbs || this.closing) throw new UserError("Wait until the current action finishes.");
    if (this.identifying) throw new UserError("Wait until identification finishes.");
    if (this.savingBardi) throw new UserError("Wait until the BARDI setup finishes.");
    if (this.config.bulbs.length === 0 && !this.platform.bardi?.ip) throw new UserError("Add a bulb first: press Find bulbs.");
    this.starting = this.startSession();
    this.publish();
    try {
      return await this.starting;
    } finally {
      this.starting = undefined;
      if (!this.session) this.publish();
    }
  }

  private async startSession(): Promise<AppState> {
    await this.finishIdleBulbChanges();
    this.error = null;
    this.notRestored = [];
    try {
      const lights: SessionLight[] = [];
      if (this.config.bulbs.length > 0) {
        const socket = await this.sharedSocket();
        lights.push(...this.config.bulbs.map((ip) => new WizLight(ip, socket)));
      }
      const bardi = await this.platform.bardi?.load();
      if (bardi) lights.push(this.bardiLight(bardi));
      this.capturer = this.platform.createCapturer(this.config);
      this.views = new FrameViews(() => this.platform.now(), this.config.calibration.paleWhite);
      this.session = new SyncSession(
        {
          capturer: this.capturer,
          lights,
          bulbAreas: activeBulbAreas(this.config),
          sync: this.syncOptions(),
          restoreOnExit: this.config.restoreOnExit,
        },
        {
          onFrame: (report) => {
            this.events.report?.(report);
            if (this.error !== null && this.platform.now() - this.errorAt > ERROR_HOLD_MS) {
              this.error = null;
              this.publish();
            }
            const view = this.views?.next(report);
            if (view) this.events.frame(view);
          },
          onError: (error) => this.reportError(error),
          onState: () => this.publish(),
          onRestoreUnavailable: (host) => {
            this.notRestored.push(host);
          },
        },
      );
      await this.session.start();
      if (bardi && lights.length === 1 && this.notRestored.includes(bardi.ip)) {
        await this.session.stop();
        throw new UserError(`Couldn't read the BARDI bulb at ${bardi.ip}. Check that it is powered and try again.`);
      }
    } catch (error) {
      await this.closeCapturer();
      this.session = undefined;
      throw error;
    }
    return this.publish();
  }

  async stopSync(): Promise<AppState> {
    await this.starting?.catch(() => undefined);
    const session = this.session;
    if (!session) return this.getState();
    await session.stop();
    this.session = undefined;
    this.views = undefined;
    await this.closeCapturer();
    return this.publish();
  }

  /** Restores the bulbs and releases the capture helper and the socket. Call before the app quits. */
  async shutdown(): Promise<void> {
    this.closing = true;
    await this.finishIdleBulbChanges();
    await this.stopSync();
    await this.socket?.close();
    this.socket = undefined;
  }

  isRunning(): boolean {
    return this.starting !== undefined || (this.session !== undefined && this.session.state !== "idle");
  }

  private bardiLight(setup: BardiSetup): TuyaLight {
    const client = new TuyaClient(setup.ip, Buffer.from(setup.localKey, "utf8"));
    return new TuyaLight(client, this.config.calibration.paleWhite, (error) => this.reportError(error));
  }

  private syncOptions(look = this.look) {
    if (!look) return syncOptionsFor(this.config);
    const base = look.set === "game" ? GAME_LOOKS[look.name] : FILM_LOOKS[look.name];
    return syncOptionsFor(this.config, look.tuning ? tuneLook(base, look.tuning) : base);
  }

  private async sharedSocket(): Promise<UdpSocket> {
    this.socket ??= await this.platform.createSocket();
    return this.socket;
  }

  private async closeCapturer(): Promise<void> {
    const capturer = this.capturer;
    this.capturer = undefined;
    await capturer?.close?.();
  }

  /** Shows a sync-loop problem without re-sending the state for every frame that fails the same way. */
  private reportError(error: unknown): void {
    const message = errorMessage(error);
    const changed = message !== this.error;
    this.error = message;
    this.errorAt = this.platform.now();
    if (changed) this.publish();
  }

  private publish(): AppState {
    const state = this.getState();
    this.events.state(state);
    return state;
  }
}
