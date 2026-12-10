import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { describe, it } from "node:test";
import { FAST_SMOOTHING, FILM_LOOKS, GAME_LOOKS, SCREEN_QUADRANTS, type ScreenCapturer, type SetPilotParams, type SyncSession, tuneLook } from "@ambientlight/core";
import { type AppConfig, applyConfigFile, lookForTitleInfo, TitleError, type TitleInfo, toConfigFile, UserError, validateConfigFile } from "@ambientlight/node";
import { FakeCapturer, FakeSocket, QUADRANT_COLORS, quadrantFrame, solidFrame } from "../../../packages/core/test/helpers.js";
import type { AppState, FrameView } from "../src/shared/api.js";
import { AppController, type Platform } from "../src/main/controller.js";
import { checkBulbList, checkResponseSpeed } from "../src/main/validate.js";

const BULB = "192.168.1.50";

/** A bulb at BULB that answers every request; getPilot reports warm white at 60 %. */
function bulbSocket(): FakeSocket {
  const socket = new FakeSocket();
  socket.responder = (d) => {
    const { method } = JSON.parse(d.message) as { method: string };
    const result = method === "getPilot" ? { mac: "a8bb50000001", rssi: -55, state: true, temp: 2700, dimming: 60 } : { success: true };
    return [{ address: BULB, text: JSON.stringify({ method, env: "pro", result }) }];
  };
  return socket;
}

function setup(config: Partial<AppConfig> = { bulbs: [BULB], smoothing: 1 }) {
  const sockets: FakeSocket[] = [];
  const capturers: Array<FakeCapturer & { closed: boolean }> = [];
  const saved: AppConfig[] = [];
  const states: AppState[] = [];
  const frames: FrameView[] = [];
  const platform: Platform = {
    loadConfig: () => applyConfigFile({ smoothing: 1, ...config }),
    saveConfig: (c) => {
      saved.push(c);
      return c;
    },
    createSocket: async () => {
      const socket = bulbSocket();
      sockets.push(socket);
      return socket;
    },
    createCapturer: () => {
      const capturer = Object.assign(new FakeCapturer(solidFrame(255, 0, 0)), { closed: false });
      (capturer as ScreenCapturer).close = async () => {
        capturer.closed = true;
      };
      capturers.push(capturer);
      return capturer;
    },
    broadcastAddresses: () => ["192.168.1.255"],
    lookupTitle: async () => { throw new TitleError("not-found", "No match"); },
    lookForTitle: async (kind, title, _info, tune) => {
      const source = { source: "Wikipedia (CC BY-SA 4.0)", url: "https://en.wikipedia.org/" };
      if (kind === "film" && title === "Pengabdi Setan") {
        const info = { title: "Satan's Slaves", genres: "2017 Indonesian supernatural horror", ...source };
        return { set: "film", name: "horror", look: FILM_LOOKS.horror, info };
      }
      if (kind === "film" && title === "Agak Laen") {
        const info = { title: "Agak Laen", genres: "2024 Indonesian horror comedy", ...source };
        const tuning = { brightness: -1, warmth: 1, vividness: 0, reason: "Scares first.", by: "Fake AI" } as const;
        return { set: "film", name: "comedy", look: tuneLook(FILM_LOOKS.comedy, tuning), info, ...(tune ? { tuning } : {}) };
      }
      if (kind === "film" && title === "Sintel") {
        const info = { title: "Sintel", genres: "2010 animated fantasy short", ...source };
        return { set: "film", name: "animation", look: FILM_LOOKS.animation, info, ...(tune ? { aiError: "Gemini HTTP 429: quota" } : {}) };
      }
      if (kind === "film" && title === "Dune Part Two") {
        const info = { title, genres: "2024 science fiction", ...source };
        return { set: "film", name: "scifi", look: FILM_LOOKS.scifi, info };
      }
      if (kind === "game" && title === "Valorant") {
        const info = { title: "Valorant", genres: "2020 first-person tactical hero shooter", ...source };
        return { set: "game", name: "shooter", look: GAME_LOOKS.shooter, info };
      }
      throw new TitleError("not-found", "No film", { similar: ["Dune Part Two"] });
    },
    now: () => performance.now(),
    discoverMs: 30,
  };
  const controller = new AppController(platform, { state: (s) => states.push(s), frame: (f) => frames.push(f) });
  return { controller, platform, sockets, capturers, saved, states, frames };
}

