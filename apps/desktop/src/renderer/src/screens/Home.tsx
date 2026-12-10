import { useEffect, useRef, useState } from "react";
import {
  type BulbBrightness, DESIGN_BRIGHTNESS, MAX_BRIGHTNESS_SETTING,
  MIN_BRIGHTNESS_SETTING, SCREEN_AREA_LABELS, summarizeBulbBrightness, WIZ_MAX_DIMMING, WIZ_MIN_DIMMING,
} from "@ambientlight/core";
import type { AppState, FrameView } from "../../../shared/api";
import { api, isMock } from "../api";
import { LookWorkspace } from "./LookWorkspace";
import { BulbPowerControl } from "../components/BulbPowerControl";
import { Button, Card, RangeControl, Swatch } from "../components/ui";
import { brightnessPeakText, statsText, statusText } from "../model/format";
import { lookLabel } from "../model/looks";

const MINIMIZE_KEY = "ambientlight.minimizeWhileSyncing";

function readMinimize(): boolean {
  try {
    return localStorage.getItem(MINIMIZE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function Home({
  state,
  frame,
  onFindBulbs,
  onShortcuts,
}: {
  state: AppState | null;
  frame: FrameView | null;
  onFindBulbs(): void;
  onShortcuts(): void;
}) {
  const sync = state?.sync ?? "idle";
  const running = sync === "running";
  const busy = sync === "starting" || sync === "stopping";
  const live = running ? frame : null;

  const [pending, setPending] = useState(false);
  const [changingPower, setChangingPower] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [minimize, setMinimize] = useState(readMinimize);
  const selection = state?.bulbs.join(",") ?? "";
  const directBrightness = !running && (selection !== "" || !state?.bardiIp);

  useEffect(() => {
    try {
      localStorage.setItem(MINIMIZE_KEY, String(minimize));
    } catch {
      // Only a convenience: without storage the box starts checked again.
    }
  }, [minimize]);

  async function toggleSync() {
    setPending(true);
    setActionError(null);
    try {
      if (running) {
        await api.stopSync();
      } else {
        await api.startSync();
        if (minimize) await api.minimizeWindow();
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  }

  const problem = actionError ?? state?.error ?? null;
  const bulbs = (state?.bulbs ?? []).map((ip) => ({ ip, label: ip }));
  if (state?.bardiIp) bulbs.push({ ip: state.bardiIp, label: `BARDI · ${state.bardiIp}` });

  return (
    <>
      <header className="flex items-center justify-between gap-4">
        <h1 className="m-0 text-xl font-semibold">I'm bien light</h1>
        <Button variant="ghost" onClick={onShortcuts}>Keyboard shortcuts</Button>
      </header>

      <section aria-label="Sync" className="session-strip">
        <div className="min-w-0">
          <p className="text-xs text-muted">Applied look</p>
          <h2 className="truncate text-xl font-semibold" title={state?.look?.title}>
            {state?.look?.title ?? (state?.look ? lookLabel(state.look) : "Screen colors")}
          </h2>
          {state?.look?.title && <span className="text-xs text-soft">{lookLabel(state.look)}{state.look.tuning && " · AI tuned"}</span>}
        </div>
        <div className="text-sm">
          <p role="status" className="font-semibold">{sync === "idle" ? (bulbs.length ? "Ready" : "Choose bulbs") : statusText(state, null)}</p>
          <p className="text-muted">Primary display · {bulbs.length} {bulbs.length === 1 ? "bulb" : "bulbs"}</p>
          {running && <div className="flex items-center gap-2 text-xs text-muted">
            <span aria-hidden="true" className="size-3 rounded-sm border border-control-line" style={{ background: live?.bulb }} />
            Last sent color {live?.bulb ?? "—"}
          </div>}
        </div>
        <div className="flex flex-col">
          <Button variant="primary" onClick={bulbs.length ? () => void toggleSync() : onFindBulbs} disabled={pending || busy || !state}>
            {running ? "Stop sync" : sync === "starting" ? "Starting…" : sync === "stopping" ? "Stopping…" : bulbs.length ? "Start sync" : "Find bulbs"}
          </Button>
          <label className="inline-flex min-h-11 items-center gap-2 text-[13px] text-soft">
            <input type="checkbox" checked={minimize} onChange={(e) => setMinimize(e.target.checked)} className="size-[18px] accent-soft" />
            Minimize while syncing
          </label>
        </div>
      </section>
      {problem && (
        <p role="alert" className="m-0 rounded-[10px] border border-warn-line bg-field px-3.5 py-2.5 text-[13px] text-warn">
          {problem}
        </p>
      )}
      {running && state && state.notRestored.length > 0 && (
        <p className="m-0 text-xs text-muted">
          Couldn't read {state.notRestored.join(", ")} at the start, so it won't be restored when you stop.
        </p>
      )}

      {running && <details className="rounded-xl bg-card px-5 py-2">
        <summary className="cursor-pointer py-2 text-sm font-semibold">Live colors</summary>
        <div className="grid grid-cols-3 gap-3">
          <Swatch color={live?.screen} label="Screen average" value={live?.screen ?? "—"} />
          <Swatch color={live?.hue} label="Hue source (dominant)" value={live?.hue ?? "—"} />
          <Swatch color={live?.bulb} label={live?.area ? `Bulb shows · ${SCREEN_AREA_LABELS[live.area]}` : "Bulb shows"}
            value={live ? `${live.bulb} · ${live.bulbText}` : "Not syncing"} />
        </div>
        <p className="m-0 text-[13px] tabular-nums text-muted">{statsText(live)}</p>
      </details>}

      {state && <LookWorkspace state={state} />}

      <Card label="Bulbs and tuning" className="controls-grid">
        <div className="flex min-w-0 flex-col items-start gap-2">
          <h2 className="text-lg font-semibold">Bulbs</h2>
          <p className="text-sm text-muted">{bulbs.map(({ label }) => label).join(" · ") || "No bulbs selected"}</p>
          {bulbs.length > 0 && <Button onClick={onFindBulbs} disabled={busy || changingPower}>Find bulbs</Button>}
          {bulbs.length > 0 && <BulbPowerControl key={`${selection}|${state?.bardiIp ?? ""}`} bulbs={bulbs}
            disabled={sync !== "idle" || pending} changing={changingPower} onChanging={setChangingPower} />}
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <BrightnessControl key={directBrightness ? selection : "sync"} state={state}
            direct={directBrightness} selection={selection} disabled={!state || pending || busy || (directBrightness && changingPower)} />
          {state && <ResponseSpeedControl state={state} disabled={pending || busy} />}
        </div>
      </Card>
      {isMock && <p className="text-xs text-muted">Browser preview · simulated bulbs and colors</p>}
    </>
  );
}

/** Sends at most one change per this many ms while the slider moves; each restarts the sync engine. */
const BRIGHTNESS_SEND_MS = 150;

function BrightnessControl({ state, direct, selection, disabled }: {
  state: AppState | null;
  direct: boolean;
  selection: string;
  disabled: boolean;
}) {
  // The value under the thumb while it moves; null shows the saved one.
  const [dragged, setDragged] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bulbs, setBulbs] = useState<BulbBrightness[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [reading, setReading] = useState(false);
  const adjustment = useRef(0);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    if (!direct || !selection || disabled) {
      setReading(false);
      return;
    }
    let current = true;
    setReading(true);
    setError(null);
    api.readBulbBrightness().then(
      (levels) => { if (current) setBulbs(levels); },
      (e: unknown) => {
        if (current) {
          setBulbs([]);
          setError(e instanceof Error ? e.message : String(e));
        }
      },
    ).finally(() => { if (current) setReading(false); });
    return () => { current = false; };
  }, [direct, disabled, selection, refresh]);

  // The first change goes out at once, later ones at most every BRIGHTNESS_SEND_MS, and the last one always.
  function flush() {
    const value = pending.current;
    if (value === null) {
      timer.current = null;
      if (!inFlight.current) setDragged(null);
      return;
    }
    pending.current = null;
    inFlight.current++;
    api.setBrightness(value).then(
      () => setError(null),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    ).finally(() => {
      inFlight.current--;
      if (!inFlight.current && !timer.current) setDragged(null);
    });
    timer.current = setTimeout(flush, BRIGHTNESS_SEND_MS);
  }

  function change(value: number) {
    setDragged(value);
    if (direct) {
      const request = ++adjustment.current;
      setError(null);
      api.setBulbBrightness(value).then(
        (levels) => { if (request === adjustment.current) setBulbs(levels); },
        (e: unknown) => { if (request === adjustment.current) setError(e instanceof Error ? e.message : String(e)); },
      ).finally(() => { if (request === adjustment.current) setDragged(null); });
      return;
    }
    pending.current = value;
    if (!timer.current) flush();
  }

  const reported = summarizeBulbBrightness(bulbs);
  const value = dragged ?? (direct ? reported.value ?? WIZ_MIN_DIMMING : state?.brightness ?? DESIGN_BRIGHTNESS);
  const level = direct && dragged === null && (reported.mixed || reported.value === undefined)
    ? reported.mixed ? "Mixed" : "—"
    : `${value}%`;
  const detail = !direct
    ? state && (state.brightness === value ? brightnessPeakText(state.brightnessCap) : "Updating brightness…")
    : !selection ? "Choose WiZ bulbs to adjust their brightness."
      : reading ? "Reading bulb brightness…"
      : dragged !== null ? "Applying bulb brightness…"
      : reported.notice || (reported.mixed ? "Move the slider to set one level for all reachable bulbs that are on." : null);
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor="brightness" className="text-[13px] font-semibold">
          {direct ? "Bulb brightness" : "Brightness setting"}
        </label>
        <span className="text-[13px] tabular-nums text-ink-strong">{level}</span>
      </div>
      <RangeControl id="brightness" label={direct ? "bulb brightness" : "brightness setting"}
        min={direct ? WIZ_MIN_DIMMING : MIN_BRIGHTNESS_SETTING} max={direct ? WIZ_MAX_DIMMING : MAX_BRIGHTNESS_SETTING}
        value={value} text={level === "—" ? "Unavailable" : level} increment={5}
        disabled={disabled || (direct && (reading || reported.value === undefined))} onChange={change} />
      <span id="brightness-hint" className="text-xs text-muted" aria-live={direct ? "polite" : undefined}>
        {detail}
      </span>
      {direct && selection && (reported.notice || error) && (
        <Button variant="ghost" className="self-start text-xs" disabled={disabled || reading || dragged !== null}
          onClick={() => setRefresh((attempt) => attempt + 1)}>Refresh bulbs</Button>
      )}
      {error && (
        <p role="alert" className="m-0 text-[13px] text-warn">
          {error}
        </p>
      )}
    </div>
  );
}

function ResponseSpeedControl({ state, disabled }: { state: AppState; disabled: boolean }) {
  const [draft, setDraft] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = draft ?? state.responseSpeed;

  useEffect(() => {
    if (draft === null) return;
    let current = true;
    // Let the thumb move freely without restarting the sync engine on every step.
    const timer = setTimeout(() => {
      api.setResponseSpeed(draft).catch((e: unknown) => {
        if (current) setError(e instanceof Error ? e.message : String(e));
      }).finally(() => {
        if (current) setDraft(null);
      });
    }, 150);
    return () => { current = false; clearTimeout(timer); };
  }, [draft]);

  const detail = state.look && state.effectiveResponseSpeed !== state.responseSpeed
    ? `Gentle to fast · With ${lookLabel(state.look)}: ${state.effectiveResponseSpeed}%`
    : "Gentle to fast";

  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor="response-speed" className="text-[13px] font-semibold">Response speed</label>
        <span className="text-[13px] tabular-nums text-ink-strong">{value}%</span>
      </div>
      <RangeControl id="response-speed" label="response speed" min={1} max={100} increment={1} value={value}
        text={value + "%"} disabled={disabled} onChange={next => { setError(null); setDraft(next); }} />
      <span id="response-speed-hint" className="text-xs text-muted">{detail}</span>
      {error && <p role="alert" className="m-0 text-[13px] text-warn">{error}</p>}
    </div>
  );
}
