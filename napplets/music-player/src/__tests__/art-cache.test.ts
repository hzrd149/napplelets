import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createArtCache } from '../lib/art-cache';

let created = 0;
const revoke = vi.fn();
beforeEach(() => {
  created = 0;
  revoke.mockReset();
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:' + ++created);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke);
});
afterEach(() => vi.restoreAllMocks());

it('shares one fetch and URL per source while it is in use', async () => {
  const fetch = vi.fn(async () => new Blob());
  const cache = createArtCache(fetch, 0);
  const [a, b] = await Promise.all([cache.acquire('https://x/1'), cache.acquire('https://x/1')]);
  expect(a).toBe(b);
  expect(fetch).toHaveBeenCalledTimes(1);
  cache.release('https://x/1');
  expect(revoke).not.toHaveBeenCalled();
  cache.release('https://x/1');
  expect(revoke).toHaveBeenCalledWith(a);
});

it('revokes released covers beyond the idle budget, oldest first (bug 8)', async () => {
  const cache = createArtCache(async () => new Blob(), 2);
  const urls: string[] = [];
  for (let i = 0; i < 5; i++) {
    urls.push(await cache.acquire('https://x/' + i));
    cache.release('https://x/' + i);
  }
  expect(revoke.mock.calls.map((c) => c[0])).toEqual(urls.slice(0, 3));
  expect(cache.size).toBe(2);
  cache.clear();
  expect(revoke).toHaveBeenCalledTimes(5);
});

it('revokes a URL that arrives after its entry was evicted', async () => {
  let resolve!: (blob: Blob) => void;
  const cache = createArtCache(() => new Promise<Blob>((r) => (resolve = r)), 0);
  const pending = cache.acquire('https://x/slow');
  cache.release('https://x/slow');
  resolve(new Blob());
  const url = await pending;
  expect(revoke).toHaveBeenCalledWith(url);
});
