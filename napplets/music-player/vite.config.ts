import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';
import { nip5aManifest } from '@napplet/vite-plugin';

export default defineConfig({
  server: { cors: true },
  build: {
    // Vite's module-preload polyfill calls `fetch`; one inlined entry needs no
    // preload graph, and NIP-5D napplet code has no ambient network authority.
    modulePreload: { polyfill: false },
  },
  plugins: [
    preact(),
    viteSingleFile(),
    // Produce one self-contained `/index.html` for NIP-5D `srcdoc` loading,
    // then content-address it with the NIP-5A tag/hash schema.
    nip5aManifest({
      nappletType: 'music-player',
      title: 'Music Player',
      description: 'Futuristic deck-style music player for Wavlake releases with playlist, shuffle, repeat and visualizer.',
      requires: ['outbox'],
      optional: ['theme', 'media', 'resource', 'common', 'storage', 'config', 'intent'],
      icon: nappletIcon(import.meta.url),
      // Deep links (README "Intents"): show or play an album, track or artist.
      archetypes: [
        { slug: 'music-player', convention: 'napplet:music-player/open', params: ['address', 'pubkey', 'relays'] },
        { slug: 'music-player', convention: 'napplet:music-player/play', params: ['address', 'pubkey', 'relays'] },
      ],
      artifactMode: 'single-file',
    }),
  ],
});
