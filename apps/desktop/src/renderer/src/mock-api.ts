import { activeBulbAreas, AI_PROVIDERS, applyLook, applyPace, type BulbBrightness, type BulbPower, DEFAULT_CALIBRATION, DEFAULT_SYNC_OPTIONS, DESIGN_BRIGHTNESS, GAME_LOOKS, scaleBrightness, searchFilmAndSeries, selectedBulbAreas, type TitleInfo } from "@ambientlight/core";
import type { AiKeyStatus, AmbientApi, AppState, FrameView, LookChoice, ShortcutsView, TitleKind } from "../../shared/api";
import { DEFAULT_SHORTCUTS, SHORTCUT_ACTIONS } from "../../shared/shortcuts";
import { lookOf } from "./model/looks";

const TITLE_SUGGESTIONS = {
  film: { query: "pengabdi", similar: ["Pengabdi Setan"] },
  series: { query: "utopi", similar: ["Utopia (2013)", "Utopia (2020)"] },
  game: { query: "dread", similar: ["DreadOut"] },
};

/** The top brightness the main process would report (default calibration: 10–100 %). */
function capFor(brightness: number, look: LookChoice | null): number {
  const calibration = look ? applyLook(DEFAULT_CALIBRATION, lookOf(look)) : DEFAULT_CALIBRATION;
  return Math.round(scaleBrightness(calibration, brightness / DESIGN_BRIGHTNESS).maxDimming);
}

/**
 * A stand-in for the main process, so the renderer can be developed and screenshotted in a browser without Windows
 * or a bulb. Its colors are made up; nothing here talks to a network.
 */
