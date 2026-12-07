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
