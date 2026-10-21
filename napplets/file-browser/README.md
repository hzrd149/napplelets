# File Browser

A NIP-5D napplet in the [napplelets](../../README.md) monorepo.

Browse runtime-visible virtual roots, preview safe text and image files, create
folders or empty text files, and rename, move, or permanently delete selected
entries. All access uses NAP-FS virtual paths; the shell owns host filesystem
access and authorization.

```bash
pnpm --filter @napplelets/file-browser dev               # local dev server
pnpm --filter @napplelets/file-browser verify            # type-check + single-file build
pnpm --filter @napplelets/file-browser test:conformance  # NAP conformance check
```

The runtime injects `window.napplet`; app code uses `@napplet/sdk` for shell
services. `vite.config.ts` declares the NAP domains full functionality needs in
`requires` (manifest `R` tags) and degradable integrations in `optional` (`O`
tags). Neither grants access, so every path still checks injected property
presence and falls back.

Shared authoring context lives at the repo root: [`../../docs/`](../../docs).
See [`../../AGENTS.md`](../../AGENTS.md) before changing protocol-facing behavior.
