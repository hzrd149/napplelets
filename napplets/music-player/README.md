# Music Player

A NIP-5D napplet in the [napplelets](../../README.md) monorepo.

```bash
pnpm --filter @napplelets/music-player dev               # local dev server
pnpm --filter @napplelets/music-player verify            # type-check + single-file build
pnpm --filter @napplelets/music-player test:conformance  # NAP conformance check
```

The runtime injects `window.napplet`; app code uses `@napplet/sdk` for shell
services. `vite.config.ts` declares the NAP domains full functionality needs in
`requires` (manifest `R` tags) and degradable integrations in `optional`
(`O` tags). Neither grants access, so every path still checks injected
property presence and falls back.

Shared authoring context lives at the repo root: [`../../docs/`](../../docs).
See [`../../AGENTS.md`](../../AGENTS.md) before changing protocol-facing behavior.

## Intents (NAP-INTENT)

The player accepts deep links to an album, a track or an artist, and every
album, track and artist in the UI has a share button that copies one.

### Conventions

Two conventions on the `music-player` role. The action is the verb; the
payload says what the target is, so a caller holding an `naddr` does not have
to classify it first:

| Convention                  | Effect                                                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `napplet:music-player/open` | Show the target: an album's track list; a track's album when a loaded release lists it (otherwise the track is appended to the playlist); an artist's releases. A bare open with no payload just launches or focuses the player. |
| `napplet:music-player/play` | Replace the playlist and start playback: an album from track 1, a single track, or an artist's newest album.                                                         |

`vite.config.ts` declares both, with `intent` in `optional` (the player is fully
usable without deep links):

```ts
optional: ['theme', 'media', 'resource', 'common', 'storage', 'config', 'intent'],
archetypes: [
  { slug: 'music-player', convention: 'napplet:music-player/open', params: ['address', 'pubkey', 'relays'] },
  { slug: 'music-player', convention: 'napplet:music-player/play', params: ['address', 'pubkey', 'relays'] },
],
```

which emits one `["z", "music-player"]` plus
`["i", "napplet:music-player/open", "address", "pubkey", "relays"]` and
`["i", "napplet:music-player/play", "address", "pubkey", "relays"]`. The same
values are embedded in the built `<head>`, so they are part of the artifact hash.

### Payload

Exactly one of `address` or `pubkey`, plus optional `relays`. Anything else is
rejected.

| Field     | Value                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------- |
| `address` | Album `34139:<hex pubkey>:<d>` or track `36787:<hex pubkey>:<d>` coordinate, or an `naddr1…` of either kind |
| `pubkey`  | Artist as 64-char hex, `npub1…` or `nprofile1…`                                                          |
| `relays`  | Optional `wss://` relay hints, as a string array or comma-separated (query form); at most 5 are kept     |

```json
{ "address": "34139:<hex pubkey>:<album d>", "relays": ["wss://relay.wavlake.com"] }
{ "address": "naddr1…" }
{ "pubkey": "npub1…" }
```

### Sending a deep link (caller side)

```ts
import { intentInvoke, intentOpen } from '@napplet/sdk';

// Show an album.
await intentOpen('napplet:music-player/open', {
  payload: { address: `34139:${pubkey}:${d}`, relays: ['wss://relay.wavlake.com'] },
  behavior: { focus: true, reuse: true },
});

// Play a track. intentOpen is only for the `open` action; other actions use intentInvoke.
await intentInvoke('napplet:music-player/play', { payload: { address: `36787:${pubkey}:${d}` } });

// Query shorthand: the runtime decodes the query into the payload and routes the
// queryless identity. It cannot be combined with an explicit `payload`.
await intentOpen(`napplet:music-player/open?pubkey=${npub}`);
```

`ok: true` only means the runtime accepted delivery; there is no reply from the
player. `buildInvocation(target, action)` in `src/share/intents.ts` produces
the `{ uri, payload }` pair for these calls.

### How the player handles a delivery

- `src/share/intents.ts` subscribes with `intentOnDelivery` during
  `services.start()`, only when `window.napplet.intent` is injected, and closes
  the subscription on dispose. It acts only on the two exact conventions with a
  matching `action`.
- `src/share/target.ts` validates the untrusted payload. It decodes
  `naddr`/`npub`/`nprofile` with a small local bech32 + TLV decoder (no
  dependency and no round trip to NAP-COMMON), allows only kinds 34139 and
  36787 and 64-hex pubkeys, and normalizes relay hints with the catalog source's
  `normalizeRelay` (`wss://` only). Hints carried by an `naddr`/`nprofile` are
  merged in.
- `src/share/deep-link.ts` waits for the catalog source and the restored
  playlist, then resolves the target with `src/share/resolve.ts`: first through
  the current catalog source (OUTBOX routing or the configured relays), then
  once through the link's relay hints if nothing was found. Relay answers are
  re-checked against the requested author, kind and `d`. Resolved albums join
  the release catalog, so a hinted album appears in the browser.
- A newer link supersedes one still resolving. An invalid payload or a target
  that cannot be found shows a short message in the catalog status line (and
  `ERR` on the display) and leaves the playlist alone.

### Sharing from the UI

Items are shared once they are opened, not from lists: a share button sits
right after the favorite star for the album and artist in the album header,
the current track on the deck, and album track rows and playlist rows. Release
cards, search results and favorites rows have none. The button opens a small "Share album / song / artist" sheet
that asks what to copy:

- **Nostr address**: the NIP-19 reference, for posting in notes or other
  Nostr clients.
- **Napplet link**: an intent link in query shorthand,
  `napplet:music-player/open?address=naddr1…` (or `?pubkey=nprofile1…` for an
  artist), that another user's shell can follow to open the item in this
  player. When encoding falls back to a plain coordinate or hex pubkey, the
  relay hints go in a comma-separated `relays` parameter.

The Nostr address is:

- `naddr` for albums (kind 34139) and tracks (kind 36787), `nprofile` for
  artists. Albums and tracks are addressable events, so `naddr` is the right
  type, and it is also a valid `address` for the intents above.
- When the catalog source is a relay list, the first two relays go in as
  hints; with shell routing there are no fixed relays to hint.
- Encoding uses `commonEncodeNip19` (NAP-COMMON) when the shell offers it and
  the local encoder otherwise.

`navigator.clipboard.writeText` only works when the shell's iframe grants
`clipboard-write`. On success the display flashes `COPIED` and the sheet
closes; when the clipboard is missing or refused, the chosen value appears in
the sheet in a selected read-only field for Ctrl+C (Escape, the close button or
a click outside dismisses it).

### What needs the shell

- Routing: the runtime must resolve `napplet:music-player/*` to this napplet
  from the `z`/`i` tags and push `intent.deliver`. Without intent support the
  deep-link paths are never reached; share buttons still work.
- Turning an `naddr` posted in a note into a `napplet:music-player/open`
  invocation is up to the shell or the client that renders it.
- Direct clipboard writes need the shell's `clipboard-write` grant.
- Not implemented: reporting the current view through NAP-NAVIGATION (draft)
  so a shell could offer its own back/forward or "share this view".
