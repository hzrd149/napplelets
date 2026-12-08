/**
 * The published version of a replaceable or addressable event, so a list or
 * profile can be edited from what is live instead of from scratch (publishing
 * a fresh one would otherwise wipe the existing entries).
 */
import { outbox, type NostrEvent, type NostrFilter } from '@napplet/sdk';
import { isAddressableKind, isReplaceableKind, type Draft } from '@napplelets/event-kit';

/** Whether a kind has one current version per author (and `d` tag). */
export function hasCurrentVersion(kind: number): boolean {
  return isReplaceableKind(kind) || isAddressableKind(kind);
}

/** The filter for the current version, or null when it cannot be addressed yet. */
export function currentFilter(
  kind: number,
  pubkey: string,
  identifier?: string,
): NostrFilter | null {
  if (isReplaceableKind(kind)) return { kinds: [kind], authors: [pubkey], limit: 1 };
  if (isAddressableKind(kind)) {
    if (identifier === undefined) return null;
    return { kinds: [kind], authors: [pubkey], '#d': [identifier], limit: 1 } as NostrFilter;
  }
  return null;
}

/** Newest event among relay answers (ties broken by lowest id, per NIP-01). */
export function newest(events: NostrEvent[]): NostrEvent | null {
  return events.reduce<NostrEvent | null>(
    (best, event) =>
      !best ||
      event.created_at > best.created_at ||
      (event.created_at === best.created_at && event.id < best.id)
        ? event
        : best,
    null,
  );
}

export async function fetchCurrent(
  filter: NostrFilter,
  pubkey: string,
): Promise<NostrEvent | null> {
  const result = await outbox.query([filter], { authors: [pubkey], timeoutMs: 8000 });
  // Only trust exact matches; a shell may answer with more than was asked.
  const kinds = filter.kinds ?? [];
  const d = (filter as Record<string, unknown>)['#d'] as string[] | undefined;
  const matches = result.events
    .map((item) => item.event)
    .filter(
      (e) =>
        e.pubkey === pubkey &&
        kinds.includes(e.kind) &&
        (!d || d.includes(e.tags.find((t) => t[0] === 'd')?.[1] ?? '')),
    );
  const event = newest(matches);
  if (!event && result.error) throw new Error(result.error);
  return event;
}

/** An editable draft from a published event; it will be republished as new. */
export function draftFromEvent(event: NostrEvent): Draft {
  return {
    kind: event.kind,
    content: event.content,
    tags: event.tags.map((tag) => [...tag]),
    created_at: 'now',
  };
}
