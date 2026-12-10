// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { encode } = vi.hoisted(() => ({ encode: vi.fn() }));
vi.mock('@napplet/sdk', () => ({
  config: {},
  storageGetItem: vi.fn(),
  storageSetItem: vi.fn(),
  storageRemoveItem: vi.fn(),
  commonEncodeNip19: encode,
}));
import { decodeNip19 } from '../share/nip19';
import { copyText, encodeInput, intentLink, shareString } from '../share/share';
import type { MusicTarget } from '../share/target';

const PK = 'e'.repeat(64);
const album: MusicTarget = {
  kind: 'album',
  pubkey: PK,
  d: 'alb',
  relays: ['wss://a.example.com', 'wss://b.example.com', 'wss://c.example.com'],
};
const artist: MusicTarget = { kind: 'artist', pubkey: PK, relays: [] };

beforeEach(() => {
  encode.mockReset();
  vi.stubGlobal('napplet', { common: {} });
});
afterEach(() => vi.unstubAllGlobals());

it('maps targets to NAP-COMMON encode inputs, capping relay hints', () => {
  expect(encodeInput(album)).toEqual({
    type: 'naddr',
    kind: 34139,
    pubkey: PK,
    identifier: 'alb',
    relays: ['wss://a.example.com', 'wss://b.example.com'],
  });
  expect(encodeInput({ ...album, kind: 'track' })).toMatchObject({ type: 'naddr', kind: 36787 });
  expect(encodeInput(artist)).toEqual({ type: 'nprofile', pubkey: PK, relays: [] });
});

it('prefers the shell encoder when common is present', async () => {
  encode.mockResolvedValue({ ok: true, value: 'naddr1fromshell' });
  expect(await shareString(album)).toBe('naddr1fromshell');
  expect(encode).toHaveBeenCalledWith(encodeInput(album));
});

it('falls back to the local encoder when common is absent, fails or returns the wrong type', async () => {
  vi.stubGlobal('napplet', {});
  const local = await shareString(album);
  expect(encode).not.toHaveBeenCalled();
  expect(decodeNip19(local)).toEqual({
    type: 'naddr',
    pubkey: PK,
    kind: 34139,
    identifier: 'alb',
    relays: ['wss://a.example.com', 'wss://b.example.com'],
  });

  vi.stubGlobal('napplet', { common: {} });
  encode.mockResolvedValueOnce({ ok: false, error: 'unsupported' });
  expect(await shareString(album)).toBe(local);
  encode.mockRejectedValueOnce(new Error('timeout'));
  expect(await shareString(album)).toBe(local);
  encode.mockResolvedValueOnce({ ok: true, value: 'npub1wrong' });
  expect(await shareString(album)).toBe(local);

  encode.mockResolvedValueOnce({ ok: false });
  expect(decodeNip19(await shareString(artist))).toEqual({ type: 'nprofile', pubkey: PK, relays: [] });
});

it('falls back to the plain coordinate when the d tag is too long for TLV', async () => {
  vi.stubGlobal('napplet', {});
  const d = 'x'.repeat(300);
  expect(await shareString({ kind: 'track', pubkey: PK, d, relays: [] })).toBe(`36787:${PK}:${d}`);
});

it('copies through navigator.clipboard and reports manual on absence or rejection', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  expect(await copyText('naddr1x')).toBe('copied');
  expect(writeText).toHaveBeenCalledWith('naddr1x');

  writeText.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
  expect(await copyText('naddr1x')).toBe('manual');

  vi.stubGlobal('navigator', {});
  expect(await copyText('naddr1x')).toBe('manual');
});

it('builds intent links in query shorthand that parse back to the target', () => {
  const album: MusicTarget = { kind: 'album', pubkey: PK, d: 'rel', relays: ['wss://a.example', 'wss://b.example', 'wss://c.example'] };
  expect(intentLink(album, 'naddr1xyz')).toBe('napplet:music-player/open?address=naddr1xyz');
  expect(intentLink({ kind: 'artist', pubkey: PK, relays: [] }, 'nprofile1xyz')).toBe('napplet:music-player/open?pubkey=nprofile1xyz');
  // A plain coordinate has no hints of its own, so they travel as `relays`.
  const coord = `34139:${PK}:a b`;
  const link = intentLink(album, coord);
  const query = new URLSearchParams(link.split('?')[1]);
  expect(link.startsWith('napplet:music-player/open?address=')).toBe(true);
  expect(query.get('address')).toBe(coord);
  expect(query.get('relays')).toBe('wss://a.example,wss://b.example');
});
