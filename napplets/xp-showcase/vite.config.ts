import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { nip5aManifest } from '@napplet/vite-plugin';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';

export default defineConfig({
  plugins: [
    // Inline all JS/CSS into a single `index.html`. NIP-5D loads a napplet as a
    // single self-contained `/index.html` via `iframe.srcdoc` with
    // `sandbox="allow-scripts"` and no `allow-same-origin` (an opaque origin):
    // there is no served origin from which the shell could fetch an external
    // `<script src>`/`<link href>`, so the whole napplet must be one inlined
    // file. `vite-plugin-singlefile` produces that artifact; `nip5aManifest`
    // then hashes it into the NIP-5D manifest's `x` tag.
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'xp-showcase',
      title: 'XP Theme Showcase',
      description:
        'Every component, skin and token in @napplelets/theme-xp, wired to a live NAP-THEME payload.',
      // `theme` is the subject of the napplet, not a decoration: everything on
      // the Theme tab is the shell's own `theme.get` / `theme.changed` payload
      // rendered back, and the whole UI re-tints from it.
      //
      // `resource` is what makes the *optional* half of a NAP-THEME payload
      // real. `fonts.body.url` and `background.url` are external bytes, and a
      // sandboxed napplet has no network of its own -- without the resource NAP
      // the shell's font name resolves to nothing and its wallpaper never
      // paints. Both are feature-checked; the showcase reports the degradation
      // rather than hiding it.
      //
      // `config` carries the two placement-owned settings above. `storage`
      // keeps only this reader's own view state -- the chosen skin and tab --
      // which is a preference of whoever is looking, not of whoever placed it.
      //
      // Only `theme` is an `R` tag; the showcase degrades without the rest.
      requires: ['theme'],
      optional: ['resource', 'config', 'storage'],
      icon: nappletIcon(import.meta.url),
      // Roles (`z`) with a bare `open` intent (`i`) each: opening needs no
      // payload, so the runtime only launches or focuses this napplet.
      archetypes: [{ slug: 'theme-preview', convention: 'napplet:theme-preview/open' }],
    }),
  ],
  server: {
    port: 3011,
    cors: true,
  },
  build: {
    modulePreload: { polyfill: false },
    outDir: 'dist',
  },
});
