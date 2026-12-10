import { expect, it, vi } from 'vitest';

vi.mock('@napplet/sdk', () => ({
  config: {},
  storageGetItem: vi.fn(),
  storageSetItem: vi.fn(),
  storageRemoveItem: vi.fn(),
}));
import type { CatalogEvent } from '../catalog';
import { albumForTrack, resolveTarget, targetFilters, type ResolveQuery } from '../share/resolve';
import type { MusicTarget } from '../share/target';

const PK = 'c'.repeat(64);
const OTHER = 'd'.repeat(64);
let n = 0;
const ev = (kind: number, d: string, extra: Partial<CatalogEvent> = {}, tags: string[][] = []): CatalogEvent => ({
  kind,
  pubkey: PK,
  id: String(++n).padStart(64, '0'),
  created_at: 100,
  tags: [['d', d], ...tags],
  ...extra,
});
const result = (...events: unknown[]) => ({ events: events.map((event) => ({ event: event as CatalogEvent })) });

const album: MusicTarget = { kind: 'album', pubkey: PK, d: 'alb', relays: ['wss://hint.example.com'] };
const track: MusicTarget = { kind: 'track', pubkey: PK, d: 'trk', relays: [] };
const artist: MusicTarget = { kind: 'artist', pubkey: PK, relays: ['wss://hint.example.com'] };

it('builds address and artist filters', () => {
  expect(targetFilters(album)).toEqual([{ kinds: [34139], authors: [PK], '#d': ['alb'] }]);
  expect(targetFilters(track)).toEqual([{ kinds: [36787], authors: [PK], '#d': ['trk'] }]);
  expect(targetFilters(artist)).toEqual([{ kinds: [34139], authors: [PK], '#t': ['album'] }]);
});

it('uses the catalog source first and picks the newest matching version', async () => {
  const old = ev(34139, 'alb', { created_at: 1 });
  const fresh = ev(34139, 'alb', { created_at: 2 });
  const query = vi.fn<ResolveQuery>(async () => result(old, fresh, ev(34139, 'other'), { bogus: true }));
  const resolved = await resolveTarget(album, query);
  expect(resolved).toEqual({ ok: true, value: { kind: 'album', target: album, album: fresh } });
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0]![1]).toBeUndefined();
});

it('falls back once to relay hints when the catalog source has nothing', async () => {
  const hit = ev(34139, 'alb');
  const query = vi.fn<ResolveQuery>(async (_f, relays) => (relays ? result(hit) : result()));
  expect(await resolveTarget(album, query)).toMatchObject({ ok: true, value: { album: hit } });
  expect(query.mock.calls.map((c) => c[1])).toEqual([undefined, ['wss://hint.example.com']]);
});

it('treats a throwing catalog query as empty, and reports not found without hints', async () => {
  const query = vi.fn<ResolveQuery>(async () => {
    throw new Error('offline');
  });
  expect(await resolveTarget(track, query)).toEqual({ ok: false, error: 'Track not found.' });
  expect(query).toHaveBeenCalledTimes(1);
});

it('ignores events from the wrong author, kind or d', async () => {
  const query: ResolveQuery = async () =>
    result(ev(34139, 'trk'), ev(36787, 'trk', { pubkey: OTHER }), ev(36787, 'nope'));
  expect(await resolveTarget(track, query)).toEqual({ ok: false, error: 'Track not found.' });
});

it('resolves an artist to their albums, newest first, keeping only album-tagged releases', async () => {
  const a = ev(34139, 'a', { created_at: 5 }, [['t', 'album']]);
  const b = ev(34139, 'b', { created_at: 9 }, [['t', 'album']]);
  const notAlbum = ev(34139, 'c', {}, [['t', 'single']]);
  const query: ResolveQuery = async () => result(a, b, notAlbum);
  expect(await resolveTarget(artist, query)).toEqual({
    ok: true,
    value: { kind: 'artist', target: artist, albums: [b, a] },
  });
  expect(await resolveTarget(artist, async () => result())).toEqual({
    ok: false,
    error: 'No albums found for this artist.',
  });
});

it('finds the newest known album that references a track', () => {
  const ref = ['a', `36787:${PK}:trk`];
  const older = ev(34139, 'x', { created_at: 1 }, [ref]);
  const newer = ev(34139, 'y', { created_at: 3 }, [ref]);
  const unrelated = ev(34139, 'z', { created_at: 9 });
  const t = { pubkey: PK, d: 'trk' };
  expect(albumForTrack(t, [older, unrelated, newer])).toBe(newer);
  expect(albumForTrack(t, [unrelated])).toBeUndefined();
});
