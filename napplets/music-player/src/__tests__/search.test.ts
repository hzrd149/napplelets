// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import type { CatalogEvent } from '../catalog';
import {
  fold,
  groupResults,
  judge,
  matches,
  parseTerms,
  searchFilters,
  sourceKey,
  supportCache,
} from '../search';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@napplet/sdk', () => ({ outbox: { query } }));
import { createSearchView, type SearchDeps } from '../search-view';

const artistKey = 'a'.repeat(64);
const otherKey = 'b'.repeat(64);
let at = 100;
const ev = (kind: number, d: string, tags: string[][], pubkey = artistKey, created_at = at++): CatalogEvent => ({
  kind,
  pubkey,
  id: d + ':' + created_at,
  created_at,
  tags: [['d', d], ...tags],
});
const album = (d: string, title: string, artist: string, pubkey = artistKey) =>
  ev(34139, d, [['title', title], ['artist', artist], ['t', 'album']], pubkey);
const track = (d: string, title: string, artist: string, albumName = '') =>
  ev(36787, d, [
    ['title', title],
    ['artist', artist],
    ['album', albumName],
    ['url', 'https://stream.example/' + d],
    ['duration', '200'],
  ]);

/* ------------------------------------------------------------ helpers */

it('parses terms case- and accent-insensitively and requires all of them', () => {
  expect(parseTerms('  "Beyoncé"  LOVE, love ')).toEqual(['beyonce', 'love']);
  expect(fold('Ñandú')).toBe('nandu');
  const hit = track('t1', 'Crazy in Love', 'Beyoncé', 'Dangerously');
  expect(matches(hit, parseTerms('beyonce love'))).toBe(true);
  expect(matches(hit, parseTerms('dangerously'))).toBe(true);
  expect(matches(hit, parseTerms('beyonce hate'))).toBe(false);
});

it('builds album and track filters carrying the NIP-50 search field', () => {
  expect(searchFilters(' zaza ')).toEqual([
    { kinds: [34139], '#t': ['album'], search: 'zaza', limit: 30 },
    { kinds: [36787], search: 'zaza', limit: 30 },
  ]);
  expect(sourceKey({})).toBe('shell');
  expect(sourceKey({ relays: ['wss://b/', 'wss://a/'] })).toBe('wss://a/ wss://b/');
});

it('verifies, dedupes and groups hits into artists, albums and songs', () => {
  const old = album('al', 'Zaza Nights', 'Zaza');
  const fresh = { ...old, id: 'newer', created_at: old.created_at + 50 };
  const groups = groupResults(
    [
      old,
      fresh,
      track('t1', 'Zaza', 'Someone Else'),
      track('t2', 'Midnight', 'Zaza', 'Zaza Nights'),
      album('x', 'Unrelated', 'Nobody', otherKey),
    ],
    parseTerms('zaza'),
  );
  expect(groups.received).toBe(5);
  expect(groups.verified).toBe(3);
  expect(groups.albums.map((e) => e.id)).toEqual(['newer']);
  expect(groups.tracks.map((e) => tag(e))).toEqual(['t2', 't1']);
  // "Someone Else" sang a song called Zaza: not an artist hit.
  expect(groups.artists.map((a) => a.name)).toEqual(['Zaza']);
});
const tag = (e: CatalogEvent) => e.tags.find((t) => t[0] === 'd')![1];

it('judges NIP-50 support from verified results and remembers it per source', () => {
  expect(judge(5, 2)).toBe('supported');
  expect(judge(5, 0)).toBe('unsupported');
  expect(judge(0, 0)).toBe('empty');
  expect(judge(0, 0, true)).toBe('failed');
  const cache = supportCache();
  cache.record('shell', 'empty');
  cache.record('shell', 'failed');
  expect(cache.get('shell')).toBeUndefined();
  cache.record('shell', 'unsupported');
  expect(cache.get('shell')).toBe(false);
  cache.record('shell', 'supported');
  cache.record('shell', 'unsupported');
  expect(cache.get('shell')).toBe(true);
});

/* --------------------------------------------------------------- view */

const MARKUP = `
  <input id="search" type="search" />
  <div id="search-note" hidden><span id="search-text"></span><button id="search-action" hidden></button></div>
  <div id="releases"></div>
  <ul id="search-results" hidden></ul>`;

