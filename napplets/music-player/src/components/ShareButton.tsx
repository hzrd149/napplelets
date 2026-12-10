import { useShare } from '../hooks/useShare';
import type { MusicTarget } from '../share/target';
import { Icon } from './Icon';

interface Props {
  target: MusicTarget | null;
  label: string;
  id?: string;
  class?: string;
}

/** Copy a deep link to an album, track or artist; disabled when the item has no address. */
export function ShareButton({ target, label, id, class: className = 'icon share' }: Props) {
  const share = useShare();
  return (
    <button
      id={id}
      class={className}
      title={label}
      aria-label={label}
      disabled={!target}
      onClick={(event) => {
        event.stopPropagation();
        void share(target);
      }}
    >
      <Icon name="share" />
    </button>
  );
}
