import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { nip5aManifest } from '@napplet/vite-plugin';
import { nappletIcon } from '../../scripts/lib/napplet-icon.mjs';
import type { NappletConfigSchema } from '@napplet/sdk';

const configSchema = {
  type: 'object',
  properties: {
    windowFrame: {
      type: 'boolean',
      title: 'Window frame',
      description:
        'Draw the Windows XP title bar and border. Turn this off when the shell already frames the napplet.',
      default: true,
      'x-napplet-section': 'appearance',
      'x-napplet-order': 1,
    },
  },
} satisfies NappletConfigSchema;

export default defineConfig({
  plugins: [
    // Explicit inlining keeps the artifact self-contained with Vite 8/Rolldown.
    viteSingleFile(),
    nip5aManifest({
      nappletType: 'notepad',
      title: 'Notepad',
      description: "A Windows XP Notepad for the shell's virtual filesystem.",
      // `fs` is the whole point, so it is the one `R` tag; the rest are `O`
      // tags. Neither grants access -- the app feature-checks each domain
      // before use. `storage` keeps only the editor's own state:
      // which file was open, an unsaved buffer, and the word-wrap preference.
      // The documents themselves live on the filesystem, never in storage.
      //
      // `config` carries settings that belong to whoever placed this napplet
      // rather than to whoever is typing in it -- see `configSchema` above.
      // Word wrap deliberately stays out of it: that is a per-document editing
      // decision the typist makes from the Format menu, and it is persisted in
      // storage. `keys` is absent: every action has a menu item, so there is no
      // shell shortcut worth reserving and the shell keeps whatever keys it
      // wants.
      //
      // `intent` is how another napplet's open/edit request arrives: the
      // runtime resolves this napplet from the `z`/`i` tags below, then pushes
      // the payload as an `intent.deliver`.
      requires: ['fs'],
      optional: ['storage', 'intent', 'config'],
      icon: nappletIcon(import.meta.url),
      // Settings owned by whoever placed this napplet, not by the person typing
      // in it. A shell that already draws its own title bar and frame around
      // the pane would otherwise show a window inside a window, and only the
      // shell knows that -- so it is a shell-owned setting rather than a menu
      // item. Default `true`, because a napplet dropped into a bare pane still
      // has to look like Notepad.
      configSchema,
      // The role this napplet fulfils, so a shell can route
      // `intent.open('napplet:text-editor/open', …)` here. `text-editor` rather
      // than the broader `editor`: Notepad refuses anything that is not UTF-8
      // text, so claiming to handle every kind of editing would be a promise it
      // breaks on the first image. Archetype names need no registration (NAAT
      // is deprecated); the convention URI is the contract.
      //
      // The plugin emits one `z` role tag and one `i` intent tag per action, and
      // also embeds them in the built head, so changing them changes the
      // artifact hash. `params` advertises the payload fields `parseOpenIntent`
      // reads, so `napplet:text-editor/open?path=/a.txt&line=3` works as a
      // query-string invocation. One entry per action. `open` is NAP-INTENT's
      // default action, `edit` is what a caller that means "let the user change
      // this" reaches for; both land in the same editor, because Notepad has no
      // read-only mode. A caller using `edit` against an `open`-only handler
      // resolves to no handler at all, so declaring only one would drop half
      // the callers.
      archetypes: [
        { slug: 'text-editor', convention: 'napplet:text-editor/open', params: ['path', 'line'] },
        { slug: 'text-editor', convention: 'napplet:text-editor/edit', params: ['path', 'line'] },
      ],
      // Inline all JS/CSS into one `index.html`. NIP-5D loads a napplet as a
      // single self-contained `/index.html` via `iframe.srcdoc` with
      // `sandbox="allow-scripts"` and no `allow-same-origin` (an opaque origin):
      // there is no served origin the shell could fetch an external
      // `<script src>`/`<link href>` from, so the whole napplet must be one file.
      artifactMode: 'single-file',
    }),
  ],
  server: {
    port: 3002,
    cors: true,
  },
  build: {
    modulePreload: { polyfill: false },
    outDir: 'dist',
  },
});
