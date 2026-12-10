// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import page from '../../index.html?raw';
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

const { get, set } = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('@napplelets/theme-dsui', () => ({ installThemeClient: () => ({ close: vi.fn() }) }));
vi.mock('@napplet/sdk', () => ({
  outbox: {
    query: async (filters: { kinds: number[] }[]) => ({
      events: (filters[0]?.kinds[0] === 34139 ? [album] : [track]).map((event) => ({ event })),
    }),
  },
  mediaCreateSession: vi.fn(async () => ({ sessionId: 's' })),
  mediaDestroySession: vi.fn(),
  mediaSendCommand: vi.fn(),
  mediaOnState: () => ({ close: vi.fn() }),
  mediaOnEnded: () => ({ close: vi.fn() }),
  mediaOnCapabilities: () => ({ close: vi.fn() }),
  mediaOnCommand: () => ({ close: vi.fn() }),
  resourceBytes: vi.fn(),
  storageGetItem: get,
  storageSetItem: set,
  common: { getProfile: vi.fn(async () => ({ ok: false })) },
}));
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

describe('favorites UI', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    get.mockResolvedValue(null);
    set.mockResolvedValue(undefined);
    document.body.innerHTML = new DOMParser().parseFromString(page, 'text/html').body.innerHTML;
  });
  const $ = <T extends HTMLElement = HTMLButtonElement>(s: string) => document.querySelector<T>(s)!;
  async function openAlbum(domains: Record<string, object>) {
    vi.stubGlobal('napplet', { outbox: {}, media: {}, ...domains });
    await import('../main');
    $('#releases button').click();
    await vi.waitFor(() => expect(document.querySelectorAll('#tracks li')).toHaveLength(1));
  }
  it('stars album, artist and song into storage and lists them', async () => {
    await openAlbum({ storage: {} });
    $('#fav-album').click();
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    $('#fav-artist').click();
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(2));
    $('#tracks .star').click();
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(3));
    const saved = parseFavorites(set.mock.calls[2]![1] as string);
    expect(saved.map((i) => i.type).sort()).toEqual(['album', 'artist', 'track']);
    expect($('#fav-album').getAttribute('aria-pressed')).toBe('true');
    $('#tab-favorites').click();
    expect(document.body.dataset.lib).toBe('favorites');
    expect(document.querySelectorAll('#fav-items li')).toHaveLength(3);
    $<HTMLButtonElement>('#fav-types [data-type="track"]').click();
    expect(document.querySelectorAll('#fav-items li')).toHaveLength(1);
    $('#fav-play').click();
    expect(document.querySelectorAll('#pl-items li')).toHaveLength(1);
    expect($('#fav-current').getAttribute('aria-pressed')).toBe('true');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }));
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(4));
    expect(document.querySelectorAll('#fav-items li')).toHaveLength(0);
  });
  it('hides every favorite control without storage', async () => {
    await openAlbum({});
    expect($('#fav-album').hidden).toBe(true);
    expect($('#fav-artist').hidden).toBe(true);
    expect($('#tracks .star').hidden).toBe(true);
    expect($('#tab-favorites').hidden).toBe(true);
    expect($('#lib-switch').hidden).toBe(true);
    expect(get).not.toHaveBeenCalledWith('favorites');
  });
});
