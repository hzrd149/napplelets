import { describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('@napplet/sdk', () => ({ outbox: { query: (...a: unknown[]) => query(...a) } }));
const { currentFilter, draftFromEvent, fetchCurrent, hasCurrentVersion, newest } =
  await import('./current');

const PK = 'a'.repeat(64);
const ev = (id: string, created_at: number) => ({
  id,
  created_at,
  pubkey: PK,
  kind: 0,
  tags: [['x', '1']],
  content: '{}',
  sig: 's',
});

describe('current version', () => {
  it('knows which kinds have one', () => {
    expect([0, 3, 10002, 30023, 1, 5, 20000].map(hasCurrentVersion)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it('builds filters, needing a d tag for addressable kinds', () => {
    expect(currentFilter(10002, PK)).toEqual({ kinds: [10002], authors: [PK], limit: 1 });
    expect(currentFilter(30023, PK)).toBeNull();
    expect(currentFilter(30023, PK, '')).toEqual({
      kinds: [30023],
      authors: [PK],
      '#d': [''],
      limit: 1,
    });
    expect(currentFilter(1, PK)).toBeNull();
  });

  it('picks the newest, lowest id on ties', () => {
    expect(newest([ev('b', 2), ev('c', 1), ev('a', 2)])?.id).toBe('a');
    expect(newest([])).toBeNull();
  });

  it('fetches through outbox and reports errors only when nothing came back', async () => {
    query.mockResolvedValueOnce({
      events: [{ event: ev('a', 1) }, { event: ev('b', 5) }],
      error: 'partial',
    });
    expect((await fetchCurrent({ kinds: [0] }, PK))?.id).toBe('b');
    expect(query.mock.lastCall![1]).toMatchObject({ authors: [PK] });
    query.mockResolvedValueOnce({ events: [] });
    expect(await fetchCurrent({ kinds: [0] }, PK)).toBeNull();
    query.mockResolvedValueOnce({ events: [], error: 'offline' });
    await expect(fetchCurrent({ kinds: [0] }, PK)).rejects.toThrow('offline');
  });

  it('ignores events that do not match the filter', async () => {
    const other = { ...ev('z', 9), kind: 1 };
    const wrongD = { ...ev('y', 9), kind: 30023, tags: [['d', 'other']] };
    const right = { ...ev('x', 3), kind: 30023, tags: [['d', 'post']] };
    query.mockResolvedValueOnce({ events: [other, wrongD, right].map((event) => ({ event })) });
    expect((await fetchCurrent({ kinds: [30023], '#d': ['post'] } as never, PK))?.id).toBe('x');
  });

  it('turns an event into a fresh draft', () => {
    const draft = draftFromEvent(ev('a', 1));
    expect(draft).toEqual({ kind: 0, content: '{}', tags: [['x', '1']], created_at: 'now' });
  });
});
