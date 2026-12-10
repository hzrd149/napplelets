import { useState } from 'preact/hooks';
import { duration, playable, tag, titleOf } from '../../catalog';
import { useServices } from '../../context';
import { listFavorites, type FavoriteType } from '../../favorites';
import { useFavorites } from '../../hooks/useFavorites';
import { useNav } from '../../nav';
import { clock } from '../../queue';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { ShareButton } from '../ShareButton';
import { StarButton } from '../StarButton';
import { artistTarget, targetFromEvent } from '../../share/target';
import { TrackRow } from '../TrackRow';

const TYPES: [FavoriteType | 'all', string][] = [
  ['all', 'All'],
  ['artist', 'Artists'],
  ['album', 'Albums'],
  ['track', 'Songs'],
];
const EMPTY: Record<FavoriteType | 'all', string> = {
  all: 'No favorites yet. Star songs, albums and artists.',
  artist: 'No favorite artists yet.',
  album: 'No favorite albums yet.',
  track: 'No favorite songs yet.',
};

/** Starred artists, albums and songs, newest first, with a type filter. */
export function FavoritesView() {
  const { engine, has } = useServices();
  const nav = useNav();
  const { items } = useFavorites();
  const [type, setType] = useState<FavoriteType | 'all'>('all');
  const songs = listFavorites([...items], 'track').flatMap((i) =>
    i.type === 'track' ? [i.event] : [],
  );
  const shown = listFavorites([...items], type);
  return (
    <div id="lib-favs" class="view">
      <div class="bar chips-bar">
        <div id="fav-types" class="chips" role="group" aria-label="Favorite type">
          {TYPES.map(([value, label]) => (
            <button
              key={value}
              data-type={value}
              aria-pressed={type === value ? 'true' : 'false'}
              onClick={() => setType(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          id="fav-play"
          class="ghost"
          title="Play all favorite songs"
          hidden={type === 'artist' || type === 'album'}
          disabled={!has.media || !songs.some((e) => playable(e))}
          onClick={() => engine.enqueue(songs, { replace: true, start: 0 })}
        >
          <Icon name="play" />
          Play all
        </button>
      </div>
      <ol id="fav-items" class="list">
        {shown.map((item) => {
          if (item.type === 'track') {
            const event = item.event;
            const seconds = duration(event);
            return (
              <TrackRow
                key={item.type + item.id}
                num={<Icon name="play" />}
                title={titleOf(event)}
                sub={tag(event, 'artist')}
                dur={seconds ? clock(seconds) : ''}
                hint="Play"
                disabled={!has.media || !playable(event)}
                onOpen={() => engine.enqueue([event], { start: 0 })}
                tools={
                  <>
                    <IconButton
                      icon="add"
                      label="Add to playlist"
                      disabled={!playable(event)}
                      onClick={() => engine.enqueue([event])}
                    />
                    <StarButton label="Favorite song" item={item} />
                    <ShareButton label="Copy song link" target={targetFromEvent(event)} />
                  </>
                }
              />
            );
          }
          if (item.type === 'album')
            return (
              <TrackRow
                key={item.type + item.id}
                num={<Icon name="disc" />}
                title={titleOf(item.event)}
                sub={tag(item.event, 'artist')}
                hint="Open album"
                onOpen={() => nav.openFavoriteAlbum(item.event, item.id)}
                tools={
                  <>
                    <StarButton label="Favorite album" item={item} />
                    <ShareButton label="Copy album link" target={targetFromEvent(item.event)} />
                  </>
                }
              />
            );
          return (
            <TrackRow
              key={item.type + item.id}
              num={<Icon name="person" />}
              title={item.name}
              sub="Artist"
              hint="Show releases"
              onOpen={() => nav.showArtist(item.id, item.name)}
              tools={
                <>
                  <StarButton label="Favorite artist" item={item} />
                  <ShareButton label="Copy artist link" target={artistTarget(item.id)} />
                </>
              }
            />
          );
        })}
      </ol>
      <p id="fav-empty" class="empty" hidden={!!shown.length}>
        {EMPTY[type]}
      </p>
    </div>
  );
}
