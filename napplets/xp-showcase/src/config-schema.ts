/**
 * NAP-CONFIG schema for this napplet's shell-owned settings.
 *
 * NIP-5D manifests carry no config schema, so it is registered at runtime with
 * `config.registerSchema` before the first `config.get` / `config.subscribe`.
 */

import type { NappletConfigSchema } from '@napplet/sdk';

export const configSchema = {
  type: 'object',
  properties: {
    // Same setting the other XP napplets carry, and the only way to show
    // `.window.xp-fill.xp-frameless` honestly: whether the napplet should draw
    // its own title bar is knowledge only the host has. A shell that already
    // frames the pane sets this false and the showcase drops its chrome.
    windowFrame: {
      type: 'boolean',
      title: 'Window frame',
      description:
        'Draw the Windows XP title bar and border. Turn this off when the shell already frames the napplet.',
      default: true,
      'x-napplet-section': 'appearance',
      'x-napplet-order': 1,
    },
    // The three skins are mutually exclusive stylesheets, not a palette knob --
    // picking one is a placement decision (a 98-era pane in a retro shell), so
    // it starts as config. The showcase still lets you flip skins in-app to
    // compare them; that choice is remembered in `storage` and wins for this
    // reader without rewriting the placement's default.
    skin: {
      type: 'string',
      title: 'Skin',
      description: 'Which XP.css skin the showcase opens with.',
      enum: ['xp', '98', 'gui'],
      default: 'xp',
      'x-napplet-section': 'appearance',
      'x-napplet-order': 2,
    },
  },
} satisfies NappletConfigSchema;
