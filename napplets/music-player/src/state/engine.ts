import { artwork, duration, playable, tag, type CatalogEvent } from '../catalog';
import { nextIndex, prevIndex } from '../queue';
import type { Store } from './store';
import {
  appendItems,
  can,
  clearItems,
  currentItem,
  indexOfKey,
  isActive,
  moveItem,
  nextRepeat,
  order,
  REPEAT_FLASH,
  removeItem,
  replaceItems,
  startTrack,
  toggleShuffle,
  type PlayerState,
  type Prefs,
  type Status,
} from './player';

interface Subscription {
  close(): void;
}
interface MediaState {
  status: Status;
  position?: number;
  duration?: number;
  reason?: string;
}
/** The NAP-MEDIA helpers the engine needs (the `@napplet/sdk` named exports). */
export interface MediaApi {
  mediaCreateSession(options: {
    owner: 'shell';
    source: { url: string };
    metadata: Record<string, unknown>;
    context: Record<string, unknown>;
    autoplay: boolean;
  }): Promise<{ sessionId?: string; error?: string }>;
  mediaDestroySession(id: string): void;
  mediaSendCommand(id: string, action: string, value?: number): void;
  mediaOnState(id: string, cb: (state: MediaState) => void): Subscription;
  mediaOnEnded(id: string, cb: () => void): Subscription;
  mediaOnCapabilities(id: string, cb: (actions: readonly string[]) => void): Subscription;
  mediaOnCommand?: (id: string, cb: (action: string) => void) => Subscription;
}

export const FLASH_MS = 1600;
export const RETRY_MS = 600;
const name = (e?: CatalogEvent) => (e && tag(e, 'title')) || 'Untitled';

/**
 * Shell-owned playback outside any UI framework. It owns the media session,
 * its subscriptions, the version guard that drops late callbacks, and every
 * timer, so UI code only reads the store and calls these methods.
 */
