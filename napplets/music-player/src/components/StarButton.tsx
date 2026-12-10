import type { Favorite } from '../favorites';
import { useFavorites } from '../hooks/useFavorites';
import { Icon } from './Icon';

interface Props {
  item: Favorite | null;
  label: string;
  id?: string;
  class?: string;
}

/** Favorite toggle: hidden without NAP-STORAGE, disabled when the item has no identity. */
export function StarButton({ item, label, id, class: className = 'icon star' }: Props) {
  const { enabled, isFavorite, toggle } = useFavorites();
  const on = isFavorite(item);
  return (
    <button
      id={id}
      class={className}
      title={on ? 'Unfavorite' : 'Favorite'}
      aria-label={label}
      aria-pressed={on ? 'true' : 'false'}
      hidden={!enabled}
      disabled={!item}
      onClick={(event) => {
        event.stopPropagation();
        void toggle(item);
      }}
    >
      <Icon name="star" />
    </button>
  );
}
