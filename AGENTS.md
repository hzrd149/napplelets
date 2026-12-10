# napplelets — Agent Guide

This is the single source of truth for both `AGENTS.md` and Claude Code
(`CLAUDE.md` is a symlink to this file).

This is a **monorepo of NIP-5D napplets**. Each package under `napplets/` is one
small, framework-light, single-purpose napplet on the napplet side of the shell
boundary. Keep each napplet small; the host shell composes many of them.

Napplets are embedded mini-app frames inside a larger host UI, not standalone
web pages. Avoid adding page headers, hero sections, framed cards, decorative
boxes, or debug-heavy status surfaces unless the task explicitly calls for them.
Prefer compact, task-focused controls that do one job well and let the host shell
provide surrounding navigation, chrome, and context. If a task needs several
inputs or decisions, prefer a staged flow that exposes only the current step over
showing every field and diagnostic detail at once.

Every napplet must be responsive to arbitrary host frame sizes, not just phone vs
desktop viewports. A desktop shell may place a napplet in a tiny pane, sidebar,
or resizable tile. Use fluid layout, `minmax(0, ...)`, `clamp()`, compact states,
and width/height-aware breakpoints so controls remain usable without horizontal
overflow or clipped actions.

Use the shared DSUI runtime theme package for napplet UI by default:
`@napplelets/theme-dsui/styles.css` plus `installThemeClient` from
`@napplelets/theme-dsui`. Build local CSS on its Daisy/DSUI variables
(`--color-base-*`, `--color-primary`, `--color-accent`, `--gm-font-body`) rather
than inventing per-napplet theme tokens. Only use another theme package when the
task explicitly asks for it or an existing napplet already owns that visual
language.

`docs/` is the authoritative authoring context — read `docs/context-map.md`
first to find the smallest set of docs that covers a change.

## What this is

A pnpm monorepo of small **NIP-5D napplets** — sandboxed Nostr web applets. Each
napplet runs inside an `allow-scripts` iframe (loaded via `iframe.srcdoc`, opaque
origin, no `allow-same-origin`) and delegates all privileged work (signing,
relays, storage, external bytes) to a host _shell_ over the NIP-5D JSON-envelope
postMessage wire format. One package per napplet under `napplets/`; the shell
itself is **not** in this repo — only the napplet side of the boundary.

## Repo shape

- `napplets/<name>/` — one napplet per directory, named `@napplelets/<name>` in its package.json.
- `lib/<name>/` — shared workspace packages consumed by napplets.
- `docs/` — shared, repo-wide NIP-5D authoring context (single source of truth).
- `.agents/skills/` — the upstream napplet skills (`napplet-*`: design, build, ui,
  icon, sdk, port, interop, migrate, test, make), copied verbatim from
  `github.com/napplet/napplet` `skills/` and mirrored in `.claude/skills/`.
  Re-sync both from upstream rather than editing them locally.
- `scripts/new-napplet.mjs` — scaffolder (+ `scripts/lib/adopt.mjs`).
- `tsconfig.base.json` — every napplet's `tsconfig.json` extends this.
- `pnpm-workspace.yaml` — workspace = `lib/*` + `napplets/*`.

## Commands

Workspace-wide (run from root):

```bash
pnpm install              # link all workspace packages (also builds deps via `prepare`)
pnpm dev [name]           # Paja dev runtime + Vite HMR for one napplet
pnpm build                # build napplets + their deps in order (Turbo)
pnpm test                 # scaffolder regression + napplet unit tests (Turbo)
pnpm verify               # test + type-check + build (Turbo)
pnpm type-check           # strict TS across the napplets (Turbo)
pnpm discover             # `napplet discover --all` — list built napplets
pnpm test:conformance     # build, then `napplet conformance --all`
pnpm login                # store nsec/nbunksec in the OS keychain + set as signing key
pnpm logout               # remove the stored "publisher" key
pnpm keys …               # `napplet keys` passthrough (list/doctor/…)
pnpm deploy               # build, then publish new or changed artifacts/manifests
pnpm deploy:dry           # show what would publish or be skipped, no upload/publish
pnpm debug                # `napplet debug --all` — read-only deploy/plan diagnostics
```

