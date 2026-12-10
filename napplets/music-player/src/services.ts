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

export interface Domains {
  media: boolean;
  outbox: boolean;
  storage: boolean;
  resource: boolean;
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

  /** Read stored state and the first catalog page; resolves with whether a playlist was restored. */
  function start() {
    if (has.storage) void favorites.load().catch(() => undefined);
    if (has.outbox)
      void catalogSource
        .load()
        .catch(() => DEFAULT_SETTINGS)
        .then((settings) => {
          catalog.apply(settings);
          source.set((s) => ({ ...s, ...catalogSource.current() }));
          return catalog.browse();
        });
    return persistence.restore();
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
    start,
    /** Write pending state and release every session, subscription, timer and URL. */
    dispose() {
      persistence.flush();
      persistence.close();
      engine.dispose();
      search.close();
      catalogSource.close();
      art.clear();
      portraits.clear();
    },
  };
}
export type Services = ReturnType<typeof createServices>;
