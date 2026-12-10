import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { test } from "node:test";
import type { DataPoints } from "../src/main/tuya-client";
import { TuyaLight, tuyaColor } from "../src/main/tuya-light";

const RED = { r: 255, g: 0, b: 0, dimming: 35 };
const GREEN = { r: 0, g: 255, b: 0, dimming: 35 };
const ORIGINAL = { "20": true, "21": "white", "22": 900, "23": 800, "24": "000003e803e8" };

test("encodes brightness once and maps white to the bulb's temperature range", () => {
  assert.deepEqual(tuyaColor(RED, 255), { mode: "colour", value: "0000003e8015e00000000" });
  assert.deepEqual(tuyaColor({ r: 255, g: 255, b: 255, temp: 6500, dimming: 35 }, 255), {
    mode: "white", value: "1000000000000015e03e8",
  });
});

test("manual power only writes DP 20 and reports the actual BARDI power after a lost reply", async () => {
  const state = { ...ORIGINAL };
  const writes: DataPoints[] = [];
  const light = new TuyaLight({
    host: "192.168.1.1",
    status: async () => state,
    set: async (points) => {
      writes.push(points);
      Object.assign(state, points);
      throw new Error("lost reply");
    },
    close: () => {},
  }, 255, (error) => assert.fail(String(error)));

  assert.equal(await light.power(), true);
  assert.equal(await light.power(false), false);
  assert.deepEqual(state, { ...ORIGINAL, "20": false });
  assert.equal(await light.power(true), true);
  assert.deepEqual(state, ORIGINAL);
  assert.deepEqual(writes, [{ "20": false }, { "20": true }]);
});

test("cancels a newer pending color and waits for the current write before restoring", async () => {
  const writes: DataPoints[] = [];
  let state: DataPoints = { ...ORIGINAL };
  const events = new EventEmitter();
  const started = once(events, "write");
  const finish = once(events, "finish");
  const light = new TuyaLight({
    host: "192.168.1.1",
    status: async () => state,
    set: async (points) => {
      writes.push(points);
      if (points[28]) {
        events.emit("write");
        await finish;
      } else {
        state = { ...state, ...points };
      }
    },
    close: () => {},
  }, 255, (error) => assert.fail(String(error)));

  const restore = await light.captureRestore();
  await light.setColor(RED);
  await started;
  await light.setColor(GREEN);
  const restoring = restore();
  assert.equal(state[21], "colour");
  events.emit("finish");
  await restoring;
  await light.close();
  assert.deepEqual(state, ORIGINAL);
  assert.deepEqual(writes, [
    { "21": "colour" }, { "28": "0000003e8015e00000000" },
    { "21": "white" }, { "22": 900 }, { "23": 800 },
  ]);
});

for (const scenario of [
  { name: "restores and verifies an initially off bulb", powerReadings: [false, false] },
  {
    name: "turns the bulb off even when restoring its mode fails on both attempts",
    rejectMode: true,
    error: /mode restore rejected/,
    powerReadings: [false, false, false],
  },
  {
    name: "retries and reports when the bulb does not confirm power off",
    ignoreOff: true,
    error: /did not confirm it turned off/,
    powerReadings: [false, true, true],
  },
]) {
  test(scenario.name, async () => {
    const original = { ...ORIGINAL, "20": false };
    const state = { ...original };
    const powerReadings: boolean[] = [];
    const events = new EventEmitter();
    const colorSent = once(events, "color");
    let offCommands = 0;
    let reconnects = 0;
    const light = new TuyaLight({
      host: "192.168.1.1",
      status: async () => {
        powerReadings.push(state[20]);
        return state;
      },
      set: async (points) => {
        if (points[21] === "white" && scenario.rejectMode) throw new Error("mode restore rejected");
        if (points[20] === false) {
          offCommands++;
          if (scenario.ignoreOff) return;
        }
        if (points[28]) {
          events.emit("color");
          return;
        }
        Object.assign(state, points);
      },
      close: () => { reconnects++; },
    }, 255, (error) => assert.fail(String(error)));

    try {
      const restore = await light.captureRestore();
      await light.setColor(RED);
      await colorSent;
      assert.equal(state[20], true);
      if (scenario.error) {
        await assert.rejects(restore, scenario.error);
      } else {
        await restore();
        assert.deepEqual(state, original);
      }
      assert.deepEqual(powerReadings, scenario.powerReadings);
      assert.equal(offCommands, scenario.powerReadings.length - 1);
      assert.equal(reconnects, scenario.powerReadings.length - 2);
    } finally {
      await light.close();
    }
  });
}
