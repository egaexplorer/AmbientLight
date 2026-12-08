import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  normalizeTitle as normalize, pickSeries, pickFilm, pickGame, splitYear, type TitleInfo, type TitleKind,
  FILM_LOOKS,
  type FilmLook,
  GAME_LOOKS,
  type GameLook,
  type GameLookName,
  gameLookForGenres,
  type LookName,
  lookForGenres,
  tuneLook,
} from "@ambientlight/core";
import { errorMessage, UserError } from "./errors.js";
import { asTitleTuning, type LookTuner, type TitleTuning, TUNING_VERSION } from "./look-ai.js";

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const TVMAZE_API = "https://api.tvmaze.com/search/shows";
// A descriptive name without anyone's contact details. Wikimedia allows such a client 10 requests a minute, which is
// why a lookup is a single request and is cached.
const USER_AGENT = "film-genre-lookup/0.1";
const TIMEOUT_MS = 15_000;

export { pickFilm, pickGame, pickSeries, splitYear, summaryText, type TitleKind, type TitleInfo } from "@ambientlight/core";

/** The CLI flag that picks a look by hand, for the advice in error messages. */
function lookFlag(kind: TitleKind): string {
  return kind === "game" ? "--game-look" : "--look";
}

/**
 * Why a title lookup failed, so each app can word its own advice (the messages name the CLI's flags):
 * `no-title` empty input, `offline` no connection, `rate-limited` (see `retryAfterS`), `http` another HTTP error,
 * `unreadable` not JSON, `refused` the API refused the search, `not-found` no exact match (see `similar`),
 * `no-genre` found, but no known genre in its description.
 */
export type TitleErrorCode = "no-title" | "offline" | "rate-limited" | "http" | "unreadable" | "refused" | "not-found" | "no-genre";

export class TitleError extends UserError {
  override name = "TitleError";
  readonly code: TitleErrorCode;
  /** Titles that came close (for `not-found`). */
  readonly similar: string[];
  /** Seconds to wait (for `rate-limited`). */
  readonly retryAfterS: number | undefined;

  constructor(code: TitleErrorCode, message: string, extra: { similar?: string[]; retryAfterS?: number } = {}) {
    super(message);
    this.code = code;
    this.similar = extra.similar ?? [];
    this.retryAfterS = extra.retryAfterS;
  }
}

async function getJson(url: string, service: string, fetchFn: typeof fetch, flag: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchFn(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new TitleError("offline", `Can't reach ${service} (${errorMessage(error)}). Pick a look yourself, e.g. ${flag} horror.`);
  }
  if (response.status === 429) {
    const wait = response.headers.get("retry-after") ?? "60";
    const seconds = Number(wait);
    throw new TitleError("rate-limited", `${service} is limiting requests. Try again in ${wait} s, or pick a look with ${flag}.`, {
      ...(Number.isFinite(seconds) ? { retryAfterS: seconds } : {}),
    });
  }
  if (!response.ok) throw new TitleError("http", `${service} answered HTTP ${response.status}. Pick a look with ${flag}.`);
  try {
    return await response.json();
  } catch {
    throw new TitleError("unreadable", `${service} sent an unreadable answer. Pick a look with ${flag}.`);
  }
}

export function defaultCacheDir(): string {
  return path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), ".cache"), "AmbientLight", "titles");
}

function cacheFile(cacheDir: string, key: string): string {
  return path.join(cacheDir, `${crypto.createHash("sha256").update(key).digest("hex").slice(0, 24)}.json`);
}

async function readCache(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return undefined; // Not cached yet, or unreadable.
  }
}

async function writeCache(file: string, value: unknown, what: string): Promise<void> {
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(value));
  } catch (error) {
    console.warn(`Note: couldn't cache the ${what}, so the next start needs internet again (${errorMessage(error)}).`);
  }
}

/** Looks a title up with one request and remembers it, so a rehearsed demo also starts without internet. */
export async function findTitle(
  kind: TitleKind,
  input: string,
  fetchFn: typeof fetch = fetch,
  cacheDir: string = defaultCacheDir(),
): Promise<TitleInfo> {
  const { name, year } = splitYear(input);
  const example = kind === "game" ? "DreadOut" : "Pengabdi Setan";
  if (normalize(name) === "") throw new TitleError("no-title", `--${kind} needs a title, e.g. --${kind} "${example}"`);

  const file = cacheFile(cacheDir, `${kind}:${normalize(name)}:${year ?? ""}`);
  // shortcut: cached titles never expire, delete the folder if an article gets a better genre.
  const cached = (await readCache(file)) as Partial<TitleInfo> | undefined;
  const usable = typeof cached?.title === "string" && typeof cached.genres === "string" ? (cached as TitleInfo) : undefined;
  if (typeof usable?.summary === "string") return usable;
  try {
    return await lookUpTitle(kind, input, fetchFn, file);
  } catch (error) {
    // Cached before summaries were kept: still right for the genre when the new lookup fails.
    if (usable) return usable;
    throw error;
  }
}

