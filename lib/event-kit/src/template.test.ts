import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { extractVariableNames, renderDraft, syncVariables, trimTag } from './template';

const PK = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';
const NOW = 1_710_504_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
});
afterEach(() => vi.useRealTimers());

describe('variables', () => {
  const draft = {
    kind: 30311,
    content: 'Hi {{ name }}',
    tags: [
      ['d', '{{id}}'],
      ['starts', '{{starts}}'],
      ['title', '{{name}}'],
    ],
    created_at: 'now',
  };

  it('extracts names in order of first use', () => {
    expect(extractVariableNames(draft)).toEqual(['name', 'id', 'starts']);
  });

  it('keeps existing values and applies typed defaults', () => {
    const vars = syncVariables(
      draft,
      [{ name: 'id', type: 'string', value: 'abc' }],
      [{ name: 'starts', type: 'timestamp', value: 'n+1h' }],
    );
    expect(vars).toEqual([
      { name: 'name', type: 'string', value: '' },
      { name: 'id', type: 'string', value: 'abc' },
      { name: 'starts', type: 'timestamp', value: 'n+1h' },
    ]);
  });

  it('renders typed variables', () => {
    const result = renderDraft(draft, [
      { name: 'name', type: 'string', value: 'Bob' },
      { name: 'id', type: 'string', value: 'live1' },
      { name: 'starts', type: 'timestamp', value: 'n+1h' },
    ]);
    expect(result).toEqual({
      template: {
        kind: 30311,
        content: 'Hi Bob',
        tags: [
          ['d', 'live1'],
          ['starts', String(NOW + 3600)],
          ['title', 'Bob'],
        ],
        created_at: NOW,
      },
    });
  });
});

describe('renderDraft', () => {
  it('decodes pointers by tag spec, lowercases hashtags and trims blanks', () => {
    const result = renderDraft({
      kind: 1,
      content: 'x',
      tags: [
        ['p', nip19.npubEncode(PK), ''],
        ['e', nip19.noteEncode('b'.repeat(64)), '', 'reply', ''],
        ['t', '#Nostr'],
        ['', 'dropped'],
        ['custom', 'npub-like stays', ''],
      ],
      created_at: '1700000000',
    });
    expect(result).toEqual({
      template: {
        kind: 1,
        content: 'x',
        tags: [
          ['p', PK],
          ['e', 'b'.repeat(64), '', 'reply'],
          ['t', 'nostr'],
          ['custom', 'npub-like stays'],
        ],
        created_at: 1700000000,
      },
    });
  });

  it('reports a bad date or kind', () => {
    expect(renderDraft({ kind: 1, content: '', tags: [], created_at: 'whenever' })).toHaveProperty(
      'error',
    );
    expect(renderDraft({ kind: 70000, content: '', tags: [], created_at: 'now' })).toHaveProperty(
      'error',
    );
  });

  it('treats an empty created_at as now', () => {
    expect(renderDraft({ kind: 1, content: '', tags: [], created_at: '' })).toMatchObject({
      template: { created_at: NOW },
    });
  });
});

describe('trimTag', () => {
  it('keeps the name', () => {
    expect(trimTag(['content-warning', ''])).toEqual(['content-warning']);
  });
});
