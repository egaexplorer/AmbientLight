import { lookForGenres } from "./color/looks.js";
import { gameLookForGenres } from "./color/game-looks.js";

export type TitleKind = "film" | "series" | "game";
export type FilmSeriesKind = Exclude<TitleKind, "game">;

export interface TitleInfo {
  title: string;
  /** The words the genre is read from, e.g. "2017 Indonesian supernatural horror". */
  genres: string;
  source: string;
  url: string;
  /** The article's introduction or the show's summary, for AI tuning (CC BY-SA). Absent in older cache files. */
  summary?: string;
}

export type FilmSeriesMatch = { kind: FilmSeriesKind; info: TitleInfo };
export type FilmSeriesSuggestion = { kind: FilmSeriesKind; title: string };
type TitleLookup = { found?: TitleInfo; similar: string[] };

export async function searchFilmAndSeries(
  lookup: (kind: FilmSeriesKind) => Promise<TitleLookup>,
): Promise<{ matches: FilmSeriesMatch[]; suggestions: FilmSeriesSuggestion[]; unavailable: FilmSeriesKind[] }> {
  const kinds = ["film", "series"] as const;
  const results = await Promise.allSettled(kinds.map(async (kind) => lookup(kind)));
  const matches: FilmSeriesMatch[] = [];
  const suggestions: FilmSeriesSuggestion[] = [];
  const unavailable: FilmSeriesKind[] = [];
  const similar = results.map((result, index) => {
    const kind = kinds[index]!;
    if (result.status === "rejected") {
      unavailable.push(kind);
      return [];
    }
    if (result.value.found) matches.push({ kind, info: result.value.found });
    return [...new Set(result.value.similar.filter(Boolean))].slice(0, 4);
  });
  if (!matches.length) {
    for (let rank = 0; rank < 4 && suggestions.length < 4; rank++) {
      for (const [index, kind] of kinds.entries()) {
        const title = similar[index]?.[rank];
        if (title && suggestions.length < 4) suggestions.push({ kind, title });
      }
    }
  }
  return { matches, suggestions, unavailable };
}

export function filmSeriesMatchTitle({ info, kind }: FilmSeriesMatch): string {
  const year = kind === "film" ? /^(?:18|19|20)\d{2}\b/.exec(info.genres)?.[0] : undefined;
  return year && !info.title.includes(year) ? `${info.title} (${year})` : info.title;
}

export function filmSeriesTitleLabel({ kind, title }: FilmSeriesSuggestion): string {
  return `${kind === "film" ? "Film" : "Series"} · ${title}`;
}

export function filmSeriesMiss(unavailable: FilmSeriesKind[]): string {
  const sources = unavailable.map((kind) => kind === "film" ? "Wikipedia" : "TVmaze").join(" and ");
  if (unavailable.length === 2) return `Search is unavailable on ${sources}. Try again or browse presets.`;
  const issue = sources ? `Search is unavailable on ${sources}. ` : "";
  const miss = unavailable.length ? "No exact match in the available source. " : "No exact match. ";
  return `${issue}${miss}Try the full title, add a year in parentheses, or browse presets.`;
}

/** Lowercase words only, so "Avengers Endgame" finds "Avengers: Endgame". */
export function normalizeTitle(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** External text ends up in the terminal. */
function printable(text: string): string {
  return text.replace(/\p{Cc}/gu, " ").trim().slice(0, 200);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

/** A summary as plain text: no HTML (TVmaze sends some), no control characters, at most 1500 characters. */
export function summaryText(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name: string) => ENTITIES[name]!)
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1500);
}

/** "Dune (1984)" → the title and the year that narrows it down. */
export function splitYear(input: string): { name: string; year?: string } {
  const match = /^(.+?)\s*\(((?:18|19|20)\d\d)\)$/.exec(input.trim());
  return match ? { name: match[1]!, year: match[2]! } : { name: input.trim() };
}

interface WikiPage {
  index: number;
  title: string;
  description?: string;
  extract?: string;
}

/** How the first sentence of a film or game article reads, and which ones are about something else. */
interface ArticleRules {
  /** Groups: 1 the names, 2 the kind before the noun, 3 (optional) the noun when it can name the genre itself. */
  sentence: RegExp;
  /** A kind that shows the article is about something else. */
  reject: RegExp;
  hasGenre(text: string): boolean;
}

const FILM_ARTICLE: ArticleRules = {
  sentence:
    /^(.{1,300}?) (?:is|was) an? (.{0,160}?)\bfilm\b(?! (?:series|director|producer|studio|festival|company|critic|actor|actress))/,
  // "is a media franchise beginning with the 1968 film", "is an actress and film director"
  reject: /(?:^|\s)(?:by|franchise|series|album|soundtrack|game|actor|actress|singer)(?:\s|,|$)/i,
  hasGenre: (text) => lookForGenres(text) !== undefined,
};

// "is an American video game designer", "is a game show", "is an online game publisher": about something else.
// Not "game developed by" or "game published by", which is how a game's own article goes on.
const AFTER_GAME = [
  "show", "designers?", "developers?", "publish(?:ers?|ing)", "engine", "studio", "company", "console", "series", "franchise",
  "character", "composer", "journalist", "director", "producer", "writer", "artist", "theory", "mode", "controller",
  "soundtrack", "awards?", "magazine", "website", "convention", "festival", "platform", "system", "music", "genre",
  "industry", "streamer",
].join("|");