interface Harness {
  deps: SearchDeps;
  loaded: CatalogEvent[];
  older: CatalogEvent[][];
  version: { value: number };
}
function harness(options: SearchDeps['options'] = { timeoutMs: 8000 }): Harness {
  const loaded = [album('l1', 'First Light', 'Aurora'), album('l2', 'Second Wind', 'Boreal')];
  const older: CatalogEvent[][] = [];
  const version = { value: 0 };
  const el = (tagName: string, className = '', value = '') => {
    const element = document.createElement(tagName);
    element.className = className;
    element.textContent = value;
    return element;
  };
  const deps: SearchDeps = {
    options,
    version: () => version.value,
    releases: () => loaded.values(),
    loadMore: vi.fn(async () => {
      const page = older.shift() ?? [];
      loaded.push(...page);
      return page.length;
    }),
    canLoadMore: () => older.length > 0,
    showReleases: vi.fn(),
    openAlbum: vi.fn(),
    showArtist: vi.fn(),
    play: vi.fn(),
    enqueue: vi.fn(),
    canPlay: () => true,
    icon: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    iconButton: (_id, label, action) => {
      const b = el('button', 'icon') as HTMLButtonElement;
      b.setAttribute('aria-label', label);
      b.onclick = action;
      return b;
    },
    starButton: (label) => {
      const b = el('button', 'star') as HTMLButtonElement;
      b.setAttribute('aria-label', label);
      return b;
    },
    text: el,
  };
  return { deps, loaded, older, version };
}
const input = () => document.querySelector<HTMLInputElement>('#search')!;
const note = () => document.querySelector('#search-text')!.textContent ?? '';
function search(value: string) {
  input().value = value;
  input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
}
const reply = (events: CatalogEvent[]) => ({ events: events.map((event) => ({ event })) });

beforeEach(() => {
  query.mockReset();
  document.body.innerHTML = MARKUP;
  vi.stubGlobal('napplet', { outbox: {} });
});

it('searches shell-routed relays with no relay list and renders grouped results', async () => {
  const { deps } = harness();
  const view = createSearchView(deps);
  query.mockResolvedValue(reply([album('z', 'Zaza Nights', 'Zaza'), track('zt', 'Zaza', 'Other')]));
  search('Zaza');
  await vi.waitFor(() => expect(document.querySelector('#search-results')!.hasAttribute('hidden')).toBe(false));
  expect(query).toHaveBeenCalledTimes(1);
  const [filters, options] = query.mock.calls[0]!;
  expect(filters).toEqual(searchFilters('Zaza'));
  expect(options).toEqual({ timeoutMs: 8000 });
  expect(options).not.toHaveProperty('relays');
  const groups = [...document.querySelectorAll('#search-results .group')].map((g) => g.textContent);
  expect(groups).toEqual(['Artists · 1', 'Albums · 1', 'Songs · 1']);
  expect(document.querySelector('#releases')!.hasAttribute('hidden')).toBe(true);

  const rows = document.querySelectorAll<HTMLButtonElement>('#search-results .row .main');
  rows[1]!.click();
  expect(deps.openAlbum).toHaveBeenCalledWith(expect.objectContaining({ kind: 34139 }));
  rows[2]!.click();
  expect(deps.play).toHaveBeenCalledWith(expect.objectContaining({ kind: 36787 }));
  document.querySelector<HTMLButtonElement>('#search-results [aria-label="Add to playlist"]')!.click();
  expect(deps.enqueue).toHaveBeenCalledTimes(1);
  rows[0]!.click();
  expect(deps.showArtist).toHaveBeenCalledWith(artistKey, 'Zaza');
  // Opening the artist leaves the results for the release grid.
  expect(document.querySelector('#search-results')!.hasAttribute('hidden')).toBe(true);

  // Clearing the input restores the browse view.
  search('Zaza');
  await vi.waitFor(() => expect(document.querySelector('#search-results')!.hasAttribute('hidden')).toBe(false));
  input().value = '';
  view.onInput();
  expect(document.querySelector('#search-results')!.hasAttribute('hidden')).toBe(true);
  expect(document.querySelector('#search-note')!.hasAttribute('hidden')).toBe(true);
});

