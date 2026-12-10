import { commonEncodeNip19, type CommonNip19EncodeInput } from '@napplet/sdk';
import { runtimeHasDomain } from '../domain-availability';
import { OPEN_CONVENTION } from './intents';
import { encodeNaddr, encodeNprofile } from './nip19';
import { ALBUM_KIND, TRACK_KIND, targetAddress, type MusicTarget } from './target';

/** Hints keep a shared string short; the first catalog relays are enough. */
export const SHARE_RELAY_LIMIT = 2;

export function encodeInput(entity: MusicTarget): CommonNip19EncodeInput {
  const relays = entity.relays.slice(0, SHARE_RELAY_LIMIT);
  return entity.kind === 'artist'
    ? { type: 'nprofile', pubkey: entity.pubkey, relays }
    : { type: 'naddr', kind: entity.kind === 'album' ? ALBUM_KIND : TRACK_KIND, pubkey: entity.pubkey, identifier: entity.d, relays };
}

function encodeLocally(input: CommonNip19EncodeInput): string | null {
  try {
    if (input.type === 'nprofile') return encodeNprofile(input.pubkey, input.relays);
    if (input.type === 'naddr') return encodeNaddr(input.kind, input.pubkey, input.identifier, input.relays);
  } catch {
    // Over-long `d` or relay (> 255 bytes) cannot be TLV-encoded.
  }
  return null;
}

/**
 * Shareable NIP-19 string: `naddr` for albums and tracks, `nprofile` for
 * artists. Prefers the shell's NAP-COMMON encoder, falls back to the local
 * encoder, and as a last resort returns the plain coordinate / hex pubkey
 * (both are still valid intent `address` / `pubkey` values). Never rejects.
 */
export async function shareString(entity: MusicTarget): Promise<string> {
  const input = encodeInput(entity);
  if (runtimeHasDomain('common')) {
    try {
      const result = await commonEncodeNip19(input);
      if (result.ok && typeof result.value === 'string' && result.value.startsWith(`${input.type}1`)) return result.value;
    } catch {
      // Fall through to the local encoder.
    }
  }
  return encodeLocally(input) ?? (entity.kind === 'artist' ? entity.pubkey : targetAddress(entity));
}

/**
 * A `napplet:music-player/open?…` intent link in query shorthand that opens
 * `entity` in this player for whoever follows it. `nostr` is the entity's
 * {@link shareString}; a plain coordinate or hex pubkey carries no relay hints
 * of its own, so the hints then go in a `relays` parameter.
 */
export function intentLink(entity: MusicTarget, nostr: string): string {
  const field = entity.kind === 'artist' ? 'pubkey' : 'address';
  let query = `${field}=${encodeURIComponent(nostr)}`;
  const relays = entity.relays.slice(0, SHARE_RELAY_LIMIT);
  if (!/^n(addr|profile)1/.test(nostr) && relays.length) query += `&relays=${encodeURIComponent(relays.join(','))}`;
  return `${OPEN_CONVENTION}?${query}`;
}

/** Both share forms for one entity: its NIP-19 address and its intent link. Never rejects. */
export async function shareLinks(entity: MusicTarget): Promise<{ nostr: string; intent: string }> {
  const nostr = await shareString(entity);
  return { nostr, intent: intentLink(entity, nostr) };
}

/**
 * Copy to the clipboard. Opaque `allow-scripts` frames only get
 * `navigator.clipboard` when the shell grants `clipboard-write`, so `'manual'`
 * tells the UI to show the value selected for Ctrl+C instead. Never throws.
 */
export async function copyText(text: string): Promise<'copied' | 'manual'> {
  try {
    const clipboard = (globalThis as { navigator?: Navigator }).navigator?.clipboard;
    if (!clipboard?.writeText) return 'manual';
    await clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'manual';
  }
}
