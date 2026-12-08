import { describe, expect, it, vi } from 'vitest';

vi.mock('@napplet/sdk', () => ({ storage: {} }));
const { isBlankDraft, parseDraftState, parseDraftText, parseEditIntent, parseTemplates } =
  await import('./store');

describe('parseEditIntent', () => {
  it('accepts { draft } objects, bare events and JSON text', () => {
    const event = {
      id: 'x',
      sig: 'y',
      pubkey: 'z',
      kind: 1,
      content: 'hi',
      tags: [['t', 'a']],
      created_at: 5,
    };
    const expected = { draft: { kind: 1, content: 'hi', tags: [['t', 'a']], created_at: 'now' } };
    expect(parseEditIntent({ draft: event })).toEqual(expected);
    expect(parseEditIntent(event)).toEqual(expected);
    expect(parseEditIntent({ draft: JSON.stringify(event) })).toEqual(expected);
  });

  it('reports problems', () => {
    expect(parseEditIntent({ draft: '{' })).toHaveProperty('problem');
    expect(parseEditIntent({ draft: { kind: 'x' } })).toHaveProperty('problem');
    expect(parseEditIntent(undefined)).toHaveProperty('problem');
  });
});

describe('parseDraftText', () => {
  it('keeps text created_at and variables', () => {
    expect(parseDraftText('{"kind":1,"content":"{{x}}","created_at":"n-1h"}')).toEqual({
      draft: { kind: 1, content: '{{x}}', tags: [], created_at: 'n-1h' },
    });
  });

  it('reports errors', () => {
    expect(parseDraftText('[]')).toHaveProperty('error');
    expect(parseDraftText('{"kind":1,"created_at":[]}')).toHaveProperty('error');
    expect(parseDraftText('{"kind":1,"tags":"x"}')).toHaveProperty('error');
  });
});

describe('persisted state', () => {
  it('validates drafts and templates', () => {
    const draft = { kind: 1, content: 'a', tags: [], created_at: 'now' };
    expect(
      parseDraftState(
        JSON.stringify({ draft, variables: [{ name: 'a', type: 'bogus', value: '' }] }),
      ),
    ).toEqual({
      draft,
      variables: [],
    });
    expect(parseDraftState('{"draft":{"kind":1}}')).toBeNull();
    expect(parseTemplates(JSON.stringify([{ name: 'n', draft }, { name: 1 }]))).toEqual([
      { name: 'n', draft, variables: [] },
    ]);
  });

  it('detects blank drafts', () => {
    expect(isBlankDraft({ kind: 30023, content: ' ', tags: [['d', '']], created_at: 'now' })).toBe(
      true,
    );
    expect(isBlankDraft({ kind: 1, content: 'x', tags: [], created_at: 'now' })).toBe(false);
  });
});
