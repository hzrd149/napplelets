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
