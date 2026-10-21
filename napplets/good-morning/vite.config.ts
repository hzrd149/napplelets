import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import UnoCSS from '@unocss/vite';
import { nip5aManifest } from '@napplet/vite-plugin';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';

export default defineConfig({
  plugins: [
    {
      name: 'applesauce-granular-kinds',
      // The upstream root nostr-tools bundle initializes NIP-11 fetch even
      // when Applesauce only imports kind constants. Use its pure subpath.
      transform(code, id) {
        if (!/\/applesauce-core\/dist\//.test(id)) return;
        const updated = code.replace(
          /import \{ kinds \} from "nostr-tools";/g,
          'import * as kinds from "nostr-tools/kinds";',
        );
        if (updated !== code) return { code: updated, map: null };
      },
    },
    UnoCSS(),
    svelte(),
    // `nappletType` becomes the kind-35129 manifest `d` tag, so it MUST match
    // the launcher registry dTag ('good-morning') or the resolver REQs a
    // non-existent manifest.
    //
    // Domains mirror `src/lib/nap-capabilities.ts`: the essential ones are `R`
    // tags, the degraded ones `O` tags. Neither grants access; the app still
    // guards degraded paths so incomplete runtimes do not crash it.
    // Explicit inlining keeps the artifact self-contained with Vite 8/Rolldown.
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'good-morning',
      title: 'Good Morning',
      description:
        'A GM inbox: good-morning notes from the people you follow, marking the ones you have greeted back.',
      requires: ['identity', 'outbox'],
      optional: ['resource', 'theme', 'link', 'intent'],
      icon: nappletIcon(import.meta.url),
      // Roles (`z`) with a bare `open` intent (`i`) each: opening needs no
      // payload, so the runtime only launches or focuses this napplet.
      archetypes: [{ slug: 'feed', convention: 'napplet:feed/open' }],
      artifactMode: 'single-file',
    }),
  ],
  resolve: {
    dedupe: ['svelte'],
  },
  server: {
    port: 5184,
    cors: true,
  },
  build: {
    modulePreload: { polyfill: false },
    rollupOptions: {
      treeshake: {
        // Applesauce's pure note factory imports helper barrels whose unused
        // modules initialize browser debug/network helpers. Drop those modules
        // while retaining the factory and all exports it actually uses.
        moduleSideEffects: (id) => !/\/(?:applesauce-[^/]+|nostr-tools)\//.test(id),
      },
    },
    outDir: 'dist',
  },
});
