import { outbox } from '@napplet/sdk';
import { duration, playable, tag, type CatalogEvent } from './catalog';
import { clock } from './queue';
import { runtimeHasDomain } from './domain-availability';
import { albumFavorite, artistFavorite, trackFavorite, type Favorite } from './favorites';
import {
  groupResults,
  judge,
  matches,
  parseTerms,
  searchFilters,
  sourceKey,
  supportCache,
  type SearchGroups,
} from './search';

/** Pages of older releases the fallback scan loads before asking to keep going. */
export const SCAN_PAGES = 8;
export const SCAN_RELEASES = 200;
export const DEBOUNCE_MS = 500;

export interface SearchDeps {
  /** The live catalog query options (`relays` absent = shell-routed). */
  options: { relays?: string[]; timeoutMs: number };
  /** Bumped when the catalog source changes. */
  version(): number;
  releases(): Iterable<CatalogEvent>;
  /** Load the next page of older releases: its size, or -1 when it failed or went stale. */
  loadMore(): Promise<number>;
  /** Whether older releases may still exist. */
  canLoadMore(): boolean;
  /** Re-render the locally filtered release grid. */
  showReleases(): void;
  openAlbum(event: CatalogEvent): void;
  showArtist(pubkey: string, name: string): void;
  play(event: CatalogEvent): void;
  enqueue(event: CatalogEvent): void;
  canPlay(): boolean;
  icon(id: string): SVGSVGElement;
  iconButton(id: string, label: string, action: () => void): HTMLButtonElement;
  starButton(label: string, item: Favorite | null): HTMLButtonElement;
  text(tagName: string, className: string, value: string): HTMLElement;
}

const UNSUPPORTED = "Full-text search isn't supported by these relays";

/**
 * NIP-50 catalog search over NAP-OUTBOX. Typing keeps the instant local filter;
 * the network search runs on Enter or after a pause. When the source cannot
 * search, it falls back to the local filter and pages older releases until a
 * match turns up or the scan budget runs out.
 */
export function createSearchView(deps: SearchDeps) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const input = $<HTMLInputElement>('search');
  const results = $('search-results');
  const grid = $('releases');
  const note = $('search-note');
  const noteText = $('search-text');
  const action = $<HTMLButtonElement>('search-action');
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

  function say(message: string, button?: { label: string; run: () => void }) {
    note.hidden = false;
    noteText.textContent = message;
    action.hidden = !button;
    if (button) {
      action.textContent = button.label;
      action.onclick = button.run;
    }
  }
  function showGrid() {
    results.hidden = true;
    results.replaceChildren();
    grid.hidden = false;
  }

  /** Drop any search state and show the plain release grid (the input keeps its text). */
  function dismiss() {
    ++seq;
    clearTimeout(timer);
    last = { query: '', key: '', version: -1 };
    note.hidden = true;
    showGrid();
  }

  function onInput() {
    deps.showReleases();
    clearTimeout(timer);
    const query = input.value.trim();
    if (!query) return dismiss();
    if (!runtimeHasDomain('outbox')) return;
    if (query.length >= 2) timer = setTimeout(() => void run(query), DEBOUNCE_MS);
  }
  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    clearTimeout(timer);
    const query = input.value.trim();
    if (query && runtimeHasDomain('outbox')) void run(query, true);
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
      const result = await outbox.query(searchFilters(query), deps.options);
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
    if (verdict === 'supported') return renderResults(groups);
    fallback(
      id,
      version,
      verdict === 'unsupported' ? UNSUPPORTED : verdict === 'failed' ? 'Search failed' : 'No full-text results',
    );
  }

  /** Local filter over loaded releases, paging older ones until something matches. */
  async function fallback(id: number, version: number, reason: string) {
    prefix = reason + ' — ';
    showGrid();
    deps.showReleases();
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

  function renderResults(groups: SearchGroups) {
    const { text, icon, iconButton, starButton } = deps;
    const sections: HTMLElement[] = [];
    const section = (label: string, rows: HTMLElement[]) => {
      if (!rows.length) return;
      sections.push(text('li', 'group', `${label} · ${rows.length}`), ...rows);
    };
    const row = (glyph: string, title: string, sub: string, open: () => void, hint: string, tools: HTMLElement[]) => {
      const li = document.createElement('li');
      li.className = 'row';
      const main = document.createElement('button');
      main.className = 'main';
      main.title = hint;
      const num = document.createElement('span');
      num.className = 'num';
      num.append(icon(glyph));
      main.append(num, text('span', 'title', title), text('span', 'sub', sub));
      main.onclick = open;
      const box = document.createElement('span');
      box.className = 'tools';
      box.append(...tools);
      li.append(main, box);
      return { li, main };
    };
    section(
      'Artists',
      groups.artists.map(
        (a) =>
          row('person', a.name, 'Artist', () => showArtist(a.pubkey, a.name), 'Show releases', [
            starButton('Favorite artist', artistFavorite(a.event)),
          ]).li,
      ),
    );
    section(
      'Albums',
      groups.albums.map(
        (e) =>
          row('disc', tag(e, 'title') || 'Untitled', tag(e, 'artist'), () => deps.openAlbum(e), 'Open album', [
            starButton('Favorite album', albumFavorite(e)),
          ]).li,
      ),
    );
    section(
      'Songs',
      groups.tracks.map((e) => {
        const sub = [tag(e, 'artist'), tag(e, 'album')].filter(Boolean).join(' · ');
        const add = iconButton('add', 'Add to playlist', () => deps.enqueue(e));
        add.disabled = !playable(e);
        const { li, main } = row('play', tag(e, 'title') || 'Untitled', sub, () => deps.play(e), 'Play', [
          add,
          starButton('Favorite song', trackFavorite(e)),
        ]);
        main.append(text('span', 'dur', duration(e) ? clock(duration(e)) : ''));
        main.disabled = !deps.canPlay() || !playable(e);
        return li;
      }),
    );
    grid.hidden = true;
    results.replaceChildren(...sections);
    results.hidden = false;
    results.scrollTop = 0;
    say(`${groups.verified} result${groups.verified === 1 ? '' : 's'}`);
  }

  function showArtist(pubkey: string, name: string) {
    dismiss();
    deps.showArtist(pubkey, name);
  }

  /** The catalog source changed: re-run the current query against the new source. */
  function refresh() {
    const query = input.value.trim();
    dismiss();
    if (query.length >= 2) void run(query);
  }

  input.addEventListener('keydown', onKeydown);
  return { onInput, dismiss, refresh, run };
}
