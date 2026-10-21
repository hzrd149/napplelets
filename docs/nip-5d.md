# NIP-5D Reference

This repository does not contain normative protocol text.

Authoritative living source and upstream discussion:

`https://github.com/nostr-protocol/nips/pull/2303`

Manifest note: current NIP-5D manifests carry one `x` artifact hash, the
description as `content`, `R` (required) and `O` (optional) domain tags, `z`/`i`
archetype and intent tags, and an optional PNG/JPEG/WebP `icon`. Legacy
path/aggregate events need migration (`napplet migrate`). Kehto/Paja reads both
`R` and `O`; neither is a grant.

## What To Use This For

- Confirm the JSON envelope shape for napplet-shell postMessage transport.
- Confirm iframe sandbox assumptions.
- Confirm how a runtime injects available NAP domains before app scripts.
- Confirm that shell-owned services, not the napplet, hold privileged access.

## What Not To Do

- Do not copy protocol requirements into app code as hardcoded shell policy.
- Do not treat this template as the spec.
- Do not infer missing shell behavior from browser side effects.

When protocol behavior appears to conflict with a package README or NAP draft,
check the current NIP-5D PR head and the relevant living NAP text before using
the current `@napplet` package source as implementation evidence.
