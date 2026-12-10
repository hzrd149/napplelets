import { Icon, type IconName } from './Icon';

interface Props {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

/** Compact row tool; the click never reaches the row behind it. */
export function IconButton({ icon, label, onClick, disabled }: Props) {
  return (
    <button
      class="icon"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <Icon name={icon} />
    </button>
  );
}
