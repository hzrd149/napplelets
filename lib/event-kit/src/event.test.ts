import { describe, expect, it } from 'vitest';
import { formatEvent, parseTemplate, templateWarnings } from './event';
import { kindName, searchKinds } from './kinds';

const PK = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';

describe('parseTemplate', () => {
  it('fills defaults and strips signed fields', () => {
    const result = parseTemplate({ kind: 1, id: 'x', sig: 'y', pubkey: PK }, 100);
    expect(result).toEqual({ template: { kind: 1, content: '', tags: [], created_at: 100 } });
  });

  it('rejects malformed fields', () => {
    expect(parseTemplate({ kind: 1.5 })).toHaveProperty('error');
    expect(parseTemplate({ kind: 1, content: 3 })).toHaveProperty('error');
    expect(parseTemplate({ kind: 1, tags: [[]] })).toEqual({
      error: 'tags[0] must be a non-empty array',
    });
    expect(parseTemplate({ kind: 1, tags: [['p', 1]] })).toHaveProperty('error');
  });
});

describe('templateWarnings', () => {
  it('flags a missing d tag and bad pointer values', () => {
    const warnings = templateWarnings({
      kind: 30023,
      content: '',
      tags: [['p', 'npub']],
      created_at: 0,
    });
    expect(warnings.some((w) => w.includes('"d"'))).toBe(true);
    expect(warnings.some((w) => w.includes('hex pubkey'))).toBe(true);
  });

  it('warns that list kinds replace the whole list', () => {
    expect(templateWarnings({ kind: 3, content: '', tags: [['p', PK]], created_at: 0 })).toContain(
      'Publishing replaces your existing list of this kind entirely.',
    );
  });

  it('is quiet for a plain note', () => {
    expect(templateWarnings({ kind: 1, content: 'hi', tags: [], created_at: 0 })).toEqual([]);
  });
});

describe('kinds', () => {
  it('names known kinds and ranges', () => {
    expect(kindName(1)).toBe('Short text note');
    expect(kindName(10999)).toBe('Replaceable');
    expect(kindName(39999)).toBe('Addressable');
    expect(kindName(4)).toBe('Unknown');
  });

  it('searches by number, name and NIP', () => {
    expect(searchKinds('300').map((k) => k.kind)).toContain(30023);
    expect(searchKinds('article')[0].kind).toBe(30023);
    expect(searchKinds('nip-65').map((k) => k.kind)).toEqual([10002]);
    expect(searchKinds('NIP 65').map((k) => k.kind)).toEqual([10002]);
  });
});

describe('formatEvent', () => {
  it('puts one tag per line and round-trips', () => {
    const event = {
      kind: 1,
      content: 'hi',
      tags: [
        ['p', 'a'],
        ['t', 'x'],
      ],
      created_at: 5,
    };
    const text = formatEvent(event);
    expect(text).toContain('\n    ["p","a"],\n    ["t","x"]\n');
    expect(JSON.parse(text)).toEqual(event);
    expect(formatEvent({ kind: 1, tags: [] })).toBe('{\n  "kind": 1,\n  "tags": []\n}');
  });
});
