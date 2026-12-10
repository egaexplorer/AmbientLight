export const SCREEN_QUADRANTS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export const SCREEN_HALVES = ["left", "right"] as const;
export type ScreenArea = (typeof SCREEN_QUADRANTS)[number] | (typeof SCREEN_HALVES)[number] | "full";
export type ScreenLayout = "corners" | "halves";
export type BulbAreas = Readonly<Partial<Record<string, ScreenArea>>>;

export interface BulbLayoutSettings {
  screenLayout?: ScreenLayout;
  bulbAreas?: BulbAreas;
  bulbHalfAreas?: BulbAreas;
}

export const SCREEN_LAYOUTS = ["corners", "halves"] as const;
export const SCREEN_LAYOUT_LABELS: Readonly<Record<ScreenLayout, string>> = Object.freeze({
  corners: "Four corners",
  halves: "Two halves",
});

export const SCREEN_AREA_LABELS: Readonly<Record<ScreenArea, string>> = Object.freeze({
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
  left: "Left half",
  right: "Right half",
  full: "Full screen",
});

export function isScreenArea(value: unknown): value is ScreenArea {
  return typeof value === "string" && Object.hasOwn(SCREEN_AREA_LABELS, value);
}

export function layoutAreas(layout: ScreenLayout): readonly ScreenArea[] {
  return layout === "halves" ? SCREEN_HALVES : SCREEN_QUADRANTS;
}

export function activeBulbAreas(settings: BulbLayoutSettings): BulbAreas | undefined {
  return settings.screenLayout === "halves" ? settings.bulbHalfAreas : settings.bulbAreas;
}

/** Keep only explicit assignments for selected bulbs in this layout. */
export function selectedBulbAreas(value: unknown, hosts: readonly string[], layout: ScreenLayout = "corners"): BulbAreas {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const entries = value as Record<string, unknown>;
  const allowed = layoutAreas(layout);
  return Object.fromEntries(hosts.flatMap((host) => {
    const area = entries[host];
    return isScreenArea(area) && allowed.includes(area) ? [[host, area]] : [];
  }));
}

export interface AreaBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function areaBounds(width: number, height: number, area: ScreenArea): AreaBounds {
  const full = { left: 0, top: 0, right: width, bottom: height };
  if (area === "full" || width < 2) return full;
  const middleX = Math.floor(width / 2);
  if (area === "left") return { ...full, right: middleX };
  if (area === "right") return { ...full, left: middleX };
  if (height < 2) return full;
  const middleY = Math.floor(height / 2);
  const onRight = area.endsWith("right");
  const onBottom = area.startsWith("bottom");
  return {
    left: onRight ? middleX : 0,
    top: onBottom ? middleY : 0,
    right: onRight ? width : middleX,
    bottom: onBottom ? height : middleY,
  };
}