The napplets use the dual-published npm-facing `@napplet/*` packages. **Turbo**
(`turbo.json`) runs build/type-check/test tasks across the workspace. Versions
are deliberately not overridden, so napplets exercise the latest resolved
compatible releases. This repo ships **no production host shell**, but
`pnpm dev [name]` boots the
**Kehto Paja** dev runtime (via the root `@kehto/cli` devDependency,
orchestrated by `scripts/dev.mjs`): it hosts the
napplet in a real Kehto iframe with dev adapters for the whole NAP surface
(relay/outbox, storage, identity, keys, config, resource, theme, notify, …) and a
local dev signer, while loading it from the live Vite server so **HMR works** —
edit napplet source and the running napplet hot-updates with host services live.
Paja loads via `iframe.src=<vite-url>` (not the built single-file srcdoc), so this
is a dev convenience, not the production loading model. `pnpm test:conformance`
remains the real gate (built single-file in a real `allow-scripts` iframe); for
bare Vite with no runtime, use `pnpm --filter @napplelets/<name> dev`.

**`@napplet/cli` drives testing/deploy from the repo root, in monorepo mode.** It
is a Deno tool published to JSR with no Node bin, so `tools/napplet-cli` exposes
it as the `napplet` launcher (a root `workspace:*` devDependency) that runs
the pnpm-installed `@napplet/cli/cli` entry point via Deno — **Deno must be
installed**. A single root
`.napplet/config.yaml` sets `discover.roots: ["napplets"]`; the `--all` commands
treat every built napplet folder as its own deploy target (folder name = the
named-site `d` tag, so it must match `^[a-z0-9-]{1,13}$`). Add `relays` and
`blossomServers` to the root `.napplet/config.yaml` before `pnpm deploy` — network
deploy fails fast without at least one of each. Napplets themselves carry no
`.napplet` deploy config; filtered build, test, verify, and conformance scripts
remain available per package.

**Publishing / signing.** `pnpm deploy` needs a signer. The one-time login stores
a secret in the OS keychain and points the root config's `signing.keyReference` at
it, so every later `pnpm deploy` signs without a secret on the command line:

```bash
pnpm login                # paste an nsec or nbunksec (Ctrl-D to end); stored under "publisher"
pnpm deploy               # builds, then signs + publishes new and changed napplets
pnpm deploy notepad       # build and deploy only napplets/notepad
pnpm deploy:dry notepad   # preview that deployment
```

The signer accepts `nsec1…`, `nbunksec1…` (NIP-46 bunker), or 64-char hex.
Use `pnpm run deploy --force` to republish without the relay comparison.
Keychain-free alternatives (no persistence): `pnpm run deploy --prompt-sec` (paste
each run) or `pnpm run deploy --sec <secret>`; CI can set `signing.mode:"ci"` +
`NAPPLET_CI_SIGNING_KEY`. Keychain support: macOS `security`, Windows Credential
Manager, Linux libsecret/`secret-tool` (needs a D-Bus session) — check with
`pnpm keys doctor`.

