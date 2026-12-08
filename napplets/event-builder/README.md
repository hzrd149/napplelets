# Event Builder

A NIP-5D napplet in the [napplelets](../../README.md) monorepo.

Port of noStrudel's Event Publisher. Build any event in staged steps:
**Start → Edit → Review → Publish**.

- **Start:** search the kind catalog, pick a template, resume the autosaved
  draft, or paste JSON.
- **Edit:** a guided form. Suggested tags come from the kind, inputs are typed
  (pubkey / event / address accept NIP-19, dates accept `now`, `n+1h` or a
  picker, enums are selects), and kind 0 gets profile fields.
  `{{variables}}` become a "Fill in" panel. JSON mode syncs both ways.
- **Review:** shows warnings and the exact template. NAP-OUTBOX `publish`
  signs in the shell; the napplet never holds a key. Extra relays are hints
  only, and the shell may add or refuse them.
- Drafts and saved templates are kept in NAP-STORAGE.
- For replaceable and addressable kinds, **Load current version** fetches
  your published event through NAP-OUTBOX so you edit what is live rather
  than replacing it from scratch.
- Intents: handles `napplet:event-editor/edit` with `{ draft }`.

```bash
pnpm --filter @napplelets/event-builder dev               # local dev server
pnpm --filter @napplelets/event-builder verify            # unit tests + type-check + single-file build
pnpm --filter @napplelets/event-builder test:conformance  # NAP conformance check
```

The runtime injects `window.napplet`; app code uses `@napplet/sdk` for shell
services. `vite.config.ts` declares the NAP domains full functionality needs in
`requires` (manifest `R` tags) and degradable integrations in `optional`
(`O` tags). Neither grants access, so every path still checks injected
property presence and falls back.

Shared authoring context lives at the repo root: [`../../docs/`](../../docs).
See [`../../AGENTS.md`](../../AGENTS.md) before changing protocol-facing behavior.
