import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTimeUnit, parseTimestamp, processDateString } from './time';

const NOW = Date.parse('2024-03-15T12:00:00Z') / 1000;

describe('parseTimeUnit', () => {
  it('maps unit letters in either case', () => {
    expect(parseTimeUnit('h')).toBe('hour');
    expect(parseTimeUnit('W')).toBe('week');
    expect(parseTimeUnit('m')).toBe('minute');
    expect(parseTimeUnit('S')).toBe('second');
    expect(parseTimeUnit('d')).toBe('day');
  });

  it('defaults to hour', () => {
    expect(parseTimeUnit(undefined)).toBe('hour');
  });

  it('throws for unknown letters', () => {
    expect(() => parseTimeUnit('y')).toThrow('Unknown time unit y');
    expect(() => parseTimeUnit('toString')).toThrow();
  });
});

describe('processDateString', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
  });
  afterEach(() => vi.useRealTimers());

  it('returns now for now and n', () => {
    expect(processDateString('now')).toBe(NOW);
    expect(processDateString('n')).toBe(NOW);
  });

  it('adds and subtracts in either case', () => {
    expect(processDateString('n-2d')).toBe(NOW - 2 * 86400);
    expect(processDateString('n-5H')).toBe(NOW - 5 * 3600);
    expect(processDateString('n+4m')).toBe(NOW + 240);
    expect(processDateString('n-30S')).toBe(NOW - 30);
    expect(processDateString('n-4W')).toBe(NOW - 4 * 7 * 86400);
  });

  it('defaults to hours', () => {
    expect(processDateString('n-5')).toBe(NOW - 5 * 3600);
  });

  it('throws for strings it cannot parse', () => {
    expect(() => processDateString('tomorrow')).toThrow();
    expect(() => processDateString('n*5')).toThrow();
    expect(() => processDateString('n-5y')).toThrow();
  });
});

describe('parseTimestamp', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
  });
  afterEach(() => vi.useRealTimers());

  it('accepts unix seconds, relative and ISO dates', () => {
    expect(parseTimestamp('1700000000')).toBe(1700000000);
    expect(parseTimestamp(12.7)).toBe(12);
    expect(parseTimestamp('n+1h')).toBe(NOW + 3600);
    expect(parseTimestamp('2024-03-15T12:00:00Z')).toBe(NOW);
  });

  it('rejects junk', () => {
    expect(() => parseTimestamp('soon')).toThrow();
  });
});
