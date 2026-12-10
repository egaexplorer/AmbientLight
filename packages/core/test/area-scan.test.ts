import assert from "node:assert/strict";
import { it } from "node:test";
import { analyzeFrame, FrameColorTotals, frameChange } from "../src/color/average.js";
import type { PixelFrame } from "../src/color/types.js";
import { FrameAreaScanner } from "../src/sync/area-scan.js";

function packHalf(frame: PixelFrame, right: boolean): PixelFrame {
  const middle = Math.floor(frame.width / 2);
  const start = right ? middle : 0;
  const width = right ? frame.width - middle : middle;
  const data = new Uint8Array(width * frame.height * frame.channels);
  for (let y = 0; y < frame.height; y++) {
    const offset = (y * frame.width + start) * frame.channels;
    const rowBytes = width * frame.channels;
    data.set(frame.data.subarray(offset, offset + rowBytes), y * rowBytes);
  }
  return { ...frame, data, width };
}

for (const [sampleStep, colorMode] of [[1, "dominant"], [3, "dominant"], [4, "average"]] as const) {
  it(`matches packed area analysis and scene changes at sample step ${sampleStep} in ${colorMode} mode`, () => {
    const areas = (["left", "right", "full"] as const).map(area => ({ area, totals: new FrameColorTotals() }));
    const scanner = new FrameAreaScanner(areas);
    const options = { sampleStep, colorMode, colorWeighting: 0.6, sceneCut: 40, step: sampleStep, preferHue: 215 };
    const width = 7;
    const height = 5;
    const channels = 4;
    const original: PixelFrame = {
      width, height, channels, order: "bgr",
      data: Uint8Array.from({ length: width * height * channels }, (_, i) => (i * 19 + 60) % 256),
    };
    const altered: PixelFrame = {
      width, height, channels,
      data: Uint8Array.from(original.data, (value, i) => (value * 3 + i * 2) % 256),
    };
    const reused = new Uint8Array(original.data.length);
    const packed = [packHalf(original, false), packHalf(original, true), original];
    reused.set(original.data);
    scanner.scan({ ...original, data: reused }, options);
    areas.forEach(({ totals }, i) => assert.deepEqual(totals.colors(options.preferHue), analyzeFrame(packed[i]!, options)));
    reused.set(altered.data);
    scanner.scan({ ...altered, data: reused }, options);
    const current = [packHalf(altered, false), packHalf(altered, true), altered];
    areas.forEach(({ totals }, i) => {
      assert.deepEqual(totals.colors(options.preferHue), analyzeFrame(current[i]!, options));
      assert.equal(totals.meanChange, frameChange(packed[i]!, current[i]!, sampleStep));
    });
    scanner.scan({ ...altered, width: height, height: width }, options);
    assert.ok(areas.every(({ totals }) => totals.meanChange === 0));
  });
}

it("uses the full available column and still splits a single row", () => {
  const areas = (["left", "right"] as const).map(area => ({ area, totals: new FrameColorTotals() }));
  const scanner = new FrameAreaScanner(areas);
  const data = Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 255, 0]);
  const options = { sampleStep: 1, colorMode: "dominant", colorWeighting: 0.6, sceneCut: 40 } as const;
  const column: PixelFrame = { width: 1, height: 3, channels: 3, data };
  scanner.scan(column, options);
  assert.deepEqual(areas.map(({ totals }) => totals.colors()), [analyzeFrame(column, options), analyzeFrame(column, options)]);
  scanner.scan({ ...column, width: 3, height: 1 }, options);
  const rgb = areas.map(({ totals }) => {
    const { r, g, b } = totals.colors().average;
    return [Math.round(r), Math.round(g), Math.round(b)];
  });
  assert.deepEqual(rgb, [[255, 0, 0], [0, 255, 0]]);
});
