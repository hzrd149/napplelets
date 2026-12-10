import { afterEach, expect, it, vi } from 'vitest';
import type { CatalogEvent } from '../catalog';
import { searchFilters } from '../search';
import type { OutboxQuery, QueryOptions } from '../state/releases';
import { createSearch, DEBOUNCE_MS } from '../state/search';

const artistKey = 'a'.repeat(64);
let at = 100;
const ev = (kind: number, d: string, tags: string[][], created_at = at++): CatalogEvent => ({
  kind,
  pubkey: artistKey,
  id: d + ':' + created_at,
  created_at,
  tags: [['d', d], ...tags],
});
const album = (d: string, title: string, artist: string) =>
  ev(34139, d, [
    ['title', title],
    ['artist', artist],
    ['t', 'album'],
  ]);
const track = (d: string, title: string, artist: string) =>
  ev(36787, d, [
    ['title', title],
    ['artist', artist],
    ['url', 'https://stream.example/' + d],
  ]);
const reply = (events: CatalogEvent[]) => ({ events: events.map((event) => ({ event })) });

function harness(options: QueryOptions = { timeoutMs: 8000 }) {
  const loaded = [album('l1', 'First Light', 'Aurora'), album('l2', 'Second Wind', 'Boreal')];
  const older: CatalogEvent[][] = [];
  const version = { value: 0 };
  const query = vi.fn();
  const deps = {
    query: query as unknown as OutboxQuery,
    options,
    version: () => version.value,
    releases: () => loaded.values(),
    loadMore: vi.fn(async () => {
      const page = older.shift() ?? [];
      loaded.push(...page);
      return page.length;
    }),
    canLoadMore: () => older.length > 0,
  };
  const search = createSearch(deps);
  const note = () => search.get().note?.text ?? '';
  return { search, deps, query, loaded, older, version, note };
}

afterEach(() => vi.useRealTimers());

it('searches shell-routed relays with no relay list and groups the results', async () => {
  const { search, query } = harness();
  query.mockResolvedValue(reply([album('z', 'Zaza Nights', 'Zaza'), track('zt', 'Zaza', 'Other')]));
  search.submit('Zaza');
  await vi.waitFor(() => expect(search.get().groups).not.toBeNull());
  const [filters, options] = query.mock.calls[0]!;
  expect(filters).toEqual(searchFilters('Zaza'));
  expect(options).toEqual({ timeoutMs: 8000 });
  const groups = search.get().groups!;
  expect([groups.artists.length, groups.albums.length, groups.tracks.length]).toEqual([1, 1, 1]);
  expect(search.get().note?.text).toBe('2 results');
  // Clearing the input restores the browse view.
  search.onInput('');
  expect(search.get()).toEqual({ note: null, groups: null });
});

it('passes the selected catalog relays to the search query', async () => {
  const relays = ['wss://relay.one/', 'wss://relay.two/'];
  const { search, query } = harness({ relays, timeoutMs: 5000 });
  query.mockResolvedValue(reply([track('zt', 'Zaza', 'Zaza')]));
  search.submit('zaza');
  await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));
  expect(query.mock.calls[0]![1]).toEqual({ relays, timeoutMs: 5000 });
});

it('falls back to scanning older releases when the relay ignores search, and remembers that', async () => {
  const h = harness();
  h.older.push(
    [album('o1', 'Nothing Here', 'Someone')],
    [album('o2', 'Zaza Nights', 'Zaza')],
    [album('o3', 'Later', 'Else')],
  );
  h.query.mockResolvedValue(
    reply([album('n1', 'Unrelated', 'Nobody'), album('n2', 'Other', 'Nobody')]),
  );
  h.search.submit('zaza');
  await vi.waitFor(() => expect(h.note()).toContain('1 match from 4 loaded releases'));
  expect(h.note()).toContain("isn't supported");
  expect(h.deps.loadMore).toHaveBeenCalledTimes(2);
  expect(h.search.get().note?.action?.label).toBe('Load more');
  expect(h.search.get().groups).toBeNull();

  h.search.submit('later');
  await vi.waitFor(() => expect(h.note()).toContain('1 match from 5 loaded releases'));
  expect(h.query).toHaveBeenCalledTimes(1);
});

it('reports what it scanned when nothing matches, and Stop halts the scan', async () => {
  const h = harness();
  h.query.mockResolvedValue(reply([]));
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
  h.search.submit('zaza');
  await vi.waitFor(() => expect(h.note()).toContain('searching older releases… 2 scanned'));
  expect(h.note()).toContain('No full-text results');
  h.search.get().note!.action!.run();
  expect(h.note()).toContain('no matches in 2 loaded releases');
  expect(h.search.get().note?.action?.label).toBe('Keep searching');
  release(1);
  await Promise.resolve();
  expect(h.deps.loadMore).toHaveBeenCalledTimes(1);
});

it('discards a stale query when a newer one or a source change arrives', async () => {
  const h = harness();
  let first!: (value: unknown) => void;
  h.query.mockImplementationOnce(() => new Promise((resolve) => (first = resolve)));
  h.query.mockResolvedValueOnce(reply([track('b', 'Boreal Song', 'Boreal')]));
  h.search.submit('zaza');
  h.search.submit('boreal');
  await vi.waitFor(() => expect(h.search.get().groups?.tracks).toHaveLength(1));
  first(reply([track('z', 'Zaza', 'Zaza')]));
  await new Promise((r) => setTimeout(r, 0));
  expect(h.search.get().groups!.tracks[0]!.id).toContain('b:');

  let pending!: (value: unknown) => void;
  h.query.mockImplementationOnce(() => new Promise((resolve) => (pending = resolve)));
  h.search.submit('aurora');
  h.version.value++;
  pending(reply([track('a', 'Aurora', 'Aurora')]));
  await new Promise((r) => setTimeout(r, 0));
  expect(JSON.stringify(h.search.get().groups)).not.toContain('Aurora');
});

it('debounces typing and only searches from two characters', () => {
  vi.useFakeTimers();
  const { search, query } = harness();
  query.mockResolvedValue(reply([]));
  search.onInput('z');
  vi.advanceTimersByTime(1000);
  expect(query).not.toHaveBeenCalled();
  search.onInput('za');
  search.onInput('zaz');
  vi.advanceTimersByTime(DEBOUNCE_MS - 1);
  expect(query).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0]![0][1].search).toBe('zaz');
});
