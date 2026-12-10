import {
  mediaCreateSession,
  mediaDestroySession,
  mediaOnCapabilities,
  mediaOnCommand,
  mediaOnEnded,
  mediaOnState,
  mediaSendCommand,
  outbox,
  resourceBytes,
  storageGetItem,
  storageSetItem,
} from '@napplet/sdk';
import {
  createCatalogSource,
  DEFAULT_SETTINGS,
  type CatalogSettings,
  type SettingsOrigin,
} from './catalog-source';
import { runtimeHasDomain } from './domain-availability';
import { favoriteStore, type Favorite } from './favorites';
import { createArtCache } from './lib/art-cache';
import { createPlaybackEngine, type MediaApi } from './state/engine';
import { createPersistence } from './state/persistence';
import { initialState, type PlayerState } from './state/player';
import { createReleases, type OutboxQuery } from './state/releases';
import { createSearch } from './state/search';
import { createStore } from './state/store';
import { createDeepLinks } from './share/deep-link';
import type { MusicTarget } from './share/target';

export interface Domains {
  media: boolean;
  outbox: boolean;
  storage: boolean;
  resource: boolean;
  intent: boolean;
  common: boolean;
}

/**
 * Everything the player runs on, created once outside the UI: playback,
 * persistence, the catalog, search, favorites, catalog source and cover art.
 * Domains are presence-checked once; every service degrades without its domain.
 */
export function createServices() {
  const has: Domains = {
    media: runtimeHasDomain('media'),
    outbox: runtimeHasDomain('outbox'),
    storage: runtimeHasDomain('storage'),
    resource: runtimeHasDomain('resource'),
    intent: runtimeHasDomain('intent'),
    common: runtimeHasDomain('common'),
  };
  const query = ((filters, options) => outbox.query(filters as never, options)) as OutboxQuery;
  const media: MediaApi = {
    mediaCreateSession: mediaCreateSession as MediaApi['mediaCreateSession'],
    mediaDestroySession,
    mediaSendCommand: mediaSendCommand as MediaApi['mediaSendCommand'],
    mediaOnState: mediaOnState as MediaApi['mediaOnState'],
    mediaOnEnded,
    mediaOnCapabilities,
    mediaOnCommand:
      typeof mediaOnCommand === 'function'
        ? (mediaOnCommand as MediaApi['mediaOnCommand'])
        : undefined,
  };

  const player = createStore<PlayerState>(initialState());
  const engine = createPlaybackEngine(player, media, { hasMedia: has.media });
  const persistence = createPersistence(
    player,
    has.storage ? { get: storageGetItem, set: storageSetItem } : null,
  );
  const catalog = createReleases(query, has.outbox);
  const search = createSearch({
    query,
    options: catalog.options,
    version: () => catalog.get().version,
    releases: () => catalog.get().releases.values(),
    loadMore: () => catalog.browse(),
    canLoadMore: catalog.canLoadMore,
  });

  // Favorites exist only when NAP-STORAGE does: without it every star stays hidden.
  const favoriteItems = createStore<{ items: readonly Favorite[] }>({ items: [] });
  const favorites = favoriteStore({ get: storageGetItem, set: storageSetItem }, (items) =>
    favoriteItems.set({ items }),
  );

  /* Catalog source: in-napplet choice (NAP-STORAGE) > shell NAP-CONFIG > Wavlake default. */
  const source = createStore<{
    settings: CatalogSettings;
    origin: SettingsOrigin;
    generation: number;
  }>({
    settings: DEFAULT_SETTINGS,
    origin: 'default',
    generation: 0,
  });
  const catalogSource = createCatalogSource((settings) => {
    // Start the catalog over from the new source.
    catalog.reset(settings);
    source.set((s) => ({ ...catalogSource.current(), generation: s.generation + 1 }));
    void catalog.browse();
  });

  const art = createArtCache((url) => resourceBytes(url));
  /** Profile pictures are shown once per album; drop them as soon as the panel closes. */
  const portraits = createArtCache((url) => resourceBytes(url), 0);

  /** Settles once the catalog source is applied and the stored playlist is back; deep links wait for it. */
  let linksReady: Promise<unknown> = Promise.resolve();
  /**
   * The share sheet: the item being shared (null when closed) and, once the
   * clipboard refused a copy, the chosen value shown for copying by hand.
   */
  const shareSheet = createStore<{ target: MusicTarget | null; manual: string | null }>({ target: null, manual: null });
  const links = createDeepLinks({
    catalog,
    engine,
    hasOutbox: has.outbox,
    ready: () => linksReady,
    notify: (status) => catalog.store.set({ status }),
  });

  /** Read stored state and the first catalog page; resolves with whether a playlist was restored. */
  function start() {
    if (has.storage) void favorites.load().catch(() => undefined);
    let sourceReady: Promise<unknown> = Promise.resolve();
    if (has.outbox) {
      sourceReady = catalogSource
        .load()
        .catch(() => DEFAULT_SETTINGS)
        .then((settings) => {
          catalog.apply(settings);
          source.set((s) => ({ ...s, ...catalogSource.current() }));
        });
      void sourceReady.then(() => catalog.browse());
    }
    const restored = persistence.restore();
    // A link waits for both, so it resolves against the chosen source and a
    // `play` is not overwritten by the restored playlist.
    linksReady = Promise.all([sourceReady, restored.catch(() => false)]);
    // Subscribed during start, so a delivery that cold-starts the napplet is not missed.
    links.start();
    return restored;
  }

  return {
    has,
    query,
    player,
    engine,
    persistence,
    catalog,
    search,
    favorites,
    favoriteItems,
    source,
    catalogSource,
    art,
    portraits,
    links,
    shareSheet,
    start,
    /** Write pending state and release every session, subscription, timer and URL. */
    dispose() {
      persistence.flush();
      persistence.close();
      engine.dispose();
      search.close();
      catalogSource.close();
      links.close();
      art.clear();
      portraits.clear();
    },
  };
}
export type Services = ReturnType<typeof createServices>;
