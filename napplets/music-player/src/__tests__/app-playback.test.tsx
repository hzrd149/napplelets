// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { beforeEach, expect, it, vi } from 'vitest';
import { $, $$, renderApp } from './render-app';

const author = 'a'.repeat(64);
const event = (kind: number, id: string, tags: string[][]) => ({
  kind,
  pubkey: author,
  id,
  created_at: 1,
  tags: [['d', id], ['title', id], ...tags],
});
const tracks = ['first', 'second'].map((id) =>
  event(36787, id, [['url', 'https://stream.wavlake.com/' + id]]),
);
const album = event(
  34139,
  'release',
  tracks.map((t) => ['a', '36787:' + author + ':' + t.id]),
);
const { create, send, observe, ended } = vi.hoisted(() => ({
  create: vi.fn(),
  send: vi.fn(),
  observe: vi.fn(),
  ended: vi.fn(),
}));
vi.mock('@napplet/sdk', () => ({
  outbox: {
    query: async (filters: { kinds: number[] }[]) => ({
      events: (filters[0]?.kinds[0] === 34139 ? [album] : tracks).map((event) => ({ event })),
    }),
  },
  mediaCreateSession: create,
  mediaDestroySession: vi.fn(),
  mediaSendCommand: send,
  mediaOnState: observe,
  mediaOnEnded: ended,
  mediaOnCapabilities: (_id: string, cb: (actions: string[]) => void) => {
    cb(['pause', 'play']);
    return { close: vi.fn() };
  },
  mediaOnCommand: () => ({ close: vi.fn() }),
  resourceBytes: vi.fn(),
  storageGetItem: vi.fn(async () => null),
  storageSetItem: vi.fn(async () => undefined),
}));
beforeEach(() => {
  vi.clearAllMocks();
  create.mockResolvedValue({ sessionId: 'session', owner: 'shell' });
  observe.mockReturnValue({ close: vi.fn() });
  ended.mockReturnValue({ close: vi.fn() });
});
async function openAlbum(media: boolean) {
  renderApp({ outbox: {}, ...(media ? { media: {} } : {}) });
  await waitFor(() => expect($$('#releases .release')).toHaveLength(1));
  fireEvent.click($('#releases .release'));
  await waitFor(() => expect($$('#tracks li')).toHaveLength(2));
}

it('uses shell-owned playback and advances only on natural completion', async () => {
  await openAlbum(true);
  fireEvent.click($('#play-album'));
  await waitFor(() => expect(observe).toHaveBeenCalledTimes(1));
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      owner: 'shell',
      source: { url: 'https://stream.wavlake.com/first' },
    }),
  );
  const state = observe.mock.calls[0]![1];
  state({ status: 'playing' });
  await waitFor(() => expect($('#pause').disabled).toBe(false));
  fireEvent.click($('#pause'));
  expect(send).toHaveBeenCalledWith('session', 'pause');
  state({ status: 'stopped', reason: 'user' });
  expect(create).toHaveBeenCalledTimes(1);
  state({ status: 'stopped', reason: 'ended' });
  expect(create).toHaveBeenLastCalledWith(
    expect.objectContaining({ source: { url: 'https://stream.wavlake.com/second' } }),
  );
});

it('leaves the album readable when the shell omits media', async () => {
  await openAlbum(false);
  expect($('#play-album').disabled).toBe(true);
  expect($('#album-status').textContent).toContain('media support');
  expect(create).not.toHaveBeenCalled();
});

it('builds a playlist from an album and supports repeat-one', async () => {
  await openAlbum(true);
  fireEvent.click($('#queue-album'));
  expect($$('#pl-items li')).toHaveLength(2);
  fireEvent.click($('#repeat'));
  fireEvent.click($('#repeat'));
  expect($('#repeat').dataset.repeat).toBe('one');
  fireEvent.click($('#pl-items li .main'));
  await waitFor(() => expect(observe).toHaveBeenCalledTimes(1));
  observe.mock.calls[0]![1]({ status: 'stopped', reason: 'ended' });
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(create).toHaveBeenLastCalledWith(
    expect.objectContaining({ source: { url: 'https://stream.wavlake.com/first' } }),
  );
});

it('keeps focus on a playlist row and only scrolls when the track changes (bug 9)', async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  await openAlbum(true);
  fireEvent.click($('#queue-album'));
  fireEvent.click($('#pl-items li .main'));
  await waitFor(() => expect(observe).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(scroll).toHaveBeenCalled());
  const calls = scroll.mock.calls.length;
  const row = $$('#pl-items li .main')[1] as HTMLButtonElement;
  row.focus();
  const state = observe.mock.calls[0]![1];
  state({ status: 'playing', position: 1 });
  state({ status: 'paused', position: 2 });
  await waitFor(() => expect($('#b-state').textContent).toBe('PAUSE'));
  expect(document.activeElement).toBe(row);
  expect($$('#pl-items li .main')[1]).toBe(row);
  expect(scroll.mock.calls.length).toBe(calls);
});
