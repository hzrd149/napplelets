import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { CatalogEvent } from './catalog';

export type Tab = 'playlist' | 'library' | 'favorites';

/** Navigation between panels and library views, owned by App. */
export interface Nav {
  showTab(tab: Tab): void;
  album: CatalogEvent | null;
  openAlbum(album: CatalogEvent): void;
  closeAlbum(): void;
  /** Open a stored favorite album, swapping in a newer version from the catalog if there is one. */
  openFavoriteAlbum(stored: CatalogEvent, id: string): void;
  /** Filter the release browser to one artist and pull in that artist's releases. */
  showArtist(pubkey: string, name: string): void;
  /** The release search text. */
  query: string;
  setQuery(query: string): void;
}

export const NavContext = createContext<Nav | null>(null);
export function useNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('NavContext is missing');
  return nav;
}
