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
