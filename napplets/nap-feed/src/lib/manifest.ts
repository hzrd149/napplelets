import * as nip19 from 'nostr-tools/nip19';
import type { NostrEvent } from '@napplet/sdk';

export const NAPPLET_KIND_NAMED = 35129;

export interface NappletManifestSummary {
  address: string;
  naddr: string;
  title: string;
  description: string;
  identifier: string;
  pubkey: string;
  createdAt: number;
  /** sha256 of the `/index.html` artifact; null for legacy or malformed events. */
  artifactHash: string | null;
  /**
   * Published with the pre-artifact-hash schema (path tags plus an aggregate
   * `x`). Still listed so contacts' older napplets stay visible, but never read
   * as current identity: current shells need the author to republish it.
   */
  isLegacy: boolean;
  requires: string[];
  optional: string[];
  archetypes: string[];
  intents: string[];
  hasConfig: boolean;
}

const SHA256 = /^[0-9a-f]{64}$/;

export function summarizeManifest(
  event: NostrEvent,
  relayHints: string[] = [],
): NappletManifestSummary | null {
  if (event.kind !== NAPPLET_KIND_NAMED) return null;

  const identifier = firstTagValue(event, 'd');
  if (!identifier) return null;

  const isLegacy = event.tags.some((tag) => tag[0] === 'path');
  const xTags = event.tags.filter((tag) => tag[0] === 'x');
  // Current manifests carry exactly one two-element `x`; anything else is not
  // a usable artifact identity.
  const artifactHash =
    !isLegacy && xTags.length === 1 && xTags[0]?.length === 2 && SHA256.test(xTags[0][1] ?? '')
      ? (xTags[0][1] ?? null)
      : null;

  const title = firstTagValue(event, 'title') || identifier;
  // NIP-5D puts the description in `content`; legacy events used a tag.
  const description =
    event.content.trim() || (isLegacy ? firstTagValue(event, 'description') || '' : '');
  const optional = uniqueTagValues(event, 'O');
  const requires = (isLegacy ? uniqueTagValues(event, 'requires') : uniqueTagValues(event, 'R'))
    // A domain both required and optional is treated as optional, as writers do.
    .filter((domain) => !optional.includes(domain));
  const archetypes = isLegacy ? uniqueTagValues(event, 'archetype') : uniqueTagValues(event, 'z');
  const intents = isLegacy
    ? [
        ...new Set(
          event.tags
            .filter((tag) => tag[0] === 'archetype' && Boolean(tag[2]))
            .map((tag) => tag[2] as string),
        ),
      ]
    : uniqueTagValues(event, 'i');

  return {
    address: `${event.kind}:${event.pubkey}:${identifier}`,
    naddr: nip19.naddrEncode({
      kind: event.kind,
      pubkey: event.pubkey,
      identifier,
      relays: relayHints,
    }),
    title,
    description,
    identifier,
    pubkey: event.pubkey,
    createdAt: event.created_at,
    artifactHash,
    isLegacy,
    requires,
    optional,
    archetypes,
    intents,
    hasConfig: event.tags.some((tag) => tag[0] === 'config' && Boolean(tag[1])),
  };
}

export function upsertNewest(
  items: Map<string, NappletManifestSummary>,
  next: NappletManifestSummary,
): boolean {
  const current = items.get(next.address);
  if (current && current.createdAt >= next.createdAt) return false;
  items.set(next.address, next);
  return true;
}

export function sortedSummaries(items: Iterable<NappletManifestSummary>): NappletManifestSummary[] {
  return [...items].sort((a, b) => b.createdAt - a.createdAt || a.title.localeCompare(b.title));
}

function firstTagValue(event: NostrEvent, name: string): string | null {
  return event.tags.find((tag) => tag[0] === name && Boolean(tag[1]))?.[1] ?? null;
}

function uniqueTagValues(event: NostrEvent, name: string): string[] {
  return [
    ...new Set(event.tags.filter((tag) => tag[0] === name && Boolean(tag[1])).map((tag) => tag[1])),
  ];
}
