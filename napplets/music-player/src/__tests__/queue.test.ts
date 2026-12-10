import { expect, it } from 'vitest';
import { afterRemove, clock, move, nextIndex, prevIndex } from '../queue';
const base = { length: 3, current: 0, shuffle: false, repeat: 'off' as const, played: new Set<number>() };
it('advances in order and stops or wraps at the end', () => {
  expect(nextIndex(base, true)).toBe(1);
  expect(nextIndex({ ...base, current: 2 }, true)).toBeNull();
  expect(nextIndex({ ...base, current: 2, repeat: 'all' }, true)).toBe(0);
  expect(nextIndex({ ...base, repeat: 'one' }, true)).toBe(0);
  expect(nextIndex({ ...base, repeat: 'one' }, false)).toBe(1);
});
it('shuffles through unplayed tracks only', () => {
  const o = { ...base, shuffle: true, played: new Set([0, 1]), random: () => 0 };
  expect(nextIndex(o, true)).toBe(2);
  expect(nextIndex({ ...o, played: new Set([0, 1, 2]) }, true)).toBeNull();
  expect(nextIndex({ ...o, played: new Set([0, 1, 2]), repeat: 'all' }, true)).toBe(1);
});
it('goes back through shuffle history before list order', () => {
  expect(prevIndex({ ...base, current: 2, shuffle: true }, [0])).toBe(0);
  expect(prevIndex({ ...base, current: 2 }, [])).toBe(1);
  expect(prevIndex(base, [])).toBeNull();
});
it('keeps the current track pointer through moves and removals', () => {
  const list = ['a', 'b', 'c'];
  expect(move(list, 0, 2, 1)).toBe(0);
  expect(list).toEqual(['b', 'c', 'a']);
  expect(move(list, 2, 0, 2)).toBe(0);
  expect(afterRemove(2, 0)).toBe(1);
  expect(afterRemove(1, 1)).toBe(-1);
  expect(clock(3725)).toBe('1:02:05');
});