async function lookUpTitle(kind: TitleKind, input: string, fetchFn: typeof fetch, file: string): Promise<TitleInfo> {
  const { name, year } = splitYear(input);
  const flag = lookFlag(kind);
  let result: { found?: TitleInfo; similar: string[] };
  if (kind === "series") {
    result = pickSeries(await getJson(`${TVMAZE_API}?${new URLSearchParams({ q: name })}`, "TVmaze", fetchFn, flag), input);
  } else {
    const query = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch: [name, year, kind === "game" ? "video game" : "film"].filter(Boolean).join(" "),
      gsrlimit: "10",
      prop: "description|extracts",
      exintro: "1",
      explaintext: "1",
      exlimit: "max",
    });
    const body = await getJson(`${WIKIPEDIA_API}?${query}`, "Wikipedia", fetchFn, flag);
    if ((body as { error?: unknown }).error) throw new TitleError("refused", `Wikipedia refused the search. Pick a look with ${flag}.`);
    result = kind === "game" ? pickGame(body, input) : pickFilm(body, input);
  }

  if (!result.found) {
    const close = result.similar.slice(0, 4);
    const similar = close.map((title) => `"${title}"`).join(", ");
    const other = { film: "--series for a TV series, ", series: "--film for a film, ", game: "" }[kind];
    const versions = kind === "game" ? "Doom (2016)" : "Dune (1984)";
    throw new TitleError(
      "not-found",
      `No ${kind} called "${input}" found.${similar ? ` Similar: ${similar}.` : ""}\n` +
        `Use the full title (add the year like "${versions}" to choose a version), ${other}or ${flag} <genre>.`,
      { similar: close },
    );
  }

  await writeCache(file, result.found, "title");
  return result.found;
}

/**
 * A film look (also for series) or a game look. `info` is absent when the look was picked by hand. With `tuning`,
 * `look` is the genre look as the AI nudged it; `aiError` says why a tuner left the genre look as it was.
 */
export type ChosenLook = (
  | { set: "film"; name: LookName; look: FilmLook; info?: TitleInfo }
  | { set: "game"; name: GameLookName; look: GameLook; info?: TitleInfo }
) & { tuning?: TitleTuning; aiError?: string };

/**
 * Looks a film, series or game up (see `findTitle`) and picks the look for its genre. With a `tuner`, an AI then
 * nudges that look for this title (`tuneLook`), once per title: the answer is cached. If the AI can't, the genre look
 * stays and `aiError` says why.
 */
export async function lookForTitle(
  kind: TitleKind,
  input: string,
  fetchFn: typeof fetch = fetch,
  cacheDir: string = defaultCacheDir(),
  tuner?: LookTuner,
): Promise<ChosenLook & { info: TitleInfo }> {
  const info = await findTitle(kind, input, fetchFn, cacheDir);
  return lookForTitleInfo(kind, info, cacheDir, tuner);
}

/** Resolves a look for a title whose metadata has already been fetched and matched. */
export async function lookForTitleInfo(
  kind: TitleKind,
  info: TitleInfo,
  cacheDir: string = defaultCacheDir(),
  tuner?: LookTuner,
): Promise<ChosenLook & { info: TitleInfo }> {
  const noGenre = () =>
    new TitleError("no-genre", `Found ${info.title}, but no known genre in "${info.genres}". Pick one with ${lookFlag(kind)}.`);
  let chosen: ChosenLook & { info: TitleInfo };
  if (kind === "game") {
    const name = gameLookForGenres(info.genres);
    if (!name) throw noGenre();
    chosen = { set: "game", name, look: GAME_LOOKS[name], info };
  } else {
    const name = lookForGenres(info.genres);
    if (!name) throw noGenre();
    chosen = { set: "film", name, look: FILM_LOOKS[name], info };
  }
  if (!tuner) return chosen;

  const { summary } = info;
  if (!summary) return { ...chosen, aiError: `${info.source.split(" (")[0]} has no summary of this title to read` };
  // Free quotas are small, and a rehearsed demo should get the same light again.
  const file = cacheFile(cacheDir, `look-tuning:v${TUNING_VERSION}:${info.url}:${chosen.set}:${chosen.name}`);
  let tuning = asTitleTuning(await readCache(file));
  if (!tuning) {
    try {
      tuning = await tuner.tune({ kind, title: info.title, genres: info.genres, summary, lookName: chosen.name, look: chosen.look });
    } catch (error) {
      return { ...chosen, aiError: errorMessage(error) };
    }
    await writeCache(file, tuning, "AI tuning");
  }
  return chosen.set === "game"
    ? { ...chosen, look: tuneLook(chosen.look, tuning), tuning }
    : { ...chosen, look: tuneLook(chosen.look, tuning), tuning };
}
