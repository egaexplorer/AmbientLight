import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { it } from "node:test";
import { IdleBulbBrightness, type PilotState, type SetPilotParams, summarizeBulbBrightness } from "../src/index.js";
import { FakeSocket } from "./helpers.js";

const white = "192.168.1.20";
const rgb = "192.168.1.21";
const scene = "192.168.1.22";
const off = "192.168.1.23";
const unreachable = "192.168.1.24";

function setup(initial: Record<string, PilotState>, apply = (_host: string, _value: number) => true) {
  const states = new Map(Object.entries(initial));
  const writes: { host: string; params: SetPilotParams }[] = [];
  const events = new EventEmitter();
  const firstWrite = once(events, "write");
  const brightness = new IdleBulbBrightness(async () => {
    const socket = new FakeSocket();
    socket.responder = ({ address, message }) => {
      const { method, params } = JSON.parse(message) as { method: string; params: SetPilotParams };
      const pilot = states.get(address);
      if (!pilot) return;
      if (method === "setPilot") {
        writes.push({ host: address, params });
        events.emit("write");
        if (apply(address, params.dimming!)) states.set(address, { ...pilot, ...params });
      }
      return [{ address, text: JSON.stringify({ method, result: method === "getPilot" ? pilot : { success: true } }) }];
    };
    return socket;
  });
  return { brightness, states, writes, firstWrite };
}

it("reads mixed levels and changes only dimming on reachable bulbs that are on", async () => {
  const initial = {
    [white]: { state: true, temp: 3400, dimming: 60 },
    [rgb]: { state: true, r: 100, g: 0, b: 25, c: 30, w: 35, dimming: 31 },
    [scene]: { state: true, sceneId: 4, speed: 110, dimming: 40 },
    [off]: { state: false, sceneId: 4, speed: 110, dimming: 58 },
  };
  const { brightness, states, writes } = setup(initial);
  const bulbs = await brightness.read([white, rgb, scene, off, unreachable]);
  const reported = summarizeBulbBrightness(bulbs);
  assert.equal(reported.mixed, true);
  assert.match(reported.notice, /Turn on in the WiZ app: 192\.168\.1\.23/);
  assert.equal(bulbs.at(-1)?.status, "unavailable");
  assert.deepEqual(writes, []);

  const result = await brightness.change([white, rgb, scene, off], 75);
  assert.deepEqual(writes, [white, rgb, scene].map((host) => ({ host, params: { dimming: 75 } })));
  for (const host of [white, rgb, scene] as const) {
    assert.deepEqual(states.get(host), { ...initial[host], dimming: 75 });
  }
  assert.deepEqual(states.get(off), initial[off]);
  assert.equal(summarizeBulbBrightness(result).value, 75);
  assert.equal(summarizeBulbBrightness(result).mixed, false);
});

it("coalesces a drag, skips an unconfirmed bulb for that burst, and retries on a fresh change", async () => {
  const { brightness, writes, firstWrite } = setup({
    [white]: { state: true, temp: 3400, dimming: 60 },
    [rgb]: { state: true, r: 100, g: 0, b: 25, dimming: 31 },
  }, (host, value) => host !== white || value === 90);
  const hosts = [white, rgb];
  const first = brightness.change(hosts, 40);
  await firstWrite;
  assert.equal(brightness.change(hosts, 70), first);
  assert.equal(brightness.change(hosts, 85), first);
  await brightness.finish();
  assert.deepEqual(await first, [
    { host: white, status: "unconfirmed" },
    { host: rgb, status: "on", value: 85 },
  ]);
  assert.deepEqual(writes, [
    { host: white, params: { dimming: 40 } },
    { host: rgb, params: { dimming: 40 } },
    { host: rgb, params: { dimming: 85 } },
  ]);
  assert.deepEqual(await brightness.change(hosts, 90), hosts.map((host) => ({ host, status: "on", value: 90 })));
  await assert.rejects(brightness.change(hosts, 110), /whole number from 10 to 100/);
});

it("reports an acknowledged adjustment as unconfirmed when the readback is missing", async () => {
  const socket = new FakeSocket();
  let wrote = false;
  socket.responder = ({ address, message }) => {
    const { method } = JSON.parse(message);
    if (method === "getPilot" && wrote) return;
    if (method === "setPilot") wrote = true;
    const result = wrote ? { success: true } : { state: true, temp: 3400, dimming: 60 };
    return [{ address, text: JSON.stringify({ method, result }) }];
  };
  const brightness = new IdleBulbBrightness(async () => socket);
  assert.deepEqual(await brightness.change([white], 75), [{ host: white, status: "unconfirmed" }]);
  assert.equal(socket.sent.filter(({ message }) => JSON.parse(message).method === "setPilot").length, 1);
});
