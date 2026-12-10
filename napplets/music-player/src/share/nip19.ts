/**
 * Minimal local NIP-19 codec for the three entity types the share feature
 * needs: `npub`, `nprofile` and `naddr`. Bech32 (BIP-173, not bech32m) plus
 * the NIP-19 TLV layout; no dependencies, synchronous, DOM-free.
 *
 * NAP-COMMON's `commonEncodeNip19` / `commonDecodeNip19` do the same work in
 * the shell, but they are async and only exist when the `common` domain is
 * injected; incoming intent payloads are untrusted and must be validated here
 * anyway, so decoding stays local.
 */

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
/** NIP-19 TLV entities (naddr with long `d` tags) exceed BIP-173's 90 chars. */
const MAX_LENGTH = 5000;

function polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GENERATOR[i]!;
  }
  return chk;
}

function hrpExpand(hrp: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) >>> 5);
  out.push(0);
  for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) & 31);
  return out;
}

function convertBits(data: ArrayLike<number>, from: number, to: number, pad: boolean): number[] | null {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const maxv = (1 << to) - 1;
  for (let i = 0; i < data.length; i++) {
    const value = data[i]!;
    if (value < 0 || value >> from) return null;
    acc = (acc << from) | value;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & maxv);
    }
  }
  if (pad) {
    if (bits) out.push((acc << (to - bits)) & maxv);
  } else if (bits >= from || ((acc << (to - bits)) & maxv)) {
    return null;
  }
  return out;
}

export function bech32Decode(input: string): { prefix: string; bytes: Uint8Array } | null {
  if (input.length > MAX_LENGTH) return null;
  if (input !== input.toLowerCase() && input !== input.toUpperCase()) return null;
  const str = input.toLowerCase();
  const sep = str.lastIndexOf('1');
  if (sep < 1 || sep + 7 > str.length) return null;
  const prefix = str.slice(0, sep);
  const words: number[] = [];
  for (const char of str.slice(sep + 1)) {
    const v = CHARSET.indexOf(char);
    if (v === -1) return null;
    words.push(v);
  }
  if (polymod([...hrpExpand(prefix), ...words]) !== 1) return null;
  const bytes = convertBits(words.slice(0, -6), 5, 8, false);
  return bytes ? { prefix, bytes: Uint8Array.from(bytes) } : null;
}

export function bech32Encode(prefix: string, bytes: Uint8Array): string {
  const words = convertBits(bytes, 8, 5, true)!;
  const mod = polymod([...hrpExpand(prefix), ...words, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum: number[] = [];
  for (let i = 0; i < 6; i++) checksum.push((mod >> (5 * (5 - i))) & 31);
  return prefix + '1' + [...words, ...checksum].map((w) => CHARSET[w]).join('');
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function parseTlv(bytes: Uint8Array): Map<number, Uint8Array[]> | null {
  const out = new Map<number, Uint8Array[]>();
  let i = 0;
  while (i < bytes.length) {
    if (i + 2 > bytes.length) return null;
    const type = bytes[i]!;
    const len = bytes[i + 1]!;
    if (i + 2 + len > bytes.length) return null;
    const value = bytes.slice(i + 2, i + 2 + len);
    out.set(type, [...(out.get(type) ?? []), value]);
    i += 2 + len;
  }
  return out;
}

function encodeTlv(entries: [number, Uint8Array][]): Uint8Array {
  const parts: number[] = [];
  for (const [type, value] of entries) {
    if (value.length > 255) throw new RangeError('TLV value too long');
    parts.push(type, value.length, ...value);
  }
  return Uint8Array.from(parts);
}

const utf8 = new TextEncoder();
const fromUtf8 = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

export type Nip19Decoded =
  | { type: 'npub'; pubkey: string }
  | { type: 'nprofile'; pubkey: string; relays: string[] }
  | { type: 'naddr'; pubkey: string; kind: number; identifier: string; relays: string[] };

/** Decode an `npub`, `nprofile` or `naddr`; null for anything else or malformed input. */
export function decodeNip19(value: string): Nip19Decoded | null {
  const decoded = bech32Decode(value.trim());
  if (!decoded) return null;
  const { prefix, bytes } = decoded;
  try {
    if (prefix === 'npub') return bytes.length === 32 ? { type: 'npub', pubkey: toHex(bytes) } : null;
    if (prefix !== 'nprofile' && prefix !== 'naddr') return null;
    const tlv = parseTlv(bytes);
    if (!tlv) return null;
    const relays = (tlv.get(1) ?? []).map(fromUtf8);
    if (prefix === 'nprofile') {
      const pk = tlv.get(0)?.[0];
      return pk?.length === 32 ? { type: 'nprofile', pubkey: toHex(pk), relays } : null;
    }
    const identifier = tlv.get(0)?.[0];
    const author = tlv.get(2)?.[0];
    const kind = tlv.get(3)?.[0];
    if (!identifier || author?.length !== 32 || kind?.length !== 4) return null;
    return {
      type: 'naddr',
      pubkey: toHex(author),
      kind: new DataView(kind.buffer, kind.byteOffset, 4).getUint32(0),
      identifier: fromUtf8(identifier),
      relays,
    };
  } catch {
    return null; // invalid UTF-8 in a TLV string
  }
}

const HEX64 = /^[0-9a-f]{64}$/;

export function encodeNprofile(pubkey: string, relays: string[] = []): string {
  if (!HEX64.test(pubkey)) throw new TypeError('pubkey must be 64 lower-case hex');
  return bech32Encode(
    'nprofile',
    encodeTlv([[0, fromHex(pubkey)], ...relays.map((r): [number, Uint8Array] => [1, utf8.encode(r)])]),
  );
}

export function encodeNaddr(kind: number, pubkey: string, identifier: string, relays: string[] = []): string {
  if (!HEX64.test(pubkey)) throw new TypeError('pubkey must be 64 lower-case hex');
  const k = new Uint8Array(4);
  new DataView(k.buffer).setUint32(0, kind);
  return bech32Encode(
    'naddr',
    encodeTlv([
      [0, utf8.encode(identifier)],
      ...relays.map((r): [number, Uint8Array] => [1, utf8.encode(r)]),
      [2, fromHex(pubkey)],
      [3, k],
    ]),
  );
}