export function createMockApi(): AmbientApi {
  const defaultResponse = Math.round(DEFAULT_SYNC_OPTIONS.smoothing * 100);
  let state: AppState = {
    bulbs: ["192.168.1.50"],
    sync: "idle",
    look: null,
    error: null,
    notRestored: [],
    brightness: DESIGN_BRIGHTNESS,
    brightnessCap: 100,
    calibration: DEFAULT_CALIBRATION,
    responseSpeed: defaultResponse,
    effectiveResponseSpeed: defaultResponse,
  };
  let previewId = 0;
  let preview: LookChoice | undefined;
  let tuned: LookChoice | undefined;
  const stateListeners = new Set<(s: AppState) => void>();
  const dimming = new Map<string, number>();
  const power = new Map<string, boolean>();
  const savedBulbs = () => state.bardiIp ? [...state.bulbs, state.bardiIp] : state.bulbs;
  const readBulbBrightness = async (): Promise<BulbBrightness[]> =>
    state.bulbs.map((host) => power.get(host) === false ? { host, status: "off" } : { host, status: "on", value: dimming.get(host) ?? 60 });
  const readPower = (hosts: readonly string[]): BulbPower[] => hosts.map((host) => ({ host, state: power.get(host) ?? true }));
  const frameListeners = new Set<(f: FrameView) => void>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let tick = 0;
  const configured = new Set<string>();
  const aiStatus = (): AiKeyStatus => {
    const saved = AI_PROVIDERS.map(({ name }) => name).filter((name) => configured.has(name));
    return { saved, active: saved[0] ? { provider: saved[0], source: "saved" } : null };
  };

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const set = (patch: Partial<AppState>): AppState => {
    state = { ...state, ...patch };
    const { look, responseSpeed } = state;
    const response = { smoothing: responseSpeed / 100, sceneCut: DEFAULT_SYNC_OPTIONS.sceneCut };
    state.effectiveResponseSpeed = look?.set === "game"
      ? Math.round(applyPace(response, GAME_LOOKS[look.name].pace).smoothing * 100)
      : responseSpeed;
    for (const l of stateListeners) l(state);
    return state;
  };
  function titleLook(kind: TitleKind, title: string): LookChoice | undefined {
    const query = title.trim().toLowerCase();
    const series = TITLE_SUGGESTIONS.series.similar.find((name) => name.toLowerCase() === query);
    const wiki = { source: "Wikipedia (CC BY-SA 4.0)", url: "https://en.wikipedia.org/" };
    const tvmaze = { source: "TVmaze (CC BY-SA 4.0)", url: "https://www.tvmaze.com/" };
    if (kind === "film" && /setan|satan/i.test(query)) {
      return { set: "film", name: "horror", title: "Satan's Slaves", genres: "2017 Indonesian supernatural horror", ...wiki };
    }
    if (kind === "film" && ["the signal", "the signal (2014)"].includes(query)) {
      return { set: "film", name: "scifi", title: "The Signal (2014)", genres: "Science fiction", ...wiki };
    }
    if (kind === "series" && ["the signal", "the signal (2024)"].includes(query)) {
      return { set: "film", name: "thriller", title: "The Signal (2024)", genres: "Thriller", ...tvmaze };
    }
    if (kind === "series" && series) return { set: "film", name: "thriller", title: series, genres: "Thriller", ...tvmaze };
    if (kind === "game" && query.includes("dreadout")) {
      return { set: "game", name: "horror", title: "DreadOut", genres: "2014 survival horror", ...wiki };
    }
    if (kind === "game" && query.includes("valorant")) {
      return { set: "game", name: "shooter", title: "Valorant", genres: "2020 first-person tactical hero shooter", ...wiki };
    }
  }

  function suggestions(kind: TitleKind, title: string): string[] {
    const sample = TITLE_SUGGESTIONS[kind];
    return title.trim().toLowerCase() === sample.query ? sample.similar : [];
  }

  // One key shows as taken, so the dialog's warning can be looked at.
  const shortcuts: ShortcutsView = {
    file: "C:\\Users\\you\\AppData\\Roaming\\AmbientLight\\shortcuts.json",
    error: null,
    keys: SHORTCUT_ACTIONS.map((action) => ({
      action,
      accelerator: DEFAULT_SHORTCUTS[action],
      status: action === "toggleSync" ? "taken" : "on",
    })),
  };

  const palette = [
    ["#171210", "#b05a2a", "#ff7a2e"],
    ["#0e1a2b", "#2a5db0", "#3d7bff"],
    ["#1d2a1a", "#5a8a3a", "#8fd16a"],
  ] as const;

  return {
    getState: async () => state,
    discover: async () => {
      await wait(800);
      return { via: ["192.168.1.255"], bulbs: [{ ip: "192.168.1.50", mac: "a8bb50c0ffee", rssi: -58, on: true }] };
    },
    identify: async () => {
      await wait(1400);
      return { ok: true };
    },
    setBulbs: async (ips, areas = state.bulbAreas, layout = state) => set({
      bulbs: ips,
      bulbAreas: selectedBulbAreas(areas, ips),
      bulbHalfAreas: selectedBulbAreas(layout.bulbHalfAreas, ips, "halves"),
      screenLayout: layout.screenLayout ?? "corners",
    }),
    setBardi: async (setup) => {
      if (setup) return set({ bardiIp: setup.ip, bardiDeviceId: setup.deviceId });
      delete state.bardiIp;
      delete state.bardiDeviceId;
      return set({});
    },
    findBardiIp: async (deviceId) => deviceId.trim() ? state.bardiIp ?? "192.168.1.50" : null,
    getAiKeyStatus: async () => aiStatus(),
    setAiKey: async (provider, key) => {
      if (key === null) configured.delete(provider);
      else if (key.trim()) configured.add(provider);
      else throw new Error("Enter a valid API key.");
      return aiStatus();
    },
    searchFilmAndSeries: async (title) => {
      await wait(500);
      const result = await searchFilmAndSeries(async (kind) => {
        const { title: name, genres, url, source } = titleLook(kind, title) ?? {};
        const found: TitleInfo | undefined = name && genres && url && source ? { title: name, genres, url, source } : undefined;
        return found ? { found, similar: [] } : { similar: suggestions(kind, title) };
      });
      return { ...result, matches: result.matches.map(({ kind, info }) => ({ kind, title: info.title })) };
    },
    findTitle: async (kind, title) => {
      const id = ++previewId;
      await wait(500);
      const look = titleLook(kind, title);
      if (!look) return { ok: false, code: "not-found", message: `No ${kind} called "${title}" found.`, similar: suggestions(kind, title) };
      if (id === previewId) {
        preview = look;
        tuned = undefined;
      }
      return { ok: true, id, look };
    },
    tuneTitle: async (id) => {
      if (id !== previewId || !preview) throw new Error("Choose the title again.");
      const active = aiStatus().active;
      if (!active) throw new Error("Add a provider key in AI setup to tune this title.");
      tuned = { ...preview, tuning: { brightness: -1, warmth: 0, vividness: -1,
        reason: "Dimmer lighting with softer colors.", by: active.provider + " (mock)" } };
      return tuned;
    },
    applyTitle: async (id, useTuned) => {
      const look = useTuned ? tuned : preview;
      if (id !== previewId || !look) throw new Error("Choose the title again.");
      return set({ look, brightnessCap: capFor(state.brightness, look) });
    },
    setLook: async (look) => set({ look, brightnessCap: capFor(state.brightness, look) }),
    setBrightness: async (brightness) => set({ brightness, brightnessCap: capFor(brightness, state.look) }),
    setResponseSpeed: async (responseSpeed) => set({ responseSpeed }),
    readBulbBrightness,
    setBulbBrightness: async (value) => {
      if (state.sync !== "idle") throw new Error("Adjust bulb brightness when sync is idle.");
      state.bulbs.filter((host) => power.get(host) !== false).forEach((host) => dimming.set(host, value));
      return readBulbBrightness();
    },
    readBulbPower: async () => readPower(savedBulbs()),
    setBulbPower: async (target, on) => {
      if (state.sync !== "idle") throw new Error("Stop sync to control bulb power.");
      const hosts = target === null ? savedBulbs() : savedBulbs().filter((host) => host === target);
      hosts.forEach((host) => power.set(host, on));
      return readPower(hosts);
    },
    startSync: async () => {
      if (state.bulbs.length === 0 && !state.bardiIp) throw new Error("Add a bulb first: press Find bulbs.");
      set({ sync: "starting" });
      await wait(300);
      tick = 0;
      timer = setInterval(() => {
        tick++;
        const [screen, hue, bulb] = palette[Math.floor(tick / 30) % palette.length]!;
        const assignments = activeBulbAreas(state);
        const areas = new Set(state.bulbs.map((ip) => assignments?.[ip] ?? "full"));
        if (state.bardiIp) areas.add("full");
        const frame: FrameView = {
          ...(areas.size > 1 ? { area: assignments?.[state.bulbs[0]!] ?? "full" } : {}),
          screen,
          hue,
          bulb,
          bulbText: "dim 15 %",
          fps: 20,
          captureMs: 32,
          sentShare: 0.14,
          cut: tick % 30 === 0,
        };
        for (const l of frameListeners) l(frame);
      }, 100);
      return set({ sync: "running" });
    },
    stopSync: async () => {
      set({ sync: "stopping" });
      clearInterval(timer);
      await wait(200);
      return set({ sync: "idle" });
    },
    minimizeWindow: async () => undefined,
    getShortcuts: async () => shortcuts,
    reloadShortcuts: async () => shortcuts,
    openShortcutsFile: async () => {
      throw new Error("The browser preview can't open files.");
    },
    // The browser preview has no global keys, so no popup.
    onToast: () => () => undefined,
    onState: (listener) => {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    onFrame: (listener) => {
      frameListeners.add(listener);
      return () => frameListeners.delete(listener);
    },
  };
}
