export type Repeat = 'off' | 'all' | 'one';

export interface Order {
  length: number;
  current: number;
  shuffle: boolean;
  repeat: Repeat;
  /** Indices already played in the current shuffle cycle. */
  played: ReadonlySet<number>;
  random?: () => number;
}

/**
 * Pick the next playlist index. `auto` is true when the previous track ended
 * on its own, which is the only case where repeat-one replays the same track.
 */
export function nextIndex(order: Order, auto: boolean): number | null {
  const { length, current, shuffle, repeat, played, random = Math.random } = order;
  if (!length) return null;
  if (auto && repeat === 'one' && current >= 0) return current;
  if (shuffle) {
    let pool = range(length).filter((i) => i !== current && !played.has(i));
    if (!pool.length) {
      if (repeat === 'off' && auto) return null;
      pool = range(length).filter((i) => i !== current);
      if (!pool.length) return repeat === 'off' ? null : current;
    }
    return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
  }
  if (current + 1 < length) return current + 1;
  return repeat === 'off' ? null : 0;
}

/** Pick the previous index: shuffle history first, then list order. */
export function prevIndex(order: Order, history: readonly number[]): number | null {
  const { length, current, shuffle, repeat } = order;
  if (!length) return null;
  if (shuffle && history.length) return history[history.length - 1]!;
  if (current > 0) return current - 1;
  return repeat === 'off' ? null : length - 1;
}

/** Move one item and report where an index (such as the current track) ended up. */
export function move<T>(list: T[], from: number, to: number, follow: number) {
  if (from === to || to < 0 || to >= list.length) return follow;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item!);
  if (follow === from) return to;
  if (from < follow && to >= follow) return follow - 1;
  if (from > follow && to <= follow) return follow + 1;
  return follow;
}

/** Index adjustment after removing `removed` from a list. */
export const afterRemove = (follow: number, removed: number) =>
  removed < follow ? follow - 1 : removed === follow ? -1 : follow;

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
