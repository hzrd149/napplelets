// Reads a napplet's committed icon for `nip5aManifest({ icon })`.
//
// NIP-5D manifest icons must be PNG, JPEG or WebP bytes, so each napplet keeps
// an `icon.svg` design master beside the exported `icon.png`. The plugin embeds
// these bytes as a data URL in the built head and derives the `icon` tag from
// them; `napplet deploy` uploads the same bytes as the icon blob.
//
// This lives outside the napplets so their `vite.config.ts` stays covered by the
// browser-only type-check without pulling Node types into app code.
import { readFileSync } from 'node:fs';

export function nappletIcon(baseUrl) {
  return {
    data: readFileSync(new URL('./icon.png', baseUrl)),
    mimeType: 'image/png',
  };
}
