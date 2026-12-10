import { useEffect, useRef, useState } from "react";
import {
  type BulbBrightness, DESIGN_BRIGHTNESS, filmSeriesMiss, filmSeriesTitleLabel, MAX_BRIGHTNESS_SETTING,
  MIN_BRIGHTNESS_SETTING, SCREEN_AREA_LABELS, summarizeBulbBrightness, WIZ_MAX_DIMMING, WIZ_MIN_DIMMING,
} from "@ambientlight/core";
import type { AppState, FrameView, LookChoice, TitleKind } from "../../../shared/api";
import { api } from "../api";
import { AiSetup } from "../components/AiSetup";
import { BulbPowerControl } from "../components/BulbPowerControl";
import { Button, Card, Swatch } from "../components/ui";
import { brightnessPeakText, statsText, statusText, titleErrorText } from "../model/format";
import { gameLookChips, lookChips, lookLabel, sameLook, tuningText } from "../model/looks";

type LookMode = "film" | "game" | "pick";
type TitleOption = { kind: TitleKind; title: string; query: string };

const MODES: ReadonlyArray<readonly [LookMode, string]> = [
  ["film", "Film & series"],
  ["game", "Game"],
  ["pick", "Pick a look"],
];

const TITLE_FIELD = {
  film: { label: "Film or series title", placeholder: "e.g. Dune (1984) or Wednesday" },
  game: { label: "Game title (Wikipedia)", placeholder: "e.g. DreadOut, or Doom (2016)" },
};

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
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-2xl font-bold">Home</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={onShortcuts} className="text-[13px]">
            Keyboard shortcuts
          </Button>
          <span role="status" className="inline-flex items-center gap-2 rounded-full border border-[#2e3036] bg-control px-3 py-1.5 text-[13px] text-soft">
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: running ? "#6fcf97" : "#6b6e76" }} />
            {statusText(state, live)}
          </span>
        </div>
      </header>

      <Card label="Sync" className="flex flex-wrap items-center gap-7">
        <div className="flex flex-none flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={() => void toggleSync()}
            disabled={pending || busy || !state}
            className={`size-[136px] cursor-pointer rounded-full border-[6px] text-base font-bold disabled:cursor-default disabled:opacity-60 ${
              running ? "bg-control text-ink-strong" : "bg-ink text-bg hover:bg-white"
            }`}
            style={{ borderColor: live?.bulb ?? "#2e3036" }}
          >
            {running ? "Stop sync" : sync === "starting" ? "Starting…" : sync === "stopping" ? "Stopping…" : "Start sync"}
          </button>
          <span className="text-[13px] text-muted">
            Primary display to {bulbs.length} bulb{bulbs.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5">
          <h2 className="m-0 text-[15px] font-semibold">Live colors</h2>
          <div className="grid grid-cols-3 gap-3">
            <Swatch color={live?.screen} label="Screen average" value={live?.screen ?? "—"} />
            <Swatch color={live?.hue} label="Hue source (dominant)" value={live?.hue ?? "—"} />
            <Swatch color={live?.bulb} label={live?.area ? `Bulb shows · ${SCREEN_AREA_LABELS[live.area]}` : "Bulb shows"}
              value={live ? `${live.bulb} · ${live.bulbText}` : "Not syncing"} />
          </div>
          <p className="m-0 text-[13px] tabular-nums text-muted">{statsText(live)}</p>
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
          <BrightnessControl key={directBrightness ? selection : "sync"} state={state}
            direct={directBrightness} selection={selection} disabled={!state || pending || busy || (directBrightness && changingPower)} />
          {bulbs.length > 0 && <BulbPowerControl key={`${selection}|${state?.bardiIp ?? ""}`} bulbs={bulbs}
            disabled={sync !== "idle" || pending} changing={changingPower} onChanging={setChangingPower} />}
          {state && <ResponseSpeedControl state={state} disabled={pending || busy} />}
        </div>
      </Card>

      <LookCard state={state} />

      <Card label="Bulbs" className="flex flex-wrap items-center gap-3.5 py-[18px]">
        <h2 className="m-0 text-[15px] font-semibold">Bulbs</h2>
        {bulbs.length ? (
          bulbs.map(({ ip, label }) => (
            <span key={ip} className="inline-flex items-center gap-2 rounded-full border border-[#2e3036] bg-control px-3 py-2 text-[13px] tabular-nums">
              <span aria-hidden="true" className="size-3 rounded-full border border-control-line" style={{ background: live?.bulb ?? "#1e2024" }} />
              {label}
            </span>
          ))
        ) : (
          <span className="text-[13px] text-muted">No bulb yet</span>
        )}
        <Button className="ml-auto" onClick={onFindBulbs} disabled={busy || changingPower}>
          Find bulbs
        </Button>
        <label className="inline-flex min-h-11 items-center gap-2 text-[13px] text-soft">
          <input type="checkbox" checked={minimize} onChange={(e) => setMinimize(e.target.checked)} className="size-[18px] accent-soft" />
          Minimize while syncing
        </label>
      </Card>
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
      <input
        id="brightness"
        type="range"
        min={direct ? WIZ_MIN_DIMMING : MIN_BRIGHTNESS_SETTING}
        max={direct ? WIZ_MAX_DIMMING : MAX_BRIGHTNESS_SETTING}
        step={1}
        value={value}
        disabled={disabled || (direct && (reading || reported.value === undefined))}
        onChange={(e) => change(Number(e.target.value))}
        aria-describedby="brightness-hint"
        aria-valuetext={level === "—" ? "Unavailable" : level}
        className="h-11 w-full cursor-pointer accent-soft"
      />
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
      <input id="response-speed" type="range" min={1} max={100} step={1} value={value} disabled={disabled}
        onChange={(e) => { setError(null); setDraft(Number(e.target.value)); }}
        aria-describedby="response-speed-hint" aria-valuetext={`${value}%`}
        className="h-11 w-full cursor-pointer accent-soft" />
      <span id="response-speed-hint" className="text-xs text-muted">{detail}</span>
      {error && <p role="alert" className="m-0 text-[13px] text-warn">{error}</p>}
    </div>
  );
}

