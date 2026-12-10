import { common, outbox, resource } from '@napplet/sdk';
import { newest, tag, type CatalogEvent } from './catalog';
import { runtimeHasDomain } from './domain-availability';

// Wavlake's NIP-11 self key. Only its relay attests channel metadata and roles.
const relayKey = '5627994f40275d3c603bd7517d7cbb2fc80e5418ee3edb204ee04ca50a3ff4c0';
const relay = 'wss://relay.wavlake.com';
const hexKey = /^[a-f0-9]{64}$/;
function field(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}
function paragraph(parent: HTMLElement, text: string) {
  if (!text) return;
  const p = document.createElement('p');
  p.textContent = text;
  parent.append(p);
}

async function artwork(parent: HTMLElement, source: string, alt: string, signal: AbortSignal) {
  if (!source || !runtimeHasDomain('resource') || signal.aborted) return;
  try {
    const blob = await resource.bytes(source, { signal });
    if (signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const img = document.createElement('img');
    function clear() {
      img.remove();
      URL.revokeObjectURL(url);
      signal.removeEventListener('abort', clear);
    }
    signal.addEventListener('abort', clear, { once: true });
    img.onerror = clear;
    img.alt = alt;
    img.src = url;
    parent.prepend(img);
  } catch {
    /* Artwork is optional; retain the text layout. */
  }
}

export function albumDetails(album: CatalogEvent, details: HTMLDetailsElement) {
  const controller = new AbortController();
  const { signal } = controller;
  const channel = document.createElement('div');
  const accounts = document.createElement('div');
  const summary = document.createElement('summary');
  summary.textContent = 'Artist details';
  details.replaceChildren(summary, channel, accounts);
  details.open = false;
  details.hidden = true;
  const profiles = new Map<string, Promise<void>>();
  function profile(key: string, role: string) {
    if (!runtimeHasDomain('common') || !hexKey.test(key) || profiles.has(key)) return;
    const section = document.createElement('div');
    accounts.append(section);
    const load = async () => {
      try {
        const result = await common.getProfile(key);
        if (signal.aborted || !result.ok || result.pubkey !== key || !result.profile) return;
        const p = result.profile;
        const display = field(p.displayName) || field(p.display_name) || field(p.name);
        if (!display && ![p.about, p.picture, p.website, p.nip05, p.lud16].some((v) => field(v)))
          return;
        const title = document.createElement('strong');
        title.textContent = role + ' · ' + (display || key);
        section.append(title);
        paragraph(section, field(p.about));
        paragraph(section, field(p.website));
        paragraph(section, field(p.nip05));
        if (field(p.lud16)) paragraph(section, 'Lightning address · ' + field(p.lud16));
        void artwork(section, field(p.picture), 'Public profile picture', signal);
        details.hidden = false;
      } catch {
        /* An unresolved profile leaves the release usable. */
      }
    };
    profiles.set(key, load());
  }
  profile(album.pubkey, 'Release publisher');
  const id = tag(album, 'h');
  async function readChannel() {
    const result = await outbox.query(
      [{ kinds: [39000, 39001], authors: [relayKey], '#d': [id] }],
      { relays: [relay], timeoutMs: 8000 },
    );
    if (signal.aborted) return;
    const records = newest(
      result.events.map((r) => r.event).filter((e) => e.pubkey === relayKey && tag(e, 'd') === id),
    );
    const meta = records.get([39000, relayKey, id].join(':'));
    if (meta) {
      const title = document.createElement('strong');
      title.textContent = tag(meta, 'name') || tag(album, 'artist') || 'Artist channel';
      channel.append(title);
      paragraph(channel, tag(meta, 'about'));
      void artwork(channel, tag(meta, 'picture'), 'Artist channel picture', signal);
      details.hidden = false;
    }
    const admins = records.get([39001, relayKey, id].join(':'));
    for (const t of admins?.tags ?? [])
      if (t[0] === 'p' && t.slice(2).includes('owner')) profile(t[1] ?? '', 'Channel owner');
  }
  if (id) void readChannel().catch(() => undefined);
  return () => controller.abort();
}
