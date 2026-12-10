import { useServices } from '../../context';
import { useNav, type Tab } from '../../nav';
import { FavoritesView } from '../favorites/FavoritesView';
import { Icon } from '../Icon';
import { AlbumView } from './AlbumView';
import { BrowseView } from './BrowseView';

/** The library pane: Browse (or an open album) and Favorites, switched by `lib`. */
export function LibraryPanel({
  lib,
  onSettings,
}: {
  lib: Exclude<Tab, 'playlist'>;
  onSettings: () => void;
}) {
  const { has } = useServices();
  const nav = useNav();
  const pressed = (tab: Tab) => (lib === tab ? 'true' : 'false');
  return (
    <section id="library" class="panel" aria-label="Library">
      <div id="lib-switch" class="seg" role="group" aria-label="Library view" hidden={!has.storage}>
        <button
          data-tab="library"
          aria-pressed={pressed('library')}
          onClick={() => nav.showTab('library')}
        >
          Browse
        </button>
        <button
          data-tab="favorites"
          aria-pressed={pressed('favorites')}
          onClick={() => nav.showTab('favorites')}
        >
          <Icon name="star" />
          Favorites
        </button>
      </div>
      <FavoritesView />
      <BrowseView hidden={!!nav.album} onSettings={onSettings} />
      <div id="lib-album" class="view" hidden={!nav.album}>
        {nav.album && <AlbumView key={nav.album.id} album={nav.album} />}
      </div>
    </section>
  );
}
