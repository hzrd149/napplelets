import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { nip5aManifest } from '@napplet/vite-plugin';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';

export default defineConfig({
  plugins: [
    // Compile the shared DSUI theme directives into browser CSS.
    tailwindcss(),
    svelte(),
    // NIP-5D loads a napplet via `iframe.srcdoc` with `sandbox="allow-scripts"`
    // and no `allow-same-origin` (an opaque origin): there is no served origin
    // the shell could fetch an external `<script src>`/`<link href>` from, so
    // the whole napplet must be one inlined file. `viteSingleFile` produces that
    // artifact; `artifactMode` below declares it in the manifest.
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'hashtree',
      title: 'Hashtree',
      description: 'Browse Blossom hashtree folders (BUD-15/16/17/18) read-only.',
      // `R` tags: only `resource` is essential. Everything else is an `O` tag
      // the app degrades without -- see `src/lib/nap.ts` for the
      // essential/degraded split that drives the UI when a host injects less.
      requires: [
        'resource', // fetch blobs by hash from Blossom servers -- essential
      ],
      optional: [
        'outbox', // kind 30064 mutable roots + kind 10063 server lists
        'identity', // the signed-in user's pubkey, to read their BUD-03 servers
        'config', // server list, concurrency, cache budget
        'theme', // DSUI theme following
        'link', // open a single-blob file at its real https URL
        'fs', // save an assembled file to disk
        'media', // transport controls while previewing audio/video
        'storage', // recently opened trees
      ],
      icon: nappletIcon(import.meta.url),
      // Roles (`z`) with a bare `open` intent (`i`) each: opening needs no
      // payload, so the runtime only launches or focuses this napplet.
      archetypes: [{ slug: 'file-browser', convention: 'napplet:file-browser/open' }],
      artifactMode: 'single-file',
      // Only the bare `open` intent is advertised (see `archetypes` above):
      // references come from the entry screen. NAP-INTENT can deliver a
      // payload (`intent.onDelivery`), so accepting a reference on open is
      // possible once a handler is wired up.
    }),
  ],
  resolve: {
    dedupe: ['svelte'],
  },
  build: {
    modulePreload: { polyfill: false },
    outDir: 'dist',
  },
  server: {
    // Paja loads the napplet via `iframe.srcdoc` under `sandbox="allow-scripts"`
    // (no `allow-same-origin`), which gives the iframe an opaque origin. Module
    // scripts are CORS-mode, so Vite must reflect `Access-Control-Allow-Origin:
    // *` for `Origin: null` or the cross-origin `/src/main.ts` request is blocked.
    // The default `{ origin: defaultAllowedOrigins }` regex rejects `null`.
    //
    // The package's dev script owns the concrete port, like the other basic
    // napplets in this monorepo.
    cors: true,
  },
});
