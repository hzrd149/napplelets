import { expect, it, vi } from 'vitest';
import type { CatalogEvent } from '../catalog';
import { createReleases, type OutboxQuery } from '../state/releases';

const author = 'b'.repeat(64);
const album = (d: string, created_at = 1): CatalogEvent => ({
  kind: 34139,
  pubkey: author,
  id: d,
  created_at,
  tags: [
    ['d', d],
    ['t', 'album'],
  ],
});
const reply = (events: CatalogEvent[]) => ({ events: events.map((event) => ({ event })) });
const settings = { source: 'relays' as const, relays: ['wss://other.example'] };

function deferred() {
  let resolve!: (value: ReturnType<typeof reply>) => void;
  const promise = new Promise<ReturnType<typeof reply>>((r) => (resolve = r));
  return { promise, resolve };
}

it('keeps Load more busy while the new source loads, despite a stale page finishing (bug 5)', async () => {
  const old = deferred();
  const fresh = deferred();
  const query = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
  const catalog = createReleases(query as unknown as OutboxQuery, true);
  void catalog.browse();
  catalog.reset(settings);
  const page = catalog.browse();
  expect(catalog.get().loading).toBe(true);
  old.resolve(reply([album('stale')]));
  await Promise.resolve();
  await Promise.resolve();
  expect(catalog.get().loading).toBe(true);
  expect(catalog.get().releases.size).toBe(0);
  fresh.resolve(reply([album('new')]));
  expect(await page).toBe(1);
  expect(catalog.get()).toMatchObject({ loading: false, status: '1 releases' });
  expect([...catalog.get().releases.values()].map((e) => e.id)).toEqual(['new']);
});

it('drops artist releases and album refreshes from a source that was replaced (bug 6)', async () => {
  const artist = deferred();
  const refresh = deferred();
  const query = vi.fn().mockReturnValueOnce(artist.promise).mockReturnValueOnce(refresh.promise);
  const catalog = createReleases(query as unknown as OutboxQuery, true);
  const loading = catalog.loadArtist(author);
  const stored = album('rel', 1);
  const fresh = catalog.freshAlbum(stored, `34139:${author}:rel`);
  catalog.reset(settings);
  artist.resolve(reply([album('from-old-source')]));
  refresh.resolve(reply([album('rel', 2)]));
  await loading;
  expect(await fresh).toBeUndefined();
  expect(catalog.get().releases.size).toBe(0);
});

it('merges artist releases and finds a newer album from the current source', async () => {
  const query = vi
    .fn()
    .mockResolvedValueOnce(reply([album('x')]))
    .mockResolvedValueOnce(reply([album('rel', 2)]));
  const catalog = createReleases(query as unknown as OutboxQuery, true);
  await catalog.loadArtist(author);
  expect(catalog.get().releases.size).toBe(1);
  expect((await catalog.freshAlbum(album('rel', 1), `34139:${author}:rel`))?.created_at).toBe(2);
  // Every catalog query shares the live options object.
  expect(query.mock.calls[0]![1]).toBe(catalog.options);
});
