// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';

const { handlers, close, onDelivery } = vi.hoisted(() => {
  const handlers: ((delivery: unknown) => void)[] = [];
  const close = vi.fn();
  return {
    handlers,
    close,
    onDelivery: vi.fn((handler: (delivery: unknown) => void) => {
      handlers.push(handler);
      return { close };
    }),
  };
});
vi.mock('@napplet/sdk', () => ({
  config: {},
  storageGetItem: vi.fn(),
  storageSetItem: vi.fn(),
  storageRemoveItem: vi.fn(),
  intentOnDelivery: onDelivery,
}));
import {
  ARCHETYPE_ENTRIES,
  INTENT_PARAMS,
  OPEN_CONVENTION,
  PLAY_CONVENTION,
  buildInvocation,
  subscribeIntents,
} from '../share/intents';
import { parseMusicTarget } from '../share/target';

const PK = 'b'.repeat(64);
const delivery = (convention: string, action: string, payload?: unknown) => ({
  sender: 'x',
  archetype: 'music-player',
  action,
  convention,
  payload,
});

beforeEach(() => {
  handlers.length = 0;
  onDelivery.mockClear();
  close.mockClear();
  vi.stubGlobal('napplet', { intent: {} });
});

it('declares the two conventions with the shared params', () => {
  expect(INTENT_PARAMS).toEqual(['address', 'pubkey', 'relays']);
  expect(ARCHETYPE_ENTRIES.map((e) => e.convention)).toEqual([OPEN_CONVENTION, PLAY_CONVENTION]);
  expect(ARCHETYPE_ENTRIES.every((e) => e.slug === 'music-player')).toBe(true);
});

it('builds invocations whose payload parses back to the same target', () => {
  const album = { kind: 'album' as const, pubkey: PK, d: 'x:y', relays: ['wss://relay.wavlake.com'] };
  const open = buildInvocation(album, 'open');
  expect(open).toEqual({
    uri: OPEN_CONVENTION,
    payload: { address: `34139:${PK}:x:y`, relays: ['wss://relay.wavlake.com'] },
  });
  expect(parseMusicTarget(open.payload)).toEqual({ ok: true, target: album });

  const artist = { kind: 'artist' as const, pubkey: PK, relays: [] };
  expect(buildInvocation(artist, 'play')).toEqual({ uri: PLAY_CONVENTION, payload: { pubkey: PK } });
});

it('returns null and never subscribes without the intent domain', () => {
  vi.stubGlobal('napplet', {});
  expect(subscribeIntents({ open: vi.fn(), play: vi.fn() })).toBeNull();
  expect(onDelivery).not.toHaveBeenCalled();
});

it('returns null when the runtime refuses the subscription', () => {
  onDelivery.mockImplementationOnce(() => {
    throw new Error('nope');
  });
  expect(subscribeIntents({ open: vi.fn(), play: vi.fn() })).toBeNull();
});

it('routes open and play, validates payloads and ignores foreign or mismatched deliveries', () => {
  const open = vi.fn();
  const play = vi.fn();
  const error = vi.fn();
  const sub = subscribeIntents({ open, play, error });
  const deliver = handlers[0]!;

  deliver(delivery(OPEN_CONVENTION, 'open', { address: `36787:${PK}:t` }));
  expect(open).toHaveBeenCalledWith({ kind: 'track', pubkey: PK, d: 't', relays: [] });

  deliver(delivery(PLAY_CONVENTION, 'play', { pubkey: PK }));
  expect(play).toHaveBeenCalledWith({ kind: 'artist', pubkey: PK, relays: [] });

  deliver(delivery(OPEN_CONVENTION, 'open')); // bare open: launch/focus only
  deliver(delivery('napplet:note/open', 'open', { pubkey: PK }));
  deliver(delivery(OPEN_CONVENTION, 'play', { pubkey: PK })); // action does not match convention
  deliver({ ...delivery(PLAY_CONVENTION, 'play', { pubkey: PK }), archetype: 'other' });
  expect(open).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledTimes(1);
  expect(error).not.toHaveBeenCalled();

  deliver(delivery(PLAY_CONVENTION, 'play')); // play needs a target
  deliver(delivery(OPEN_CONVENTION, 'open', { address: 'nope' }));
  expect(error).toHaveBeenCalledTimes(2);

  sub!.close();
  expect(close).toHaveBeenCalled();
});

it('reports a throwing handler through error instead of breaking the subscription', () => {
  const error = vi.fn();
  subscribeIntents({
    open: () => {
      throw new Error('boom');
    },
    play: vi.fn(),
    error,
  });
  handlers[0]!(delivery(OPEN_CONVENTION, 'open', { pubkey: PK }));
  expect(error).toHaveBeenCalledWith('boom');
});
