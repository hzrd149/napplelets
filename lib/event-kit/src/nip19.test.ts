import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { decodePointer, encodeEventLink, normalizePointer, shortKey } from './nip19';

const PK = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';
const ID = 'a'.repeat(64);

describe('decodePointer', () => {
  it('decodes npub, also with a nostr: prefix', () => {
    const npub = 'npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6';
    expect(decodePointer(npub)?.value).toBe(PK);
    expect(decodePointer(`nostr:${npub}`)?.pointer).toBe('pubkey');
  });

  it('decodes nprofile with relays', () => {
    const value = nip19.nprofileEncode({ pubkey: PK, relays: ['wss://relay.example'] });
    expect(decodePointer(value)).toMatchObject({
      type: 'nprofile',
      value: PK,
      relays: ['wss://relay.example'],
    });
  });

  it('decodes note and nevent', () => {
    expect(decodePointer(nip19.noteEncode(ID))).toMatchObject({ value: ID, pointer: 'event' });
    const nevent = nip19.neventEncode({ id: ID, author: PK, kind: 1 });
    expect(decodePointer(nevent)).toMatchObject({ value: ID, author: PK, kind: 1 });
  });

  it('decodes naddr to a coordinate', () => {
    const naddr = nip19.naddrEncode({ kind: 30023, pubkey: PK, identifier: 'post' });
    expect(decodePointer(naddr)).toMatchObject({ value: `30023:${PK}:post`, pointer: 'address' });
  });

  it('accepts hex with a hint and raw coordinates', () => {
    expect(decodePointer(ID.toUpperCase(), 'event')).toMatchObject({
      type: 'hex',
      value: ID,
      pointer: 'event',
    });
    expect(decodePointer(`30023:${PK}:x`)).toMatchObject({ type: 'coordinate', kind: 30023 });
  });

  it('returns null for junk and bad checksums', () => {
    expect(decodePointer('hello')).toBeNull();
    expect(decodePointer('npub1qqqqqqqq')).toBeNull();
  });
});

describe('normalizePointer', () => {
  it('leaves unknown values untouched', () => {
    expect(normalizePointer('not a key')).toBe('not a key');
  });
});

describe('encodeEventLink', () => {
  it('uses naddr for addressable kinds and nevent otherwise', () => {
    expect(encodeEventLink({ id: ID, pubkey: PK, kind: 30023, tags: [['d', 'x']] })).toMatch(
      /^naddr1/,
    );
    expect(encodeEventLink({ id: ID, pubkey: PK, kind: 1, tags: [] })).toMatch(/^nevent1/);
  });
});

describe('shortKey', () => {
  it('shortens to an npub preview', () => {
    expect(shortKey(PK)).toBe('npub180cvv…h6w6');
  });
});
