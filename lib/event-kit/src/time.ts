/**
 * Relative timestamps for event templates, ported from noStrudel's event
 * tools: `now` / `n`, and `n-2d`, `n+1h`, `n-30` (hours by default).
 * Units are s, m (minutes), h, d and w, in either case.
 */

const UNIT_SECONDS = {
  s: 1,
  m: 60,
  h: 60 * 60,
  d: 24 * 60 * 60,
  w: 7 * 24 * 60 * 60,
} as const;

export type TimeUnit = 'second' | 'minute' | 'hour' | 'day' | 'week';

const UNIT_NAMES: Record<keyof typeof UNIT_SECONDS, TimeUnit> = {
  s: 'second',
  m: 'minute',
  h: 'hour',
  d: 'day',
  w: 'week',
};

type UnitLetter = keyof typeof UNIT_SECONDS;

function isUnitLetter(letter: string): letter is UnitLetter {
  return Object.hasOwn(UNIT_SECONDS, letter);
}

/** The current time in unix seconds. */
export function unixNow(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Maps a unit letter (any case) to its name, defaulting to hours when absent.
 * Throws for an unknown letter instead of silently falling back.
 */
export function parseTimeUnit(letter: string | undefined): TimeUnit {
  if (!letter) return 'hour';
  const lower = letter.toLowerCase();
  if (!isUnitLetter(lower)) throw new Error(`Unknown time unit ${letter}`);
  return UNIT_NAMES[lower];
}

/** Resolves `now`, `n`, `n-2d`, `n+4m` … to unix seconds. */
export function processDateString(date: string): number {
  const value = date.trim();
  if (/^n(?:ow)?$/i.test(value)) return unixNow();

  const match = value.match(/^n([+-])(\d+)([a-z])?$/i);
  if (!match) throw new Error(`Cannot parse relative date "${date}"`);

  const unit = (match[3] ?? 'h').toLowerCase();
  if (!isUnitLetter(unit)) throw new Error(`Unknown time unit ${match[3]}`);
  const delta = parseInt(match[2], 10) * UNIT_SECONDS[unit];
  return match[1] === '-' ? unixNow() - delta : unixNow() + delta;
}

/**
 * Parses a timestamp field typed by a person: unix seconds, a relative date,
 * or anything `Date.parse` understands (ISO dates, `datetime-local` values).
 */
export function parseTimestamp(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Timestamp must be a finite number');
    return Math.floor(value);
  }
  const text = value.trim();
  if (/^\d+$/.test(text)) return parseInt(text, 10);
  if (/^n/i.test(text)) return processDateString(text);
  const ms = Date.parse(text);
  if (Number.isNaN(ms)) throw new Error(`Cannot parse date "${value}"`);
  return Math.floor(ms / 1000);
}