it('passes the selected catalog relays to the search query', async () => {
  const relays = ['wss://relay.one/', 'wss://relay.two/'];
  createSearchView(harness({ relays, timeoutMs: 5000 }).deps);
  query.mockResolvedValue(reply([track('zt', 'Zaza', 'Zaza')]));
  search('zaza');
  await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));
  expect(query.mock.calls[0]![1]).toEqual({ relays, timeoutMs: 5000 });
  expect(query.mock.calls[0]![0][0].search).toBe('zaza');
});

it('falls back to scanning older releases when the relay ignores search', async () => {
  const h = harness();
  createSearchView(h.deps);
  h.older.push(
    [album('o1', 'Nothing Here', 'Someone')],
    [album('o2', 'Zaza Nights', 'Zaza')],
    [album('o3', 'Later', 'Else')],
  );
  // The relay ignored `search` and returned the newest albums, none matching.
  query.mockResolvedValue(reply([album('n1', 'Unrelated', 'Nobody'), album('n2', 'Other', 'Nobody')]));
  search('zaza');
  await vi.waitFor(() => expect(note()).toContain('1 match from 4 loaded releases'));
  expect(note()).toContain("isn't supported");
  // It paged until a match turned up, then stopped and offers more.
  expect(h.deps.loadMore).toHaveBeenCalledTimes(2);
  expect(document.querySelector('#search-action')!.textContent).toBe('Load more');
  expect(document.querySelector('#search-results')!.hasAttribute('hidden')).toBe(true);

  // The verdict is remembered for this source: the next search skips the network.
  search('later');
  await vi.waitFor(() => expect(note()).toContain('1 match from 5 loaded releases'));
  expect(query).toHaveBeenCalledTimes(1);
});

it('reports what it scanned when nothing matches, and Stop halts the scan', async () => {
  const h = harness();
  createSearchView(h.deps);
  query.mockResolvedValue(reply([]));
  let release!: (n: number) => void;
  h.older.push([album('o1', 'Nope', 'Nobody')], [album('o2', 'Nope', 'Nobody')]);
  h.deps.loadMore = vi.fn(
    () =>
      new Promise<number>((resolve) => {
        release = (n) => {
          h.loaded.push(...(h.older.shift() ?? []));
          resolve(n);
        };
      }),
  );
  search('zaza');
  await vi.waitFor(() => expect(note()).toContain('searching older releases… 2 scanned'));
  expect(note()).toContain('No full-text results');
  document.querySelector<HTMLButtonElement>('#search-action')!.click();
  expect(note()).toContain('no matches in 2 loaded releases');
  expect(document.querySelector('#search-action')!.textContent).toBe('Keep searching');
  release(1);
  await Promise.resolve();
  expect(h.deps.loadMore).toHaveBeenCalledTimes(1);
});

it('discards a stale query when a newer one or a source change arrives', async () => {
  const h = harness();
  createSearchView(h.deps);
  let first!: (value: unknown) => void;
  query.mockImplementationOnce(() => new Promise((resolve) => (first = resolve)));
  query.mockResolvedValueOnce(reply([track('b', 'Boreal Song', 'Boreal')]));
  search('zaza');
  search('boreal');
  await vi.waitFor(() => expect(document.querySelectorAll('#search-results .row')).toHaveLength(2));
  first(reply([track('z', 'Zaza', 'Zaza')]));
  await new Promise((r) => setTimeout(r, 0));
  expect(document.querySelector('#search-results')!.textContent).not.toContain('Zaza');

  // A source change while a query is in flight drops its results too.
  let pending!: (value: unknown) => void;
  query.mockImplementationOnce(() => new Promise((resolve) => (pending = resolve)));
  search('aurora');
  h.version.value++;
  pending(reply([track('a', 'Aurora', 'Aurora')]));
  await new Promise((r) => setTimeout(r, 0));
  expect(document.querySelector('#search-results')!.textContent).not.toContain('Aurora');
});

it('debounces typing and only searches from two characters', async () => {
  vi.useFakeTimers();
  try {
    const { deps } = harness();
    const view = createSearchView(deps);
    query.mockResolvedValue(reply([]));
    input().value = 'z';
    view.onInput();
    vi.advanceTimersByTime(1000);
    expect(query).not.toHaveBeenCalled();
    input().value = 'za';
    view.onInput();
    input().value = 'zaz';
    view.onInput();
    expect(deps.showReleases).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(499);
    expect(query).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]![0][1].search).toBe('zaz');
  } finally {
    vi.useRealTimers();
  }
});
