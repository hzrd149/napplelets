# Authoring Checklist

Use this checklist before shipping meaningful changes to a napplet.

## App Boundary

- [ ] The app contains no HTML `<form>` elements or form submission APIs;
      inputs and actions use explicit event handlers.
- [ ] The app does not import or depend on `@napplet/shim`; the runtime injects
      `window.napplet`.
- [ ] Protocol calls use `@napplet/sdk` helpers. Direct
      `window.napplet?.<domain>` access is limited to availability checks.
- [ ] No app code reads or writes signer keys.
- [ ] No app code reads shell DOM, parent cookies, service workers, or host
      storage.
- [ ] Durable app state goes through `storage`.

## Network And Resources

- [ ] Normal Nostr reads and publishes use OUTBOX or a higher-level social NAP.
- [ ] RELAY is used only for a documented relay-local escape hatch.
- [ ] Read-only external bytes use `resource.bytes()` or
      `resource.bytesAsObjectURL()`.
- [ ] No direct `fetch`/`WebSocket`/`EventSource` — NAP-CONNECT (direct-network
      grants) is currently deferred on the NAPs track, so there is no active
      direct-network surface.

## Config

- [ ] User-editable settings are declared in `src/config-schema.ts` and
      registered with `config.registerSchema()` before the first config read.
- [ ] Secret fields use `x-napplet-secret: true` and have no `default`.
- [ ] Schema sections use stable `x-napplet-section` names.

## Lifecycle

- [ ] Long-lived subscriptions are closed on teardown.
- [ ] User-triggered operations surface shell errors without crashing the app.
- [ ] The app feature-detects optional NAPs with injected domain property
      presence, such as `window.napplet?.resource`.
- [ ] For current Kehto/Paja compatibility, every used NAP is declared in
      manifest `requires`; degradable features still have a usable fallback.
- [ ] Text that should be copyable opts into selection with
      `data-napplet-select` or a deliberate CSS override.

## Protocol Extensions

- [ ] The feature uses an existing NAP surface when one fits.
- [ ] No new NAP name, number, message domain, or shell conformance language is
      introduced inside this app.
- [ ] If a new NAP seems necessary, `docs/new-nap-proposals.md` has been applied
      and a focused PR to `https://github.com/napplet/naps` is the next step.
- [ ] Experimental app-local adapters are clearly marked as non-protocol and do
      not claim shell support.

## Build

- [ ] `pnpm type-check` passes.
- [ ] `pnpm build` passes.
- [ ] The build is a single self-contained `index.html` (JS/CSS inlined) with no
      external asset references — required for `iframe.srcdoc` loading.
- [ ] The manifest has a meaningful plain-text `description` (the build fails
      without one) and an `icon` PNG/JPEG/WebP.
- [ ] Domains are split correctly: `requires` (`R`) for full functionality,
      `optional` (`O`) for integrations the app degrades without.
- [ ] Artifact-affecting changes are intentional: embedded head metadata, the
      icon and built bytes all change the `x` artifact hash.
