import { Fragment, memo, useEffect, useRef, useState } from "react";
import { filmSeriesMiss, filmSeriesTitleLabel } from "@ambientlight/core";
import type { AppState, LookChoice, TitleKind } from "../../../shared/api";
import appearance from "../../../../../android/art/look-rooms/appearance";
import { api } from "../api";
import { AiSetup } from "../components/AiSetup";
import { RoomPreview } from "../components/RoomPreview";
import { Button, Card } from "../components/ui";
import { titleErrorText } from "../model/format";
import { gameLookChips, lookChips, lookLabel, sameLook, tuningText } from "../model/looks";

type Candidate = { genre: LookChoice | null; titleId?: number; tuned?: LookChoice };
type ResultOption = { kind: TitleKind; title: string; query: string };
const iconUrls = import.meta.glob<string>("../../../../../android/art/{bolt,clear,compass,eye,film,flag,heart,layers,leaf,moon,planet,smile,spark,star,target}.png", {
  eager: true, import: "default",
});
const compact = "(max-width: 57rem)";
const nameOf = (look: LookChoice | null) => look ? lookLabel(look) : "Screen colors";
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export const LookWorkspace = memo(function LookWorkspace({ state }: { state: AppState }) {
  const [mode, setMode] = useState<"film" | "game">(state.look?.set ?? "film");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ label: string; items: ResultOption[] }>();
  const [candidate, setCandidate] = useState<Candidate>();
  const [useTuned, setUseTuned] = useState(false);
  const [pending, setPending] = useState<"search" | "tune" | "apply">();
  const [problem, setProblem] = useState("");
  const [narrow, setNarrow] = useState(() => matchMedia(compact).matches);
  const request = useRef(0);
  const committing = useRef(false);
  const origin = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);


  useEffect(() => {
    const media = matchMedia(compact);
    const resize = () => setNarrow(media.matches);
    media.addEventListener("change", resize);
    return () => { media.removeEventListener("change", resize); request.current++; };
  }, []);
  useEffect(() => {
    if (candidate) heading.current?.focus();
  }, [candidate?.genre, candidate?.titleId, candidate !== undefined, narrow]);

  function discard() {
    request.current++;
    setCandidate(undefined);
    setUseTuned(false);
    setPending(undefined);
    setProblem("");
  }

  function close() {
    discard();
    origin.current?.focus();
  }

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !candidate || committing.current || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      close();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [candidate]);

  async function search(trigger: HTMLElement | null, option?: ResultOption) {
    if (committing.current) return;
    discard();
    const ticket = request.current;
    origin.current = trigger;
    if (!option) setResults(undefined);
    setPending("search");
    try {
      const title = option?.query ?? query;
      let kind = option?.kind ?? (mode === "game" ? "game" : undefined);
      if (!kind) {
        const { matches, suggestions, unavailable } = await api.searchFilmAndSeries(title);
        if (ticket !== request.current) return;
        if (matches.length > 1) {
          setResults({ label: "Choose a title", items: matches.map(match => ({ ...match, query: title })) });
          return;
        }
        kind = matches[0]?.kind;
        if (!kind) {
          setProblem(filmSeriesMiss(unavailable));
          if (suggestions.length) setResults({ label: "Suggested titles", items: suggestions.map(s => ({ ...s, query: s.title })) });
          return;
        }
      }
      const result = await api.findTitle(kind, title);
      if (ticket !== request.current) return;
      if (result.ok) setCandidate({ genre: result.look, titleId: result.id });
      else {
        setProblem(titleErrorText(kind, title, result));
        if (result.similar.length) {
          const source = kind;
          setResults({ label: "Suggested titles", items: [...new Set(result.similar)].slice(0, 4).map(name => ({ kind: source, title: name, query: name })) });
        }
      }
    } catch (error) {
      if (ticket === request.current) setProblem(message(error));
    } finally {
      if (ticket === request.current) setPending(undefined);
    }
  }

  async function tune() {
    if (candidate?.titleId === undefined || pending) return;
    const ticket = ++request.current;
    setPending("tune");
    setProblem("");
    try {
      const tuned = await api.tuneTitle(candidate.titleId);
      if (ticket === request.current) {
        setCandidate({ ...candidate, tuned });
        setUseTuned(true);
      }
    } catch (error) {
      if (ticket === request.current) setProblem(message(error));
    } finally {
      if (ticket === request.current) setPending(undefined);
    }
  }

  const shown = candidate ? (useTuned && candidate.tuned ? candidate.tuned : candidate.genre) : state.look;
  async function apply() {
    if (!candidate || committing.current || pending) return;
    committing.current = true;
    setPending("apply");
    setProblem("");
    try {
      if (candidate.titleId !== undefined) await api.applyTitle(candidate.titleId, useTuned);
      else await api.setLook(candidate.genre);
      close();
      // The trigger becomes enabled again after the pending state renders.
      requestAnimationFrame(() => origin.current?.focus());
    } catch (error) {
      setProblem(message(error));
      setPending(undefined);
    } finally {
      committing.current = false;
    }
  }

  const locked = pending === "apply";
  const chips = mode === "game" ? gameLookChips() : lookChips();
  const preview = <section aria-label={candidate ? "Preview" : "Applied look details"} className="look-preview">
    <p className="text-xs text-muted">{candidate ? "Preview" : "Applied look"}</p>
    <h3 tabIndex={-1} ref={heading} className="text-xl font-semibold">{shown?.title ?? nameOf(shown)}</h3>
    {shown?.title && <p className="text-sm text-soft">{nameOf(shown)} · {shown.genres}
      {shown.source && <> · {shown.url ? <a href={shown.url} target="_blank" rel="noreferrer">{shown.source}</a> : shown.source}</>}
    </p>}
    <RoomPreview look={shown} state={state} />
    {candidate?.titleId !== undefined && <>
      {candidate.tuned ? <div role="group" aria-label="Preview version" className="flex flex-wrap gap-2">
        <Button disabled={locked} aria-pressed={!useTuned} onClick={() => setUseTuned(false)}>Genre settings</Button>
        <Button disabled={locked} aria-pressed={useTuned} onClick={() => setUseTuned(true)}>AI tuned</Button>
      </div> : <>
        <p className="text-xs text-muted">Tune with AI sends the title, genres, public summary and preset values to your configured provider.</p>
        <Button disabled={!!pending} onClick={() => void tune()}>{pending === "tune" ? "Tuning…" : "Tune with AI"}</Button>
      </>}
    </>}
    {shown?.tuning && <p className="text-sm"><strong>{tuningText(shown.tuning)}</strong> · {shown.tuning.reason} <span className="text-muted">({shown.tuning.by})</span></p>}
    {candidate && <>
      {problem && <p role="alert" className="text-sm text-warn">{problem}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" disabled={locked} onClick={close}>Cancel</Button>
        <Button variant="primary" disabled={!!pending} onClick={() => void apply()}>{locked ? "Applying…" : "Apply " + nameOf(shown)}</Button>
      </div>
    </>}
  </section>;

  return <Card label="Choose a look" className="look-workspace">
    <div className="look-browser">
      <h2 className="text-xl font-semibold">Choose a look</h2>
      <div role="group" aria-label="Look category" className="flex gap-1">
        {(["film", "game"] as const).map(group => <Button key={group} aria-pressed={group === mode}
          variant={group === mode ? "primary" : "ghost"} disabled={locked} onClick={() => {
            if (group === mode) return;
            discard(); setResults(undefined); setQuery(""); setMode(group);
          }}>{group === "film" ? "Film & series" : "Game"}</Button>)}
      </div>
      <form className="flex gap-2" onSubmit={event => {
        event.preventDefault();
        void search(document.activeElement instanceof HTMLElement ? document.activeElement : null);
      }}>
        <input aria-label={mode === "film" ? "Film or series title" : "Game title"} placeholder="Find by title"
          maxLength={200} className="min-w-0 flex-1 rounded-lg border border-field-line bg-field px-3 text-sm" value={query} disabled={locked}
          onChange={event => { discard(); setResults(undefined); setQuery(event.target.value); }} />
        <Button type="submit" disabled={!query.trim() || !!pending}>{pending === "search" ? "Finding…" : "Search"}</Button>
      </form>
      {problem && !candidate && <p role="alert" className="text-sm text-warn">{problem}</p>}
      {results && <div className="grid gap-1" role="group" aria-label={results.label}>
        <p className="text-xs text-muted">{results.label}</p>
        {results.items.map(option => <Button key={option.kind + option.title} disabled={locked}
          onClick={event => void search(event.currentTarget, option)}>
          {option.kind === "game" ? option.title : filmSeriesTitleLabel({ kind: option.kind, title: option.title })}
        </Button>)}
      </div>}
      {narrow && candidate?.titleId !== undefined && preview}
      <div className="look-tiles">
        {chips.map(chip => {
          const style = appearance[chip.look ? `${chip.look.set}:${chip.look.name}` as keyof typeof appearance : "none"];
          const applied = sameLook(state.look, chip.look);
          const staged = candidate !== undefined && candidate.titleId === undefined && sameLook(candidate.genre, chip.look);
          return <Fragment key={chip.label}>
            <button type="button" className="look-tile" aria-pressed={applied} data-preview={staged || undefined}
              disabled={locked} onClick={event => {
                discard(); origin.current = event.currentTarget; setCandidate({ genre: chip.look });
              }}>
              <span className="flex w-full items-center gap-2 font-semibold">
                <span aria-hidden="true" className="size-5 shrink-0" style={{
                  backgroundColor: style.accent,
                  mask: `url("${iconUrls[`../../../../../android/art/${style.icon}.png`]}") center / contain no-repeat`,
                }} />
                {nameOf(chip.look)}
                {applied && <span className="ml-auto" aria-label="Applied">✓</span>}
              </span>
              <span className="text-xs text-muted">{chip.look ? style.caption : "Plain screen sync"}</span>
            </button>
            {narrow && staged && preview}
          </Fragment>;
        })}
      </div>
      <AiSetup />
    </div>
    {!narrow && preview}
  </Card>;
});
