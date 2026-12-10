import { describe, expect, it, vi } from 'vitest';
import {
  albumFavorite,
  artistFavorite,
  favoriteKey,
  favoriteStore,
  listFavorites,
  parseFavorites,
  serializeFavorites,
  toggleFavorite,
  trackFavorite,
} from '../favorites';

const author = 'a'.repeat(64);
const track = {
  kind: 36787,
  pubkey: author,
  id: 't1',
  created_at: 5,
  tags: [
    ['d', 'song'],
    ['title', 'Song'],
    ['artist', 'Band'],
    ['url', 'https://stream.wavlake.com/song'],
    ['zap', 'x'],
  ],
};
const album = {
  kind: 34139,
  pubkey: author,
  id: 'r1',
  created_at: 4,
  tags: [
    ['d', 'rel'],
    ['title', 'Release'],
    ['artist', 'Band'],
    ['a', '36787:' + author + ':song'],
    ['h', 'chan'],
    ['zap', 'x'],
  ],
};

describe('favorite items', () => {
  it('builds addressable items from catalog events', () => {
    const t = trackFavorite(track, 10)!;
    expect(t).toMatchObject({ type: 'track', id: '36787:' + author + ':song', addedAt: 10 });
    expect(t.event.tags.map((x) => x[0])).not.toContain('zap');
    const a = albumFavorite(album, 11)!;
    expect(a.id).toBe('34139:' + author + ':rel');
    expect(a.event.tags.filter((x) => x[0] === 'a' || x[0] === 'h')).toHaveLength(2);
    expect(artistFavorite(album, 12)).toEqual({ type: 'artist', id: author, name: 'Band', addedAt: 12 });
  });
  it('rejects events of the wrong kind or without identity', () => {
    expect(trackFavorite(album)).toBeNull();
    expect(albumFavorite(track)).toBeNull();
    expect(artistFavorite({ ...track, tags: [['d', 'x']] })).toBeNull();
    expect(artistFavorite({ ...track, pubkey: 'nope' })).toBeNull();
  });
});

describe('stored document', () => {
  it('round-trips and drops malformed or duplicate entries', () => {
    const good = [trackFavorite(track, 1)!, albumFavorite(album, 2)!, artistFavorite(track, 3)!];
    const raw = JSON.stringify({
      v: 1,
      items: [
        ...good,
        good[0],
        null,
        { type: 'track', id: 'wrong', event: track, addedAt: 1 },
        { type: 'album', id: '36787:' + author + ':song', event: track, addedAt: 1 },
        { type: 'artist', id: author, name: '  ', addedAt: 1 },
        { type: 'artist', id: author, name: 'X' },
        { type: 'song', id: 'x', addedAt: 1 },
        { type: 'track', id: good[0]!.id, event: { ...track, tags: [[1]] }, addedAt: 1 },
      ],
    });
    expect(parseFavorites(raw)).toEqual(good);
    expect(parseFavorites(serializeFavorites(good))).toEqual(good);
  });
  it('treats unreadable documents as empty', () => {
    for (const raw of [null, '', '{', '[]', '{"v":2,"items":[]}', '{"v":1}', 'null'])
      expect(parseFavorites(raw)).toEqual([]);
  });
});

describe('toggle and list', () => {
  it('adds newest first, removes on second toggle and filters by type', () => {
    let items = toggleFavorite([], trackFavorite(track, 0)!, 100);
    items = toggleFavorite(items, artistFavorite(track, 0)!, 200);
    expect(items[0]!.type).toBe('artist');
    expect(items[1]!.addedAt).toBe(100);
    expect(listFavorites(items, 'track').map((i) => i.type)).toEqual(['track']);
    expect(listFavorites(items).map((i) => i.addedAt)).toEqual([200, 100]);
    items = toggleFavorite(items, trackFavorite(track)!);
    expect(items.map(favoriteKey)).toEqual(['artist:' + author]);
  });
});

describe('favoriteStore', () => {
  it('loads before writing and persists toggles', async () => {
    const stored = serializeFavorites([albumFavorite(album, 1)!]);
    const io = { get: vi.fn(async () => stored), set: vi.fn(async (_key: string, _value: string) => undefined) };
    const store = favoriteStore(io, () => undefined);
    expect(await store.toggle(trackFavorite(track)!)).toBe(true);
    expect(io.get).toHaveBeenCalledTimes(1);
    const saved = parseFavorites(io.set.mock.calls[0]![1]);
    expect(saved.map((i) => i.type)).toEqual(['track', 'album']);
    expect(store.has('track:36787:' + author + ':song')).toBe(true);
  });
  it('never overwrites storage it could not read', async () => {
    const io = { get: vi.fn(async () => Promise.reject(new Error('down'))), set: vi.fn() };
    const store = favoriteStore(io, () => undefined);
    await expect(store.load()).rejects.toThrow();
    expect(await store.toggle(trackFavorite(track)!)).toBe(false);
    expect(io.set).not.toHaveBeenCalled();
    expect(store.items).toEqual([]);
  });
  it('reverts a toggle whose write failed', async () => {
    const io = {
      get: vi.fn(async () => null),
      set: vi.fn(async () => Promise.reject(new Error('full'))),
    };
    const changes: number[] = [];
    const store = favoriteStore(io, (items) => changes.push(items.length));
    expect(await store.toggle(trackFavorite(track)!)).toBe(false);
    expect(store.items).toEqual([]);
    expect(changes).toContain(1);
    expect(changes.at(-1)).toBe(0);
  });
});
