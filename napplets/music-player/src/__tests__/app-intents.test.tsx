// @vitest-environment jsdom
import { waitFor } from '@testing-library/preact';
import { beforeEach, expect, it, vi } from 'vitest';
import { encodeNaddr, encodeNprofile } from '../share/nip19';
import { $, $$, renderApp } from './render-app';

const author = 'a'.repeat(64);
const other = 'b'.repeat(64);
const ev = (kind: number, pubkey: string, d: string, created_at: number, tags: string[][] = []) => ({
  kind,
  pubkey,
  id: pubkey.slice(0, 4) + d,
  created_at,
  tags: [['d', d], ['title', d], ['artist', pubkey === author ? 'Band' : 'Other'], ...tags],
});
const song = ev(36787, author, 'song', 5, [['url', 'https://stream.wavlake.com/song']]);
const loose = ev(36787, author, 'loose', 5, [['url', 'https://stream.wavlake.com/loose']]);
const release = ev(34139, author, 'rel', 4, [
  ['t', 'album'],
  ['a', `36787:${author}:song`],
]);
const remote = ev(34139, other, 'far', 9, [
  ['t', 'album'],
  ['a', `36787:${author}:song`],
]);

type Filter = { kinds: number[]; authors?: string[]; '#d'?: string[] };
const { query, deliveries, close } = vi.hoisted(() => ({
  query: vi.fn(),
  deliveries: [] as ((d: unknown) => void)[],
  close: vi.fn(),
}));
vi.mock('@napplet/sdk', () => ({
  outbox: { query },
  intentOnDelivery: (handler: (d: unknown) => void) => {
    deliveries.push(handler);
    return { close };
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
}));

/** The catalog source (Wavlake) knows `author`; `other`'s album is only on the hinted relay. */
function respond(filters: Filter[], options: { relays?: string[] }) {
  const hinted = options.relays?.includes('wss://far.example.com');
  const pool = hinted ? [remote, song] : [release, song, loose];
  const hits = pool.filter((e) =>
    filters.some(
      (f) =>
        f.kinds.includes(e.kind) &&
        (!f.authors || f.authors.includes(e.pubkey)) &&
        (!f['#d'] || f['#d'].includes(e.tags[0]![1]!)),
    ),
  );
  return { events: hits.map((event) => ({ event })) };
}

beforeEach(() => {
  vi.clearAllMocks();
  deliveries.length = 0;
  query.mockImplementation(async (f: Filter[], o: { relays?: string[] }) => respond(f, o));
});

const deliver = (action: 'open' | 'play', payload?: unknown) =>
  deliveries[0]!({
    sender: 'other-napplet',
    archetype: 'music-player',
    action,
    convention: `napplet:music-player/${action}`,
    payload,
  });
const titles = (selector: string) =>
  [...$$(selector)].map((el) => el.querySelector('.title')?.textContent);

async function mount() {
  const app = renderApp({ outbox: {}, media: {}, intent: {} });
  await waitFor(() => expect($$('#releases .release')).toHaveLength(1));
  return app;
}

it('subscribes during start only when the intent domain is injected, and closes on dispose', () => {
  renderApp({ outbox: {}, media: {} });
  expect(deliveries).toHaveLength(0);
  const { services } = renderApp({ outbox: {}, media: {}, intent: {} });
  expect(deliveries).toHaveLength(1);
  services.dispose();
  expect(close).toHaveBeenCalled();
});

it('open album (coordinate) shows its track list in the library', async () => {
  await mount();
  deliver('open', { address: `34139:${author}:rel` });
  await waitFor(() => expect($('#album-title')?.textContent).toBe('rel'));
  expect(document.body.dataset.tab).toBe('library');
  await waitFor(() => expect(titles('#tracks li')).toEqual(['song']));
});

it('play album (naddr) replaces the playlist and starts track 1', async () => {
  const { services } = await mount();
  services.engine.enqueue([loose]);
  deliver('play', { address: encodeNaddr(34139, author, 'rel') });
  await waitFor(() => expect(titles('#pl-items li')).toEqual(['song']));
  expect(services.player.get().current).toBe(0);
  expect(document.body.dataset.tab).toBe('playlist');
});

it('open track shows the album that lists it, or enqueues a loose track', async () => {
  const { services } = await mount();
  deliver('open', { address: `36787:${author}:song` });
  await waitFor(() => expect($('#album-title')?.textContent).toBe('rel'));
  deliver('open', { address: `36787:${author}:loose` });
  await waitFor(() => expect(titles('#pl-items li')).toEqual(['loose']));
  expect(services.player.get().current).toBe(-1);
  expect(document.body.dataset.tab).toBe('playlist');
});

it('play track replaces the playlist with that one track', async () => {
  const { services } = await mount();
  services.engine.enqueue([loose]);
  deliver('play', { address: `36787:${author}:song` });
  await waitFor(() => expect(titles('#pl-items li')).toEqual(['song']));
  expect(services.player.get().current).toBe(0);
});

it('open artist (nprofile) filters the releases to that artist', async () => {
  await mount();
  deliver('open', { pubkey: encodeNprofile(author) });
  await waitFor(() => expect($<HTMLInputElement>('#search').value).toBe('Band'));
  expect(document.body.dataset.lib).toBe('library');
  expect(titles('#releases .release')).toEqual(['rel']);
});

it('falls back to relay hints once when the catalog source has nothing', async () => {
  await mount();
  deliver('play', { pubkey: other, relays: ['wss://far.example.com'] });
  await waitFor(() => expect(titles('#pl-items li')).toEqual(['song']));
  const relaysUsed = query.mock.calls.map((c) => (c[1] as { relays?: string[] }).relays);
  expect(relaysUsed).toContainEqual(['wss://far.example.com']);
  // The hinted album joined the catalog.
  await waitFor(() => expect($$('#releases .release')).toHaveLength(2));
});

it('reports unresolvable and invalid links without touching the playlist', async () => {
  const { services } = await mount();
  services.engine.enqueue([loose]);
  deliver('play', { address: `34139:${author}:missing` });
  await waitFor(() => expect($('#catalog-status').textContent).toBe('Album not found.'));
  deliver('play', { address: 'nope', extra: 1 });
  await waitFor(() => expect($('#catalog-status').textContent).toMatch(/^Ignored link: /));
  deliver('open'); // bare open: launch/focus only
  expect(titles('#pl-items li')).toEqual(['loose']);
});
