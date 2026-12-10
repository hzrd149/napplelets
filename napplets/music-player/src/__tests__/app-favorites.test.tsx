// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { beforeEach, expect, it, vi } from 'vitest';
import { parseFavorites } from '../favorites';
import { $, $$, renderApp } from './render-app';

const { get, set } = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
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
  storageGetItem: get,
  storageSetItem: set,
  common: { getProfile: vi.fn(async () => ({ ok: false })) },
}));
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
    ['h', 'chan'],
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  get.mockResolvedValue(null);
  set.mockResolvedValue(undefined);
});
async function openAlbum(domains: Record<string, object>) {
  renderApp({ outbox: {}, media: {}, ...domains });
  await waitFor(() => expect($$('#releases .release')).toHaveLength(1));
  fireEvent.click($('#releases .release'));
  await waitFor(() => expect($$('#tracks li')).toHaveLength(1));
}
const favoriteWrites = () => set.mock.calls.filter(([key]) => key === 'favorites');

it('stars album, artist and song into storage and lists them', async () => {
  await openAlbum({ storage: {} });
  fireEvent.click($('#fav-album'));
  await waitFor(() => expect(favoriteWrites()).toHaveLength(1));
  fireEvent.click($('#fav-artist'));
  await waitFor(() => expect(favoriteWrites()).toHaveLength(2));
  fireEvent.click($('#tracks .star'));
  await waitFor(() => expect(favoriteWrites()).toHaveLength(3));
  const saved = parseFavorites(favoriteWrites()[2]![1] as string);
  expect(saved.map((i) => i.type).sort()).toEqual(['album', 'artist', 'track']);
  await waitFor(() => expect($('#fav-album').getAttribute('aria-pressed')).toBe('true'));
  fireEvent.click($('#tab-favorites'));
  await waitFor(() => expect(document.body.dataset.lib).toBe('favorites'));
  expect($$('#fav-items li')).toHaveLength(3);
  fireEvent.click($('#fav-types [data-type="track"]'));
  expect($$('#fav-items li')).toHaveLength(1);
  fireEvent.click($('#fav-play'));
  expect($$('#pl-items li')).toHaveLength(1);
  await waitFor(() => expect($('#fav-current').getAttribute('aria-pressed')).toBe('true'));
  fireEvent.keyDown(document, { key: 'f' });
  await waitFor(() => expect(favoriteWrites()).toHaveLength(4));
  await waitFor(() => expect($$('#fav-items li')).toHaveLength(0));
});

it('hides every favorite control without storage', async () => {
  await openAlbum({});
  expect($('#fav-album').hidden).toBe(true);
  expect($('#fav-artist').hidden).toBe(true);
  expect($<HTMLButtonElement>('#tracks .star').hidden).toBe(true);
  expect($('#tab-favorites').hidden).toBe(true);
  expect($('#lib-switch').hidden).toBe(true);
  expect(get).not.toHaveBeenCalledWith('favorites');
});
