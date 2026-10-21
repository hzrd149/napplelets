import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { nip5aManifest } from '@napplet/vite-plugin';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';

export default defineConfig({
  plugins: [
    // Compile the shared DSUI theme directives into browser CSS.
    tailwindcss(),
    // Inline all JS/CSS into a single `index.html`. NIP-5D loads a napplet as a
    // single self-contained `/index.html` via `iframe.srcdoc` with
    // `sandbox="allow-scripts"` and no `allow-same-origin` (an opaque origin):
    // there is no served origin from which the shell could fetch an external
    // `<script src>`/`<link href>`, so the whole napplet must be one inlined
    // file. `vite-plugin-singlefile` produces that artifact; `nip5aManifest`
    // then hashes it into the NIP-5D manifest's `x` tag.
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'file-browser',
      title: 'File Browser',
      description:
        "Browse, preview, create, rename, move and delete files in the shell's virtual filesystem.",
      // `R` tags: what full functionality needs. `O` tags: integrations the app
      // degrades without. Neither grants access; the app still feature-checks.
      requires: ['fs'],
      optional: ['theme'],
      icon: nappletIcon(import.meta.url),
      // Roles (`z`) with a bare `open` intent (`i`) each: opening needs no
      // payload, so the runtime only launches or focuses this napplet.
      archetypes: [{ slug: 'file-manager', convention: 'napplet:file-manager/open' }],
      artifactMode: 'single-file',
    }),
  ],
  build: {
    modulePreload: { polyfill: false },
  },
  server: {
    cors: true,
  },
});
