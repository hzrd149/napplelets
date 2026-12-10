import { newest, type CatalogEvent } from '../catalog';
import { DEFAULT_SETTINGS, queryOptions, type CatalogSettings } from '../catalog-source';
import { createStore } from './store';

export const PAGE = 24;

export interface QueryOptions {
  relays?: string[];
  timeoutMs: number;
}
type Filter = Record<string, unknown>;
export type OutboxQuery = (
  filters: Filter[],
  options: QueryOptions,
) => Promise<{ events: { event: CatalogEvent }[]; error?: string }>;

export interface ReleasesState {
  releases: ReadonlyMap<string, CatalogEvent>;
  /** Bumped when the catalog source changes; async results from an older version are dropped. */
  version: number;
  loading: boolean;
  status: string;
  more: { hidden: boolean; label: string };
}

/**
 * The paged release catalog over NAP-OUTBOX. Every async result is checked
 * against the catalog version, so a source change discards in-flight pages,
 * artist lookups and album refreshes from the old source.
 */
export function createReleases(query: OutboxQuery, hasOutbox: boolean) {
  /** Live query options, updated in place so every catalog query shares one object. */
  const options: QueryOptions = queryOptions(DEFAULT_SETTINGS);
  const store = createStore<ReleasesState>({
    releases: new Map(),
    version: 0,
    loading: false,
    status: hasOutbox ? '' : 'Open in a shell with catalog access.',
    more: { hidden: !hasOutbox, label: 'Load releases' },
  });
  let until: number | undefined;
  let browsing: { version: number; page: Promise<number> } | undefined;

  const version = () => store.get().version;
  const merge = (events: CatalogEvent[]) =>
    store.set({ releases: newest([...store.get().releases.values(), ...events]) });

  /** One page of releases: its size, or -1 when it failed or the source changed meanwhile. */
  async function loadPage(): Promise<number> {
    const mine = version();
    store.set({ loading: true, status: 'Loading…' });
    try {
      const result = await query(
        [
          {
            kinds: [34139],
            '#t': ['album'],
            limit: PAGE,
            ...(until === undefined ? {} : { until }),
          },
        ],
        options,
      );
      if (mine !== version()) return -1;
      const page = result.events.map((r) => r.event);
      merge(page);
      if (page.length) until = Math.min(...page.map((e) => e.created_at)) - 1;
      const size = store.get().releases.size;
      store.set({
        loading: false,
        more: { hidden: page.length < PAGE, label: 'Load more' },
        status: size
          ? `${size} releases`
          : options.relays
            ? 'No releases on these relays.'
            : 'No releases from shell relays.',
      });
      return page.length;
    } catch {
      if (mine !== version()) return -1;
      store.set({
        loading: false,
        status: 'Could not load releases.',
        more: { hidden: false, label: 'Retry' },
      });
      return -1;
    }
  }

  return {
    store,
    options,
    get: store.get,
    subscribe: store.subscribe,
    /** Load the next page; concurrent callers share one in-flight page. */
    browse(): Promise<number> {
      if (!hasOutbox) return Promise.resolve(-1);
      if (browsing?.version === version()) return browsing.page;
      const entry = { version: version(), page: loadPage() };
      browsing = entry;
      void entry.page.finally(() => {
        if (browsing === entry) browsing = undefined;
      });
      return entry.page;
    },
    canLoadMore: () => hasOutbox && !store.get().more.hidden,
    /** Any catalog query against the current source. */
    query: (filters: Filter[]) => query(filters, options),
    /** Query explicit relays (deep-link hints) with the current timeout. */
    queryRelays: (filters: Filter[], relays: string[]) =>
      query(filters, { relays: [...relays], timeoutMs: options.timeoutMs }),
    /** Merge releases found elsewhere (a resolved deep link) into the catalog. */
    add(events: CatalogEvent[]) {
      merge(events);
    },
    /** Point queries at a source without restarting (first load). */
    apply(settings: CatalogSettings) {
      delete options.relays;
      Object.assign(options, queryOptions(settings, options.timeoutMs));
    },
    /** Switch source and start the catalog over. */
    reset(settings: CatalogSettings) {
      this.apply(settings);
      until = undefined;
      store.set((s) => ({
        ...s,
        releases: new Map(),
        version: s.version + 1,
        loading: false,
        status: '',
        more: { hidden: !hasOutbox, label: 'Load releases' },
      }));
    },
    /** Pull one artist's releases into the catalog. */
    async loadArtist(pubkey: string) {
      if (!hasOutbox) return;
      const mine = version();
      try {
        const result = await query(
          [{ kinds: [34139], authors: [pubkey], '#t': ['album'] }],
          options,
        );
        if (mine === version()) merge(result.events.map((r) => r.event));
      } catch {
        /* the loaded catalog stays usable */
      }
    },
    /** A newer version of a stored album from the current source, if there is one. */
    async freshAlbum(stored: CatalogEvent, id: string): Promise<CatalogEvent | undefined> {
      if (!hasOutbox) return undefined;
      const mine = version();
      const [, author, ...d] = id.split(':');
      try {
        const result = await query(
          [{ kinds: [34139], authors: [author!], '#d': [d.join(':')] }],
          options,
        );
        if (mine !== version()) return undefined;
        const fresh = newest([stored, ...result.events.map((r) => r.event)]).get(id);
        return fresh && fresh !== stored ? fresh : undefined;
      } catch {
        return undefined;
      }
    },
  };
}
export type Releases = ReturnType<typeof createReleases>;
