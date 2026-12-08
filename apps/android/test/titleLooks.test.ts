/// <reference types="node" />
import assert from 'node:assert/strict';
import {it} from 'node:test';
import {GAME_LOOKS, tuneLook} from '@ambientlight/core';
import {DEFAULT_CONFIG, syncOptionsFor} from '@ambientlight/node';
import {AI_PROVIDERS, findFilmAndSeries, findLook, matchTitle, readMatch, tuneTitle, type TitleStore} from '../titleLooks.js';
import {defaults, optionsFor, readSettings} from '../settings.js';

function storage(): TitleStore {
  const records = new Map<string, string>();
  const keys = new Map<string, string>();
  return {
    async read(key) {return records.get(key) ?? null;},
    async write(key, value) {records.set(key, value);},
    async hasKey(key) {return keys.has(key);},
    async saveKey(key, value) {if (value) keys.set(key, value); else keys.delete(key);},
    async readKey(key) {return keys.get(key) ?? null;},
  };
}
const response = (body: unknown, status = 200): typeof fetch => async () => new Response(JSON.stringify(body), {status});
const offline: typeof fetch = async () => {throw Error('offline');};
const game = {query: {pages: [{title: 'DreadOut', index: 1, extract: 'DreadOut is a 2014 Indonesian survival horror video game.'}]}};
const film = {query: {pages: [{title: 'Dune (1984 film)', index: 1, extract: 'Dune is a 1984 American science fiction film.'}]}};
const series = [{show: {name: 'Wednesday', type: 'Scripted', genres: ['Horror'], premiered: '2022-11-23',
  url: 'https://www.tvmaze.com/shows/53647/wednesday', summary: 'A student investigates a mystery.'}}];

it('matches film, series and game independently, never requests AI while searching and reuses cached titles offline', async () => {
  const store = storage();
  const calls: string[] = [];
  const match = await findLook('game', 'DreadOut', store, async url => {calls.push(String(url)); return response(game)(url);});
  assert.equal(match.look, 'game:horror');
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /^https:\/\/en.wikipedia.org/);
  assert.deepEqual(await findLook('game', 'dreadout', store, offline), match);
  await assert.rejects(findLook('film', 'DreadOut', store, offline), /connection/);
  assert.equal((await findLook('film', 'Dune (1984)', store, response(film))).look, 'film:scifi');
  assert.equal((await findLook('series', 'Wednesday', store, response(series))).look, 'film:horror');
  assert.equal(readMatch({...match, info: {...match.info, url: 'file:///private'}}), undefined);
});

it('requires selection for similar titles, distinguishes unknown genre, rate limits and invalid payloads', async () => {
  const store = storage();
  await assert.rejects(findLook('film', 'Dune (2021)', store, response(film)), {similar: ['Dune (1984 film)']});
  assert.equal((await findLook('film','Dune (1984 film)',store,response(film))).look,'film:scifi');
  await assert.rejects(findLook('series', 'Wednesday', store, response([{show: {...series[0]!.show, genres: []}}])), /choose a preset/i);
  await assert.rejects(findLook('game', 'DreadOut', store, response({},429)), /limiting requests/);
  await assert.rejects(findLook('series', 'Wednesday', store, response({})), /unreadable/);
});

it('finds exact films and series together, uses the year, and keeps source-specific matches available offline', async () => {
  const store = storage();
  const calls: string[] = [];
  const show = [{show: {...series[0]!.show, name: 'Dune', premiered: '2000-12-03'}}];
  const send: typeof fetch = async url => {
    calls.push(String(url));
    return Response.json(String(url).includes('tvmaze') ? show : film);
  };
  const both = await findFilmAndSeries('Dune', store, send);
  assert.equal(calls.length, 2);
  assert.deepEqual(both.matches.map(({kind, info}) => [kind, matchTitle(kind, info).look]), [
    ['film', 'film:scifi'],
    ['series', 'film:horror'],
  ]);
  assert.deepEqual(await findFilmAndSeries('Dune', store, offline), both);
  assert.deepEqual((await findFilmAndSeries('Dune (2000)', store, send)).matches.map(match => match.kind), ['series']);
  assert.deepEqual((await findFilmAndSeries('Dune (1984)', store, send)).matches.map(match => match.kind), ['film']);
  const partial = await findFilmAndSeries('Dune', storage(), async url => {
    if (String(url).includes('tvmaze')) throw Error('offline');
    return Response.json(film);
  });
  assert.deepEqual(partial.matches.map(match => match.kind), ['film']);
  assert.deepEqual(partial.unavailable, ['series']);
});

