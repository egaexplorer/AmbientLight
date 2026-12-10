import { clamp01, linearToSrgb, rgbToHsv, srgbToLinear } from "./convert.js";
import type { PixelFrame, Rgb } from "./types.js";

/** Lookup table: sRGB byte → linear light, so averaging stays cheap. */
const SRGB_TO_LINEAR = Float64Array.from({ length: 256 }, (_, i) => srgbToLinear(i));

/** At `colorWeighting` 1, the most vivid pixel counts this many times as much as a gray one. */
const MAX_VIVID_WEIGHT = 10;

/** Hue histogram size for `colorMode: "dominant"`: 36 bins of 10°. */
const HUE_BINS = 36;
const BIN_FIELDS = 5;
const BIN_WEIGHT = 3;
const BIN_VOTES = 4;
/**
 * A hue family is the peak bin ± this many bins (50° in all). Close hues such as red and orange still blend;
 * distant ones such as red and green never do.
 */
const HUE_WINDOW = 2;
/**
 * Pixels with less chroma than this (max − min channel, 0–1, which equals saturation × brightness) count as
 * neutral: gray, white, black, or too dark to have a reliable hue.
 */
const MIN_CHROMA = 0.12;
/**
 * The previous frame's hue family keeps winning unless another one is this much stronger, so a scene with two
 * similar-sized colors doesn't make the light jump between them.
 */
export const HUE_STICKINESS = 1.3;

/**
 * How the hue is picked:
 * - `"dominant"`: colorful pixels are grouped by hue and only the strongest hue family (plus the neutral
 *   pixels) is averaged. A red and green scene gives red or green, never the olive in between.
 * - `"average"`: all pixels are averaged, so different hues mix.
 */
export type ColorMode = "dominant" | "average";

export interface AverageOptions {
  /** Sample every Nth pixel (1 = every pixel). Useful when the frame was not downscaled. */
  step?: number;
}

export interface AnalyzeOptions extends AverageOptions {
  /**
   * 0–1. How much more bright, saturated pixels count toward `color`. 0 = plain average. Gray and dull
   * pixels always count once, so a small colorful icon on a white page still leaves the color near white,
   * while a video covering part of the screen sets the hue.
   */
  colorWeighting?: number;
  /** Defaults to `"dominant"`. */
  colorMode?: ColorMode;
  /** Hue (degrees) chosen for the previous frame. Its hue family wins near-ties (see `HUE_STICKINESS`). */
  preferHue?: number | undefined;
}

export interface FrameColors {
  /** Plain average in linear light: how much light the screen emits. Use it for brightness. */
  average: Rgb;
  /**
   * Color to take the hue from: the vivid-weighted average of the dominant hue family and the neutral pixels
   * (`"dominant"`), or of every pixel (`"average"`). Equals `average` with `"average"` and `colorWeighting` 0.
   */
  color: Rgb;
  /** Hue (degrees) of the dominant hue family; undefined when nothing on screen is colorful or in `"average"` mode. */
  hue?: number;
}

/**
 * Average color of a frame, computed in linear light (physically correct mixing)
 * and returned as sRGB 0–255 floats.
 *
 * A half-black / half-white frame therefore averages to ≈188, not 128 —
 * matching how much light the screen actually emits.
 */
export function averageColor(frame: PixelFrame, options: AverageOptions = {}): Rgb {
  return analyzeFrame(frame, { ...options, colorWeighting: 0, colorMode: "average" }).average;
}

/** Hue bin of a pixel whose channels are not all equal (`max > min`). */
function hueBin(r: number, g: number, b: number, max: number, min: number): number {
  const delta = max - min;
  let sextant: number;
  if (max === r) sextant = (g - b) / delta;
  else if (max === g) sextant = (b - r) / delta + 2;
  else sextant = (r - g) / delta + 4;
  if (sextant < 0) sextant += 6;
  return Math.floor((sextant * HUE_BINS) / 6) % HUE_BINS;
}

function binDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % HUE_BINS;
  return Math.min(d, HUE_BINS - d);
}

/**
 * Plain and color-weighted averages of a frame in one pass.
 *
 * A pixel's weight for `color` grows with its vividness, (saturation × brightness)² with both 0–1:
 * `1 + colorWeighting × 9 × vividness`. Bright, saturated pixels count up to 10 times as much as gray ones;
 * dark pixels barely more.
 *
 * In `"dominant"` mode, each colorful pixel also votes for its 10° hue bin with its vividness (so area and
 * vividness both count). The 50° window with the most votes is the dominant hue family; pixels of other hues
 * are left out of `color`. Neutral pixels stay in, so a small colorful area on a white page still reads as
 * nearly white.
 */
