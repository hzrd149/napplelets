import { normalizeRelay } from '../catalog-source';
import { decodeNip19 } from './nip19';

export const ALBUM_KIND = 34139;
export const TRACK_KIND = 36787;
/** Relay hints are untrusted and only widen a lookup; keep the list short. */
export const MAX_RELAY_HINTS = 5;
const MAX_IDENTIFIER = 512;

export type MusicTargetKind = 'album' | 'track' | 'artist';
export type MusicTarget =
  | { kind: 'album' | 'track'; pubkey: string; d: string; relays: string[] }
  | { kind: 'artist'; pubkey: string; relays: string[] };

export type ParseResult = { ok: true; target: MusicTarget } | { ok: false; error: string };

const HEX64 = /^[0-9a-f]{64}$/i;
const COORDINATE = /^(\d+):([0-9a-f]{64}):([\s\S]+)$/i;

const fail = (error: string): ParseResult => ({ ok: false, error });

const kindOf = (kind: number) =>
  kind === ALBUM_KIND ? 'album' : kind === TRACK_KIND ? 'track' : null;

/** `wss://` hints from an array or a comma-separated string (query shorthand), deduped and capped. */
export function parseRelayHints(value: unknown): string[] | null {
  if (value === undefined) return [];
  const items =
    typeof value === 'string' ? value.split(',') : Array.isArray(value) ? value : null;
  if (!items) return null;
  const out = new Set<string>();
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const relay = normalizeRelay(item);
    if (relay) out.add(relay);
  }
  return [...out].slice(0, MAX_RELAY_HINTS);
}

const mergeRelays = (a: string[], b: string[]) =>
  [...new Set([...a, ...b.map((r) => normalizeRelay(r)).filter((r): r is string => !!r)])].slice(
    0,
    MAX_RELAY_HINTS,
  );

function addressTarget(value: string, relays: string[]): ParseResult {
  const raw = value.trim();
  let kind: number;
  let pubkey: string;
  let d: string;
  let extra: string[] = [];
  const coordinate = COORDINATE.exec(raw);
  if (coordinate) {
    kind = Number(coordinate[1]);
    pubkey = coordinate[2]!;
    d = coordinate[3]!;
  } else if (/^naddr1/i.test(raw)) {
    const decoded = decodeNip19(raw);
    if (decoded?.type !== 'naddr') return fail('Invalid naddr.');
    ({ kind, pubkey, identifier: d, relays: extra } = decoded);
  } else {
    return fail('address must be a kind:pubkey:d coordinate or an naddr.');
  }
  const type = kindOf(kind);
  if (!type) return fail(`Unsupported kind ${kind}: expected ${ALBUM_KIND} or ${TRACK_KIND}.`);
  if (!d || d.length > MAX_IDENTIFIER) return fail('Invalid address identifier.');
  return {
    ok: true,
    target: { kind: type, pubkey: pubkey.toLowerCase(), d, relays: mergeRelays(relays, extra) },
  };
}

function parseArtist(value: string, relays: string[]): ParseResult {
  const raw = value.trim();
  if (HEX64.test(raw)) return { ok: true, target: { kind: 'artist', pubkey: raw.toLowerCase(), relays } };
  if (/^n(pub|profile)1/i.test(raw)) {
    const decoded = decodeNip19(raw);
    if (decoded?.type === 'npub') return { ok: true, target: { kind: 'artist', pubkey: decoded.pubkey, relays } };
    if (decoded?.type === 'nprofile')
      return {
        ok: true,
        target: { kind: 'artist', pubkey: decoded.pubkey, relays: mergeRelays(relays, decoded.relays) },
      };
    return fail('Invalid npub or nprofile.');
  }
  return fail('pubkey must be 64-char hex, an npub or an nprofile.');
}

/**
 * Validate an untrusted intent payload (see README "Intents (NAP-INTENT)"):
 * a plain object with exactly one of `address` or `pubkey`, plus optional
 * `wss://` `relays` hints. Unknown keys are rejected.
 */
export function parseMusicTarget(payload: unknown): ParseResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return fail('Payload must be an object.');
  const proto = Object.getPrototypeOf(payload);
  if (proto !== Object.prototype && proto !== null) return fail('Payload must be a plain object.');
  const record = payload as Record<string, unknown>;
  const unknown = Object.keys(record).filter((k) => k !== 'address' && k !== 'pubkey' && k !== 'relays');
  if (unknown.length) return fail(`Unknown payload field: ${unknown.join(', ')}.`);
  const { address, pubkey } = record;
  if ((address === undefined) === (pubkey === undefined)) return fail('Give exactly one of address or pubkey.');
  const relays = parseRelayHints(record.relays);
  if (!relays) return fail('relays must be a string array or a comma-separated string.');
  if (address !== undefined) {
    return typeof address === 'string' ? addressTarget(address, relays) : fail('address must be a string.');
  }
  return typeof pubkey === 'string' ? parseArtist(pubkey, relays) : fail('pubkey must be a string.');
}

/** The `kind:pubkey:d` coordinate of an album or track target. */
export function targetAddress(target: Extract<MusicTarget, { d: string }>): string {
  return `${target.kind === 'album' ? ALBUM_KIND : TRACK_KIND}:${target.pubkey}:${target.d}`;
}

/** Target for a catalog album or track event; null for any other kind or a missing `d`. */
export function targetFromEvent(
  event: { kind: number; pubkey: string; tags: string[][] },
  relays: string[] = [],
): MusicTarget | null {
  const kind = kindOf(event.kind);
  const d = event.tags.find((t) => t[0] === 'd')?.[1];
  if (!kind || !d || !HEX64.test(event.pubkey)) return null;
  return { kind, pubkey: event.pubkey.toLowerCase(), d, relays: mergeRelays([], relays) };
}

/** Artist target for a hex pubkey; null when it is not 64-char hex. */
export function artistTarget(pubkey: string, relays: string[] = []): MusicTarget | null {
  return HEX64.test(pubkey) ? { kind: 'artist', pubkey: pubkey.toLowerCase(), relays: mergeRelays([], relays) } : null;
}
