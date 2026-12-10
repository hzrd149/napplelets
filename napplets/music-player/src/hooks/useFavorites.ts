import { useCallback } from 'preact/hooks';
import { useServices } from '../context';
import { favoriteKey, hasFavorite, type Favorite } from '../favorites';
import { useStore } from './useStore';

/** Favorites as state, plus a toggle that reports the outcome on the LCD. */
export function useFavorites() {
  const { favorites, favoriteItems, engine, has } = useServices();
  const { items } = useStore(favoriteItems);
  const toggle = useCallback(
    async (item: Favorite | null) => {
      if (!item || !has.storage) return;
      const adding = !favorites.has(favoriteKey(item));
      engine.flash((await favorites.toggle(item)) ? (adding ? 'FAV +' : 'FAV -') : 'ERR');
    },
    [favorites, engine, has.storage],
  );
  return {
    items,
    enabled: has.storage,
    isFavorite: (item: Favorite | null) =>
      !!item && hasFavorite(items as Favorite[], favoriteKey(item)),
    toggle,
  };
}