export function analyzeFrame(frame: PixelFrame, options: AnalyzeOptions = {}): FrameColors {
  const totals = new FrameColorTotals();
  new FrameSampler(frame, options).scan(0, frame.width * frame.height, Math.max(1, Math.floor(options.step ?? 1)), [totals]);
  return totals.colors(options.preferHue);
}

/** Reusable analysis for one region. Each bin stores weighted RGB, weight, and votes. */
export class FrameColorTotals {
  private readonly bins = new Float64Array(HUE_BINS * BIN_FIELDS);
  private red = 0;
  private green = 0;
  private blue = 0;
  private count = 0;
  private change = 0;
  private weightedRed = 0;
  private weightedGreen = 0;
  private weightedBlue = 0;
  private weight = 0;
  private hasHue = false;

  reset(): void {
    this.red = this.green = this.blue = this.count = this.change = 0;
    this.weightedRed = this.weightedGreen = this.weightedBlue = this.weight = 0;
    if (this.hasHue) this.bins.fill(0);
    this.hasHue = false;
  }

  add(r: number, g: number, b: number, weight: number, vividness: number, bin: number, change: number): void {
    this.red += r;
    this.green += g;
    this.blue += b;
    this.count++;
    this.change += change;
    if (bin < 0) {
      this.weightedRed += r * weight;
      this.weightedGreen += g * weight;
      this.weightedBlue += b * weight;
      this.weight += weight;
    } else {
      const start = bin * BIN_FIELDS;
      const bins = this.bins;
      bins[start] = bins[start]! + r * weight;
      bins[start + 1] = bins[start + 1]! + g * weight;
      bins[start + 2] = bins[start + 2]! + b * weight;
      bins[start + BIN_WEIGHT] = bins[start + BIN_WEIGHT]! + weight;
      bins[start + BIN_VOTES] = bins[start + BIN_VOTES]! + vividness;
      this.hasHue = true;
    }
  }

  get meanChange(): number {
    return this.count ? this.change / (3 * this.count) : 0;
  }

  colors(preferHue?: number): FrameColors {
    if (!this.count) return { average: { r: 0, g: 0, b: 0 }, color: { r: 0, g: 0, b: 0 } };
    const average = {
      r: linearToSrgb(this.red / this.count),
      g: linearToSrgb(this.green / this.count),
      b: linearToSrgb(this.blue / this.count),
    };
    if (!this.hasHue) {
      return { average, color: {
        r: linearToSrgb(this.weightedRed / this.weight),
        g: linearToSrgb(this.weightedGreen / this.weight),
        b: linearToSrgb(this.weightedBlue / this.weight),
      } };
    }

    const peak = dominantBin(this.bins, preferHue);
    let cr = 0;
    let cg = 0;
    let cb = 0;
    let cw = 0;
    for (let k = -HUE_WINDOW; k <= HUE_WINDOW; k++) {
      const start = ((peak + k + HUE_BINS) % HUE_BINS) * BIN_FIELDS;
      cr += this.bins[start]!;
      cg += this.bins[start + 1]!;
      cb += this.bins[start + 2]!;
      cw += this.bins[start + BIN_WEIGHT]!;
    }
    const hue = rgbToHsv({ r: linearToSrgb(cr / cw), g: linearToSrgb(cg / cw), b: linearToSrgb(cb / cw) }).h;
    const sum = cw + this.weight;
    return { average, hue, color: {
      r: linearToSrgb((cr + this.weightedRed) / sum),
      g: linearToSrgb((cg + this.weightedGreen) / sum),
      b: linearToSrgb((cb + this.weightedBlue) / sum),
    } };
  }
}

/** Scan a contiguous span once, feeding each pixel to all regions covering it. */
export class FrameSampler {
  private readonly vividGain: number;
  private readonly minChroma: number;
  private readonly previous: PixelFrame | undefined;

