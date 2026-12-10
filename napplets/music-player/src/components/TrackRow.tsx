import type { ComponentChildren, LiHTMLAttributes } from 'preact';

interface Props {
  num: ComponentChildren;
  title: string;
  sub: string;
  /** Duration label; omitted entirely when undefined. */
  dur?: string;
  hint?: string;
  disabled?: boolean;
  onOpen: () => void;
  tools?: ComponentChildren;
  current?: boolean;
  rowClass?: string;
  rowProps?: LiHTMLAttributes<HTMLLIElement>;
}

/** The shared list row: a main button (number, title, subtitle, duration) plus tools. */
export function TrackRow({
  num,
  title,
  sub,
  dur,
  hint,
  disabled,
  onOpen,
  tools,
  current,
  rowClass,
  rowProps,
}: Props) {
  return (
    <li
      class={'row' + (current ? ' current' : '') + (rowClass ? ' ' + rowClass : '')}
      aria-current={current ? 'true' : undefined}
      {...rowProps}
    >
      <button class="main" title={hint} disabled={disabled} onClick={onOpen}>
        <span class="num">{num}</span>
        <span class="title">{title}</span>
        <span class="sub">{sub}</span>
        {dur !== undefined && <span class="dur">{dur}</span>}
      </button>
      <span class="tools">{tools}</span>
    </li>
  );
}
