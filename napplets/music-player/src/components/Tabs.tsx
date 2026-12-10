import { useServices } from '../context';
import { useStore } from '../hooks/useStore';
import type { Tab } from '../nav';
import { Icon } from './Icon';

/** Panel tabs for narrow frames (hidden by CSS when panes sit side by side). */
export function Tabs({ shown, onShow }: { shown: Tab; onShow: (tab: Tab) => void }) {
  const { player, has } = useServices();
  const { playlist } = useStore(player);
  const pressed = (tab: Tab) => (shown === tab ? 'true' : 'false');
  return (
    <nav id="tabs" class="tabs" aria-label="Panels">
      <button
        id="tab-playlist"
        data-tab="playlist"
        aria-pressed={pressed('playlist')}
        onClick={() => onShow('playlist')}
      >
        Playlist{' '}
        <span id="pl-count" class="count">
          {playlist.length}
        </span>
      </button>
      <button
        id="tab-library"
        data-tab="library"
        aria-pressed={pressed('library')}
        onClick={() => onShow('library')}
      >
        Library
      </button>
      <button
        id="tab-favorites"
        data-tab="favorites"
        aria-pressed={pressed('favorites')}
        title="Favorites"
        hidden={!has.storage}
        onClick={() => onShow('favorites')}
      >
        <Icon name="star" />
        <span class="label">Favorites</span>
      </button>
    </nav>
  );
}
