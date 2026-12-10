import { playable, type CatalogEvent } from '../catalog';
import { afterRemove, move, nextIndex, prevIndex, type Order, type Repeat } from '../queue';
import type { VisMode } from '../visualizer';

/**
 * The player's queue and deck state as plain immutable data. Every function
 * here is pure; the playback engine owns sessions, timers and the SDK.
 */

export type Status = 'stopped' | 'loading' | 'buffering' | 'playing' | 'paused';
export interface Item {
  key: number;
  event: CatalogEvent;
}
export interface Prefs {
  volume: number;
  shuffle: boolean;
  repeat: Repeat;
  vis: VisMode;
  remaining: boolean;
}
export interface PlayerState {
  playlist: readonly Item[];
  /** Index of the loaded track, or -1. */
  current: number;
  nextKey: number;
  /** Item keys played in the current shuffle cycle. */
  played: ReadonlySet<number>;
  /** Item keys of previously played tracks, newest last. */
  history: readonly number[];
  prefs: Prefs;
  status: Status;
  /** Live shell media session id, or ''. */
  session: string;
  /** Commands the session accepts. */
  actions: readonly string[];
  /** Track length in seconds, or 0 when unknown. */
  length: number;
  /** Short LCD message that replaces the clock for a moment. */
  flash: string;
}

export const DEFAULT_PREFS: Prefs = {
  volume: 0.8,
  shuffle: false,
  repeat: 'off',
  vis: 'bars',
  remaining: false,
};

export function initialState(): PlayerState {
  return {
    playlist: [],
    current: -1,
    nextKey: 1,
    played: new Set(),
    history: [],
    prefs: DEFAULT_PREFS,
    status: 'stopped',
    session: '',
    actions: [],
    length: 0,
    flash: '',
  };
}

export const isActive = (s: Pick<PlayerState, 'status'>) =>
  s.status === 'playing' || s.status === 'buffering';
export const can = (s: Pick<PlayerState, 'session' | 'actions'>, action: string) =>
  !!s.session && s.actions.includes(action);
export const currentItem = (s: PlayerState): Item | undefined => s.playlist[s.current];
export const indexOfKey = (s: PlayerState, key: number) =>
  s.playlist.findIndex((item) => item.key === key);

export function order(s: PlayerState): Order {
  return {
    length: s.playlist.length,
    current: s.current,
    shuffle: s.prefs.shuffle,
    repeat: s.prefs.repeat,
    played: new Set(s.playlist.flatMap((item, i) => (s.played.has(item.key) ? [i] : []))),
  };
}

export const hasNext = (s: PlayerState) =>
  !!s.playlist.length && nextIndex(order(s), false) !== null;
/** Whether Previous does anything: restart, shuffle history, or an earlier/wrapped track. */
export const hasPrevious = (s: PlayerState) =>
  !!s.playlist.length &&
  (can(s, 'seek') || (s.prefs.shuffle && s.history.length > 0) || prevIndex(order(s), []) !== null);

/** Wrap events as playlist items, dropping anything without an HTTPS stream. */
export function toItems(s: PlayerState, events: readonly CatalogEvent[]) {
  const items = events
    .filter((e) => playable(e))
    .map((event, i) => ({ key: s.nextKey + i, event }));
  return { items, nextKey: s.nextKey + items.length };
}

export function appendItems(s: PlayerState, events: readonly CatalogEvent[]): PlayerState {
  const { items, nextKey } = toItems(s, events);
  return items.length ? { ...s, playlist: [...s.playlist, ...items], nextKey } : s;
}

/** Replace the playlist; the caller stops playback first. */
export function replaceItems(s: PlayerState, events: readonly CatalogEvent[]): PlayerState {
  const { items, nextKey } = toItems(s, events);
  return items.length
    ? { ...s, playlist: items, nextKey, current: -1, played: new Set(), history: [] }
    : s;
}

export function moveItem(s: PlayerState, from: number, to: number): PlayerState {
  const playlist = [...s.playlist];
  const current = move(playlist, from, to, s.current);
  return playlist.every((item, i) => item === s.playlist[i]) ? s : { ...s, playlist, current };
}

/** Remove one item; when it was the current track the cursor moves to its neighbour. */
export function removeItem(s: PlayerState, index: number): PlayerState {
  const gone = s.playlist[index];
  if (!gone) return s;
  const playlist = s.playlist.filter((_, i) => i !== index);
  const played = new Set(s.played);
  played.delete(gone.key);
  let current = afterRemove(s.current, index);
  if (s.current === index && playlist.length) current = Math.min(index, playlist.length - 1);
  return { ...s, playlist, current, played, history: s.history.filter((key) => key !== gone.key) };
}

export const clearItems = (s: PlayerState): PlayerState => ({
  ...s,
  playlist: [],
  current: -1,
  played: new Set(),
  history: [],
});

/** Load `index` as the current track: record history, mark it played. */
export function startTrack(
  s: PlayerState,
  index: number,
  record: boolean,
  length: number,
): PlayerState {
  const item = s.playlist[index]!;
  const previous = s.playlist[s.current];
  const history =
    record && previous && s.current !== index
      ? [...s.history, previous.key].slice(-100)
      : s.history;
  const played = new Set(s.played);
  played.add(item.key);
  return {
    ...s,
    current: index,
    history,
    played,
    status: 'loading',
    session: '',
    actions: [],
    length,
  };
}

export function toggleShuffle(s: PlayerState): PlayerState {
  const shuffle = !s.prefs.shuffle;
  const item = currentItem(s);
  return { ...s, prefs: { ...s.prefs, shuffle }, played: new Set(item ? [item.key] : []) };
}

export const nextRepeat = (repeat: Repeat): Repeat =>
  repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';

export const REPEAT_FLASH: Record<Repeat, string> = {
  off: 'RPT OFF',
  all: 'RPT ALL',
  one: 'RPT 1',
};
export const REPEAT_LABEL: Record<Repeat, string> = {
  off: 'Repeat off',
  all: 'Repeat all',
  one: 'Repeat one',
};
export const STATUS_LABEL: Record<Status, string> = {
  stopped: 'STOP',
  loading: 'LOAD',
  buffering: 'BUF',
  playing: 'PLAY',
  paused: 'PAUSE',
};
