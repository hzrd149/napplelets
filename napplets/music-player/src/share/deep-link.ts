import { newest, playable, references, tag, trackFilter, type CatalogEvent } from '../catalog';
import type { Releases } from '../state/releases';
import { createStore } from '../state/store';
import type { Subscription } from '@napplet/sdk';
import { subscribeIntents, type MusicAction } from './intents';
import { albumForTrack, resolveTarget, type ResolveQuery } from './resolve';
import type { MusicTarget } from './target';

/** What the UI should show after a deep link; playback has already been started by then. */
export type DeepLinkView =
  | { kind: 'album'; album: CatalogEvent }
  | { kind: 'artist'; pubkey: string; name: string }
  | { kind: 'playlist' };

export interface DeepLinkState {
  /** Bumped per applied link, so the UI applies each view exactly once. */
  seq: number;
  view: DeepLinkView | null;
}

interface Deps {
  catalog: Pick<Releases, 'query' | 'queryRelays' | 'add' | 'get'>;
  engine: { enqueue(events: readonly CatalogEvent[], options?: { replace?: boolean; start?: number }): void; flash(text: string): void };
  hasOutbox: boolean;
  /** Resolves once the catalog source is known, so a cold-start link uses it. */
  ready: () => Promise<unknown>;
  /** Short user-visible status for a link that could not be followed. */
  notify(message: string): void;
}

/**
 * NAP-INTENT deep links: validate (intents.ts), resolve over the catalog
 * source then the link's relay hints (resolve.ts), start playback for `play`,
 * and publish the view for the UI to open. A newer link supersedes one still
 * resolving.
 */
export function createDeepLinks({ catalog, engine, hasOutbox, ready, notify }: Deps) {
  const store = createStore<DeepLinkState>({ seq: 0, view: null });
  let latest = 0;
  let subscription: Subscription | null = null;

  const query: ResolveQuery = (filters, relays) =>
    relays ? catalog.queryRelays(filters, relays) : catalog.query(filters);

  /** An album's playable tracks in album order, falling back to the link's hints. */
  async function albumTracks(album: CatalogEvent, relays: string[]) {
    const refs = references(album);
    if (!refs.length) return [];
    const filters = [...new Set(refs)].map(trackFilter);
    const lookup = async (hints?: string[]) => {
      try {
        return newest((await query(filters, hints)).events.map((r) => r.event));
      } catch {
        return new Map<string, CatalogEvent>();
      }
    };
    let found = await lookup();
    if (!found.size && relays.length) found = await lookup(relays);
    return refs.map((ref) => found.get(ref)).filter((e): e is CatalogEvent => !!e && !!playable(e));
  }

  const show = (view: DeepLinkView) => store.set((s) => ({ seq: s.seq + 1, view }));

  async function follow(target: MusicTarget, action: MusicAction) {
    const mine = ++latest;
    if (!hasOutbox) return notify('Open in a shell with catalog access to follow links.');
    await ready().catch(() => undefined);
    if (mine !== latest) return;
    const resolved = await resolveTarget(target, query);
    if (mine !== latest) return;
    if (!resolved.ok) {
      engine.flash('ERR');
      return notify(resolved.error);
    }
    const value = resolved.value;
    if (value.kind === 'track') {
      if (action === 'play') {
        engine.enqueue([value.track], { replace: true, start: 0 });
        return show({ kind: 'playlist' });
      }
      const album =
        target.kind === 'artist' ? undefined : albumForTrack(target, catalog.get().releases.values());
      if (album) return show({ kind: 'album', album });
      engine.enqueue([value.track]);
      return show({ kind: 'playlist' });
    }
    const albums = value.kind === 'album' ? [value.album] : value.albums;
    catalog.add(albums);
    if (action === 'open') {
      return show(
        value.kind === 'album'
          ? { kind: 'album', album: value.album }
          : { kind: 'artist', pubkey: target.pubkey, name: tag(value.albums[0]!, 'artist') },
      );
    }
    // play: an album from track 1, an artist's newest album.
    const album = albums[0]!;
    const tracks = await albumTracks(album, target.relays);
    if (mine !== latest) return;
    if (!tracks.length) {
      engine.flash('ERR');
      notify('No playable tracks in this release.');
      return show({ kind: 'album', album });
    }
    engine.enqueue(tracks, { replace: true, start: 0 });
    show({ kind: 'playlist' });
  }

  return {
    store,
    follow,
    /** Subscribe to deliveries; false when the runtime has no NAP-INTENT. */
    start() {
      subscription ??= subscribeIntents({
        open: (target) => void follow(target, 'open'),
        play: (target) => void follow(target, 'play'),
        error: (reason) => notify(`Ignored link: ${reason}`),
      });
      return !!subscription;
    },
    close() {
      latest++;
      subscription?.close();
      subscription = null;
    },
  };
}
export type DeepLinks = ReturnType<typeof createDeepLinks>;
