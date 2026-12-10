// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import page from '../../index.html?raw';

/** End-to-end through main.ts: a relay that ignores NIP-50 makes search page older releases. */
const author = 'c'.repeat(64);
const PAGE = 24;
const albums = Array.from({ length: PAGE * 3 }, (_, i) => ({
  kind: 34139,
  pubkey: author,
  id: 'id' + i,
  created_at: 10_000 - i,
  tags: [
    ['d', 'album' + i],
    ['title', i === PAGE * 2 + 5 ? 'Zaza Nights' : 'Album ' + i],
    ['artist', 'Artist ' + i],
    ['t', 'album'],
  ],
}));
type Filter = { search?: string; until?: number; limit?: number };
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@napplelets/theme-dsui', () => ({ installThemeClient: () => ({ close: vi.fn() }) }));
vi.mock('@napplet/sdk', () => ({
  outbox: { query },
  mediaCreateSession: vi.fn(),
  mediaDestroySession: vi.fn(),
  mediaSendCommand: vi.fn(),
  mediaOnState: vi.fn(),
  mediaOnEnded: vi.fn(),
  mediaOnCapabilities: vi.fn(),
  mediaOnCommand: vi.fn(),
  resourceBytes: vi.fn(),
  storageGetItem: vi.fn(async () => null),
  storageSetItem: vi.fn(async () => undefined),
  storageRemoveItem: vi.fn(async () => undefined),
  config: undefined,
}));

it('scans older releases through browse() when the catalog relays ignore search', async () => {
  query.mockImplementation(async (filters: Filter[]) => {
    const f = filters[0]!;
    // Ignores `search`: newest albums regardless of the query.
    const list = albums.filter((a) => f.until === undefined || a.created_at <= f.until);
    return { events: list.slice(0, f.search ? 30 : f.limit).map((event) => ({ event })) };
  });
  document.body.innerHTML = new DOMParser().parseFromString(page, 'text/html').body.innerHTML;
  vi.stubGlobal('napplet', { outbox: {} });
  await import('../main');
  await vi.waitFor(() => expect(document.querySelectorAll('#releases .release')).toHaveLength(PAGE));

  const input = document.querySelector<HTMLInputElement>('#search')!;
  input.value = 'zaza';
  input.dispatchEvent(new Event('input'));
  expect(document.querySelector('#releases .empty')!.textContent).toBe('No matches in 24 loaded releases.');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

  await vi.waitFor(() =>
    expect(document.querySelector('#search-text')!.textContent).toContain('1 match from 72 loaded releases'),
  );
  expect(document.querySelector('#search-text')!.textContent).toContain("isn't supported");
  expect(document.querySelectorAll('#releases .release')).toHaveLength(1);
  const searches = query.mock.calls.filter(([filters]) => (filters as Filter[]).some((f) => f.search));
  expect(searches).toHaveLength(1);
  expect(searches[0]![0]).toEqual([
    { kinds: [34139], '#t': ['album'], search: 'zaza', limit: 30 },
    { kinds: [36787], search: 'zaza', limit: 30 },
  ]);
  // The default catalog source (Wavlake), the same options every catalog query uses.
  expect(searches[0]![1]).toEqual({ relays: ['wss://relay.wavlake.com'], timeoutMs: 8000 });
  expect(searches[0]![1]).toBe(query.mock.calls[0]![1]);
  // Paging used `until`, one page at a time.
  const pages = query.mock.calls.filter(([filters]) => !(filters as Filter[])[0]!.search);
  expect(pages.map(([f]) => (f as Filter[])[0]!.until)).toEqual([undefined, 10_000 - PAGE, 10_000 - 2 * PAGE]);
});
