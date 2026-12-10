import { common } from '@napplet/sdk';
import { useEffect, useState } from 'preact/hooks';
import { newest, tag, type CatalogEvent } from '../catalog';
import { useServices } from '../context';
import { runtimeHasDomain } from '../domain-availability';

// Wavlake's NIP-11 self key. Only its relay attests channel metadata and roles.
const relayKey = '5627994f40275d3c603bd7517d7cbb2fc80e5418ee3edb204ee04ca50a3ff4c0';
const relay = 'wss://relay.wavlake.com';
const hexKey = /^[a-f0-9]{64}$/;
const field = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export interface Channel {
  title: string;
  about: string;
  picture: string;
}
export interface Account {
  key: string;
  title: string;
  lines: string[];
  picture: string;
}
export interface ArtistDetails {
  channel: Channel | null;
  accounts: Account[];
}

/**
 * Publisher and channel details for an album: Wavlake channel metadata from
 * its relay, then the publisher's and channel owners' public profiles. Work
 * still in flight when the album changes is aborted and ignored.
 */
export function useArtistDetails(album: CatalogEvent): ArtistDetails {
  const { query } = useServices();
  const [details, setDetails] = useState<ArtistDetails>({ channel: null, accounts: [] });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setDetails({ channel: null, accounts: [] });
    // Accounts keep the order they were asked for, whatever order profiles arrive in.
    const order: string[] = [];
    const found = new Map<string, Account>();
    const publish = () =>
      setDetails((d) => ({
        ...d,
        accounts: order.flatMap((key) => (found.has(key) ? [found.get(key)!] : [])),
      }));

    function profile(key: string, role: string) {
      if (!runtimeHasDomain('common') || !hexKey.test(key) || order.includes(key)) return;
      order.push(key);
      void (async () => {
        try {
          const result = await common.getProfile(key);
          if (signal.aborted || !result.ok || result.pubkey !== key || !result.profile) return;
          const p = result.profile as Record<string, unknown>;
          const display = field(p.displayName) || field(p.display_name) || field(p.name);
          if (!display && ![p.about, p.picture, p.website, p.nip05, p.lud16].some((v) => field(v)))
            return;
          found.set(key, {
            key,
            title: role + ' · ' + (display || key),
            lines: [
              field(p.about),
              field(p.website),
              field(p.nip05),
              field(p.lud16) ? 'Lightning address · ' + field(p.lud16) : '',
            ].filter(Boolean),
            picture: field(p.picture),
          });
          publish();
        } catch {
          /* An unresolved profile leaves the release usable. */
        }
      })();
    }

    profile(album.pubkey, 'Release publisher');
    const id = tag(album, 'h');
    if (id)
      void (async () => {
        const result = await query([{ kinds: [39000, 39001], authors: [relayKey], '#d': [id] }], {
          relays: [relay],
          timeoutMs: 8000,
        });
        if (signal.aborted) return;
        const records = newest(
          result.events
            .map((r) => r.event)
            .filter((e) => e.pubkey === relayKey && tag(e, 'd') === id),
        );
        const meta = records.get([39000, relayKey, id].join(':'));
        if (meta)
          setDetails((d) => ({
            ...d,
            channel: {
              title: tag(meta, 'name') || tag(album, 'artist') || 'Artist channel',
              about: tag(meta, 'about'),
              picture: tag(meta, 'picture'),
            },
          }));
        const admins = records.get([39001, relayKey, id].join(':'));
        for (const t of admins?.tags ?? [])
          if (t[0] === 'p' && t.slice(2).includes('owner')) profile(t[1] ?? '', 'Channel owner');
      })().catch(() => undefined);
    return () => controller.abort();
  }, [album, query]);
  return details;
}
