import { isCatalogEvent, newest, references, tag, type CatalogEvent } from '../catalog';
import { ALBUM_KIND, TRACK_KIND, type MusicTarget } from './target';

type Filter = Record<string, unknown>;
/**
 * Injected catalog query. Without `relays` the UI layer uses its current
 * catalog-source options (OUTBOX routing or the configured relays); with
 * `relays` it asks OUTBOX for exactly those hint relays.
 */
export type ResolveQuery = (
  filters: Filter[],
  relays?: string[],
) => Promise<{ events: { event: CatalogEvent }[]; error?: string }>;

export type Resolved =
  | { kind: 'album'; target: MusicTarget; album: CatalogEvent }
  | { kind: 'track'; target: MusicTarget; track: CatalogEvent }
  /** Albums newest first; an empty list means the artist was not found. */
  | { kind: 'artist'; target: MusicTarget; albums: CatalogEvent[] };
export type ResolveResult = { ok: true; value: Resolved } | { ok: false; error: string };

export function targetFilters(target: MusicTarget): Filter[] {
  if (target.kind === 'artist') return [{ kinds: [ALBUM_KIND], authors: [target.pubkey], '#t': ['album'] }];
  return [{ kinds: [target.kind === 'album' ? ALBUM_KIND : TRACK_KIND], authors: [target.pubkey], '#d': [target.d] }];
}

/** Relay answers are untrusted: keep only events that actually match the target. */
function matching(target: MusicTarget, events: unknown[]): CatalogEvent[] {
  return events.filter((e): e is CatalogEvent => {
    if (!isCatalogEvent(e) || e.pubkey !== target.pubkey) return false;
    if (target.kind === 'artist') return e.kind === ALBUM_KIND && e.tags.some((t) => t[0] === 't' && t[1] === 'album');
    return e.kind === (target.kind === 'album' ? ALBUM_KIND : TRACK_KIND) && tag(e, 'd') === target.d;
  });
}

async function fetchMatching(target: MusicTarget, query: ResolveQuery, relays?: string[]) {
  try {
    const result = await query(targetFilters(target), relays);
    return matching(target, (result.events ?? []).map((r) => r?.event));
  } catch {
    return [];
  }
}

/**
 * Look up a deep-link target: the user's catalog source first, then the
 * target's relay hints once if nothing was found there.
 */
export async function resolveTarget(target: MusicTarget, query: ResolveQuery): Promise<ResolveResult> {
  let events = await fetchMatching(target, query);
  if (!events.length && target.relays.length) events = await fetchMatching(target, query, target.relays);
  const latest = [...newest(events).values()];
  if (target.kind === 'artist') {
    if (!latest.length) return { ok: false, error: 'No albums found for this artist.' };
    return { ok: true, value: { kind: 'artist', target, albums: latest.sort((a, b) => b.created_at - a.created_at) } };
  }
  const event = latest[0];
  if (!event) return { ok: false, error: `${target.kind === 'album' ? 'Album' : 'Track'} not found.` };
  return target.kind === 'album'
    ? { ok: true, value: { kind: 'album', target, album: event } }
    : { ok: true, value: { kind: 'track', target, track: event } };
}

/** The newest known album that lists this track in its `a` tags, if any. */
export function albumForTrack(
  track: { pubkey: string; d: string },
  albums: Iterable<CatalogEvent>,
): CatalogEvent | undefined {
  const address = `${TRACK_KIND}:${track.pubkey}:${track.d}`;
  let found: CatalogEvent | undefined;
  for (const album of albums) {
    if (album.kind !== ALBUM_KIND || !references(album).includes(address)) continue;
    if (!found || album.created_at > found.created_at) found = album;
  }
  return found;
}
