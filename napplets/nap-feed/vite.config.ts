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
      configSchema: {
        type: 'object',
        properties: {
          scanWindowDays: {
            type: 'integer',
            title: 'Scan window days',
            description: 'How far back to look for napplet manifests from contacts.',
            minimum: 1,
            maximum: 365,
            default: 30,
          },
          contactBatchSize: {
            type: 'integer',
            title: 'Contact batch size',
            description: 'How many contact pubkeys to include in each OUTBOX read batch.',
            minimum: 25,
            maximum: 250,
            default: 100,
          },
          includeSelf: {
            type: 'boolean',
            title: 'Include my napplets',
            description: 'Include napplet manifests published by the active identity.',
            default: true,
          },
        },
      },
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
