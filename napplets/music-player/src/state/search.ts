import type { CatalogEvent } from '../catalog';
import {
  groupResults,
  judge,
  matches,
  parseTerms,
  searchFilters,
  sourceKey,
  supportCache,
  type SearchGroups,
} from '../search';
import type { OutboxQuery, QueryOptions } from './releases';
import { createStore } from './store';

/** Pages of older releases the fallback scan loads before asking to keep going. */
export const SCAN_PAGES = 8;
export const SCAN_RELEASES = 200;
export const DEBOUNCE_MS = 500;
const UNSUPPORTED = "Full-text search isn't supported by these relays";

export interface SearchNote {
  text: string;
  action?: { label: string; run: () => void };
}
export interface SearchState {
  /** Status line under the search bar, or null when hidden. */
  note: SearchNote | null;
  /** Verified NIP-50 results; null shows the locally filtered release grid instead. */
  groups: SearchGroups | null;
}
export interface SearchDeps {
  query: OutboxQuery;
  /** The live catalog query options (`relays` absent = shell-routed). */
  options: QueryOptions;
  /** Bumped when the catalog source changes. */
  version(): number;
  releases(): Iterable<CatalogEvent>;
  /** Load the next page of older releases: its size, or -1 when it failed or went stale. */
  loadMore(): Promise<number>;
  /** Whether older releases may still exist. */
  canLoadMore(): boolean;
}

/**
 * NIP-50 catalog search over NAP-OUTBOX, as a UI-free state machine. Typing
 * keeps the instant local filter; the network search runs on Enter or after a
 * pause. When the source cannot search, it falls back to the local filter and
 * pages older releases until a match turns up or the scan budget runs out.
 */
export function createSearch(deps: SearchDeps) {
  const store = createStore<SearchState>({ note: null, groups: null });
  const support = supportCache();
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = { query: '', key: '', version: -1 };
  let terms: string[] = [];
  let prefix = '';

  const live = (id: number, version: number) => id === seq && version === deps.version();
  const localMatches = () => {
    let n = 0;
    for (const e of deps.releases()) if (matches(e, terms)) n++;
    return n;
  };
  const size = () => [...deps.releases()].length;
  const say = (text: string, action?: SearchNote['action']) =>
    store.set({ note: { text, action } });

  /** Drop any search state and show the plain release grid (the query text stays). */
  function dismiss() {
    ++seq;
    clearTimeout(timer);
    last = { query: '', key: '', version: -1 };
    store.set({ note: null, groups: null });
  }

  async function run(query: string, force = false) {
    const version = deps.version();
    const key = sourceKey(deps.options);
    if (!force && last.query === query && last.key === key && last.version === version) return;
    last = { query, key, version };
    const id = ++seq;
    terms = parseTerms(query);
    if (!terms.length) return dismiss();
    if (support.get(key) === false) return fallback(id, version, UNSUPPORTED);
    say('Searching…');
    let groups: SearchGroups;
    let failed = false;
    try {
      const result = await deps.query(searchFilters(query), deps.options);
      if (!live(id, version)) return;
      groups = groupResults(
        result.events.map((r) => r.event),
        terms,
      );
      failed = !!result.error && !result.events.length;
    } catch {
      if (!live(id, version)) return;
      groups = groupResults([], terms);
      failed = true;
    }
    const verdict = judge(groups.received, groups.verified, failed);
    support.record(key, verdict);
    if (verdict === 'supported') {
      store.set({
        groups,
        note: { text: `${groups.verified} result${groups.verified === 1 ? '' : 's'}` },
      });
      return;
    }
    await fallback(
      id,
      version,
      verdict === 'unsupported'
        ? UNSUPPORTED
        : verdict === 'failed'
          ? 'Search failed'
          : 'No full-text results',
    );
  }

  /** Local filter over loaded releases, paging older ones until something matches. */
  async function fallback(id: number, version: number, reason: string) {
    prefix = reason + ' — ';
    store.set({ groups: null });
    let pages = 0;
    const start = size();
    while (
      live(id, version) &&
      localMatches() === 0 &&
      deps.canLoadMore() &&
      pages < SCAN_PAGES &&
      size() - start < SCAN_RELEASES
    ) {
      say(`${prefix}searching older releases… ${size()} scanned`, { label: 'Stop', run: stopScan });
      const loaded = await deps.loadMore();
      pages++;
      if (loaded < 0) break;
    }
    if (live(id, version)) finish();
  }
  function stopScan() {
    ++seq;
    finish();
  }
  function finish() {
    const found = localMatches();
    const scanned = size();
    const more = deps.canLoadMore()
      ? { label: found ? 'Load more' : 'Keep searching', run: keepSearching }
      : undefined;
    say(
      found
        ? `${prefix}showing ${found} match${found === 1 ? '' : 'es'} from ${scanned} loaded releases`
        : `${prefix}no matches in ${scanned} loaded releases`,
      more,
    );
  }
  function keepSearching() {
    const id = ++seq;
    void fallback(id, deps.version(), prefix.replace(/ — $/, ''));
  }

  return {
    store,
    get: store.get,
    subscribe: store.subscribe,
    run,
    dismiss,
    /** Typing: debounce the network search; an empty query dismisses it. */
    onInput(value: string) {
      clearTimeout(timer);
      const query = value.trim();
      if (!query) return dismiss();
      if (query.length >= 2) timer = setTimeout(() => void run(query), DEBOUNCE_MS);
    },
    /** Enter: search now, even when the query did not change. */
    submit(value: string) {
      clearTimeout(timer);
      const query = value.trim();
      if (query) void run(query, true);
    },
    /** The catalog source changed: re-run the current query against the new source. */
    refresh(value: string) {
      const query = value.trim();
      dismiss();
      if (query.length >= 2) void run(query);
    },
    close() {
      ++seq;
      clearTimeout(timer);
    },
  };
}
export type Search = ReturnType<typeof createSearch>;
