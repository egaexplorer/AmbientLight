import { type ColorMode, type FrameColorTotals, FrameSampler } from "../color/average.js";
import type { PixelFrame } from "../color/types.js";
import { type AreaBounds, areaBounds, type ScreenArea } from "./areas.js";

interface Area {
  area: ScreenArea;
  totals: FrameColorTotals;
}

interface Span {
  left: number;
  right: number;
  targets: FrameColorTotals[];
}

interface Band {
  top: number;
  bottom: number;
  spans: Span[];
}

type Region = AreaBounds & { totals: FrameColorTotals };

/** The horizontal spans in each band cover disjoint pixels. Several regions can use a span. */
function bandsFor(regions: readonly Region[]): Band[] {
  const columns = [...new Set(regions.flatMap(({ left, right }) => [left, right]))].sort((a, b) => a - b);
  const rows = [...new Set(regions.flatMap(({ top, bottom }) => [top, bottom]))].sort((a, b) => a - b);
  return rows.slice(0, -1).map((top, row) => {
    const bottom = rows[row + 1]!;
    const spans: Span[] = [];
    for (let column = 0; column < columns.length - 1; column++) {
      const left = columns[column]!;
      const right = columns[column + 1]!;
      const targets = regions
        .filter((region) => region.left <= left && region.right >= right && region.top <= top && region.bottom >= bottom)
        .map(({ totals }) => totals);
      if (targets.length) spans.push({ left, right, targets });
    }
    return { top, bottom, spans };
  });
}

/** Shares color work and one previous frame across all areas of a capture. */
export class FrameAreaScanner {
  private previous: (PixelFrame & { data: Uint8Array }) | undefined;
  private width = -1;
  private height = -1;
  private regions: Region[] = [];
  private bands: Band[] = [];

  constructor(private readonly areas: readonly Area[]) {}

  scan(frame: PixelFrame, options: { colorMode: ColorMode; colorWeighting: number; sampleStep: number; sceneCut: number }): void {
    const { width, height, channels } = frame;
    const sampler = new FrameSampler(frame, options, options.sceneCut > 0 ? this.previous : undefined);
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.regions = this.areas.map(({ area, totals }) => ({ ...areaBounds(width, height, area), totals }));
      this.bands = bandsFor(this.regions);
    }
    for (const { totals } of this.areas) totals.reset();

    const step = Math.min(Math.max(1, Math.floor(options.sampleStep)) || Infinity, width * height + 1);
    if (step === 1) {
      for (const { top, bottom, spans } of this.bands) {
        const span = spans[0];
        if (spans.length === 1 && span?.left === 0 && span.right === width) {
          sampler.scan(top * width, bottom * width, 1, span.targets);
          continue;
        }
        for (let y = top; y < bottom; y++) {
          const offset = y * width;
          for (const { left, right, targets } of spans) sampler.scan(offset + left, offset + right, 1, targets);
        }
      }
    } else {
      // Each region keeps the same sampling phase as when its pixels were packed into a separate frame.
      for (const { left, top, right, bottom, totals } of this.regions) {
        const targets = [totals];
        const regionWidth = right - left;
        for (let y = top; y < bottom; y++) {
          const offset = y * width;
          const first = (step - ((y - top) * regionWidth) % step) % step;
          if (first < regionWidth) sampler.scan(offset + left + first, offset + right, step, targets);
        }
      }
    }

    if (options.sceneCut > 0) {
      const bytes = width * height * channels;
      const data = this.previous?.data.length === bytes ? this.previous.data : new Uint8Array(bytes);
      // Some capturers reuse their buffer. Copy once after every region has compared the previous pixels.
      data.set(frame.data.length === bytes ? frame.data : frame.data.subarray(0, bytes));
      this.previous = { ...frame, data };
    } else {
      this.previous = undefined;
    }
  }

  reset(): void {
    this.previous = undefined;
  }
}
