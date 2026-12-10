import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPlaybackEngine, RETRY_MS, type MediaApi } from '../state/engine';
import { initialState, type PlayerState } from '../state/player';
import { createStore } from '../state/store';

const author = 'a'.repeat(64);
const track = (id: string) => ({
  kind: 36787,
  pubkey: author,
  id,
  created_at: 1,
  tags: [
    ['d', id],
    ['title', id],
    ['url', 'https://stream.example/' + id],
  ],
});

function setup() {
  const store = createStore<PlayerState>(initialState());
  const states: ((s: { status: string; reason?: string }) => void)[] = [];
  const caps: ((a: readonly string[]) => void)[] = [];
  const media = {
    mediaCreateSession: vi.fn(async () => ({
      sessionId: 's' + media.mediaCreateSession.mock.calls.length,
    })),
    mediaDestroySession: vi.fn(),
    mediaSendCommand: vi.fn(),
    mediaOnState: vi.fn((_id: string, cb: (s: { status: string; reason?: string }) => void) => {
      states.push(cb);
      return { close: vi.fn() };
    }),
    mediaOnEnded: vi.fn(() => ({ close: vi.fn() })),
    mediaOnCapabilities: vi.fn((_id: string, cb: (a: readonly string[]) => void) => {
      caps.push(cb);
      return { close: vi.fn() };
    }),
  };
  const engine = createPlaybackEngine(store, media as unknown as MediaApi, { hasMedia: true });
  return { store, media, engine, states, caps };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('destroys a session that resolves after a newer track was chosen', async () => {
  const { media, engine, store } = setup();
  let first!: (value: { sessionId: string }) => void;
  media.mediaCreateSession.mockImplementationOnce(
    () => new Promise((resolve) => (first = resolve)),
  );
  engine.enqueue([track('a'), track('b')]);
  void engine.play(0);
  await engine.play(1);
  first({ sessionId: 'late' });
  await vi.waitFor(() => expect(media.mediaDestroySession).toHaveBeenCalledWith('late'));
  expect(store.get()).toMatchObject({ current: 1, session: 's2' });
});

it('cancels the pending skip-after-error when the user stops (bug 1)', async () => {
  const { media, engine, store } = setup();
  media.mediaCreateSession.mockResolvedValueOnce({ sessionId: '', error: 'gone' } as never);
  engine.enqueue([track('a'), track('b')]);
  await engine.play(0);
  expect(store.get().flash).toBe('ERR');
  engine.stop();
  await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
  expect(media.mediaCreateSession).toHaveBeenCalledTimes(1);
  expect(store.get().status).toBe('stopped');
});

it('still skips a failed track when nobody intervenes', async () => {
  const { media, engine } = setup();
  media.mediaCreateSession.mockResolvedValueOnce({ sessionId: '', error: 'gone' } as never);
  engine.enqueue([track('a'), track('b')]);
  await engine.play(0);
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  expect(media.mediaCreateSession).toHaveBeenLastCalledWith(
    expect.objectContaining({ source: { url: 'https://stream.example/b' } }),
  );
});

it('sends volume only once the session reports the capability', async () => {
  const { media, engine, caps } = setup();
  engine.enqueue([track('a')]);
  await engine.play(0);
  engine.setVolume(0.5);
  expect(media.mediaSendCommand).not.toHaveBeenCalled();
  caps[0]!(['volume']);
  expect(media.mediaSendCommand).toHaveBeenCalledWith('s1', 'volume', 0.5);
  caps[0]!(['volume']);
  expect(media.mediaSendCommand).toHaveBeenCalledTimes(1);
});

it('advances on natural completion but not on a user stop', async () => {
  const { media, engine, states } = setup();
  engine.enqueue([track('a'), track('b')]);
  await engine.play(0);
  states[0]!({ status: 'stopped', reason: 'user' });
  expect(media.mediaCreateSession).toHaveBeenCalledTimes(1);
  states[0]!({ status: 'stopped', reason: 'ended' });
  expect(media.mediaCreateSession).toHaveBeenCalledTimes(2);
  // The first session's callbacks are dead once the next track loads.
  states[0]!({ status: 'stopped', reason: 'ended' });
  expect(media.mediaCreateSession).toHaveBeenCalledTimes(2);
});
