import { useEffect, useState } from 'preact/hooks';
import { newest, references, trackFilter, type CatalogEvent } from '../catalog';
import { useServices } from '../context';

export interface AlbumTracks {
  status: 'loading' | 'ready' | 'error';
  /** One slot per track reference, in album order; undefined when the track did not resolve. */
  tracks: (CatalogEvent | undefined)[];
  refs: number;
  retry: () => void;
}

/** Resolve an album's track references; a newer album (or unmount) discards the old result. */
export function useAlbum(album: CatalogEvent): AlbumTracks {
  const { catalog } = useServices();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<AlbumTracks, 'retry'>>({
    status: 'loading',
    tracks: [],
    refs: 0,
  });
  useEffect(() => {
    let live = true;
    const refs = references(album);
    setState({ status: 'loading', tracks: [], refs: refs.length });
    (refs.length
      ? catalog.query([...new Set(refs)].map(trackFilter))
      : Promise.resolve({ events: [] })
    ).then(
      (result) => {
        if (!live) return;
        const byAddress = newest(result.events.map((r) => r.event));
        setState({
          status: 'ready',
          tracks: refs.map((ref) => byAddress.get(ref)),
          refs: refs.length,
        });
      },
      () => live && setState({ status: 'error', tracks: [], refs: refs.length }),
    );
    return () => {
      live = false;
    };
  }, [album, attempt, catalog]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
