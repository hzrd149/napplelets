interface Entry {
  pending: Promise<string>;
  refs: number;
  /** Set once the bytes arrived, so eviction can revoke it. */
  url?: string;
  dead?: boolean;
}

/**
 * Reference-counted object URLs for cover art fetched through NAP-RESOURCE.
 * Images in use keep their URL; once released, up to `idle` URLs stay cached
 * for quick reuse and older ones are revoked.
 */
export function createArtCache(fetchBytes: (url: string) => Promise<Blob>, idle = 48) {
  const entries = new Map<string, Entry>();

  function revoke(source: string, entry: Entry) {
    entries.delete(source);
    entry.dead = true;
    if (entry.url) URL.revokeObjectURL(entry.url);
  }
  function trim() {
    let spare = [...entries.values()].filter((e) => !e.refs).length - idle;
    // Map order is insertion order; released entries are re-inserted at the end.
    for (const [source, entry] of entries) {
      if (spare <= 0) break;
      if (entry.refs) continue;
      revoke(source, entry);
      spare--;
    }
  }

  return {
    /** Take a reference to the object URL for `source`; pair with `release`. */
    acquire(source: string): Promise<string> {
      let entry = entries.get(source);
      if (!entry) {
        const fresh: Entry = { refs: 0, pending: Promise.resolve('') };
        fresh.pending = fetchBytes(source).then((blob) => {
          const url = URL.createObjectURL(blob);
          if (fresh.dead) URL.revokeObjectURL(url);
          else fresh.url = url;
          return url;
        });
        fresh.pending.catch(() => {
          if (entries.get(source) === fresh) entries.delete(source);
        });
        entry = fresh;
      }
      entries.delete(source);
      entries.set(source, entry);
      entry.refs++;
      return entry.pending;
    },
    release(source: string) {
      const entry = entries.get(source);
      if (!entry || !entry.refs) return;
      entry.refs--;
      if (!entry.refs) {
        entries.delete(source);
        entries.set(source, entry);
        trim();
      }
    },
    /** Live URLs held, in use or idle (for tests and diagnostics). */
    get size() {
      return entries.size;
    },
    /** Revoke everything (pagehide). */
    clear() {
      for (const [source, entry] of entries) revoke(source, entry);
    },
  };
}
export type ArtCache = ReturnType<typeof createArtCache>;
