/**
 * NAP-CONFIG schema for this napplet's shell-owned settings.
 *
 * NIP-5D manifests carry no config schema, so it is registered at runtime with
 * `config.registerSchema` before the first `config.get` / `config.subscribe`.
 */

import type { NappletConfigSchema } from '@napplet/sdk';
import { DEFAULT_BLOSSOM_SERVERS } from './lib/servers.js';

export const configSchema = {
  type: 'object',
  properties: {
    useUserServerList: {
      type: 'boolean',
      title: 'Use my own server list',
      description:
        'Try the Blossom servers from your own BUD-03 kind 10063 list first, before the servers below.',
      default: true,
      'x-napplet-section': 'sources',
      'x-napplet-order': 1,
    },
    blossomServers: {
      type: 'array',
      title: 'Blossom servers',
      description:
        'Servers tried in order when fetching a blob by hash. Decryption keys are never sent to a server.',
      items: { type: 'string' },
      default: DEFAULT_BLOSSOM_SERVERS,
      'x-napplet-section': 'sources',
      'x-napplet-order': 2,
    },
    useAuthorServerList: {
      type: 'boolean',
      title: "Use the tree author's server list",
      description:
        'For npub/naddr references, also try the BUD-03 kind 10063 servers published by the root event author.',
      default: true,
      'x-napplet-section': 'sources',
      'x-napplet-order': 3,
    },
    maxParallelChunks: {
      type: 'integer',
      title: 'Parallel chunk downloads',
      description: 'How many 2 MiB file chunks to fetch concurrently when assembling a file.',
      minimum: 1,
      maximum: 16,
      default: 4,
      'x-napplet-section': 'transfer',
      'x-napplet-order': 1,
    },
    maxCacheBytes: {
      type: 'integer',
      title: 'Blob cache size (MiB)',
      description: 'In-memory budget for verified manifests and chunks.',
      minimum: 8,
      maximum: 1024,
      default: 128,
      'x-napplet-section': 'transfer',
      'x-napplet-order': 2,
    },
    autoPreview: {
      type: 'boolean',
      title: 'Preview on select',
      description: 'Fetch and render a file as soon as it is selected, instead of on demand.',
      default: false,
      'x-napplet-section': 'behavior',
      'x-napplet-order': 1,
    },
  },
} satisfies NappletConfigSchema;
