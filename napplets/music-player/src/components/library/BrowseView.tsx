import { useEffect, useRef } from 'preact/hooks';
import { artwork, tag, titleOf, type CatalogEvent } from '../../catalog';
import { describe } from '../../catalog-source';
import { useServices } from '../../context';
import { useStore } from '../../hooks/useStore';
import { useNav } from '../../nav';
import { matches, parseTerms } from '../../search';
import { Art } from '../Art';
import { SearchResults } from './SearchResults';
import { ShareButton } from '../ShareButton';
import { targetFromEvent } from '../../share/target';

function ReleaseCard({ release }: { release: CatalogEvent }) {
  const nav = useNav();
  return (
    <div class="release-card">
      <button class="release" onClick={() => nav.openAlbum(release)}>
        <Art url={artwork(release)} lazy />
        <span class="meta">
          <span class="title">{titleOf(release)}</span>
          <span class="sub">{tag(release, 'artist')}</span>
        </span>
      </button>
      <ShareButton class="icon share card-share" label="Copy album link" target={targetFromEvent(release)} />
    </div>
  );
}

/** Release grid with instant local filtering, NIP-50 search and paging. */
export function BrowseView({ hidden, onSettings }: { hidden: boolean; onSettings: () => void }) {
  const { catalog, search, source, has } = useServices();
  const nav = useNav();
  const { releases, loading, status, more } = useStore(catalog);
  const { note, groups } = useStore(search);
  const { settings } = useStore(source);
  const results = useRef<HTMLUListElement>(null);
  const terms = parseTerms(nav.query.trim());
  const shown = [...releases.values()]
    .sort((a, b) => b.created_at - a.created_at)
    .filter((e) => matches(e, terms));
  const label = describe(settings);

  useEffect(() => {
    if (groups && results.current) results.current.scrollTop = 0;
  }, [groups]);

  return (
    <div id="lib-browse" class="view" hidden={hidden}>
      <div class="bar">
        <input
          id="search"
          type="search"
          placeholder="Artist, album or song"
          aria-label="Search artists, albums and songs"
          title="Filters loaded releases; Enter searches the catalog relays"
          value={nav.query}
          onInput={(e) => {
            nav.setQuery(e.currentTarget.value);
            search.onInput(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            search.submit(e.currentTarget.value);
          }}
        />
        <button
          id="open-settings"
          class="icon source"
          title={'Catalog source: ' + label}
          aria-label="Catalog source settings"
          hidden={!has.outbox}
          onClick={onSettings}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path
              d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.4-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.4 2.7a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.4 2.5-1c.5.4 1.1.7 1.7 1l.4 2.7h4l.4-2.7c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
              transform="translate(-1 0)"
            />
          </svg>
          <span id="source-label" class="source-label">
            {label}
          </span>
        </button>
      </div>
      <div id="search-note" class="search-note" hidden={!note}>
        <span id="search-text" role="status">
          {note?.text}
        </span>
        <button
          id="search-action"
          class="ghost"
          hidden={!note?.action}
          onClick={() => note?.action?.run()}
        >
          {note?.action?.label}
        </button>
      </div>
      <div id="releases" class="list grid" hidden={!!groups}>
        {shown.map((release) => (
          <ReleaseCard key={release.id} release={release} />
        ))}
        {nav.query.trim() && !shown.length && (
          <p class="empty">{`No matches in ${releases.size} loaded release${releases.size === 1 ? '' : 's'}.`}</p>
        )}
      </div>
      <ul
        id="search-results"
        class="list search-results"
        aria-label="Search results"
        hidden={!groups}
        ref={results}
      >
        {groups && <SearchResults groups={groups} />}
      </ul>
      <div class="foot">
        <span id="catalog-status" role="status">
          {status}
        </span>
        <button
          id="more"
          class="ghost"
          hidden={more.hidden}
          disabled={loading}
          onClick={() => void catalog.browse()}
        >
          {more.label}
        </button>
      </div>
    </div>
  );
}
