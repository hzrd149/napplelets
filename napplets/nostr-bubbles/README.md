# Nostr Bubbles

A NIP-5D napplet that turns live Nostr activity from popular relays or the
current user's one-hop contacts into bouncing profile-image bubbles.

The napplet uses `@napplelets/theme-hypr` for shell-aware theme tokens and stays
on the napplet side of the boundary:

- `NAP-IDENTITY` loads the current public key and follows.
- `NAP-OUTBOX` is the default activity source. It queries and subscribes to
  kinds `1`, `7`, `9735`, and `8333` from the user's follows, using at most 200
  authors per filter. Referenced notes use `outbox.getEvent`.
- `NAP-COMMON` resolves profile metadata instead of querying raw kind `0`
  events in application code.
- `NAP-RELAY` subscribes to the default popular relays from nostr-tv-bubbles when
  popular mode is explicitly selected. This is a documented relay-local escape
  hatch: that visualization mode intentionally watches named relays rather than
  an author-routed social feed.
- `NAP-RESOURCE` resolves external profile images into object URLs.
- `NAP-CONFIG` declares source, density, event, and collision settings in the
  manifest and opens the shell-owned settings UI. The napplet does not maintain
  a second settings store.

It does not use `window.nostr`, relay pools, direct `fetch`, WebSockets,
browser storage, or `nostr-social-graph`.

```bash
pnpm --filter @napplelets/nostr-bubbles dev               # local dev server
pnpm --filter @napplelets/nostr-bubbles verify            # tests + type-check + single-file build
pnpm --filter @napplelets/nostr-bubbles test:conformance  # NAP conformance check
```

The runtime injects `window.napplet`; app code uses `@napplet/sdk` for shell
services. `vite.config.ts` declares the NAP domains full functionality needs in
`requires` (manifest `R` tags) and degradable integrations in `optional` (`O`
tags). Neither grants access, so every path still checks injected property
presence and falls back.

Shared authoring context lives at the repo root: [`../../docs/`](../../docs).
See [`../../AGENTS.md`](../../AGENTS.md) before changing protocol-facing behavior.
