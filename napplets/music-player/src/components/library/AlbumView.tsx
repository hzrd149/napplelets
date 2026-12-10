import {
  artwork,
  duration,
  isPreview,
  playable,
  tag,
  titleOf,
  type CatalogEvent,
} from '../../catalog';
import { useServices } from '../../context';
import { albumFavorite, artistFavorite, trackFavorite } from '../../favorites';
import { useAlbum } from '../../hooks/useAlbum';
import { useNav } from '../../nav';
import { clock } from '../../queue';
import { Art } from '../Art';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { ShareButton } from '../ShareButton';
import { StarButton } from '../StarButton';
import { artistTarget, targetFromEvent } from '../../share/target';
import { TrackRow } from '../TrackRow';
import { ArtistDetailsView } from './ArtistDetailsView';

const playableOnly = (events: readonly (CatalogEvent | undefined)[]) =>
  events.filter((e): e is CatalogEvent => !!e && !!playable(e));

/** One release: header, Play/Enqueue, artist details and its tracks in album order. */
export function AlbumView({ album }: { album: CatalogEvent }) {
  const { engine, has } = useServices();
  const nav = useNav();
  const { status, tracks, refs, retry } = useAlbum(album);
  const usable = playableOnly(tracks);
  const any = usable.length > 0;
  const playFrom = (from: number) => {
    const target = tracks[from];
    engine.enqueue(usable, {
      replace: true,
      start: Math.max(0, target ? usable.indexOf(target) : 0),
    });
  };

  return (
    <>
      <div class="album-head">
        <button
          id="back"
          class="icon"
          title="Back to releases"
          aria-label="Back to releases"
          onClick={nav.closeAlbum}
        >
          <Icon name="back" hidden={false} />
        </button>
        <Art id="album-art" url={artwork(album)} block />
        <div class="album-meta">
          <strong id="album-title">{titleOf(album)}</strong>
          <span class="artist-line">
            <span id="artist">{tag(album, 'artist')}</span>
            <StarButton
              id="fav-artist"
              class="star mini"
              label="Favorite artist"
              item={artistFavorite(album)}
            />
            <ShareButton
              id="share-artist"
              class="share mini"
              label="Copy artist link"
              target={artistTarget(album.pubkey)}
            />
          </span>
        </div>
        <StarButton
          id="fav-album"
          class="icon star"
          label="Favorite album"
          item={albumFavorite(album)}
        />
        <ShareButton
          id="share-album"
          class="icon share"
          label="Copy album link"
          target={targetFromEvent(album)}
        />
      </div>
      <div class="bar actions">
        <button
          id="play-album"
          class="cta"
          disabled={status !== 'ready' || !has.media || !any}
          onClick={() => playFrom(0)}
        >
          <Icon name="play" />
          Play
        </button>
        <button
          id="queue-album"
          class="ghost"
          disabled={status !== 'ready' || !any}
          onClick={() => engine.enqueue(usable)}
        >
          <Icon name="add" />
          Enqueue
        </button>
        <span id="album-status" role="status">
          {status === 'loading' ? (
            'Loading tracks…'
          ) : status === 'error' ? (
            <>
              Could not load tracks.{' '}
              <button class="ghost" onClick={retry}>
                Retry
              </button>
            </>
          ) : !refs ? (
            'This release has no tracks.'
          ) : has.media ? (
            ''
          ) : (
            'Playback requires a shell with media support.'
          )}
        </span>
      </div>
      <ArtistDetailsView key={album.id} album={album} />
      <ol id="tracks" class="list">
        {tracks.map((track, i) => {
          const ok = !!track && !!playable(track);
          const seconds = duration(track);
          return (
            <TrackRow
              key={i}
              num={String(i + 1).padStart(2, '0') + '.'}
              title={track ? titleOf(track) : 'Unavailable track'}
              sub={isPreview(playable(track)) ? 'Preview' : ''}
              dur={seconds ? clock(seconds) : ''}
              hint="Play album from here"
              disabled={!has.media || !ok}
              onOpen={() => playFrom(i)}
              tools={
                <>
                  <StarButton label="Favorite song" item={track ? trackFavorite(track) : null} />
                  <ShareButton label="Copy song link" target={track ? targetFromEvent(track) : null} />
                  <IconButton
                    icon="add"
                    label="Add to playlist"
                    disabled={!ok}
                    onClick={() => track && engine.enqueue([track])}
                  />
                </>
              }
            />
          );
        })}
      </ol>
    </>
  );
}
