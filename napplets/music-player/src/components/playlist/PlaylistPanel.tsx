import { useEffect, useRef, useState } from 'preact/hooks';
import { duration, tag, titleOf } from '../../catalog';
import { useServices } from '../../context';
import { trackFavorite } from '../../favorites';
import { useStore } from '../../hooks/useStore';
import { clock } from '../../queue';
import { IconButton } from '../IconButton';
import { ShareButton } from '../ShareButton';
import { StarButton } from '../StarButton';
import { targetFromEvent } from '../../share/target';
import { TrackRow } from '../TrackRow';

/** The playlist: filter, play, star, reorder (buttons or drag), remove and clear. */
export function PlaylistPanel() {
  const { player, engine } = useServices();
  const { playlist, current } = useStore(player);
  const [filter, setFilter] = useState('');
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const needle = filter.trim().toLowerCase();

  // Follow the current track only when it changes, not on every state update.
  useEffect(() => {
    list.current?.querySelector('.current')?.scrollIntoView?.({ block: 'nearest' });
  }, [current]);

  const rows = playlist.flatMap((item, i) => {
    const event = item.event;
    const artist = tag(event, 'artist');
    const title = titleOf(event);
    if (
      needle &&
      !(title + ' ' + artist + ' ' + tag(event, 'album')).toLowerCase().includes(needle)
    )
      return [];
    const seconds = duration(event);
    // Drag reorder only on the unfiltered list, where row order is playlist order.
    const rowProps = needle
      ? {}
      : {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            setDrag({ from: i, over: -1 });
            e.dataTransfer?.setData('text/plain', String(i));
          },
          onDragEnd: () => setDrag(null),
          onDragOver: (e: DragEvent) => {
            e.preventDefault();
            setDrag((d) => (d && d.over !== i ? { ...d, over: i } : d));
          },
          onDragLeave: () => setDrag((d) => (d && d.over === i ? { ...d, over: -1 } : d)),
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            if (drag) engine.move(drag.from, i);
            setDrag(null);
          },
        };
    const classes = [drag?.from === i ? 'dragging' : '', drag?.over === i ? 'over' : '']
      .filter(Boolean)
      .join(' ');
    return [
      <TrackRow
        key={item.key}
        current={i === current}
        rowClass={classes}
        rowProps={rowProps}
        num={String(i + 1).padStart(2, '0') + '.'}
        title={title}
        sub={artist}
        dur={seconds ? clock(seconds) : ''}
        hint="Play"
        onOpen={() => void engine.play(i)}
        tools={
          <>
            <StarButton label="Favorite song" item={trackFavorite(event)} />
            <ShareButton label="Copy song link" target={targetFromEvent(event)} />
            <IconButton icon="up" label="Move up" onClick={() => engine.move(i, i - 1)} />
            <IconButton icon="down" label="Move down" onClick={() => engine.move(i, i + 1)} />
            <IconButton icon="x" label="Remove" onClick={() => engine.remove(i)} />
          </>
        }
      />,
    ];
  });
  const total = playlist.reduce((sum, item) => sum + duration(item.event), 0);

  return (
    <section id="playlist" class="panel" aria-label="Playlist">
      <div class="bar">
        <input
          id="pl-filter"
          type="search"
          placeholder="Filter playlist"
          aria-label="Filter playlist"
          value={filter}
          onInput={(e) => setFilter(e.currentTarget.value)}
        />
        <button
          id="pl-clear"
          class="ghost"
          title="Clear playlist"
          disabled={!playlist.length}
          onClick={engine.clear}
        >
          Clear
        </button>
      </div>
      <ol id="pl-items" class="list" ref={list}>
        {rows}
      </ol>
      <p id="pl-empty" class="empty" hidden={!!rows.length}>
        {playlist.length
          ? 'No tracks match the filter.'
          : 'Playlist is empty. Add tracks from the library.'}
      </p>
      <div class="foot">
        <span id="pl-summary">
          {`${playlist.length} track${playlist.length === 1 ? '' : 's'}` +
            (total ? ` · ${clock(total)}` : '')}
        </span>
      </div>
    </section>
  );
}
