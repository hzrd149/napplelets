# Package Surfaces

## Runtime Packages

If no package exposes the named interface or wire format you need, do not add a
new private message domain in this app. Read `docs/new-nap-proposals.md` and
propose protocol-level work in `https://github.com/napplet/naps` only when the
guardrails are met.

### `@napplet/shim`

Runtime-side injected-global installer. Napplet application code does not import
or depend on this package. Runtime implementers use it to install the granted
`window.napplet.<domain>` objects before any napplet script runs.

### `@napplet/sdk`

Named helpers for napplet app code.

```ts
import { outbox, storage, identity, config, resource, fs } from '@napplet/sdk';
```

Use this for app calls. It wraps runtime-injected domains at call time and
re-exports types and constants. Prefer OUTBOX or a higher-level social domain
for normal Nostr work; RELAY is the low-level relay-local escape hatch.

NAP-FS is available as the `fs` namespace and named `fs*` helpers. It exposes
runtime-curated roots and virtual paths through `info`, picker, metadata,
listing, byte read/write, directory, move/remove, and advisory watch operations.
The runtime retains host paths, mounts, backing storage, and authorization.

### `@napplet/nap`

Domain-specific subpaths. Use these when you need granular imports.

```ts
import { relaySubscribe } from '@napplet/nap/relay/sdk';
import type { ResourceBytesMessage } from '@napplet/nap/resource/types';
```

Do not import from the `@napplet/nap` root. Import a domain subpath.

## Build Package

### `@napplet/vite-plugin`

Vite plugin for single-file builds and a local manifest/hash workflow.

```ts
import { nip5aManifest } from '@napplet/vite-plugin';
```

Set `artifactMode: 'single-file'` for the NIP-5D artifact shape. From 0.15 the
plugin emits the current manifest schema into `dist/.nip5a-manifest.json`
(unsigned unless `VITE_DEV_PRIVKEY_HEX` is set): one `x` artifact hash, the
required `description` as event `content`, `requires` → `R` tags, `optional` →
`O` tags, `archetypes` → `z`/`i` tags, and `icon: { data, mimeType }` (PNG,
JPEG or WebP bytes) → an `icon` tag plus an embedded head data URL. `R`/`O`
declare; they never grant, so presence-gate every domain with a fallback.

Production relay publishing is intentionally outside this boilerplate.
