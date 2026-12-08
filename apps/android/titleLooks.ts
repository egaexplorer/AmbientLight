import {
  AI_PROVIDERS, FILM_LOOKS, GAME_LOOKS, asTitleTuning, checkTuning, gameLookForGenres,
  lookForGenres, normalizeTitle, pickFilm, pickGame, pickSeries, searchFilmAndSeries, splitYear, tuningRequest,
  TUNING_TIMEOUT_MS, TUNING_VERSION, type AiProvider, type TitleInfo, type TitleKind, type TitleTuning,
} from '@ambientlight/core';
import type {LookId} from './settings';

export type TitleMatch = {kind: TitleKind; info: TitleInfo; look: LookId; tuning?: TitleTuning | undefined};
export interface TitleStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  hasKey(provider: string): Promise<boolean>;
  saveKey(provider: string, value: string): Promise<void>;
  readKey(provider: string): Promise<string | null>;
}

export class LookupError extends Error {
  constructor(message: string, readonly similar: string[] = []) { super(message); }
}

function recommendation(kind: TitleKind, genres: string): LookId | undefined {
  if (kind === 'game') {
    const name = gameLookForGenres(genres);
    return name && `game:${name}`;
  }
  const name = lookForGenres(genres);
  return name && `film:${name}`;
}

export function readMatch(value: unknown): TitleMatch | undefined {
  if (!value || typeof value !== 'object') return;
  const {kind, info, look, tuning} = value as Partial<TitleMatch>;
  if (kind !== 'game' && kind !== 'series' && kind !== 'film') return;
  if (!info || typeof info.title !== 'string' || typeof info.genres !== 'string' ||
      typeof info.source !== 'string' || typeof info.url !== 'string' ||
      !/^https:\/\/(en\.wikipedia\.org\/wiki\/|(?:www\.)?tvmaze\.com\/shows\/)/.test(info.url) ||
      (info.summary !== undefined && typeof info.summary !== 'string')) return;
  if (!look || recommendation(kind, info.genres) !== look) return;
  const validTuning = asTitleTuning(tuning);
  return {kind, info, look, ...(validTuning ? {tuning: validTuning} : {})};
}

async function cached(store: TitleStore, key: string): Promise<unknown> {
  try { return JSON.parse(await store.read(key) ?? 'null'); } catch { return null; }
}

async function remember(store: TitleStore, key: string, value: unknown) {
  // A full cache must not prevent previewing a successful online result.
  await store.write(key, JSON.stringify(value)).catch(() => {});
}

async function requestJson(url: string, init: RequestInit, service: string, timeout: number, send: typeof fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await send(url, {...init, signal: controller.signal});
    if (response.status === 429) throw new LookupError(`${service} is limiting requests. Try again later.`);
    if ([401, 403].includes(response.status)) throw new LookupError(`${service} rejected the request. Check access and try again.`);
    if (!response.ok) throw new LookupError(`${service} returned HTTP ${response.status}. Try again later.`);
    try { return await response.json(); } catch { throw new LookupError(`${service} returned an unreadable result.`); }
  } catch (error) {
    if (error instanceof LookupError) throw error;
    throw new LookupError(controller.signal.aborted ? `${service} timed out. Try again.` : `Couldn’t reach ${service}. Check your connection.`);
  } finally { clearTimeout(timer); }
}

async function lookupTitle(kind: TitleKind, input: string, store: TitleStore, send: typeof fetch) {
  const {name, year} = splitYear(input);
  const normalized = normalizeTitle(name);
  if (!normalized) throw new LookupError('Enter a title to search.');
  const key = JSON.stringify(['title', kind, normalized, year]);
  const hit = readMatch(await cached(store, key));
  if (hit) return {found: hit.info, similar: [], match: hit};
  const service = kind === 'series' ? 'TVmaze' : 'Wikipedia';
  const query = [name, year, kind === 'game' ? 'video game' : 'film'].filter(Boolean).join(' ');
  const url = kind === 'series'
    ? 'https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(name)
    : 'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrlimit=10&prop=description%7Cextracts&exintro=1&explaintext=1&exlimit=max&gsrsearch=' + encodeURIComponent(query);
  const body = await requestJson(url, {headers: {'User-Agent': 'AmbientLight-Android/1.6.1 (film-genre-lookup)'}}, service, 15000, send);
  if (body?.error) throw new LookupError(`${service} declined this search. Try again later.`);
  const pick = kind === 'series' ? pickSeries : kind === 'game' ? pickGame : pickFilm;
  let result: ReturnType<typeof pick>;
  try { result = pick(body, input); } catch { throw new LookupError(`${service} returned an unreadable result.`); }
  const info = result.found;
  const match = info && readMatch({kind, info, look: recommendation(kind, info.genres)});
  if (match) await remember(store, key, match);
  return {...result, match};
}

export function matchTitle(kind: TitleKind, info: TitleInfo): TitleMatch {
  const match = readMatch({kind, info, look: recommendation(kind, info.genres)});
  if (!match) throw new LookupError(`Found ${info.title}, but couldn’t recommend a look. Choose a preset.`);
  return match;
}

export async function findLook(kind: TitleKind, input: string, store: TitleStore, send = fetch): Promise<TitleMatch> {
  const {found, similar, match} = await lookupTitle(kind, input, store, send);
  if (!found) throw new LookupError('No exact match. Try the full title or add a year in parentheses.', [...new Set(similar)].slice(0, 4));
  return match ?? matchTitle(kind, found);
}

export async function findFilmAndSeries(input: string, store: TitleStore, send = fetch) {
  if (!normalizeTitle(splitYear(input).name)) throw new LookupError('Enter a title to search.');
  return searchFilmAndSeries(kind => lookupTitle(kind, input, store, send));
}

export async function tuneTitle(match: TitleMatch, provider: AiProvider, store: TitleStore, send = fetch): Promise<TitleTuning> {
  const {kind, info} = match;
  const key = JSON.stringify(['tuning', TUNING_VERSION, info.url, match.look, provider.name, provider.model]);
  const hit = asTitleTuning(await cached(store, key));
  if (hit) return hit;
  if (!info.summary) throw new LookupError('This source has no summary to tune. You can apply the genre look.');
  const secret = await store.readKey(provider.name);
  if (!secret) throw new LookupError('Save a provider key first.');
  const base = kind === 'game' ? GAME_LOOKS[gameLookForGenres(info.genres)!] : FILM_LOOKS[lookForGenres(info.genres)!];
  const request = tuningRequest({kind, title: info.title, genres: info.genres, summary: info.summary,
    lookName: match.look.slice(match.look.indexOf(':') + 1), look: base});
  const body = await requestJson(provider.url, {
    method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret},
    body: JSON.stringify({model: provider.model, messages: [{role: 'system', content: request.system}, {role: 'user', content: request.user}],
      response_format: {type: 'json_schema', json_schema: {name: request.schemaName, strict: true, schema: request.schema}}}),
  }, provider.name, TUNING_TIMEOUT_MS, send);
  let tuning: TitleTuning;
  try {
    tuning = {...checkTuning(body?.choices?.[0]?.message?.content ?? ''), by: `${provider.name} (${provider.model})`};
  } catch { throw new LookupError('The provider returned an unusable adjustment. You can apply the genre look.'); }
  await remember(store, key, tuning);
  return tuning;
}

export {AI_PROVIDERS};
