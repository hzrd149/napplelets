import { duration, playable, tag, titleOf } from '../../catalog';
import { useServices } from '../../context';
import { albumFavorite, artistFavorite, trackFavorite } from '../../favorites';
import { useNav } from '../../nav';
import { clock } from '../../queue';
import type { SearchGroups } from '../../search';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { ShareButton } from '../ShareButton';
import { StarButton } from '../StarButton';
import { artistTarget, targetFromEvent } from '../../share/target';
import { TrackRow } from '../TrackRow';

/** Verified NIP-50 hits grouped into artists, albums and songs. */
export function SearchResults({ groups }: { groups: SearchGroups }) {
  const { engine, has, search } = useServices();
  const nav = useNav();
  const group = (label: string, count: number) =>
    count ? (
      <li class="group">
        {label} · {count}
      </li>
    ) : null;
  return (
    <>
      {group('Artists', groups.artists.length)}
      {groups.artists.map((a) => (
        <TrackRow
          key={'artist:' + a.pubkey + a.name}
          num={<Icon name="person" />}
          title={a.name}
          sub="Artist"
          hint="Show releases"
          onOpen={() => {
            search.dismiss();
            nav.showArtist(a.pubkey, a.name);
          }}
          tools={
            <>
              <StarButton label="Favorite artist" item={artistFavorite(a.event)} />
              <ShareButton label="Copy artist link" target={artistTarget(a.pubkey)} />
            </>
          }
        />
      ))}
      {group('Albums', groups.albums.length)}
      {groups.albums.map((e) => (
        <TrackRow
          key={e.id}
          num={<Icon name="disc" />}
          title={titleOf(e)}
          sub={tag(e, 'artist')}
          hint="Open album"
          onOpen={() => nav.openAlbum(e)}
          tools={
            <>
              <StarButton label="Favorite album" item={albumFavorite(e)} />
              <ShareButton label="Copy album link" target={targetFromEvent(e)} />
            </>
          }
        />
      ))}
      {group('Songs', groups.tracks.length)}
      {groups.tracks.map((e) => {
        const seconds = duration(e);
        return (
          <TrackRow
            key={e.id}
            num={<Icon name="play" />}
            title={titleOf(e)}
            sub={[tag(e, 'artist'), tag(e, 'album')].filter(Boolean).join(' · ')}
            dur={seconds ? clock(seconds) : ''}
            hint="Play"
            disabled={!has.media || !playable(e)}
            onOpen={() => engine.enqueue([e], { start: 0 })}
            tools={
              <>
                <IconButton
                  icon="add"
                  label="Add to playlist"
                  disabled={!playable(e)}
                  onClick={() => engine.enqueue([e])}
                />
                <StarButton label="Favorite song" item={trackFavorite(e)} />
                <ShareButton label="Copy song link" target={targetFromEvent(e)} />
              </>
            }
          />
        );
      })}
    </>
  );
}