const until = async (check: () => boolean, ms = 2000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 5));
  }
};

const setPilots = (socket: FakeSocket) =>
  socket.sent.map((d) => JSON.parse(d.message) as { method: string; params: Record<string, unknown> }).filter((m) => m.method === "setPilot");

describe("AppController", () => {
  for (const mode of ["full", "corners", "halves"] as const) it(`reloads four WiZ bulbs in ${mode} sync and restores each on stop`, async () => {
    const initial = setup({ bulbs: [], fps: 1 });
    const addresses = [BULB, "192.168.1.51", "192.168.1.52", "192.168.1.53"];
    const bulbAreas = mode === "full" ? {} : Object.fromEntries(addresses.map((ip, index) => [ip, SCREEN_QUADRANTS[index]!]));
    const bulbHalfAreas = mode === "halves" ? { [addresses[0]!]: "left", [addresses[1]!]: "right", [addresses[2]!]: "left" } as const : {};
    const screenLayout = mode === "halves" ? "halves" : "corners";
    assert.deepEqual((await initial.controller.setBulbs(checkBulbList(addresses), bulbAreas, { screenLayout, bulbHalfAreas })).bulbs, addresses);
    const saved = JSON.stringify(toConfigFile(initial.saved.at(-1)!));
    const { controller, platform, frames } = setup(applyConfigFile(validateConfigFile(JSON.parse(saved), "four bulbs")));
    const loaded = controller.getState();
    assert.deepEqual(loaded.bulbs, addresses);
    assert.deepEqual(loaded.bulbAreas ?? {}, bulbAreas);
    assert.deepEqual(loaded.bulbHalfAreas ?? {}, bulbHalfAreas);
    assert.equal(loaded.screenLayout, screenLayout);
    const palette = [QUADRANT_COLORS[0], QUADRANT_COLORS[1], QUADRANT_COLORS[0], QUADRANT_COLORS[1]];
    const capturer = new FakeCapturer(mode === "full" ? solidFrame(255, 0, 0) :
      quadrantFrame(7, 5, mode === "halves" ? palette : QUADRANT_COLORS));
    platform.createCapturer = () => capturer;

    const originals = new Map(addresses.map((address, index) => [address, { state: true, temp: 2700 + index * 500, dimming: 60 + index }]));
    const socket = new FakeSocket();
    socket.responder = ({ address, message }) => {
      const { method } = JSON.parse(message);
      if (method !== "getPilot") return;
      return [{ address, text: JSON.stringify({ method, result: originals.get(address) }) }];
    };
    platform.createSocket = async () => socket;

    assert.equal((await controller.startSync()).sync, "running");
    try {
      await until(() => frames.length > 0);
    } finally {
      await controller.stopSync();
    }
    const colors: SetPilotParams[] = [];
    for (const address of addresses) {
      const commands = socket.sent.filter(packet => packet.address === address)
        .map(packet => JSON.parse(packet.message) as { method: string; params: SetPilotParams })
        .filter(message => message.method === "setPilot");
      assert.ok(commands.length >= 2);
      colors.push(commands[0]!.params);
      assert.deepEqual(commands.at(-1)?.params, originals.get(address));
    }
    assert.equal(frames[0]?.area, mode === "halves" ? "left" : mode === "corners" ? "top-left" : undefined);
    const rgb = colors.map(({ r, g, b }) => [r, g, b]);
    if (mode === "halves") {
      assert.deepEqual(rgb.slice(0, 3), palette.slice(0, 3));
      assert.ok(colors[3]!.g! > colors[3]!.r!);
      assert.notDeepEqual(colors[3], colors[1]);
      const switched = await controller.setBulbs(addresses, loaded.bulbAreas, { screenLayout: "corners", bulbHalfAreas });
      assert.equal(switched.screenLayout, "corners");
      assert.deepEqual(switched.bulbAreas, bulbAreas);
      assert.deepEqual(switched.bulbHalfAreas, bulbHalfAreas);
    } else {
      assert.deepEqual(rgb, mode === "corners" ? QUADRANT_COLORS : addresses.map(() => QUADRANT_COLORS[0]));
    }
    assert.equal(capturer.calls, 1);
    const removed = await controller.setBulbs(addresses.slice(1));
    assert.equal(removed.bulbAreas?.[addresses[0]!], undefined);
    assert.equal(removed.bulbHalfAreas?.[addresses[0]!], undefined);
    if (mode === "halves") assert.equal(removed.bulbHalfAreas?.[addresses[1]!], "right");
  });

  it("syncs, streams frame views, and restores the bulb on stop", async () => {
    const { controller, sockets, capturers, states, frames } = setup();
    const started = await controller.startSync();
    assert.equal(started.sync, "running");
    await until(() => frames.length > 0);
    assert.equal(frames[0]!.screen, "#ff0000");
    assert.equal(frames[0]!.bulbText, "dim 100 %");

    const stopped = await controller.stopSync();
    assert.equal(stopped.sync, "idle");
    assert.deepEqual(setPilots(sockets[0]!).at(-1)!.params, { state: true, dimming: 60, temp: 2700 });
    assert.equal(capturers[0]!.closed, true);
    assert.deepEqual(
      states.map((s) => s.sync).filter((s, i, all) => s !== all[i - 1]),
      ["starting", "running", "stopping", "idle"],
    );
  });

  it("asks for a bulb before syncing", async () => {
    const { controller } = setup({ bulbs: [] });
    await assert.rejects(controller.startSync(), UserError);
    assert.equal(controller.getState().sync, "idle");
  });

  it("powers only saved targets and keeps WiZ results when the BARDI cannot be reached", async () => {
    const other = "192.168.1.51";
    const bardiIp = "192.168.1.52";
    const { controller, platform } = setup({ bulbs: [BULB, other] });
    platform.bardi = {
      ip: bardiIp,
      deviceId: "fd358ac9",
      load: async () => { throw new Error("BARDI unavailable"); },
      save: async () => {},
    };
    const power = new Map([[BULB, true], [other, false]]);
    const touched: string[] = [];
    platform.createSocket = async () => {
      const socket = new FakeSocket();
      socket.responder = ({ address, message }) => {
        const { method, params } = JSON.parse(message);
        if (method === "setPilot") {
          power.set(address, params.state);
          touched.push(address);
        }
        return [{ address, text: JSON.stringify({ method, result: method === "getPilot" ? { state: power.get(address) } : { success: true } }) }];
      };
      return socket;
    };

    assert.deepEqual(await controller.readBulbPower(), [
      { host: BULB, state: true }, { host: other, state: false }, { host: bardiIp, state: null },
    ]);
    await assert.rejects(controller.setBulbPower("192.168.1.53", false), /saved bulb/);
    assert.deepEqual(await controller.setBulbPower(BULB, false), [{ host: BULB, state: false }]);
    assert.deepEqual(touched, [BULB]);
    assert.deepEqual(await controller.setBulbPower(null, true), [
      { host: BULB, state: true }, { host: other, state: true }, { host: bardiIp, state: null },
    ]);
    assert.deepEqual(touched, [BULB, BULB, other]);
  });

  it("waits for manual power before the snapshot and rejects writes until Stop restores it", async () => {
    const { controller, platform, frames } = setup();
    let power = true;
    const powerEvents = new EventEmitter();
    const firstPowerWrite = once(powerEvents, "started");
    const allowWrite = once(powerEvents, "allow");
    const snapshots: boolean[] = [];
    platform.createSocket = async () => {
      const socket = new FakeSocket();
      const send = socket.send.bind(socket);
      socket.send = async (message, port, address) => {
        const { method, params } = JSON.parse(message);
        if (method === "setPilot" && params.state === false) {
          powerEvents.emit("started");
          await allowWrite;
        }
        await send(message, port, address);
      };
      socket.responder = ({ address, message }) => {
        const { method, params } = JSON.parse(message);
        if (method === "setPilot") power = params.state ?? true;
        else snapshots.push(power);
        const result = method === "getPilot" ? { state: power, temp: 2700, dimming: 60 } : { success: true };
        return [{ address, text: JSON.stringify({ method, result }) }];
      };
      return socket;
    };

    const change = controller.setBulbPower(null, false);
    await firstPowerWrite;
    const start = controller.startSync();
    try {
      assert.equal(controller.getState().sync, "starting");
      await assert.rejects(controller.setBulbPower(null, true), /Stop sync/);
      assert.deepEqual(snapshots, []);
    } finally {
      powerEvents.emit("allow");
    }
    assert.deepEqual(await change, [{ host: BULB, state: false }]);
    await start;
    try {
      await until(() => frames.length > 0);
      assert.equal(power, true);
      assert.deepEqual(snapshots, [false, false]);
      await assert.rejects(controller.setBulbPower(null, true), /Stop sync/);
    } finally {
      await controller.stopSync();
    }
    assert.equal(power, false);
    assert.deepEqual(await controller.readBulbPower(), [{ host: BULB, state: false }]);
  });

  it("stages a title during sync and applies it only on confirmation", async () => {
    const { controller, frames } = setup();
    await controller.startSync();
    const result = await controller.findTitle("film", "Pengabdi Setan");
    assert.ok(result.ok);
    assert.equal(result.look.name, "horror");
    assert.equal(controller.getState().look, null);
    await controller.applyTitle(result.id, false);
    assert.equal(controller.getState().look?.title, "Satan's Slaves");
    const seen = frames.length;
    await until(() => frames.length > seen && frames.at(-1)!.bulbText.includes("dim 45 %"));
    await controller.stopSync();
  });

  it("leaves the live look alone until the user selects an exact film or series match", async () => {
    const { controller, platform, frames } = setup();
    const matches = {
      film: { title: "Signal", genres: "2014 science fiction", source: "Wikipedia", url: "https://en.wikipedia.org/wiki/Signal" },
      series: { title: "Signal (2024)", genres: "Horror", source: "TVmaze", url: "https://www.tvmaze.com/shows/1/signal" },
    } satisfies Record<string, TitleInfo>;
    const queries: string[] = [];
    platform.lookupTitle = async (kind) => { queries.push(kind); return matches[kind]; };
    platform.lookForTitle = async (kind, title, info) => {
      assert.equal(title, "Signal");
      assert.equal(kind, "series");
      assert.equal(info, matches.series);
      return lookForTitleInfo(kind, info);
    };
    await controller.setLook({ set: "film", name: "comedy" });
    await controller.startSync();
    try {
      const result = await controller.searchFilmAndSeries("Signal");
      assert.deepEqual(queries, ["film", "series"]);
      assert.deepEqual(result.matches, [
        { kind: "film", title: "Signal (2014)" },
        { kind: "series", title: "Signal (2024)" },
      ]);
      assert.equal(controller.getState().look?.name, "comedy");
      const selected = await controller.findTitle("series", "Signal");
      assert.ok(selected.ok);
      assert.equal(selected.look.source, "TVmaze");
      assert.equal(controller.getState().look?.name, "comedy");
      await controller.applyTitle(selected.id, false);
      assert.equal(controller.getState().look?.name, "horror");
      await until(() => frames.at(-1)?.bulbText.includes("dim 45 %") === true);
    } finally {
      await controller.stopSync();
    }
  });

  it("retains the applied look on failure and serializes a retry with live brightness", async (t) => {
    const { controller } = setup();
    const preview = await controller.findTitle("film", "Pengabdi Setan");
    assert.ok(preview.ok);
    await controller.setLook({ set: "film", name: "scifi" }); // A shortcut while previewing Horror.
    await controller.startSync();
    try {
      const session = (controller as unknown as { session: SyncSession }).session;
      const fail = t.mock.method(session, "update", async () => { throw new Error("Update failed"); });
      await assert.rejects(controller.applyTitle(preview.id, false), /Update failed/);
      assert.equal(controller.getState().look?.name, "scifi");
      fail.mock.restore();
      await Promise.all([controller.applyTitle(preview.id, false), controller.setBrightness(150)]);
      assert.equal(controller.getState().look?.name, "horror");
      assert.equal(session.syncOptions.calibration?.maxDimming, 67.5);
      assert.equal(controller.getState().brightnessCap, 68);
    } finally {
      await controller.stopSync();
    }
  });

  it("rejects a late title result after a newer preview is staged", async () => {
    const { controller, platform } = setup();
    const lookup = platform.lookForTitle;
    const delayed = new EventEmitter();
    const release = once(delayed, "ready");
    platform.lookForTitle = async (...args) => {
      if (args[1] === "Pengabdi Setan") await release;
      return lookup(...args);
    };
    const old = controller.findTitle("film", "Pengabdi Setan");
    const current = await controller.findTitle("game", "Valorant");
    delayed.emit("ready");
    const late = await old;
    assert.ok(late.ok && current.ok);
    await assert.rejects(controller.applyTitle(late.id, false));
    assert.equal(controller.getState().look, null);
    await controller.applyTitle(current.id, false);
    assert.equal(controller.getState().look?.title, current.look.title);
  });

  it("saves brightness and applies a 150% setting while syncing", async () => {
    const { controller, frames, saved } = setup();
    assert.equal(controller.getState().brightness, 100);
    await controller.setLook({ set: "film", name: "horror" });
    assert.equal(controller.getState().brightnessCap, 45);
    await controller.startSync();
    const state = await controller.setBrightness(150);
    assert.equal(saved.at(-1)?.brightness, 150);
    assert.equal(state.brightness, 150);
    assert.equal(state.brightnessCap, 68);
    const seen = frames.length;
    await until(() => frames.length > seen && frames.at(-1)!.bulbText.includes("dim 68 %"));
    await controller.stopSync();
  });

  it("finishes idle dimming before Start and restores it on Stop without saving the sync setting", { timeout: 3000 }, async () => {
    const { controller, platform, frames, saved } = setup();
    let pilot: SetPilotParams = { state: true, temp: 2700, dimming: 60 };
    const restore = new EventEmitter();
    platform.createSocket = async () => {
      const socket = new FakeSocket();
      socket.responder = ({ address, message }) => {
        const { method, params } = JSON.parse(message) as { method: string; params: SetPilotParams };
        if (method === "setPilot") {
          pilot = Object.keys(params).length === 1 ? { ...pilot, ...params } : { state: true, ...params };
        }
        return [{ address, text: JSON.stringify({ method, result: method === "getPilot" ? pilot : { success: true } }) }];
      };
      const send = socket.send.bind(socket);
      socket.send = async (message, port, address) => {
        const { method, params } = JSON.parse(message) as { method: string; params: SetPilotParams };
        if (method === "setPilot" && params.state === true && params.dimming === 82) {
          const finish = once(restore, "finish");
          restore.emit("started");
          await finish;
        }
        await send(message, port, address);
      };
      return socket;
    };

    assert.deepEqual(await controller.readBulbBrightness(), [{ host: BULB, status: "on", value: 60 }]);
    const adjustment = controller.setBulbBrightness(82);
    const start = controller.startSync();
    assert.throws(() => controller.setBulbBrightness(35), /when sync is idle/);
    assert.deepEqual(await adjustment, [{ host: BULB, status: "on", value: 82 }]);
    await start;
    await until(() => frames.length > 0);
    const restoreStarted = once(restore, "started");
    const stop = controller.stopSync();
    await restoreStarted;
    try {
      assert.throws(() => controller.setBulbBrightness(35), /when sync is idle/);
    } finally {
      restore.emit("finish");
      await stop;
    }
    assert.deepEqual(pilot, { state: true, temp: 2700, dimming: 82 });
    assert.equal(controller.getState().brightness, 100);
    assert.deepEqual(saved, []);
    await controller.shutdown();
  });

  it("saves and applies response speed while preserving game pace and bulb restoration", async () => {
    const { controller, saved, sockets } = setup({ bulbs: [BULB], fps: 20, smoothing: 0.7, sceneCut: 40 });
    assert.equal(controller.getState().responseSpeed, 70);
    const idle = await controller.setResponseSpeed(65);
    assert.equal(idle.responseSpeed, 65);
    assert.equal(idle.effectiveResponseSpeed, 65);
    assert.equal(toConfigFile(saved.at(-1)!).smoothing, 0.65);

    await controller.startSync();
    // The session is private; its options are what the engine runs with.
    const running = () => (controller as unknown as { session: SyncSession }).session.syncOptions;
    try {
      assert.equal(running().smoothing, 0.65);
      assert.equal((await controller.setResponseSpeed(55)).effectiveResponseSpeed, 55);
      assert.equal(running().smoothing, 0.55);
      assert.equal(running().fps, 20);

      const result = await controller.findTitle("game", "Valorant");
      assert.ok(result.ok);
      await controller.applyTitle(result.id, false);
      assert.deepEqual([result.look.set, result.look.name], ["game", "shooter"]);
      assert.equal(running().smoothing, FAST_SMOOTHING);
      assert.equal(running().sceneCut, 25);
      assert.equal(controller.getState().effectiveResponseSpeed, 95);

      const cozy = await controller.setLook({ set: "game", name: "cozy" });
      assert.equal(cozy.responseSpeed, 55);
      assert.equal(cozy.effectiveResponseSpeed, 40);
      assert.equal(running().smoothing, 0.4);
      const capped = await controller.setResponseSpeed(75);
      assert.equal(capped.responseSpeed, 75);
      assert.equal(capped.effectiveResponseSpeed, 40);
      assert.equal(running().smoothing, 0.4);

      assert.equal((await controller.setLook(null)).effectiveResponseSpeed, 75);
      assert.equal(running().smoothing, 0.75);
    } finally {
      await controller.stopSync();
    }
    assert.deepEqual(setPilots(sockets[0]!).at(-1)?.params, { state: true, dimming: 60, temp: 2700 });
    const reloaded = setup(applyConfigFile(toConfigFile(saved.at(-1)!))).controller.getState();
    assert.equal(reloaded.responseSpeed, 75);
  });

  it("accepts only whole response speed percentages in the slider range", () => {
    assert.equal(checkResponseSpeed(1), 1);
    assert.equal(checkResponseSpeed(100), 100);
    for (const value of [0, 101, 70.5, "70", NaN]) {
      assert.throws(() => checkResponseSpeed(value), UserError);
    }
  });

  it("uses the AI's tuning of a title until a look is picked by hand", async () => {
    const { controller } = setup();
    const result = await controller.findTitle("film", "Agak Laen");
    assert.ok(result.ok);
    assert.equal(result.look.tuning, undefined);
    await assert.rejects(controller.applyTitle(result.id, true));
    assert.equal((await controller.tuneTitle(result.id)).tuning?.reason, "Scares first.");
    assert.equal(controller.getState().look, null);
    await controller.applyTitle(result.id, true);
    // Comedy reaches 100 %, so "dimmer" lowers the cap to 86 %.
    assert.equal(controller.getState().brightnessCap, 86);
    await controller.setLook({ set: "film", name: "comedy" });
    assert.equal(controller.getState().brightnessCap, 100);

    const failed = await controller.findTitle("film", "Sintel");
    assert.ok(failed.ok);
    await assert.rejects(controller.applyTitle(result.id, false));
    await assert.rejects(controller.tuneTitle(failed.id), /quota/);
    await controller.applyTitle(failed.id, false);
    assert.equal(failed.look.tuning, undefined);
  });

  it("keeps the current look on a miss and applies a matched suggestion during sync", async () => {
    const { controller, frames } = setup();
    const current = { set: "film", name: "horror" } as const;
    await controller.setLook(current);
    await controller.startSync();
    try {
      const result = await controller.findTitle("film", "Dune");
      assert.deepEqual(result, { ok: false, code: "not-found", message: "No film", similar: ["Dune Part Two"] });
      assert.deepEqual(controller.getState().look, current);
      await until(() => frames.at(-1)?.bulbText.includes("dim 45 %") === true);

      assert.ok(!result.ok);
      const matched = await controller.findTitle("film", result.similar[0]!);
      assert.ok(matched.ok);
      await controller.applyTitle(matched.id, false);
      assert.equal(controller.getState().look?.title, "Dune Part Two");
      await until(() => frames.at(-1)?.bulbText.includes("dim 85 %") === true);
    } finally {
      await controller.stopSync();
    }
  });

  it("finds bulbs and saves the chosen ones", async () => {
    const { controller, saved } = setup({ bulbs: [] });
    const found = await controller.discover();
    assert.deepEqual(found, { via: ["192.168.1.255"], bulbs: [{ ip: BULB, mac: "a8bb50000001", rssi: -55, on: true }] });
    const state = await controller.setBulbs([BULB]);
    assert.deepEqual(state.bulbs, [BULB]);
    assert.deepEqual(saved.at(-1)!.bulbs, [BULB]);
  });

  it("blinks a bulb, but not one that is being synced", async () => {
    const { controller, sockets } = setup();
    assert.deepEqual(await controller.identify(BULB), { ok: true });
    assert.ok(setPilots(sockets[0]!).some((m) => m.params.state === false));

    await controller.startSync();
    assert.equal((await controller.identify(BULB)).ok, false);
    await controller.shutdown();
    assert.equal(sockets[0]!.closed, true);
  });
});
