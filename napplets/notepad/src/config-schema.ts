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
    // Settings owned by whoever placed this napplet, not by the person typing
    // in it. A shell that already draws its own title bar and frame around
    // the pane would otherwise show a window inside a window, and only the
    // shell knows that -- so it is a shell-owned setting rather than a menu
    // item. Default `true`, because a napplet dropped into a bare pane still
    // has to look like Notepad.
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