export function createPlaybackEngine(
  store: Store<PlayerState>,
  media: MediaApi,
  options: { hasMedia: boolean; now?: () => number },
) {
  const now = options.now ?? (() => performance.now());
  let subscriptions: Subscription[] = [];
  /** Bumped whenever the live session is replaced or dropped; stale callbacks compare against it. */
  let version = 0;
  let failures = 0;
  let volumeSent = -1;
  let position = 0;
  let stamp = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  const state = () => store.get();
  const set = store.set;

  function livePosition() {
    const s = state();
    return s.status === 'playing' ? Math.min(s.length || Infinity, position + (now() - stamp) / 1000) : position;
  }
  function setPosition(value: number) {
    position = value;
    stamp = now();
  }

  function flash(text: string) {
    set({ flash: text });
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => set({ flash: '' }), FLASH_MS);
  }

  /** Drop the session and its listeners (but not the cursor). */
  function retire() {
    clearTimeout(retryTimer);
    retryTimer = undefined;
    subscriptions.forEach((s) => s.close());
    subscriptions = [];
    const { session } = state();
    if (session) media.mediaDestroySession(session);
    volumeSent = -1;
    if (session || state().actions.length) set({ session: '', actions: [] });
  }

  function applyVolume() {
    const s = state();
    if (can(s, 'volume') && volumeSent !== s.prefs.volume) {
      volumeSent = s.prefs.volume;
      media.mediaSendCommand(s.session, 'volume', s.prefs.volume);
    }
  }

  async function play(index: number, record = true) {
    const item = state().playlist[index];
    const url = playable(item?.event);
    if (!item || !url || !options.hasMedia) return;
    const mine = ++version;
    retire();
    const length = duration(item.event);
    set((s) => startTrack(s, index, record, length));
    setPosition(0);
    try {
      const art = artwork(item.event);
      const result = await media.mediaCreateSession({
        owner: 'shell',
        source: { url: url.href },
        metadata: {
          title: name(item.event),
          artist: tag(item.event, 'artist') || undefined,
          album: tag(item.event, 'album') || undefined,
          artwork: art ? { url: art } : undefined,
          duration: length || undefined,
          mediaType: 'audio',
        },
        context: { label: 'Playlist', index, total: state().playlist.length },
        autoplay: true,
      });
      if (!result.sessionId || result.error) throw Error(result.error);
      if (mine !== version) {
        media.mediaDestroySession(result.sessionId);
        return;
      }
      const id = result.sessionId;
      set({ session: id, status: 'buffering' });
      const live = () => mine === version;
      subscriptions.push(
        media.mediaOnCapabilities(id, (actions) => {
          if (!live()) return;
          set({ actions });
          applyVolume();
        }),
        media.mediaOnState(id, (next) => {
          if (!live()) return;
          setPosition(next.position ?? position);
          const patch: Partial<PlayerState> = { status: next.status };
          if (next.duration) patch.length = next.duration;
          set(patch);
          if (next.status === 'playing') failures = 0;
          if (next.reason === 'error') return void fail();
          if (next.status === 'stopped' && next.reason === 'ended') advance(true);
        }),
        media.mediaOnEnded(id, () => {
          if (!live()) return;
          ++version;
          set({ session: '' });
          retire();
          set({ status: 'stopped' });
        }),
      );
      if (typeof media.mediaOnCommand === 'function')
        subscriptions.push(
          media.mediaOnCommand(id, (action) => {
            if (!live()) return;
            if (action === 'next') advance(false);
            if (action === 'prev') previous();
          }),
        );
    } catch {
      if (mine === version) fail();
    }
  }

  /** Skip past a track that could not play, without looping forever. */
  function fail() {
    ++version;
    retire();
    set({ status: 'stopped' });
    failures++;
    flash('ERR');
    if (failures < state().playlist.length) retryTimer = setTimeout(() => advance(true), RETRY_MS);
    else failures = 0;
  }

  function advance(auto: boolean) {
    let s = state();
    if (s.prefs.shuffle && order(s).played.size >= s.playlist.length && s.prefs.repeat === 'all') {
      set({ played: new Set() });
      s = state();
    }
    const index = nextIndex(order(s), auto);
    if (index === null) {
      if (auto) {
        stop();
        set({ played: new Set() });
      }
      return;
    }
    if (index === s.current && auto) {
      const played = new Set(s.played);
      played.delete(s.playlist[index]!.key);
      set({ played });
    }
    void play(index);
  }

  function previous() {
    const s = state();
    if (can(s, 'seek') && livePosition() > 3) return seek(0);
    const indices = s.history.map((key) => indexOfKey(s, key)).filter((i) => i >= 0);
    const index = prevIndex(order(s), indices);
    if (index === null) return;
    if (s.prefs.shuffle && indices.length) set({ history: s.history.slice(0, -1) });
    void play(index, false);
  }

  /** Play, resume, or report that there is nothing to play. */
  function playPressed(): 'empty' | undefined {
    const s = state();
    if (s.session && s.status === 'paused' && can(s, 'play')) return void media.mediaSendCommand(s.session, 'play');
    if (s.session && isActive(s)) return;
    if (s.current >= 0) return void play(s.current);
    if (!s.playlist.length) return 'empty';
    void play(s.prefs.shuffle ? (nextIndex(order(s), false) ?? 0) : 0);
  }

  function pausePressed() {
    const s = state();
    if (!s.session) return;
    if (isActive(s) && can(s, 'pause')) media.mediaSendCommand(s.session, 'pause');
    else if (s.status === 'paused' && can(s, 'play')) media.mediaSendCommand(s.session, 'play');
  }

  function stop() {
    ++version;
    retire();
    set({ status: 'stopped' });
    setPosition(0);
  }

  function seek(value: number) {
    const s = state();
    if (can(s, 'seek')) media.mediaSendCommand(s.session, 'seek', value);
    setPosition(value);
  }

  function setPrefs(patch: Partial<Prefs>) {
    set((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));
  }

  function setVolume(volume: number) {
    setPrefs({ volume: Math.min(1, Math.max(0, volume)) });
    flash(`VOL ${Math.round(state().prefs.volume * 100)}`);
    applyVolume();
  }

  /** Add tracks; `replace` swaps the playlist, `start` plays one of the new tracks. */
  function enqueue(events: readonly CatalogEvent[], { replace = false, start = -1 } = {}) {
    const before = state();
    const next = replace ? replaceItems(before, events) : appendItems(before, events);
    if (next === before) return;
    const added = next.playlist.length - (replace ? 0 : before.playlist.length);
    if (replace) stop();
    set(replace ? { ...state(), ...pickQueue(next) } : next);
    if (start >= 0) void play(replace ? start : state().playlist.length - added + start);
    else flash(`+${added}`);
  }

  function remove(index: number) {
    const wasCurrent = state().current === index;
    if (wasCurrent) stop();
    set((s) => removeItem(s, index));
  }

  function clear() {
    stop();
    set(clearItems);
  }

  return {
    play,
    advance,
    previous,
    playPressed,
    pausePressed,
    toggle: () => (isActive(state()) ? pausePressed() : playPressed()),
    stop,
    seek,
    /** Seek relative to the live position, clamped to the track; false when seeking is unavailable. */
    seekBy(delta: number): boolean {
      const { length } = state();
      if (!can(state(), 'seek') || !length) return false;
      seek(Math.min(length, Math.max(0, livePosition() + delta)));
      return true;
    },
    livePosition,
    flash,
    setPrefs,
    setVolume,
    toggleShuffle() {
      set(toggleShuffle);
      flash(state().prefs.shuffle ? 'SHF ON' : 'SHF OFF');
    },
    cycleRepeat() {
      setPrefs({ repeat: nextRepeat(state().prefs.repeat) });
      flash(REPEAT_FLASH[state().prefs.repeat]);
    },
    enqueue,
    move: (from: number, to: number) => set((s) => moveItem(s, from, to)),
    remove,
    clear,
    currentItem: () => currentItem(state()),
    /** Release the session and every timer (pagehide). */
    dispose() {
      ++version;
      retire();
      clearTimeout(flashTimer);
    },
  };
}
export type PlaybackEngine = ReturnType<typeof createPlaybackEngine>;

const pickQueue = (s: PlayerState) => ({
  playlist: s.playlist,
  nextKey: s.nextKey,
  current: s.current,
  played: s.played,
  history: s.history,
});
