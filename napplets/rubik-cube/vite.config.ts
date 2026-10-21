import { nip5aManifest } from '@napplet/vite-plugin';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'rubik-cube',
      title: 'Rubik Cube',
      description: "A 3D Rubik's Cube to orbit, twist, scramble and solve.",
      requires: [],
      icon: nappletIcon(import.meta.url),
      // Roles (`z`) with a bare `open` intent (`i`) each: opening needs no
      // payload, so the runtime only launches or focuses this napplet.
      archetypes: [
        { slug: 'game', convention: 'napplet:game/open' },
        { slug: 'puzzle', convention: 'napplet:puzzle/open' },
      ],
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
