export interface CatalogEvent {
  kind: number;
  pubkey: string;
  tags: string[][];
  created_at: number;
  id: string;
}
export const tag = (event: CatalogEvent, name: string) =>
  event.tags.find((t) => t[0] === name)?.[1] ?? '';
/** Display title, with a placeholder for untitled events. */
export const titleOf = (event?: CatalogEvent) => (event && tag(event, 'title')) || 'Untitled';
export const address = (event: CatalogEvent) =>
  [event.kind, event.pubkey, tag(event, 'd')].join(':');
export function newest(events: CatalogEvent[]) {
  const map = new Map<string, CatalogEvent>();
  for (const event of events) {
    const key = address(event);
    const old = map.get(key);
    if (
      !old ||
      event.created_at > old.created_at ||
      (event.created_at === old.created_at && event.id < old.id)
    )
      map.set(key, event);
  }
  return map;
}
export function references(album: CatalogEvent) {
  return album.tags
    .filter((t) => t[0] === 'a' && /^36787:[a-f0-9]{64}:.+/.test(t[1] ?? ''))
    .map((t) => t[1]!);
}
export function trackFilter(ref: string) {
  const [, author, ...identifier] = ref.split(':');
  return { kinds: [36787], authors: [author!], '#d': [identifier.join(':')] };
}
export function playable(event?: CatalogEvent) {
  try {
    const url = new URL(event ? tag(event, 'url') : '');
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}
/** Whether the stream URL is a paywall preview rather than the full track. */
export const isPreview = (url: URL | null) => url?.searchParams.get('preview') === 'true';
/** Expected playable length in seconds: the preview length for preview streams. */
export function duration(event?: CatalogEvent) {
  if (!event) return 0;
  const seconds = Number(tag(event, isPreview(playable(event)) ? 'preview_duration' : 'duration'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}
/** Public HTTPS cover art, if the event names one. */
export function artwork(event?: CatalogEvent) {
  try {
    const url = new URL(event ? tag(event, 'image') : '');
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
const KEPT = new Set(['d', 'title', 'artist', 'album', 'url', 'duration', 'preview_duration', 'image']);
/** Strip an event to the tags the player needs, for durable playlist storage. */
export function compact(event: CatalogEvent): CatalogEvent {
  const { kind, pubkey, id, created_at } = event;
  return { kind, pubkey, id, created_at, tags: event.tags.filter((t) => KEPT.has(t[0] ?? '')) };
}
/** Validate a stored event shape before trusting it. */
export function isCatalogEvent(value: unknown): value is CatalogEvent {
  const e = value as CatalogEvent;
  return (
    !!e &&
    typeof e.kind === 'number' &&
    typeof e.pubkey === 'string' &&
    typeof e.id === 'string' &&
    typeof e.created_at === 'number' &&
    Array.isArray(e.tags) &&
    e.tags.every((t) => Array.isArray(t) && t.every((v) => typeof v === 'string'))
  );
}
