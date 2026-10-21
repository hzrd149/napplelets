import { describe, expect, it } from 'vitest';
import type { NostrEvent } from '@napplet/sdk';
import { summarizeManifest, upsertNewest } from './manifest';

const baseEvent: NostrEvent = {
  id: '0'.repeat(64),
  pubkey: '1'.repeat(64),
  created_at: 100,
  kind: 35129,
  tags: [
    ['d', 'good-morning'],
    ['title', 'Good Morning'],
    ['x', 'a'.repeat(64)],
    ['z', 'feed'],
    ['i', 'napplet:feed/open'],
    ['i', 'napplet:feed/open'],
    ['R', 'identity'],
    ['R', 'outbox'],
    ['R', 'identity'],
    ['R', 'theme'],
    ['O', 'theme'],
    ['icon', 'c'.repeat(64), 'image/png'],
    ['config', '{"type":"object"}'],
  ],
  content: 'A GM inbox',
  sig: '2'.repeat(128),
};

const legacyEvent: NostrEvent = {
  ...baseEvent,
  tags: [
    ['d', 'good-morning'],
    ['title', 'Good Morning'],
    ['description', 'A GM inbox'],
    ['path', '/index.html', 'a'.repeat(64)],
    ['x', 'b'.repeat(64), 'aggregate'],
    ['requires', 'identity'],
    ['requires', 'outbox'],
    ['archetype', 'feed', 'napplet:feed/open'],
  ],
  content: '',
};

describe('summarizeManifest', () => {
  it('extracts display metadata from a current manifest', () => {
    const summary = summarizeManifest(baseEvent, ['wss://relay.example']);

    expect(summary).toMatchObject({
      address: `35129:${baseEvent.pubkey}:good-morning`,
      title: 'Good Morning',
      description: 'A GM inbox',
      identifier: 'good-morning',
      artifactHash: 'a'.repeat(64),
      isLegacy: false,
      requires: ['identity', 'outbox'],
      optional: ['theme'],
      archetypes: ['feed'],
      intents: ['napplet:feed/open'],
      hasConfig: true,
    });
    expect(summary?.naddr).toMatch(/^naddr1/);
  });

  it('flags legacy manifests without reading the aggregate as artifact identity', () => {
    expect(summarizeManifest(legacyEvent)).toMatchObject({
      description: 'A GM inbox',
      artifactHash: null,
      isLegacy: true,
      requires: ['identity', 'outbox'],
      optional: [],
      archetypes: ['feed'],
      intents: ['napplet:feed/open'],
    });
  });

  it('ignores a description tag on current manifests', () => {
    const summary = summarizeManifest({
      ...baseEvent,
      content: '  ',
      tags: [...baseEvent.tags, ['description', 'not used']],
    });
    expect(summary?.description).toBe('');
  });

  it('rejects a current manifest whose x tag is not a single artifact hash', () => {
    const summary = summarizeManifest({
      ...baseEvent,
      tags: [...baseEvent.tags, ['x', 'd'.repeat(64)]],
    });
    expect(summary?.artifactHash).toBeNull();
  });

  it('rejects non-addressable or wrong-kind events', () => {
    expect(summarizeManifest({ ...baseEvent, kind: 1 })).toBeNull();
    expect(summarizeManifest({ ...baseEvent, tags: [] })).toBeNull();
  });
});

describe('upsertNewest', () => {
  it('keeps the newest event per address', () => {
    const oldest = summarizeManifest(baseEvent);
    const newest = summarizeManifest({
      ...baseEvent,
      created_at: 200,
      tags: [['d', 'good-morning']],
    });
    if (!oldest || !newest) throw new Error('test fixture failed');

    const items = new Map<string, typeof oldest>();
    expect(upsertNewest(items, newest)).toBe(true);
    expect(upsertNewest(items, oldest)).toBe(false);
    expect(items.get(newest.address)?.createdAt).toBe(200);
  });
});
