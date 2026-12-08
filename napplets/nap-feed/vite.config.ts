import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { nip5aManifest } from '@napplet/vite-plugin';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';

export default defineConfig({
  plugins: [
    // Explicit inlining keeps the artifact self-contained with Vite 8/Rolldown.
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'nap-feed',
      title: 'Napplet Feed',
      description: 'Napplet manifests published by your contacts, with quick naddr copy.',
      requires: ['identity', 'outbox'],
      optional: ['config', 'theme'],
      icon: nappletIcon(import.meta.url),
      // Roles (`z`) with a bare `open` intent (`i`) each: opening needs no
      // payload, so the runtime only launches or focuses this napplet.
      archetypes: [{ slug: 'napplet-catalog', convention: 'napplet:napplet-catalog/open' }],
      artifactMode: 'single-file',
    }),
  ],
  server: {
    port: 5187,
    cors: true,
  },
  build: {
    modulePreload: { polyfill: false },
    outDir: 'dist',
  },
});