Per-napplet (use pnpm's filter; `<name>` is the dir under `napplets/`):

```bash
pnpm --filter @napplelets/<name> dev                # vite dev server (127.0.0.1)
pnpm --filter @napplelets/<name> verify             # unit tests + type-check + single-file build
pnpm --filter @napplelets/<name> test:conformance   # built-artifact conformance
```

Unit tests protect app logic; **`test:conformance` remains the protocol gate**.
It loads the built single-file napplet in a real `allow-scripts` iframe and fails
on malformed envelopes, boot failures, or forbidden-global references
(`fetch`/`WebSocket`/`localStorage`/`window.nostr`, etc.).

## Adding a napplet

```bash
pnpm new <name> ["Display Title"] ["Description"]   # then: pnpm install
```

Always scaffold — never hand-roll a package — so the single-file build and
conformance wiring stay correct. `scripts/new-napplet.mjs` shells out to
`npx @napplet/boilerplate` then runs `scripts/lib/adopt.mjs`, which removes
duplicated standalone guidance, repoints the package at the shared root context,
and defensively strips retired app-owned shim bootstrap from older templates.

## Before editing napplet behavior

1. Read `docs/context-map.md`.
2. Read `docs/boundaries.md` and `docs/design-patterns.md` for the surface you
   are changing; check `docs/package-surfaces.md` for the right import.
3. If changing protocol assumptions, verify against `docs/nip-5d.md`.
4. If a change seems to need a new NAP name, message domain, or numbered wire
   format, read `docs/new-nap-proposals.md` first.

## Architecture essentials

- **Runtime and application package roles are separate** (see
  `docs/package-surfaces.md`): runtimes may consume `@napplet/shim` to inject
  selected domains before app scripts. Napplet packages do not depend on it;
  they use `@napplet/sdk` named helpers and `@napplet/vite-plugin`
  (`nip5aManifest`). Granular needs use `@napplet/nap/<domain>/sdk` — never
  import the `@napplet/nap` root.

- **Single-file build is mandatory.** Set `artifactMode: 'single-file'` in
  `nip5aManifest(...)` to inline JS/CSS into one `index.html` (the srcdoc iframe
  has no origin to fetch external assets from).

- **Manifest shape (vite-plugin ≥ 0.15, CLI ≥ 0.7):** kind `35129` with one
  `["x", <sha256 of index.html>]` artifact hash, the plain-text `description`
  as event `content` (required — the build fails without it), `requires` →
  `R` tags for domains full functionality needs, `optional` → `O` tags for
  integrations the app degrades without, and `archetypes` → `z`/`i` tags.
  `R`/`O` are declarations, never grants: every domain is still
  presence-checked at runtime with a usable fallback. Kehto/Paja reads both
  sets. The plugin also embeds this metadata in the built `<head>`, so editing
  it changes the artifact hash.

- **Archetypes:** every napplet declares its roles in `vite.config.ts`
  `archetypes`, which emits a `z` role tag plus an `i` intent tag per entry.
  Each role gets at least a bare `napplet:<slug>/open` intent, which takes no
  payload, so the runtime just launches or focuses the napplet. Only declare
  other actions, or `params` naming payload fields, when the napplet handles
  them through `intent.onDelivery` (see notepad). Slugs are free-form
  `[a-z0-9-]`; NAAT registration is deprecated.

- **Artifact identity:** any built-byte change (including embedded metadata or
  the icon) changes the `x` hash and thus the napplet identity and storage
  scoping — treat it as intentional.

- **Icons:** each napplet keeps an `icon.svg` design master and an exported
  256 px `icon.png` beside `vite.config.ts`, wired with
  `icon: nappletIcon(import.meta.url)` from `scripts/lib/napplet-icon.mjs`.
  NIP-5D icons must be PNG, JPEG or WebP (not SVG). Re-export the PNG after
  editing the SVG (e.g. `inkscape icon.svg -w 256 -h 256 -o icon.png`).

- **Config** is declared as a JSON Schema with `x-napplet-*` annotations in
  `src/config-schema.ts` and registered at runtime with
  `config.registerSchema(configSchema)` before the first `config.get()` /
  `config.subscribe()`. Manifests carry no config schema (vite-plugin ≥ 0.19
  ignores `configSchema` and `config.schema.json`). Secret fields use
  `x-napplet-secret: true` and no `default`.

- **TS config:** every package's `tsconfig.json` extends root `tsconfig.base.json`
  (strict, `noUnusedLocals`/`noUnusedParameters`, `verbatimModuleSyntax`,
  bundler resolution, `noEmit`).

## Hard boundaries (all napplets; enforced by conformance — full list in `docs/boundaries.md`)

- Do not add shell/host implementation code to a napplet package.
- Do not access signer keys, relay pools, cookies, service workers, or host DOM
  directly. No `window.nostr`.
- Do not use `localStorage`/`sessionStorage` for durable state — use
  `@napplet/sdk` storage helpers.
- Do not use direct `fetch`, `WebSocket`, or `EventSource`. NAP-CONNECT
  (direct network) and NAP-CLASS are **deferred**; use `resource.bytes()` for
  read-only external bytes and do not depend on the deferred surfaces.
- Do not import or depend on `@napplet/shim` in napplet code. The runtime injects
  `window.napplet`; direct domain access is only for availability checks.
- Do not invent app-local NAP names, numbers, or envelope domains. If a feature
  seems to need one, apply `docs/new-nap-proposals.md` and propose it upstream at
  `github.com/napplet/naps` first.

## Verification

Run per-napplet (filter) or across the whole workspace:

```bash
pnpm --filter @napplelets/<name> verify          # unit tests + type-check + build one napplet
pnpm --filter @napplelets/<name> test:conformance # NAP conformance for one napplet
pnpm verify                          # whole workspace
pnpm test:conformance                # whole workspace
```

`test:conformance` loads the built napplet in a real `allow-scripts` iframe and
fails on a malformed envelope, manifest problem, boot failure, or
forbidden-global reference.

## When protocol behavior is in question

`docs/nip-5d.md` points to the living NIP-5D proposal — this repo holds no
normative protocol text. Treat the current proposal and NAP texts as more
authoritative than assumptions; use current package source as implementation
evidence for the still-alpha SDK.
