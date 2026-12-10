// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import page from '../../index.html?raw';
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
vi.mock('@napplelets/theme-dsui', () => ({ installThemeClient: () => ({ close: vi.fn() }) }));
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
  vi.resetModules();
  vi.clearAllMocks();
  document.body.innerHTML = new DOMParser().parseFromString(page, 'text/html').body.innerHTML;
  create.mockResolvedValue({ sessionId: 'session', owner: 'shell' });
  observe.mockReturnValue({ close: vi.fn() });
  ended.mockReturnValue({ close: vi.fn() });
});
async function openAlbum(media: boolean) {
  vi.stubGlobal('napplet', { outbox: {}, ...(media ? { media: {} } : {}) });
  await import('../main');
  document.querySelector<HTMLButtonElement>('#releases button')!.click();
  await vi.waitFor(() => expect(document.querySelectorAll('#tracks li')).toHaveLength(2));
}
it('uses shell-owned playback and advances only on natural completion', async () => {
  await openAlbum(true);
  document.querySelector<HTMLButtonElement>('#play-album')!.click();
  await vi.waitFor(() => expect(observe).toHaveBeenCalledTimes(1));
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      owner: 'shell',
      source: { url: 'https://stream.wavlake.com/first' },
    }),
  );
  const state = observe.mock.calls[0]![1];
  state({ status: 'playing' });
  document.querySelector<HTMLButtonElement>('#pause')!.click();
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
  expect(document.querySelector<HTMLButtonElement>('#play-album')!.disabled).toBe(true);
  expect(document.querySelector('#album-status')!.textContent).toContain('media support');
  expect(create).not.toHaveBeenCalled();
});
it('builds a playlist from an album and supports repeat-one', async () => {
  await openAlbum(true);
  document.querySelector<HTMLButtonElement>('#queue-album')!.click();
  expect(document.querySelectorAll('#pl-items li')).toHaveLength(2);
  document.querySelector<HTMLButtonElement>('#repeat')!.click();
  document.querySelector<HTMLButtonElement>('#repeat')!.click();
  document.querySelector<HTMLButtonElement>('#pl-items li .main')!.click();
  await vi.waitFor(() => expect(observe).toHaveBeenCalledTimes(1));
  observe.mock.calls[0]![1]({ status: 'stopped', reason: 'ended' });
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(create).toHaveBeenLastCalledWith(
    expect.objectContaining({ source: { url: 'https://stream.wavlake.com/first' } }),
  );
});
