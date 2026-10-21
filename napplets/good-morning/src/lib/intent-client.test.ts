import { beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  intent: { handlers: vi.fn(), onChanged: vi.fn(), open: vi.fn() },
}));

vi.mock('@napplet/sdk', () => sdk);

import {
  availableArchetypes,
  COMPOSER_OPEN_CONVENTION,
  loadAvailableArchetypes,
  NOTE_OPEN_CONVENTION,
  openComposerIntent,
  openNoteIntent,
  openProfileIntent,
  PROFILE_OPEN_CONVENTION,
} from './intent-client';

beforeEach(() => {
  sdk.intent.handlers.mockReset();
  sdk.intent.open.mockReset();
  Object.defineProperty(window, 'napplet', {
    configurable: true,
    value: { intent: {} },
  });
});

describe('intent archetype availability', () => {
  it('keeps only available archetypes', () => {
    const result = availableArchetypes([
      { archetype: 'profile', available: true, candidates: [], hasDefault: true },
      { archetype: 'note', available: false, candidates: [], hasDefault: false },
    ]);
    expect([...result]).toEqual(['profile']);
  });

  it('loads the installed archetype catalog through NAP-INTENT', async () => {
    sdk.intent.handlers.mockResolvedValue([
      { archetype: 'note', available: true, candidates: [], hasDefault: true },
    ]);
    await expect(loadAvailableArchetypes()).resolves.toEqual(new Set(['note']));
  });
});

describe('intent dispatch', () => {
  beforeEach(() => {
    sdk.intent.open.mockResolvedValue({
      ok: true,
      archetype: 'note',
      action: 'open',
      convention: NOTE_OPEN_CONVENTION,
      handler: 'catalog-entry',
    });
  });

  it('opens the note archetype using the note convention', async () => {
    const payload = { target: { type: 'event' as const, id: 'a'.repeat(64) } };
    await expect(openNoteIntent(payload)).resolves.toBe(true);
    expect(sdk.intent.open).toHaveBeenCalledWith(NOTE_OPEN_CONVENTION, {
      payload,
      behavior: { focus: true, reuse: true },
    });
  });

  it('opens profile and composer archetypes with their conventions', async () => {
    await openProfileIntent('a'.repeat(64));
    await openComposerIntent({ intent: 'reply' });
    expect(sdk.intent.open).toHaveBeenNthCalledWith(1, PROFILE_OPEN_CONVENTION, {
      payload: { pubkey: 'a'.repeat(64) },
      behavior: { focus: true, reuse: true },
    });
    expect(sdk.intent.open).toHaveBeenNthCalledWith(2, COMPOSER_OPEN_CONVENTION, {
      payload: { intent: 'reply' },
      behavior: { focus: true, reuse: true },
    });
  });

  it('reports a runtime rejection as not opened', async () => {
    sdk.intent.open.mockResolvedValue({ ok: false, error: 'no handler' });
    await expect(openProfileIntent('a'.repeat(64))).resolves.toBe(false);
  });
});
