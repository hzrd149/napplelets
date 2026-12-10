import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPersistence, parsePlaylist, SAVE_DELAY_MS } from '../state/persistence';
import { appendItems, initialState, type PlayerState } from '../state/player';
import { createStore } from '../state/store';

const author = 'a'.repeat(64);
const track = (id: string) => ({
  kind: 36787,
  pubkey: author,
  id,
  created_at: 1,
  tags: [
    ['d', id],
    ['url', 'https://stream.example/' + id],
  ],
});

function io(stored: Record<string, string> = {}) {
  const data = { ...stored };
  return {
    data,
    get: vi.fn(async (key: string) => data[key] ?? null),
    set: vi.fn(async (key: string, value: string) => void (data[key] = value)),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('flushes a pending change at once on pagehide (bug 2)', async () => {
  const store = createStore<PlayerState>(initialState());
  const storage = io();
  const persistence = createPersistence(store, storage);
  await persistence.restore();
  store.set((s) => ({ ...s, prefs: { ...s.prefs, volume: 0.3 } }));
  expect(storage.set).not.toHaveBeenCalled();
  persistence.flush();
  expect(JSON.parse(storage.data.prefs!).volume).toBe(0.3);
  // The debounced write that would have followed is gone.
  await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
  expect(storage.set).toHaveBeenCalledTimes(2);
});

it('never overwrites the stored playlist before reading it, and keeps early choices (bug 3)', async () => {
  const stored = {
    playlist: JSON.stringify({ current: 1, list: [track('a'), track('b')] }),
    prefs: '{"volume":0.2,"repeat":"all"}',
  };
  const store = createStore<PlayerState>(initialState());
  const storage = io(stored);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  storage.get.mockImplementation(async (key: string) => {
    await gate;
    return storage.data[key] ?? null;
  });
  const persistence = createPersistence(store, storage);
  const restoring = persistence.restore();
  // The user turns on shuffle while storage is still being read.
  store.set((s) => ({ ...s, prefs: { ...s.prefs, shuffle: true } }));
  await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 2);
  expect(storage.set).not.toHaveBeenCalled();
  release();
  expect(await restoring).toBe(true);
  const s = store.get();
  expect(s.playlist.map((i) => i.event.id)).toEqual(['a', 'b']);
  expect(s.current).toBe(1);
  expect(s.prefs).toMatchObject({ shuffle: true, volume: 0.2, repeat: 'all' });
  // The merged state is written back once.
  expect(JSON.parse(storage.data.prefs!)).toMatchObject({ shuffle: true, volume: 0.2 });
  expect(JSON.parse(storage.data.playlist!).list).toHaveLength(2);
});

it('keeps a playlist built before restore instead of the stored one', async () => {
  const store = createStore<PlayerState>(initialState());
  const storage = io({ playlist: JSON.stringify({ current: 0, list: [track('old')] }) });
  const persistence = createPersistence(store, storage);
  store.set((s) => appendItems(s, [track('new')]));
  expect(await persistence.restore()).toBe(false);
  expect(store.get().playlist.map((i) => i.event.id)).toEqual(['new']);
});

it('rejects a negative stored cursor (bug 4)', () => {
  expect(parsePlaylist(JSON.stringify({ current: -5, list: [track('a')] })).current).toBe(-1);
  expect(parsePlaylist(JSON.stringify({ current: 3, list: [track('a')] })).current).toBe(-1);
  expect(parsePlaylist(JSON.stringify({ current: 0, list: [track('a')] })).current).toBe(0);
});
