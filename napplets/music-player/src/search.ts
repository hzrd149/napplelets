import { newest, tag, type CatalogEvent } from './catalog';

/**
 * NIP-50 full-text catalog search: pure helpers.
 *
 * The napplet cannot read a relay's NIP-11 `supported_nips` (no direct network),
 * so support is judged from the results: every returned event is checked
 * client-side against the query terms. A relay without NIP-50 either rejects
 * the REQ (strfry: `CLOSED bad req: unrecognised filter item: search`, so the
 * query comes back empty) or ignores `search` and returns unrelated events.
 */

export const ALBUM_KIND = 34139;
export const TRACK_KIND = 36787;
export const SEARCH_LIMIT = 30;

/**
 * A NIP-01 filter plus the NIP-50 `search` field. The SDK's `NostrFilter` type
 * has no `search` key (only `#x` index keys), so a fresh literal with `search`
 * fails the excess-property check; a type alias (not an interface) stays
 * assignable to it. NAP-OUTBOX forwards filter objects to relays unchanged.
 */
export type SearchFilter = {
  kinds: number[];
  search: string;
  limit: number;
  '#t'?: string[];
};

/** Lowercase, strip diacritics, so "Beyoncé" matches "beyonce". */
export function fold(value: string) {
  return value.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase();
}

/** Split a query into folded terms, trimming punctuation around each word. */
export function parseTerms(query: string) {
  const terms = fold(query)
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  return [...new Set(terms)];
}

/** The text a catalog event is searchable by: title, artist and album tags. */
export function haystack(event: CatalogEvent) {
  return fold([tag(event, 'title'), tag(event, 'artist'), tag(event, 'album')].join(' '));
}

/** Whether every term appears in the event's title, artist or album. */
export function matches(event: CatalogEvent, terms: readonly string[]) {
  if (!terms.length) return true;
  const text = haystack(event);
  return terms.every((term) => text.includes(term));
}

/** Album and track search filters for one query. */
export function searchFilters(query: string, limit = SEARCH_LIMIT): SearchFilter[] {
  const search = query.trim();
  return [
    { kinds: [ALBUM_KIND], '#t': ['album'], search, limit },
    { kinds: [TRACK_KIND], search, limit },
  ];
}

/** Identity of a catalog source for the support cache: `shell` or the sorted relay list. */
export function sourceKey(options: { relays?: readonly string[] }) {
  return options.relays?.length ? [...options.relays].sort().join(' ') : 'shell';
}

export interface Artist {
  pubkey: string;
  name: string;
  /** An event carrying the artist tag, for favorites. */
  event: CatalogEvent;
}
export interface SearchGroups {
  artists: Artist[];
  albums: CatalogEvent[];
  tracks: CatalogEvent[];
  /** Events that came back at all, before verification. */
  received: number;
  /** Events that actually match the terms. */
  verified: number;
}

/**
 * Verify, dedupe (newest per address) and group search hits. Artists are derived
 * from verified album and track hits (pubkey + artist tag) whose artist name
 * itself matches every term, so a song called "Love" does not list its artist
 * under a search for "love".
 */
export function groupResults(events: readonly CatalogEvent[], terms: readonly string[]): SearchGroups {
  const hits = [...newest(events.filter((e) => matches(e, terms))).values()].sort(
    (a, b) => b.created_at - a.created_at,
  );
  const artists = new Map<string, Artist>();
  for (const event of hits) {
    const name = tag(event, 'artist').trim();
    if (!name || !terms.every((term) => fold(name).includes(term))) continue;
    const key = event.pubkey + '\n' + fold(name);
    if (!artists.has(key)) artists.set(key, { pubkey: event.pubkey, name, event });
  }
  return {
    artists: [...artists.values()],
    albums: hits.filter((e) => e.kind === ALBUM_KIND),
    tracks: hits.filter((e) => e.kind === TRACK_KIND),
    received: events.length,
    verified: hits.length,
  };
}

/**
 * - `supported`: something verified came back.
 * - `unsupported`: results came back but none match (the relay ignored `search`).
 * - `failed`: the query errored or timed out; possibly transient, so not remembered.
 * - `empty`: nothing came back; a relay that rejects `search` looks the same as
 *   one with no hits, so this is not remembered either.
 */
export type Verdict = 'supported' | 'unsupported' | 'failed' | 'empty';
export function judge(received: number, verified: number, failed = false): Verdict {
  if (verified > 0) return 'supported';
  if (received > 0) return 'unsupported';
  return failed ? 'failed' : 'empty';
}

/** Per-session memory of which catalog sources support NIP-50. */
export function supportCache() {
  const known = new Map<string, boolean>();
  return {
    get: (key: string) => known.get(key),
    record(key: string, verdict: Verdict) {
      if (verdict === 'supported') known.set(key, true);
      else if (verdict === 'unsupported' && !known.get(key)) known.set(key, false);
    },
  };
}
