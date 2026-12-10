export type IconName =
  | 'prev'
  | 'play'
  | 'pause'
  | 'stop'
  | 'next'
  | 'eject'
  | 'shuffle'
  | 'repeat'
  | 'volume'
  | 'up'
  | 'down'
  | 'x'
  | 'add'
  | 'back'
  | 'star'
  | 'person'
  | 'disc'
  | 'share';

/** A symbol from the sprite in index.html. */
export function Icon({ name, hidden = true }: { name: IconName; hidden?: boolean }) {
  return (
    <svg aria-hidden={hidden ? 'true' : undefined}>
      <use href={'#i-' + name} />
    </svg>
  );
}
