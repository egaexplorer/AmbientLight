import type { PixelFrame } from "../color/types.js";

export const SCREEN_QUADRANTS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export type ScreenArea = (typeof SCREEN_QUADRANTS)[number] | "full";
export type BulbAreas = Readonly<Partial<Record<string, ScreenArea>>>;

export const SCREEN_AREA_LABELS: Readonly<Record<ScreenArea, string>> = Object.freeze({
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
  full: "Full screen",
});

export function isScreenArea(value: unknown): value is ScreenArea {
  return typeof value === "string" && Object.hasOwn(SCREEN_AREA_LABELS, value);
}

/** Keep only explicit quadrant assignments for selected bulbs. */
export function selectedBulbAreas(value: unknown, hosts: readonly string[]): BulbAreas {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const selected = new Set(hosts);
  return Object.fromEntries(Object.entries(value).filter(([host, area]) =>
    selected.has(host) && isScreenArea(area) && area !== "full",
  ));
}

/** Pack a quadrant row by row so the existing color pipeline can sample it as a frame. */
export function frameForArea(frame: PixelFrame, area: ScreenArea): PixelFrame {
  if (area === "full" || frame.width < 2 || frame.height < 2) return frame;
  const middleX = Math.floor(frame.width / 2);
  const middleY = Math.floor(frame.height / 2);
  const x = area.endsWith("right") ? middleX : 0;
  const y = area.startsWith("bottom") ? middleY : 0;
  const width = x ? frame.width - middleX : middleX;
  const height = y ? frame.height - middleY : middleY;
  const rowBytes = width * frame.channels;
  const data = new Uint8Array(rowBytes * height);
  for (let row = 0; row < height; row++) {
    const start = ((y + row) * frame.width + x) * frame.channels;
    data.set(frame.data.subarray(start, start + rowBytes), row * rowBytes);
  }
  return { ...frame, width, height, data };
}
