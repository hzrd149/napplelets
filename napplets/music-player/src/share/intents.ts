import { intentOnDelivery, type IntentDelivery, type Subscription } from '@napplet/sdk';
import { runtimeHasDomain } from '../domain-availability';
import { parseMusicTarget, targetAddress, type MusicTarget } from './target';

export const ARCHETYPE = 'music-player';
export const OPEN_CONVENTION = 'napplet:music-player/open';
export const PLAY_CONVENTION = 'napplet:music-player/play';
/** Payload field names advertised as `params` on both `i` tags. */
export const INTENT_PARAMS = ['address', 'pubkey', 'relays'] as const;

export type MusicAction = 'open' | 'play';
export const CONVENTIONS: Record<MusicAction, string> = { open: OPEN_CONVENTION, play: PLAY_CONVENTION };

/** The `archetypes` entries for `nip5aManifest` (phase B wires them into vite.config.ts). */
export const ARCHETYPE_ENTRIES = [
  { slug: ARCHETYPE, convention: OPEN_CONVENTION, params: [...INTENT_PARAMS] },
  { slug: ARCHETYPE, convention: PLAY_CONVENTION, params: [...INTENT_PARAMS] },
];

export type MusicPayload = { address: string; relays?: string[] } | { pubkey: string; relays?: string[] };

/** URI and payload for `intentOpen` / `intentInvoke` on the sending side. */
export function buildInvocation(target: MusicTarget, action: MusicAction): { uri: string; payload: MusicPayload } {
  const relays = target.relays.length ? { relays: [...target.relays] } : {};
  const payload: MusicPayload =
    target.kind === 'artist' ? { pubkey: target.pubkey, ...relays } : { address: targetAddress(target), ...relays };
  return { uri: CONVENTIONS[action], payload };
}

export interface IntentHandlers {
  open(target: MusicTarget): void;
  play(target: MusicTarget): void;
  /** A delivery for one of our conventions whose payload did not validate. */
  error?(reason: string): void;
}

const ACTION_BY_CONVENTION = new Map<string, MusicAction>([
  [OPEN_CONVENTION, 'open'],
  [PLAY_CONVENTION, 'play'],
]);

/** Route one delivery; exported for tests. Bare `open` (no payload) is the launch/focus case and is ignored. */
export function handleDelivery(delivery: IntentDelivery, handlers: IntentHandlers): void {
  const action = ACTION_BY_CONVENTION.get(delivery.convention);
  if (!action || delivery.action !== action || delivery.archetype !== ARCHETYPE) return;
  if (action === 'open' && delivery.payload == null) return;
  const parsed = parseMusicTarget(delivery.payload);
  if (!parsed.ok) {
    handlers.error?.(parsed.error);
    return;
  }
  handlers[action](parsed.target);
}

/**
 * Subscribe to deliveries for the two music-player conventions. Returns null
 * when the runtime did not inject `intent` (or refused the subscription), so
 * the caller knows deep links are unavailable. Subscribe early in startup: the
 * runtime retains a cold-start delivery until a handler registers.
 */
export function subscribeIntents(handlers: IntentHandlers): Subscription | null {
  if (!runtimeHasDomain('intent')) return null;
  try {
    return intentOnDelivery((delivery) => {
      try {
        handleDelivery(delivery, handlers);
      } catch (error) {
        handlers.error?.(error instanceof Error ? error.message : String(error));
      }
    });
  } catch {
    return null;
  }
}
