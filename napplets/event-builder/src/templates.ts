/** Built-in starting points, ported from noStrudel's event publisher and extended. */
import type { Draft, Variable } from '@napplelets/event-kit';

export interface SavedTemplate {
  name: string;
  description?: string;
  draft: Draft;
  variables: Variable[];
}

export const BUILT_IN_TEMPLATES: SavedTemplate[] = [
  {
    name: 'Note',
    description: 'A plain kind 1 text note',
    draft: { kind: 1, content: '', tags: [], created_at: 'now' },
    variables: [],
  },
  {
    name: 'Live stream',
    description: 'A NIP-53 live event you can update as it runs',
    draft: {
      kind: 30311,
      content: '',
      created_at: 'now',
      tags: [
        ['d', '{{id}}'],
        ['title', '{{title}}'],
        ['summary', '{{summary}}'],
        ['streaming', '{{streaming}}'],
        ['status', '{{status}}'],
        ['starts', '{{starts}}'],
        ['image', '{{image}}'],
      ],
    },
    variables: [
      { name: 'id', type: 'string', value: '', placeholder: 'my-stream' },
      { name: 'title', type: 'string', value: '' },
      { name: 'summary', type: 'string', value: '' },
      {
        name: 'streaming',
        type: 'string',
        value: '',
        placeholder: 'https://example.com/stream.m3u8',
      },
      { name: 'status', type: 'enum', value: 'live', options: ['planned', 'live', 'ended'] },
      { name: 'starts', type: 'timestamp', value: 'now' },
      { name: 'image', type: 'string', value: '', placeholder: 'https://example.com/cover.png' },
    ],
  },
  {
    name: 'Article',
    description: 'A NIP-23 long-form markdown article',
    draft: {
      kind: 30023,
      content: '',
      created_at: 'now',
      tags: [
        ['d', ''],
        ['title', ''],
        ['summary', ''],
        ['image', ''],
        ['published_at', 'now'],
      ],
    },
    variables: [],
  },
  {
    name: 'Deletion request',
    description: 'Ask relays to delete one of your events',
    draft: {
      kind: 5,
      content: '',
      created_at: 'now',
      tags: [
        ['e', ''],
        ['k', ''],
      ],
    },
    variables: [],
  },
];
