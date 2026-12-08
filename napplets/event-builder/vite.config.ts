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
    // NIP-5D loads a napplet as one self-contained `index.html` via
    // `iframe.srcdoc` (opaque origin), so every asset must be inlined.
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'event-builder',
      title: 'Event Builder',
      description:
        'Build any Nostr event from a guided form or raw JSON, then sign and publish it through the shell.',
      // OUTBOX signs and publishes; the napplet never sees a key. Identity only
      // labels who will sign, storage keeps drafts and saved templates, and
      // intent lets other napplets hand a draft over for editing.
      requires: ['outbox'],
      optional: ['identity', 'storage', 'intent', 'theme'],
      icon: nappletIcon(import.meta.url),
      archetypes: [
        { slug: 'event-editor', convention: 'napplet:event-editor/open' },
        { slug: 'event-editor', convention: 'napplet:event-editor/edit', params: ['draft'] },
      ],
      artifactMode: 'single-file',
    }),
  ],
  build: {
    // Vite's module-preload polyfill calls `fetch`; one inlined entry needs no
    // preload graph, and napplet code has no ambient network authority.
    modulePreload: { polyfill: false },
  },
  server: {
    cors: true,
  },
});
