// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { beforeEach, expect, it, vi } from 'vitest';
import { decodeNip19 } from '../share/nip19';
import { $, $$, renderApp } from './render-app';

const author = 'a'.repeat(64);
const track = {
  kind: 36787,
  pubkey: author,
  id: 't1',
  created_at: 5,
  tags: [
    ['d', 'song'],
    ['title', 'Song'],
    ['artist', 'Band'],
    ['url', 'https://stream.wavlake.com/song'],
  ],
};
const album = {
  kind: 34139,
  pubkey: author,
  id: 'r1',
  created_at: 4,
  tags: [
    ['d', 'rel'],
    ['title', 'Release'],
    ['artist', 'Band'],
    ['a', '36787:' + author + ':song'],
  ],
};
const { encode } = vi.hoisted(() => ({ encode: vi.fn() }));
vi.mock('@napplet/sdk', () => ({
  outbox: {
    query: async (filters: { kinds: number[] }[]) => ({
      events: (filters[0]?.kinds[0] === 34139 ? [album] : [track]).map((event) => ({ event })),
    }),
  },
  mediaCreateSession: vi.fn(async () => ({ sessionId: 's' })),
  mediaDestroySession: vi.fn(),
  mediaSendCommand: vi.fn(),
  mediaOnState: () => ({ close: vi.fn() }),
  mediaOnEnded: () => ({ close: vi.fn() }),
  mediaOnCapabilities: () => ({ close: vi.fn() }),
  mediaOnCommand: () => ({ close: vi.fn() }),
  resourceBytes: vi.fn(),
  storageGetItem: vi.fn(async () => null),
  storageSetItem: vi.fn(async () => undefined),
  commonEncodeNip19: encode,
}));

const writeText = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  encode.mockResolvedValue({ ok: false });
  writeText.mockResolvedValue(undefined);
});

/** Click a share button, then pick what to copy once the sheet's links are ready. */
async function shareVia(button: string, choice: 'nostr' | 'intent' = 'nostr') {
  fireEvent.click($(button));
  await waitFor(() => expect($(`#share-${choice}`).disabled).toBe(false));
  fireEvent.click($(`#share-${choice}`));
}

async function openAlbum(domains: Record<string, object> = {}) {
  const app = renderApp({ outbox: {}, media: {}, ...domains });
  // renderApp stubs globals; the clipboard is stubbed after it.
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await waitFor(() => expect($$('#releases .release')).toHaveLength(1));
  fireEvent.click($('#releases .release'));
  await waitFor(() => expect($$('#tracks li')).toHaveLength(1));
  return app;
}

it('puts a share button on album and artist headers and track rows, not on release cards', async () => {
  await openAlbum();
  expect($$('#releases .share')).toHaveLength(0);
  expect($('#share-album').disabled).toBe(false);
  expect($('#share-artist').disabled).toBe(false);
  expect($$('#tracks .share')).toHaveLength(1);
  // Each share button sits immediately after its favorite star.
  expect($('#fav-album').nextElementSibling?.id).toBe('share-album');
  expect($('#fav-artist').nextElementSibling?.id).toBe('share-artist');
  expect($('#fav-current').nextElementSibling?.id).toBe('share-current');
  expect($('#tracks .star').nextElementSibling?.classList.contains('share')).toBe(true);
  // Nothing is playing yet, so the deck has nothing to share.
  expect($('#share-current').disabled).toBe(true);
});

it('asks what to copy, naming the shared item', async () => {
  await openAlbum();
  fireEvent.click($('#share-album'));
  await waitFor(() => expect($('#share-field')).not.toBeNull());
  expect($('#share-title').textContent).toBe('Share album');
  expect($('#share-nostr').textContent).toContain('Nostr album address');
  expect($('#share-intent').textContent).toContain('Napplet link');
  await waitFor(() => expect($('#share-intent').textContent).toContain('napplet:music-player/open?address=naddr1'));
  expect(writeText).not.toHaveBeenCalled();
  fireEvent.keyDown($('#share-nostr'), { key: 'Escape' });
  await waitFor(() => expect($('#share-field')).toBeNull());
  fireEvent.click($('#tracks .share'));
  await waitFor(() => expect($('#share-title').textContent).toBe('Share song'));
});

it('copies an naddr for the album (catalog relay hint) and flashes COPIED', async () => {
  const { services } = await openAlbum();
  await shareVia('#share-album');
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  expect(decodeNip19(writeText.mock.calls[0]![0])).toEqual({
    type: 'naddr',
    kind: 34139,
    pubkey: author,
    identifier: 'rel',
    relays: ['wss://relay.wavlake.com'],
  });
  await waitFor(() => expect(services.player.get().flash).toBe('COPIED'));
  expect($('#share-field')).toBeNull();
});

it('copies an nprofile for the artist and an naddr for a song, via NAP-COMMON when present', async () => {
  encode.mockImplementation(async (input: { type: string }) => ({ ok: true, value: input.type + '1shell' }));
  await openAlbum({ common: {} });
  await shareVia('#share-artist');
  await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('nprofile1shell'));
  expect(encode).toHaveBeenLastCalledWith({ type: 'nprofile', pubkey: author, relays: ['wss://relay.wavlake.com'] });
  await shareVia('#tracks .share');
  await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('naddr1shell'));
  expect(encode).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'naddr', kind: 36787, identifier: 'song' }));
});

it('opens a selected manual-copy field when the clipboard is refused, closed by Escape', async () => {
  writeText.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
  await openAlbum();
  await shareVia('#share-album');
  await waitFor(() => expect($('#share-value')).not.toBeNull());
  const input = $<HTMLInputElement>('#share-value');
  expect(input.readOnly).toBe(true);
  expect(decodeNip19(input.value)).toMatchObject({ type: 'naddr', identifier: 'rel' });
  await waitFor(() => expect(document.activeElement).toBe(input));
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(input.value.length);
  expect(document.querySelector('form')).toBeNull();
  fireEvent.keyDown(input, { key: 'Escape' });
  await waitFor(() => expect($('#share-field')).toBeNull());
});

it('shares the current track from the deck once something plays', async () => {
  await openAlbum();
  fireEvent.click($('#play-album'));
  await waitFor(() => expect($('#share-current').disabled).toBe(false));
  expect($$('#pl-items .share')).toHaveLength(1);
  await shareVia('#share-current');
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  expect(decodeNip19(writeText.mock.calls[0]![0])).toMatchObject({ kind: 36787, identifier: 'song' });
});

it('copies a napplet intent link that opens the item in the player', async () => {
  const { services } = await openAlbum();
  await shareVia('#share-artist', 'intent');
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  const link = writeText.mock.calls[0]![0] as string;
  expect(link.startsWith('napplet:music-player/open?pubkey=nprofile1')).toBe(true);
  const pubkey = new URLSearchParams(link.split('?')[1]).get('pubkey')!;
  expect(decodeNip19(pubkey)).toEqual({ type: 'nprofile', pubkey: author, relays: ['wss://relay.wavlake.com'] });
  await waitFor(() => expect(services.player.get().flash).toBe('COPIED'));
  expect($('#share-field')).toBeNull();
});