it('keeps suggestions attached to their source and lets each resolve independently', async () => {
  const store = storage();
  const show = [{show: {...series[0]!.show, name: 'Dune', premiered: '2000-12-03'}}];
  const send: typeof fetch = async url => Response.json(String(url).includes('tvmaze') ? show : film);
  const result = await findFilmAndSeries('Dun', store, send);
  assert.deepEqual(result.suggestions, [
    {kind: 'film', title: 'Dune (1984 film)'},
    {kind: 'series', title: 'Dune (2000)'},
  ]);
  for (const {kind, title} of result.suggestions) {
    assert.equal((await findLook(kind, title, store, send)).kind, kind);
  }
  const failed = await findFilmAndSeries('Dun', storage(), offline);
  assert.deepEqual(failed, {matches: [], suggestions: [], unavailable: ['film', 'series']});
});

it('sends only public title data after a tuning request, validates answers and caches per provider', async () => {
  const store = storage();
  const match = await findLook('game', 'DreadOut', store, response(game));
  for (const provider of AI_PROVIDERS) {
    await assert.rejects(tuneTitle(match,provider,store,offline), /key first/);
    await store.saveKey(provider.name,'test-only');
    await assert.rejects(tuneTitle(match,provider,store,response({},401)), /rejected/);
    await assert.rejects(tuneTitle(match,provider,store,response({choices: []})), /unusable/);
    const tuning = await tuneTitle(match,provider,store,async (url, init) => {
      assert.equal(url,provider.url);
      const request = JSON.parse(String(init?.body));
      const payload = JSON.parse(request.messages[1].content);
      assert.deepEqual(Object.keys(payload).sort(), ['base_look','genre','kind','summary','title']);
      assert.equal(request.model,provider.model);
      return response({choices:[{message:{content:JSON.stringify({reason:'The isolated setting is stark.',brightness:'brighter',warmth:'cooler',vividness:'same'})}}]})(url);
    });
    assert.deepEqual(await tuneTitle(match,provider,store,offline),tuning);
    const legacy = {brightness: 30, look: match.look, titleMatch: {...match,tuning}};
    const migrated = readSettings(JSON.stringify(legacy));
    assert.deepEqual(migrated, {settings: {...defaults, ...legacy, brightness: 51}, needsMigration: true});
    const applied = migrated.settings;
    assert.deepEqual(readSettings(JSON.stringify(applied)), {settings: applied, needsMigration: false});
    assert.equal(Math.round(optionsFor(applied).calibration.maxDimming), 30);
    for (const brightness of [50, 100, 150]) {
      const android = optionsFor({...applied, brightness}).calibration;
      const windows = syncOptionsFor({...DEFAULT_CONFIG, brightness}, tuneLook(GAME_LOOKS.horror, tuning));
      assert.deepEqual(android, windows.calibration);
    }
    assert.equal(Math.round(optionsFor({...applied, brightness: 150}).calibration.maxDimming), 89);
    assert.equal(optionsFor(applied).smoothing,optionsFor({...defaults,look: match.look}).smoothing);
    assert.equal(readSettings(JSON.stringify({...applied,look:'none'})).settings.titleMatch,undefined);
    assert.equal(JSON.stringify(applied).includes('test-only'),false);
  }
});

it('times out a provider without caching failure and allows retry', async t => {
  const store = storage(), provider = AI_PROVIDERS[0]!;
  const match = await findLook('game', 'DreadOut', store, response(game));
  await store.saveKey(provider.name,'fixture');
  t.mock.timers.enable({apis:['setTimeout']});
  let started!: () => void;
  const sent = new Promise<void>(resolve => {started = resolve;});
  const request = tuneTitle(match,provider,store,async (_url, init) => {
    started();
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(Error('aborted'))));
  });
  await sent;
  t.mock.timers.tick(10000);
  await assert.rejects(request, /timed out/);
  await assert.rejects(tuneTitle({...match,info:{...match.info,summary:''}},provider,store,offline), /no summary/);
});
