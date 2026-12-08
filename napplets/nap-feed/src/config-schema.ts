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
} satisfies NappletConfigSchema;
