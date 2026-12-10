import { describe, expect, it, vi } from 'vitest';

vi.mock('@napplet/sdk', () => ({
  config: {},
  storageGetItem: vi.fn(),
  storageSetItem: vi.fn(),
  storageRemoveItem: vi.fn(),
}));
import { bech32Decode, bech32Encode, decodeNip19, encodeNaddr, encodeNprofile } from '../share/nip19';
import { MAX_RELAY_HINTS, parseMusicTarget, targetAddress, targetFromEvent } from '../share/target';

// NIP-19 spec vectors.
const NPUB = 'npub10elfcs4fr0l0r8af98jlmgdh9c8tcxjvz9qkw038js35mp4dma8qzvjptg';
const NPUB_HEX = '7e7e9c42a91bfef19fa929e5fda1b72e0ebc1a4c1141673e2794234d86addf4e';
const NPROFILE =
  'nprofile1qqsrhuxx8l9ex335q7he0f09aej04zpazpl0ne2cgukyawd24mayt8gpp4mhxue69uhhytnc9e3k7mgpz4mhxue69uhkg6nzv9ejuumpv34kytnrdaksjlyr9p';
const NPROFILE_HEX = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';
const PK = 'a'.repeat(64);

describe('local NIP-19 codec', () => {
  it('decodes the spec npub and nprofile vectors', () => {
    expect(decodeNip19(NPUB)).toEqual({ type: 'npub', pubkey: NPUB_HEX });
    expect(decodeNip19(NPROFILE)).toEqual({
      type: 'nprofile',
      pubkey: NPROFILE_HEX,
      relays: ['wss://r.x.com', 'wss://djbas.sadkb.com'],
    });
  });

  it('round-trips naddr and nprofile through the encoder', () => {
    const naddr = encodeNaddr(34139, PK, 'album:with:colons', ['wss://relay.wavlake.com']);
    expect(naddr.startsWith('naddr1')).toBe(true);
    expect(decodeNip19(naddr)).toEqual({
      type: 'naddr',
      pubkey: PK,
      kind: 34139,
      identifier: 'album:with:colons',
      relays: ['wss://relay.wavlake.com'],
    });
    expect(decodeNip19(encodeNprofile(NPROFILE_HEX, ['wss://r.x.com', 'wss://djbas.sadkb.com']))).toEqual(
      decodeNip19(NPROFILE),
    );
  });

  it('rejects bad checksums, mixed case, other prefixes and short payloads', () => {
    expect(decodeNip19(NPUB.slice(0, -1) + (NPUB.endsWith('g') ? 'q' : 'g'))).toBeNull();
    expect(decodeNip19('nPub' + NPUB.slice(4))).toBeNull();
    expect(decodeNip19(bech32Encode('nsec', new Uint8Array(32)))).toBeNull();
    expect(decodeNip19(bech32Encode('npub', new Uint8Array(31)))).toBeNull();
    expect(decodeNip19(bech32Encode('naddr', Uint8Array.from([0, 1, 0x61])))).toBeNull(); // no author/kind
    expect(decodeNip19(bech32Encode('nprofile', Uint8Array.from([0, 40, 1])))).toBeNull(); // truncated TLV
    expect(bech32Decode('x'.repeat(6000))).toBeNull();
  });

  it('accepts an all-upper-case bech32 string', () => {
    expect(decodeNip19(NPUB.toUpperCase())).toEqual({ type: 'npub', pubkey: NPUB_HEX });
  });
});

describe('parseMusicTarget', () => {
  it('parses album and track coordinates, keeping colons in d and lower-casing the pubkey', () => {
    expect(parseMusicTarget({ address: `34139:${PK.toUpperCase()}:a:b` })).toEqual({
      ok: true,
      target: { kind: 'album', pubkey: PK, d: 'a:b', relays: [] },
    });
    expect(parseMusicTarget({ address: `36787:${PK}:t1`, relays: ['wss://relay.wavlake.com/'] })).toEqual({
      ok: true,
      target: { kind: 'track', pubkey: PK, d: 't1', relays: ['wss://relay.wavlake.com'] },
    });
  });

  it('parses an naddr and merges its relay hints after the payload ones', () => {
    const naddr = encodeNaddr(36787, PK, 'song', ['wss://hint.example.com', 'ws://insecure.example.com']);
    expect(parseMusicTarget({ address: naddr, relays: ['wss://a.example.com'] })).toEqual({
      ok: true,
      target: { kind: 'track', pubkey: PK, d: 'song', relays: ['wss://a.example.com', 'wss://hint.example.com'] },
    });
  });

  it('parses artists from hex, npub and nprofile', () => {
    expect(parseMusicTarget({ pubkey: PK })).toEqual({ ok: true, target: { kind: 'artist', pubkey: PK, relays: [] } });
    expect(parseMusicTarget({ pubkey: NPUB })).toMatchObject({ ok: true, target: { pubkey: NPUB_HEX } });
    expect(parseMusicTarget({ pubkey: NPROFILE })).toEqual({
      ok: true,
      target: { kind: 'artist', pubkey: NPROFILE_HEX, relays: ['wss://r.x.com', 'wss://djbas.sadkb.com'] },
    });
  });

  it('accepts comma-separated relays (query shorthand), drops non-wss and caps the count', () => {
    const many = Array.from({ length: 9 }, (_, i) => `wss://r${i}.example.com`);
    const result = parseMusicTarget({ pubkey: PK, relays: ['http://x.example.com', ...many].join(',') });
    expect(result.ok && result.target.relays).toEqual(many.slice(0, MAX_RELAY_HINTS));
  });

  it.each([
    ['null', null],
    ['string', 'naddr1...'],
    ['array', [{ pubkey: PK }]],
    ['neither field', { relays: [] }],
    ['both fields', { address: `34139:${PK}:x`, pubkey: PK }],
    ['unknown field', { pubkey: PK, title: 'x' }],
    ['non-string address', { address: 34139 }],
    ['non-string pubkey', { pubkey: 1 }],
    ['relays object', { pubkey: PK, relays: { a: 1 } }],
    ['unsupported kind', { address: `30023:${PK}:x` }],
    ['short pubkey', { address: `34139:${'a'.repeat(63)}:x` }],
    ['empty d', { address: `34139:${PK}:` }],
    ['naddr of another kind', { address: encodeNaddr(30023, PK, 'x') }],
    ['note-ish string', { address: 'note1abc' }],
    ['bad npub', { pubkey: 'npub1qqqq' }],
    ['class instance', new (class { pubkey = PK })()],
  ])('rejects %s', (_, payload) => {
    expect(parseMusicTarget(payload).ok).toBe(false);
  });
});

it('builds coordinates and targets from catalog events', () => {
  const event = { kind: 34139, pubkey: PK, tags: [['d', 'alb']] };
  const target = targetFromEvent(event, ['wss://relay.wavlake.com', 'nope']);
  expect(target).toEqual({ kind: 'album', pubkey: PK, d: 'alb', relays: ['wss://relay.wavlake.com'] });
  expect(targetAddress(target as Extract<typeof target, { d: string }>)).toBe(`34139:${PK}:alb`);
  expect(targetFromEvent({ ...event, kind: 1 })).toBeNull();
  expect(targetFromEvent({ ...event, tags: [] })).toBeNull();
});