function LookCard({ state }: { state: AppState | null }) {
  // Opens on the tab whose chips show the look in use.
  const [mode, setMode] = useState<LookMode>(() => (state?.look?.set === "game" ? "game" : "film"));
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [feedback, setFeedback] = useState<string>();
  const [options, setOptions] = useState<{ label: string; titles: TitleOption[] }>();
  const [selection, setSelection] = useState<number>();
  const titleInput = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const look = state?.look ?? null;

  useEffect(() => () => { request.current++; }, []);

  function clearFeedback() {
    setFeedback(undefined);
    setOptions(undefined);
    setSelection(undefined);
  }

  async function find(title: string, kind?: TitleKind) {
    if (mode === "pick" || searching) return;
    const ticket = ++request.current;
    titleInput.current?.focus();
    setQuery(title);
    setSearching(true);
    if (kind) setFeedback(undefined);
    else clearFeedback();
    try {
      let source = kind ?? (mode === "game" ? "game" : undefined);
      if (!source) {
        const { matches, suggestions, unavailable } = await api.searchFilmAndSeries(title);
        if (ticket !== request.current) return;
        if (matches.length > 1) {
          setOptions({ label: "Choose a title", titles: matches.map((match) => ({ ...match, query: title })) });
          return;
        }
        source = matches[0]?.kind;
        if (!source) {
          setFeedback(filmSeriesMiss(unavailable));
          if (suggestions.length) setOptions({
            label: "Suggested titles",
            titles: suggestions.map((suggestion) => ({ ...suggestion, query: suggestion.title })),
          });
          return;
        }
      }
      const result = await api.findTitle(source, title);
      if (ticket !== request.current) return;
      if (result.ok) clearFeedback();
      else {
        const similar = result.code === "not-found" ? [...new Set(result.similar.filter(Boolean))].slice(0, 4) : [];
        setFeedback(titleErrorText(source, title, { ...result, similar }));
        if (similar.length) {
          setSelection(undefined);
          setOptions({
            label: "Suggested titles",
            titles: similar.map((name) => ({ kind: source, title: name, query: name })),
          });
        }
      }
    } catch (error) {
      if (ticket === request.current) setFeedback(error instanceof Error ? error.message : String(error));
    } finally {
      if (ticket === request.current) setSearching(false);
    }
  }

  async function pick(choice: LookChoice | null) {
    clearFeedback();
    try {
      await api.setLook(choice);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : String(error));
    }
  }

  const chips = mode === "game" ? gameLookChips() : lookChips();
  const selectedTitle = selection === undefined ? undefined : options?.titles[selection];

  return (
    <Card label="Look" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[15px] font-semibold">Look</h2>
        <span className="text-[13px] text-muted">The light still follows the screen. The genre decides how.</span>
      </div>

      <div role="group" aria-label="Choose how to set the look" className="inline-flex gap-1 self-start rounded-[10px] border border-line bg-field p-1">
        {MODES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            disabled={searching}
            onClick={() => {
              setMode(id);
              clearFeedback();
            }}
            className={`cursor-pointer rounded-[7px] px-3.5 py-2 text-[13px] font-semibold disabled:cursor-default ${mode === id ? "bg-[#2a2c31] text-ink-strong" : "text-[#a7aab2] hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode !== "pick" && (
        <form onSubmit={(event) => {
          event.preventDefault();
          void find(query);
        }} className="flex flex-wrap items-end gap-2.5">
          <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1.5">
            <label htmlFor="title-in" className="text-xs text-muted">
              {TITLE_FIELD[mode].label}
            </label>
            <input
              id="title-in"
              ref={titleInput}
              type="text"
              value={query}
              readOnly={searching}
              onChange={(event) => {
                setQuery(event.target.value);
                clearFeedback();
              }}
              placeholder={TITLE_FIELD[mode].placeholder}
              maxLength={200}
              className="h-11 rounded-[9px] border border-field-line bg-field px-3.5 text-sm text-ink placeholder:text-[#7d8089]"
            />
          </div>
          <Button type="submit" disabled={searching || !query.trim()}>
            {searching ? "Finding…" : "Find"}
          </Button>
        </form>
      )}

      {feedback && (
        <p role="alert" className="m-0 text-[13px] text-warn">
          {feedback}
        </p>
      )}

      {options && (
        <fieldset disabled={searching} className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1.5 px-0 text-xs font-semibold text-muted">{options.label}</legend>
          <div className="grid gap-2">
            {options.titles.map((option, index) => (
              <label key={`${option.kind}:${option.title}`} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[9px] border border-field-line bg-field px-3 py-2 text-sm text-ink hover:border-control-line has-checked:border-soft">
                <input
                  type="radio"
                  name="title-suggestion"
                  value={index}
                  checked={selection === index}
                  onChange={() => setSelection(index)}
                  className="size-[18px] shrink-0 accent-soft"
                />
                <span className="min-w-0 wrap-anywhere">{option.kind === "game" ? option.title : filmSeriesTitleLabel({ kind: option.kind, title: option.title })}</span>
              </label>
            ))}
          </div>
          <Button className="mt-2.5" disabled={!selectedTitle || searching} onClick={() => {
            if (selectedTitle) void find(selectedTitle.query, selectedTitle.kind);
          }}>Apply</Button>
        </fieldset>
      )}

      {mode !== "pick" && <AiSetup />}

      {look?.title && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5 rounded-[10px] border border-line bg-field px-4 py-3.5 text-[13px]">
          <span className="text-sm font-bold">{look.title}</span>
          {look.genres && <span className="text-soft">{look.genres}</span>}
          {look.source && (
            <span className="text-muted">
              Source:{" "}
              {look.url ? (
                <a href={look.url} target="_blank" rel="noreferrer" className="text-soft hover:text-white">
                  {look.source}
                </a>
              ) : (
                look.source
              )}
            </span>
          )}
          <span className="font-semibold">
            Look: {lookLabel(look)}
            {look.tuning ? ", tuned by AI" : ""}
          </span>
          {look.tuning && (
            <p className="m-0 basis-full text-soft">
              <span className="font-semibold text-ink">{tuningText(look.tuning)}</span> · “{look.tuning.reason}”{" "}
              <span className="text-muted">({look.tuning.by})</span>
            </p>
          )}
          {look.aiError && <p className="m-0 basis-full text-muted">AI not used, so the genre look stays: {look.aiError}</p>}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5">
        {chips.map((chip) => {
          const selected = sameLook(look, chip.look);
          return (
            <button
              key={chip.label}
              type="button"
              aria-pressed={selected}
              disabled={searching}
              onClick={() => void pick(chip.look)}
              className={`flex min-h-14 cursor-pointer flex-col gap-0.5 rounded-[10px] border-2 px-3 py-2.5 text-left disabled:cursor-default ${
                selected ? "border-ink bg-[#22242a]" : "border-[#2e3036] bg-[#141518] hover:border-control-line"
              }`}
            >
              <span className="text-sm font-semibold">{chip.label}</span>
              <span className="text-xs text-muted">{chip.detail}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
