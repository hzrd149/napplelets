import { compact, isCatalogEvent, playable } from '../catalog';
import { VIS_MODES, type VisMode } from '../visualizer';
import type { Store } from './store';
import { DEFAULT_PREFS, type PlayerState, type Prefs } from './player';

export interface StorageIO {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
}

export const SAVE_DELAY_MS = 300;

/** Validated prefs from storage; unknown or malformed fields are left out. */
export function parsePrefs(raw: string | null | undefined): Partial<Prefs> {
  const stored = JSON.parse(raw ?? '{}') as Record<string, unknown> | null;
  const out: Partial<Prefs> = {};
  if (!stored || typeof stored !== 'object') return out;
  if (typeof stored.volume === 'number' && Number.isFinite(stored.volume))
    out.volume = Math.min(1, Math.max(0, stored.volume));
  if (typeof stored.shuffle === 'boolean') out.shuffle = stored.shuffle;
  if (stored.repeat === 'off' || stored.repeat === 'all' || stored.repeat === 'one')
    out.repeat = stored.repeat;
  if (VIS_MODES.includes(stored.vis as VisMode)) out.vis = stored.vis as VisMode;
  if (typeof stored.remaining === 'boolean') out.remaining = stored.remaining;
  return out;
}

/** Validated playlist from storage: playable events plus an in-range cursor. */
export function parsePlaylist(raw: string | null | undefined) {
  const saved = JSON.parse(raw ?? '{}') as { current?: unknown; list?: unknown } | null;
  const list = Array.isArray(saved?.list)
    ? saved.list.filter(isCatalogEvent).filter((e) => playable(e))
    : [];
  const index = Number(saved?.current);
  return {
    list,
    current: Number.isInteger(index) && index >= 0 && index < list.length ? index : -1,
  };
}

/**
 * Persist prefs and the playlist through NAP-STORAGE.
 *
 * Nothing is written until the stored state has been read back, so an early
 * change can not overwrite the saved playlist; choices the user made while the
 * read was in flight win over the stored ones. Writes are debounced, and
 * `flush()` writes a pending change at once (pagehide).
 */
export function createPersistence(store: Store<PlayerState>, io: StorageIO | null) {
  let restored = !io;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = store.get();

  function write() {
    clearTimeout(timer);
    timer = undefined;
    if (!io || !dirty) return;
    dirty = false;
    const { prefs, playlist, current } = store.get();
    const list = playlist.map((item) => compact(item.event));
    void Promise.all([
      io.set('prefs', JSON.stringify(prefs)),
      io.set('playlist', JSON.stringify({ current, list })),
    ]).catch(() => undefined);
  }

  const unsubscribe = store.subscribe(() => {
    const s = store.get();
    if (s.prefs === last.prefs && s.playlist === last.playlist && s.current === last.current)
      return;
    last = s;
    if (!io) return;
    dirty = true;
    if (!restored) return;
    clearTimeout(timer);
    timer = setTimeout(write, SAVE_DELAY_MS);
  });

  return {
    /** Read stored state into the store; resolves with whether a playlist was restored. */
    async restore(): Promise<boolean> {
      if (!io || restored) return false;
      let prefs: Partial<Prefs> = {};
      let saved: ReturnType<typeof parsePlaylist> = { list: [], current: -1 };
      try {
        const [rawPrefs, rawList] = await Promise.all([io.get('prefs'), io.get('playlist')]);
        prefs = parsePrefs(rawPrefs);
        saved = parsePlaylist(rawList);
      } catch {
        /* corrupt or unavailable storage: start fresh */
      }
      const s = store.get();
      // Prefs the user already changed (anything off its default) beat stored ones.
      const touched = Object.fromEntries(
        Object.entries(s.prefs).filter(
          ([key, value]) => DEFAULT_PREFS[key as keyof Prefs] !== value,
        ),
      );
      const usePlaylist = !s.playlist.length && saved.list.length > 0;
      last = {
        ...s,
        prefs: { ...s.prefs, ...prefs, ...touched },
        ...(usePlaylist
          ? {
              playlist: saved.list.map((event, i) => ({ key: s.nextKey + i, event })),
              nextKey: s.nextKey + saved.list.length,
              current: saved.current,
            }
          : {}),
      };
      store.set(last);
      restored = true;
      if (dirty) write();
      return usePlaylist;
    },
    /** Write any pending change now. */
    flush() {
      if (restored) write();
    },
    close() {
      unsubscribe();
      clearTimeout(timer);
    },
  };
}
