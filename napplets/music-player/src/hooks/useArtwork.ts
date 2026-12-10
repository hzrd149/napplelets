import { useEffect, useState } from 'preact/hooks';
import { useServices } from '../context';
import type { ArtCache } from '../lib/art-cache';

/**
 * Object URL for a cover fetched through NAP-RESOURCE, or '' until it arrives.
 * The reference is released when the URL changes or the component unmounts.
 */
export function useArtwork(url: string, enabled = true, cache?: ArtCache): string {
  const { art, has } = useServices();
  const pool = cache ?? art;
  const [src, setSrc] = useState('');
  useEffect(() => {
    setSrc('');
    if (!url || !enabled || !has.resource) return;
    let live = true;
    pool.acquire(url).then(
      (value) => live && setSrc(value),
      () => undefined,
    );
    return () => {
      live = false;
      pool.release(url);
    };
  }, [url, enabled, pool]);
  return src;
}