const GAME_ARTICLE: ArticleRules = {
  // "is a 2022 action role-playing game developed by", "is a 2014 survival horror video game", "is a visual novel".
  // The kind stays inside the first sentence: a publisher's article mentions games in the next one.
  sentence: new RegExp(`^(.{1,300}?) (?:is|was) an? ([^.]{0,160}?)\\b(?:video )?(game|visual novel)\\b(?! (?:${AFTER_GAME})\\b)`),
  // "is an upcoming film based on the video game", "is a fantasy tabletop role-playing game", "is a board game"
  reject:
    /(?:^|\s)(?:by|franchise|series|album|soundtrack|film|television|TV|anime|manga|comic|based|adaptation|board|tabletop|pen-and-paper|dice|actor|actress|singer)(?:\s|,|$)/i,
  hasGenre: (text) => gameLookForGenres(text) !== undefined,
};

/**
 * Picks the article whose title, or another name in its first sentence ("Indonesian: Pengabdi Setan"), is exactly
 * what was typed. It never settles for a similar one: "Wednesday" would become the surf film "Big Wednesday".
 */
function pickArticle(body: unknown, input: string, rules: ArticleRules): { found?: TitleInfo; similar: string[] } {
  const pages = [...((body as { query?: { pages?: WikiPage[] } }).query?.pages ?? [])].sort((a, b) => a.index - b.index);
  const { name, year } = splitYear(input);
  const wanted = normalizeTitle(name);
  const similar: string[] = [];
  let byOtherName: TitleInfo | undefined;

  for (const page of pages) {
    if (page.title.startsWith("List of ")) continue;
    const text = (page.extract ?? "").replace(/\s+/g, " ");
    const sentence = rules.sentence.exec(text);
    if (!sentence) continue;
    const [, names = "", before = "", noun] = sentence;
    if (rules.reject.test(before)) continue;
    // "visual novel" names the genre; "game" doesn't.
    const kind = noun && noun !== "game" ? `${before}${noun}` : before;

    similar.push(printable(page.title));
    if (year && !`${page.title} ${kind} ${page.description ?? ""}`.includes(year)) continue;

    const info: TitleInfo = {
      title: printable(page.title),
      // The short description is only a fallback: after " by " it holds names, which could pass for genres.
      genres: printable(rules.hasGenre(kind) ? kind : `${kind} ${page.description?.split(" by ")[0] ?? ""}`),
      source: "Wikipedia (CC BY-SA 4.0)",
      // encodeURI keeps "?" and "#", which would cut off titles like "What's Up with Love?".
      url: `https://en.wikipedia.org/wiki/${encodeURI(page.title.replaceAll(" ", "_")).replaceAll("?", "%3F").replaceAll("#", "%23")}`,
      summary: summaryText(text),
    };
    if (normalizeTitle(page.title) === wanted || normalizeTitle(page.title.replace(/\s*\([^)]*\)$/, "")) === wanted) return { found: info, similar };

    const otherNames = names
      .split(/[();,]/)
      .map((part, i) => normalizeTitle(i === 0 ? part : part.trim().replace(/^\p{Lu}\p{Ll}+: /u, "")));
    if (otherNames.includes(wanted)) byOtherName ??= info;
  }
  return byOtherName ? { found: byOtherName, similar } : { similar };
}

/** Picks the film called exactly what was typed from a Wikipedia search (see `pickArticle`). */
export function pickFilm(body: unknown, input: string): { found?: TitleInfo; similar: string[] } {
  return pickArticle(body, input, FILM_ARTICLE);
}

/**
 * Picks the video game called exactly what was typed. Only "... game" sentences count, so "Elden Ring" can't become
 * the film, and board, tabletop and dice games are skipped.
 */
export function pickGame(body: unknown, input: string): { found?: TitleInfo; similar: string[] } {
  return pickArticle(body, input, GAME_ARTICLE);
}

interface TvShow {
  name: string;
  url: string;
  type?: string | null;
  genres?: string[];
  premiered?: string | null;
  summary?: string | null;
}

function seriesTitle(show: TvShow): string {
  return printable(`${show.name}${show.premiered ? ` (${show.premiered.slice(0, 4)})` : ""}`);
}

export function pickSeries(body: unknown, input: string): { found?: TitleInfo; similar: string[] } {
  const shows = (body as Array<{ show: TvShow }>).map((entry) => entry.show);
  const { name, year } = splitYear(input);
  const similar = shows.map(seriesTitle);
  const show = shows.find((s) => normalizeTitle(s.name) === normalizeTitle(name) && (!year || s.premiered?.startsWith(year)));
  if (!show) return { similar };
  return {
    similar,
    found: {
      title: seriesTitle(show),
      genres: printable([show.type ?? "", ...(show.genres ?? [])].join(" ")),
      source: "TVmaze (CC BY-SA 4.0)",
      url: printable(show.url),
      summary: summaryText(show.summary ?? ""),
    },
  };
}
