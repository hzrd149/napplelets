import { useState } from 'preact/hooks';
import type { CatalogEvent } from '../../catalog';
import { useServices } from '../../context';
import { useArtistDetails } from '../../hooks/useArtistDetails';
import { useArtwork } from '../../hooks/useArtwork';

function Portrait({ url, alt }: { url: string; alt: string }) {
  const { portraits } = useServices();
  const src = useArtwork(url, true, portraits);
  const [broken, setBroken] = useState('');
  return src && broken !== src ? <img alt={alt} src={src} onError={() => setBroken(src)} /> : null;
}

/** Collapsible publisher/channel details; hidden until something resolves. */
export function ArtistDetailsView({ album }: { album: CatalogEvent }) {
  const { channel, accounts } = useArtistDetails(album);
  return (
    <details id="artist-details" hidden={!channel && !accounts.length}>
      <summary>Artist details</summary>
      <div>
        {channel && (
          <>
            <Portrait url={channel.picture} alt="Artist channel picture" />
            <strong>{channel.title}</strong>
            {channel.about && <p>{channel.about}</p>}
          </>
        )}
      </div>
      <div>
        {accounts.map((account) => (
          <div key={account.key}>
            <Portrait url={account.picture} alt="Public profile picture" />
            <strong>{account.title}</strong>
            {account.lines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        ))}
      </div>
    </details>
  );
}
