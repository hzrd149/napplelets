import { address, compact, isCatalogEvent, tag, type CatalogEvent } from './catalog';

/**
 * Local favorites, persisted as one NAP-STORAGE key. Everything read back is
 * validated; malformed entries are dropped instead of trusted.
 */
export const FAVORITES_KEY = 'favorites';
export type FavoriteType = 'artist' | 'album' | 'track';
export interface ArtistFavorite {
  type: 'artist';
  /** The artist's pubkey (Wavlake signs each artist's releases with their key). */
  id: string;
  name: string;
  addedAt: number;
}
export interface AlbumFavorite {
  type: 'album';
  /** `34139:<pubkey>:<d>` */
  id: string;
  event: CatalogEvent;
  addedAt: number;
}
export interface TrackFavorite {
  type: 'track';
  /** `36787:<pubkey>:<d>` */
  id: string;
  event: CatalogEvent;
  addedAt: number;
}
export type Favorite = ArtistFavorite | AlbumFavorite | TrackFavorite;

const ALBUM = 34139;
const TRACK = 36787;
const hexKey = /^[a-f0-9]{64}$/;
const now = () => Math.floor(Date.now() / 1000);

export const favoriteKey = (item: Pick<Favorite, 'type' | 'id'>) => `${item.type}:${item.id}`;

/** Album tags needed to reopen the release (track refs, channel id) and render it. */
const ALBUM_TAGS = new Set(['d', 'title', 'artist', 'image', 'a', 'h', 't']);
export function compactAlbum(event: CatalogEvent): CatalogEvent {
  const { kind, pubkey, id, created_at } = event;
  return { kind, pubkey, id, created_at, tags: event.tags.filter((t) => ALBUM_TAGS.has(t[0] ?? '')) };
}

function addressable(event: CatalogEvent, kind: number) {
  return event.kind === kind && hexKey.test(event.pubkey) && !!tag(event, 'd');
}
export function artistFavorite(event: CatalogEvent, addedAt = now()): ArtistFavorite | null {
  const name = tag(event, 'artist').trim();
  return hexKey.test(event.pubkey) && name ? { type: 'artist', id: event.pubkey, name, addedAt } : null;
}
export function albumFavorite(event: CatalogEvent, addedAt = now()): AlbumFavorite | null {
  return addressable(event, ALBUM)
    ? { type: 'album', id: address(event), event: compactAlbum(event), addedAt }
    : null;
}
export function trackFavorite(event: CatalogEvent, addedAt = now()): TrackFavorite | null {
  return addressable(event, TRACK)
    ? { type: 'track', id: address(event), event: compact(event), addedAt }
    : null;
}

/** Validate one stored entry; returns a clean copy or null. */
export function validFavorite(value: unknown): Favorite | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const addedAt = v.addedAt;
  if (typeof addedAt !== 'number' || !Number.isFinite(addedAt) || addedAt < 0) return null;
  if (typeof v.id !== 'string') return null;
  if (v.type === 'artist') {
    if (!hexKey.test(v.id) || typeof v.name !== 'string' || !v.name.trim()) return null;
    return { type: 'artist', id: v.id, name: v.name.trim(), addedAt };
  }
  if (v.type !== 'album' && v.type !== 'track') return null;
  const event = v.event;
  const kind = v.type === 'album' ? ALBUM : TRACK;
  if (!isCatalogEvent(event) || !addressable(event, kind) || address(event) !== v.id) return null;
  return v.type === 'album'
    ? { type: 'album', id: v.id, event: compactAlbum(event), addedAt }
    : { type: 'track', id: v.id, event: compact(event), addedAt };
}

/** Parse the stored `{ v: 1, items }` document; anything unreadable yields []. */
export function parseFavorites(raw: string | null | undefined): Favorite[] {
  if (!raw) return [];
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    return [];
  }
  const { v, items } = (doc ?? {}) as { v?: unknown; items?: unknown };
  if (v !== 1 || !Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: Favorite[] = [];
  for (const entry of items) {
    const item = validFavorite(entry);
    if (!item || seen.has(favoriteKey(item))) continue;
    seen.add(favoriteKey(item));
    out.push(item);
  }
  return out;
}
export const serializeFavorites = (items: Favorite[]) => JSON.stringify({ v: 1, items });

export const hasFavorite = (items: Favorite[], key: string) => items.some((i) => favoriteKey(i) === key);

/** Remove the item if present, otherwise add it stamped with `addedAt`. */
export function toggleFavorite(items: Favorite[], item: Favorite, addedAt = now()): Favorite[] {
  const key = favoriteKey(item);
  return hasFavorite(items, key)
    ? items.filter((i) => favoriteKey(i) !== key)
    : [{ ...item, addedAt }, ...items];
}

/** Favorites of one type (or all), newest first. */
export function listFavorites(items: Favorite[], type: FavoriteType | 'all' = 'all'): Favorite[] {
  return items.filter((i) => type === 'all' || i.type === type).sort((a, b) => b.addedAt - a.addedAt);
}

export interface FavoriteIO {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
}

/**
 * Storage-backed favorites. Writes never run before a successful load, so a
 * failed read can not overwrite the stored list; a failed write re-reads the
 * stored truth instead of keeping unsaved state.
 */
export function favoriteStore(io: FavoriteIO, onChange: (items: Favorite[]) => void) {
  let items: Favorite[] = [];
  let ready: Promise<void> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  async function read() {
    items = parseFavorites(await io.get(FAVORITES_KEY));
    onChange(items);
  }
  function load() {
    ready ??= read().catch((error: unknown) => {
      ready = undefined;
      throw error;
    });
    return ready;
  }
  async function toggle(item: Favorite): Promise<boolean> {
    try {
      await load();
    } catch {
      return false;
    }
    const key = favoriteKey(item);
    const prior = items.find((i) => favoriteKey(i) === key);
    items = toggleFavorite(items, item);
    onChange(items);
    const value = serializeFavorites(items);
    const write = queue.then(() => io.set(FAVORITES_KEY, value));
    queue = write.catch(() => undefined);
    try {
      await write;
      return true;
    } catch {
      // Undo the unsaved change, then prefer whatever storage actually holds.
      const rest = items.filter((i) => favoriteKey(i) !== key);
      items = prior ? [prior, ...rest] : rest;
      onChange(items);
      await read().catch(() => undefined);
      return false;
    }
  }
  return {
    load,
    toggle,
    has: (key: string) => hasFavorite(items, key),
    get items() {
      return items;
    },
  };
}
