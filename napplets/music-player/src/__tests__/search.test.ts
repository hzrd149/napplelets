import { expect, it } from 'vitest';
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