  constructor(private readonly frame: PixelFrame, options: AnalyzeOptions, previous?: PixelFrame) {
    const { width, height, channels, data } = frame;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0) {
      throw new RangeError(`Invalid frame size ${width}x${height}`);
    }
    const total = width * height * channels;
    if (data.length < total) {
      throw new RangeError(`Frame buffer too small: expected ${total} bytes for ${width}x${height}x${channels}, got ${data.length}`);
    }
    this.vividGain = clamp01(options.colorWeighting ?? 0) * (MAX_VIVID_WEIGHT - 1);
    this.minChroma = options.colorMode === "average" ? Infinity : MIN_CHROMA * 255;
    if (previous?.width === width && previous.height === height && previous.channels === channels) {
      this.previous = previous;
    }
  }

  scan(startPixel: number, endPixel: number, step: number, targets: readonly FrameColorTotals[]): void {
    const { data, channels, order } = this.frame;
    const previous = this.previous?.data;
    const ri = order === "bgr" ? 2 : 0;
    const bi = 2 - ri;
    const pr = this.previous?.order === "bgr" ? 2 : 0;
    const pb = 2 - pr;
    const vividGain = this.vividGain;
    const minChroma = this.minChroma;
    const end = endPixel * channels;
    const stride = channels * step;
    const first = targets[0]!;
    const second = targets[1];
    for (let i = startPixel * channels; i < end; i += stride) {
      const sr = data[i + ri]!;
      const sg = data[i + 1]!;
      const sb = data[i + bi]!;
      const max = Math.max(sr, sg, sb);
      const min = Math.min(sr, sg, sb);
      const chroma = max - min;
      const vividness = chroma / 255;
      const bin = chroma >= minChroma ? hueBin(sr, sg, sb, max, min) : -1;
      const weight = 1 + vividGain * vividness * vividness;
      const r = SRGB_TO_LINEAR[sr]!;
      const g = SRGB_TO_LINEAR[sg]!;
      const b = SRGB_TO_LINEAR[sb]!;
      const change = previous ? Math.abs(sr - previous[i + pr]!) +
        Math.abs(sg - previous[i + 1]!) + Math.abs(sb - previous[i + pb]!) : 0;
      first.add(r, g, b, weight, vividness, bin, change);
      second?.add(r, g, b, weight, vividness, bin, change);
      for (let k = 2; k < targets.length; k++) targets[k]!.add(r, g, b, weight, vividness, bin, change);
    }
  }
}

/**
 * How much the picture changed between two frames: the mean absolute difference of the color channels, 0–255,
 * over every `step`-th pixel. A hard cut in a video gives a large value, motion within a scene a small one.
 * Frames of different sizes or channel counts (e.g. from another capturer) can't be compared and give 0.
 */
export function frameChange(a: PixelFrame, b: PixelFrame, step = 1): number {
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) return 0;
  const [ar, ag, ab] = a.order === "bgr" ? [2, 1, 0] : [0, 1, 2];
  const [br, bg, bb] = b.order === "bgr" ? [2, 1, 0] : [0, 1, 2];
  const stride = a.channels * Math.max(1, Math.floor(step));
  const total = Math.min(a.width * a.height * a.channels, a.data.length, b.data.length);
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 2 < total; i += stride) {
    sum +=
      Math.abs(a.data[i + ar]! - b.data[i + br]!) +
      Math.abs(a.data[i + ag]! - b.data[i + bg]!) +
      Math.abs(a.data[i + ab]! - b.data[i + bb]!);
    n += 3;
  }
  return n === 0 ? 0 : sum / n;
}

/**
 * Center bin of the hue family: the window with the most votes (the one around `preferHue` gets a bonus),
 * then moved onto the vote-weighted middle of that window. Several windows can tie, and the first one found
 * may sit to one side of the colors it holds; the shift centers it.
 */
function dominantBin(bins: Float64Array, preferHue: number | undefined): number {
  const preferred =
    preferHue !== undefined && Number.isFinite(preferHue)
      ? Math.floor((((preferHue % 360) + 360) % 360) / (360 / HUE_BINS)) % HUE_BINS
      : -1;
  let best = 0;
  let bestScore = -1;
  for (let center = 0; center < HUE_BINS; center++) {
    let score = 0;
    for (let k = -HUE_WINDOW; k <= HUE_WINDOW; k++) {
      const bin = (center + k + HUE_BINS) % HUE_BINS;
      score += bins[bin * BIN_FIELDS + BIN_VOTES]!;
    }
    if (preferred >= 0 && binDistance(center, preferred) <= 1) score *= HUE_STICKINESS;
    if (score > bestScore) {
      best = center;
      bestScore = score;
    }
  }

  let offset = 0;
  let mass = 0;
  for (let k = -HUE_WINDOW; k <= HUE_WINDOW; k++) {
    const bin = (best + k + HUE_BINS) % HUE_BINS;
    const v = bins[bin * BIN_FIELDS + BIN_VOTES]!;
    offset += k * v;
    mass += v;
  }
  return mass > 0 ? (best + Math.round(offset / mass) + HUE_BINS) % HUE_BINS : best;
}
