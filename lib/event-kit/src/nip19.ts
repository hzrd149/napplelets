/**
 * Local NIP-19 handling. Decoding is pure, so napplets do not need a round trip
 * to the shell (NAP-COMMON) just to turn a pasted npub into hex.
 */
import * as nip19 from 'nostr-tools/nip19';

const HEX64 = /^[0-9a-f]{64}$/;

export type PointerKind = 'pubkey' | 'event' | 'address';

export interface DecodedPointer {
  /** The NIP-19 prefix, or `hex` / `coordinate` for raw values. */
  type: 'npub' | 'nprofile' | 'note' | 'nevent' | 'naddr' | 'hex' | 'coordinate';
  /** Normalised value: hex pubkey, hex event id, or `kind:pubkey:d` coordinate. */
  value: string;
  pointer: PointerKind;
  relays: string[];
  /** Author pubkey carried by nevent / naddr, when present. */
  author?: string;
  kind?: number;
}

export function isHex64(value: string): boolean {
  return HEX64.test(value);
}

/** Strips a leading `nostr:` URI scheme. */
export function stripNostrUri(value: string): string {
  return value.trim().replace(/^nostr:/i, '');
}

/** Whether a string is a `kind:pubkey:d` address coordinate. */
export function isCoordinate(value: string): boolean {
  const [kind, pubkey, ...rest] = value.split(':');
  return rest.length > 0 && /^\d+$/.test(kind) && isHex64(pubkey);
}

/**
 * Decodes npub / nprofile / note / nevent / naddr (optionally `nostr:`
 * prefixed), raw coordinates and lower-case 64-char hex. Returns null for
 * anything else. Raw hex is reported with the `hint` pointer kind, since hex
 * alone does not say whether it is a pubkey or an event id.
 */
export function decodePointer(input: string, hint: PointerKind = 'pubkey'): DecodedPointer | null {
  const value = stripNostrUri(input);
  if (isHex64(value.toLowerCase())) {
    return { type: 'hex', value: value.toLowerCase(), pointer: hint, relays: [] };
  }
  if (isCoordinate(value)) {
    const [kind, pubkey] = value.split(':');
    return {
      type: 'coordinate',
      value,
      pointer: 'address',
      relays: [],
      author: pubkey,
      kind: parseInt(kind, 10),
    };
  }
  if (!/^(npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+$/i.test(value)) return null;

  try {
    const decoded = nip19.decode(value.toLowerCase() as `${string}1${string}`);
    switch (decoded.type) {
      case 'npub':
        return { type: 'npub', value: decoded.data, pointer: 'pubkey', relays: [] };
      case 'nprofile':
        return {
          type: 'nprofile',
          value: decoded.data.pubkey,
          pointer: 'pubkey',
          relays: decoded.data.relays ?? [],
        };
      case 'note':
        return { type: 'note', value: decoded.data, pointer: 'event', relays: [] };
      case 'nevent':
        return {
          type: 'nevent',
          value: decoded.data.id,
          pointer: 'event',
          relays: decoded.data.relays ?? [],
          author: decoded.data.author,
          kind: decoded.data.kind,
        };
      case 'naddr': {
        const { kind, pubkey, identifier, relays } = decoded.data;
        return {
          type: 'naddr',
          value: `${kind}:${pubkey}:${identifier}`,
          pointer: 'address',
          relays: relays ?? [],
          author: pubkey,
          kind,
        };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/**
 * Normalises a pasted value to the form a tag or filter needs: hex for pubkeys
 * and events, a coordinate for addresses. Values that do not decode are
 * returned unchanged so the caller can decide whether that is an error.
 */
export function normalizePointer(input: string, hint: PointerKind = 'pubkey'): string {
  return decodePointer(input, hint)?.value ?? input;
}

export function npubEncode(hex: string): string {
  return nip19.npubEncode(hex);
}

/** nevent for a regular event, naddr for an addressable one. */
export function encodeEventLink(
  event: {
    id: string;
    pubkey: string;
    kind: number;
    tags: string[][];
  },
  relays: string[] = [],
): string {
  if (event.kind >= 30000 && event.kind < 40000) {
    const identifier = event.tags.find((tag) => tag[0] === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier, relays });
  }
  return nip19.neventEncode({ id: event.id, author: event.pubkey, kind: event.kind, relays });
}

/** Short `npub1abcd…wxyz` / hex preview for dense rows. */
export function shortKey(hex: string, encode = true): string {
  const text = encode && isHex64(hex) ? npubEncode(hex) : hex;
  return text.length > 16 ? `${text.slice(0, 10)}…${text.slice(-4)}` : text;
}
