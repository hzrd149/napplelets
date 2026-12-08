/**
 * A small, hand-curated catalog of event kinds: names for display, and for the
 * kinds people commonly write by hand, the tags they usually carry and what each
 * tag value means. The event builder uses the tag specs to offer typed inputs;
 * other napplets mostly need the names.
 */

/** How a tag value is edited and normalised. */
export type ValueType =
  | 'text'
  | 'pubkey'
  | 'event'
  | 'address'
  | 'relay'
  | 'url'
  | 'timestamp'
  | 'number'
  | 'kind'
  | 'hashtag'
  | 'enum';

export interface ValueSpec {
  label: string;
  type: ValueType;
  options?: string[];
  optional?: boolean;
}

export interface TagSpec {
  name: string;
  label: string;
  values: ValueSpec[];
  /** Whether the event is malformed without this tag. */
  required?: boolean;
  /** Whether the tag usually appears more than once. */
  multiple?: boolean;
}

export type ContentMode = 'text' | 'markdown' | 'json' | 'empty';

export interface ContentField {
  key: string;
  label: string;
  type: 'text' | 'url' | 'textarea';
}

export interface KindInfo {
  kind: number;
  name: string;
  nip?: string;
  description?: string;
  content?: ContentMode;
  contentHint?: string;
  /** Structured fields for JSON content (kind 0). */
  contentFields?: ContentField[];
  tags?: TagSpec[];
}

// Reusable value and tag specs.
const relayHint: ValueSpec = { label: 'Relay hint', type: 'relay', optional: true };
const pTag: TagSpec = {
  name: 'p',
  label: 'Mention',
  values: [{ label: 'Pubkey', type: 'pubkey' }, relayHint],
  multiple: true,
};
const eTag: TagSpec = {
  name: 'e',
  label: 'Event reference',
  values: [
    { label: 'Event id', type: 'event' },
    relayHint,
    { label: 'Marker', type: 'enum', options: ['', 'root', 'reply', 'mention'], optional: true },
    { label: 'Author', type: 'pubkey', optional: true },
  ],
  multiple: true,
};
const aTag: TagSpec = {
  name: 'a',
  label: 'Address reference',
  values: [{ label: 'Coordinate', type: 'address' }, relayHint],
  multiple: true,
};
const qTag: TagSpec = {
  name: 'q',
  label: 'Quote',
  values: [{ label: 'Event id or coordinate', type: 'event' }, relayHint],
  multiple: true,
};
const tTag: TagSpec = {
  name: 't',
  label: 'Hashtag',
  values: [{ label: 'Hashtag', type: 'hashtag' }],
  multiple: true,
};
const kTag: TagSpec = { name: 'k', label: 'Kind', values: [{ label: 'Kind', type: 'kind' }] };
const dTag: TagSpec = {
  name: 'd',
  label: 'Identifier',
  values: [{ label: 'Identifier', type: 'text' }],
  required: true,
};
const text = (name: string, label: string, required = false): TagSpec => ({
  name,
  label,
  values: [{ label, type: 'text' }],
  required,
});
const url = (name: string, label: string): TagSpec => ({
  name,
  label,
  values: [{ label, type: 'url' }],
});
const time = (name: string, label: string): TagSpec => ({
  name,
  label,
  values: [{ label, type: 'timestamp' }],
});
const altTag = text('alt', 'Alt text (NIP-31)');
const contentWarning: TagSpec = {
  name: 'content-warning',
  label: 'Content warning',
  values: [{ label: 'Reason', type: 'text', optional: true }],
};
const relayTag = (name: string): TagSpec => ({
  name,
  label: 'Relay',
  values: [{ label: 'Relay URL', type: 'relay' }],
  multiple: true,
});

export const KINDS: KindInfo[] = [
  {
    kind: 0,
    name: 'Profile metadata',
    nip: '01',
    content: 'json',
    contentFields: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'display_name', label: 'Display name', type: 'text' },
      { key: 'about', label: 'About', type: 'textarea' },
      { key: 'picture', label: 'Picture URL', type: 'url' },
      { key: 'banner', label: 'Banner URL', type: 'url' },
      { key: 'website', label: 'Website', type: 'url' },
      { key: 'nip05', label: 'NIP-05', type: 'text' },
      { key: 'lud16', label: 'Lightning address', type: 'text' },
    ],
  },
  {
    kind: 1,
    name: 'Short text note',
    nip: '10',
    content: 'text',
    contentHint: 'What is on your mind?',
    tags: [pTag, eTag, qTag, tTag, text('subject', 'Subject'), contentWarning],
  },
  {
    kind: 3,
    name: 'Follow list',
    nip: '02',
    content: 'empty',
    description:
      'Replaces your whole follow list. Publishing a partial list unfollows everyone else.',
    tags: [pTag],
  },
  {
    kind: 5,
    name: 'Deletion request',
    nip: '09',
    content: 'text',
    contentHint: 'Optional reason',
    tags: [eTag, aTag, kTag],
  },
  { kind: 6, name: 'Repost', nip: '18', content: 'json', tags: [eTag, pTag] },
  {
    kind: 7,
    name: 'Reaction',
    nip: '25',
    content: 'text',
    contentHint: '+ , - or an emoji',
    tags: [eTag, pTag, aTag, kTag],
  },
  { kind: 16, name: 'Generic repost', nip: '18', content: 'json', tags: [eTag, pTag, kTag, aTag] },
  {
    kind: 20,
    name: 'Picture',
    nip: '68',
    content: 'text',
    tags: [text('title', 'Title'), tTag, pTag],
  },
  { kind: 21, name: 'Video', nip: '71', content: 'text', tags: [text('title', 'Title'), tTag] },
  {
    kind: 1063,
    name: 'File metadata',
    nip: '94',
    content: 'text',
    contentHint: 'Caption',
    tags: [
      url('url', 'URL'),
      text('m', 'MIME type'),
      text('x', 'SHA-256'),
      text('size', 'Size in bytes'),
      altTag,
    ],
  },
  {
    kind: 1111,
    name: 'Comment',
    nip: '22',
    content: 'text',
    tags: [
      {
        name: 'E',
        label: 'Root event',
        values: [
          { label: 'Event id', type: 'event' },
          relayHint,
          { label: 'Author', type: 'pubkey', optional: true },
        ],
      },
      {
        name: 'A',
        label: 'Root address',
        values: [{ label: 'Coordinate', type: 'address' }, relayHint],
      },
      { name: 'K', label: 'Root kind', values: [{ label: 'Kind', type: 'kind' }] },
      { name: 'P', label: 'Root author', values: [{ label: 'Pubkey', type: 'pubkey' }, relayHint] },
      {
        name: 'e',
        label: 'Parent event',
        values: [
          { label: 'Event id', type: 'event' },
          relayHint,
          { label: 'Author', type: 'pubkey', optional: true },
        ],
      },
      { name: 'k', label: 'Parent kind', values: [{ label: 'Kind', type: 'kind' }] },
      {
        name: 'p',
        label: 'Parent author',
        values: [{ label: 'Pubkey', type: 'pubkey' }, relayHint],
      },
    ],
  },
  {
    kind: 1311,
    name: 'Live chat message',
    nip: '53',
    content: 'text',
    tags: [{ ...aTag, required: true, multiple: false, label: 'Live event' }, eTag, pTag],
  },
  {
    kind: 1984,
    name: 'Report',
    nip: '56',
    content: 'text',
    tags: [
      {
        name: 'p',
        label: 'Reported user',
        values: [
          { label: 'Pubkey', type: 'pubkey' },
          {
            label: 'Type',
            type: 'enum',
            options: [
              'nudity',
              'malware',
              'profanity',
              'illegal',
              'spam',
              'impersonation',
              'other',
            ],
            optional: true,
          },
        ],
      },
      {
        name: 'e',
        label: 'Reported event',
        values: [
          { label: 'Event id', type: 'event' },
          {
            label: 'Type',
            type: 'enum',
            options: [
              'nudity',
              'malware',
              'profanity',
              'illegal',
              'spam',
              'impersonation',
              'other',
            ],
            optional: true,
          },
        ],
      },
    ],
  },
  {
    kind: 9041,
    name: 'Zap goal',
    nip: '75',
    content: 'text',
    tags: [
      text('amount', 'Amount (msat)', true),
      relayTag('relays'),
      time('closed_at', 'Closes at'),
      url('image', 'Image'),
      text('summary', 'Summary'),
    ],
  },
  { kind: 9734, name: 'Zap request', nip: '57' },
  { kind: 9735, name: 'Zap receipt', nip: '57' },
  {
    kind: 9802,
    name: 'Highlight',
    nip: '84',
    content: 'text',
    tags: [eTag, aTag, url('r', 'Source URL'), pTag, text('context', 'Context')],
  },
  {
    kind: 10000,
    name: 'Mute list',
    nip: '51',
    content: 'empty',
    description:
      'Replaces your whole mute list. Private entries are encrypted in the content and are not editable here.',
    tags: [pTag, tTag, text('word', 'Muted word'), eTag],
  },
  { kind: 10001, name: 'Pinned notes', nip: '51', content: 'empty', tags: [eTag] },
  {
    kind: 10002,
    name: 'Relay list',
    nip: '65',
    content: 'empty',
    tags: [
      {
        name: 'r',
        label: 'Relay',
        values: [
          { label: 'Relay URL', type: 'relay' },
          { label: 'Mode', type: 'enum', options: ['', 'read', 'write'], optional: true },
        ],
        multiple: true,
      },
    ],
  },
  {
    kind: 10003,
    name: 'Bookmarks',
    nip: '51',
    content: 'empty',
    tags: [eTag, aTag, tTag, url('r', 'URL')],
  },
  { kind: 10050, name: 'DM relays', nip: '17', content: 'empty', tags: [relayTag('relay')] },
  {
    kind: 10063,
    name: 'Blossom servers',
    content: 'empty',
    tags: [
      {
        name: 'server',
        label: 'Server',
        values: [{ label: 'Server URL', type: 'url' }],
        multiple: true,
      },
    ],
  },
  { kind: 13194, name: 'Wallet info', nip: '47' },
  { kind: 22242, name: 'Relay auth', nip: '42' },
  { kind: 24133, name: 'Nostr Connect', nip: '46' },
  { kind: 27235, name: 'HTTP auth', nip: '98' },
  {
    kind: 30000,
    name: 'Follow set',
    nip: '51',
    content: 'empty',
    tags: [dTag, text('title', 'Title'), pTag],
  },
  {
    kind: 30002,
    name: 'Relay set',
    nip: '51',
    content: 'empty',
    tags: [dTag, text('title', 'Title'), relayTag('relay')],
  },
  {
    kind: 30003,
    name: 'Bookmark set',
    nip: '51',
    content: 'empty',
    tags: [dTag, text('title', 'Title'), eTag, aTag],
  },
  {
    kind: 30023,
    name: 'Long-form article',
    nip: '23',
    content: 'markdown',
    contentHint: 'Markdown body',
    tags: [
      dTag,
      text('title', 'Title'),
      text('summary', 'Summary'),
      url('image', 'Image'),
      time('published_at', 'Published at'),
      tTag,
    ],
  },
  {
    kind: 30030,
    name: 'Emoji set',
    nip: '51',
    content: 'empty',
    tags: [
      dTag,
      text('title', 'Title'),
      {
        name: 'emoji',
        label: 'Emoji',
        values: [
          { label: 'Shortcode', type: 'text' },
          { label: 'Image URL', type: 'url' },
        ],
        multiple: true,
      },
    ],
  },
  {
    kind: 30311,
    name: 'Live event',
    nip: '53',
    content: 'empty',
    tags: [
      dTag,
      text('title', 'Title'),
      text('summary', 'Summary'),
      url('image', 'Image'),
      url('streaming', 'Streaming URL'),
      url('recording', 'Recording URL'),
      time('starts', 'Starts'),
      time('ends', 'Ends'),
      {
        name: 'status',
        label: 'Status',
        values: [{ label: 'Status', type: 'enum', options: ['planned', 'live', 'ended'] }],
      },
      {
        name: 'p',
        label: 'Participant',
        values: [
          { label: 'Pubkey', type: 'pubkey' },
          relayHint,
          {
            label: 'Role',
            type: 'enum',
            options: ['Host', 'Speaker', 'Participant'],
            optional: true,
          },
        ],
        multiple: true,
      },
      tTag,
      {
        name: 'relays',
        label: 'Relays',
        values: [{ label: 'Relay URL', type: 'relay' }],
        multiple: false,
      },
    ],
  },
  {
    kind: 31922,
    name: 'Date calendar event',
    nip: '52',
    content: 'text',
    tags: [
      dTag,
      text('title', 'Title', true),
      text('start', 'Start date (YYYY-MM-DD)', true),
      text('end', 'End date (YYYY-MM-DD)'),
      text('location', 'Location'),
      pTag,
      tTag,
    ],
  },
  {
    kind: 31923,
    name: 'Time calendar event',
    nip: '52',
    content: 'text',
    tags: [
      dTag,
      text('title', 'Title', true),
      time('start', 'Start'),
      time('end', 'End'),
      text('start_tzid', 'Time zone'),
      text('location', 'Location'),
      pTag,
      tTag,
    ],
  },
  {
    kind: 34128,
    name: 'nsite file',
    content: 'empty',
    tags: [
      { ...dTag, label: 'Path (e.g. /index.html)' },
      { name: 'x', label: 'SHA-256', values: [{ label: 'SHA-256', type: 'text' }], required: true },
    ],
  },
  { kind: 35129, name: 'Napplet manifest', nip: '5D' },
];

const BY_KIND = new Map(KINDS.map((info) => [info.kind, info]));

export function getKindInfo(kind: number): KindInfo | undefined {
  return BY_KIND.get(kind);
}

export function isReplaceableKind(kind: number): boolean {
  return kind === 0 || kind === 3 || (kind >= 10000 && kind < 20000);
}

export function isEphemeralKind(kind: number): boolean {
  return kind >= 20000 && kind < 30000;
}

export function isAddressableKind(kind: number): boolean {
  return kind >= 30000 && kind < 40000;
}

/** A display name for any kind, falling back to its NIP-01 range. */
export function kindName(kind: number): string {
  const info = BY_KIND.get(kind);
  if (info) return info.name;
  if (isReplaceableKind(kind)) return 'Replaceable';
  if (isEphemeralKind(kind)) return 'Ephemeral';
  if (isAddressableKind(kind)) return 'Addressable';
  return 'Unknown';
}

/** Case-insensitive search over kind numbers, names and NIPs. */
export function searchKinds(query: string): KindInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return KINDS;
  return KINDS.filter(
    (info) =>
      String(info.kind).startsWith(q) ||
      info.name.toLowerCase().includes(q) ||
      (info.nip !== undefined &&
        `nip-${info.nip}`.toLowerCase().includes(q.replace(/^nip[\s-]*/, 'nip-'))),
  );
}

/** The tag spec for a tag name, preferring the kind's own definition. */
export function findTagSpec(kind: number, name: string): TagSpec | undefined {
  return (
    BY_KIND.get(kind)?.tags?.find((spec) => spec.name === name) ??
    COMMON_TAGS.find((spec) => spec.name === name)
  );
}

/** Tags any kind may carry, offered when a kind has no catalog entry. */
export const COMMON_TAGS: TagSpec[] = [
  pTag,
  eTag,
  aTag,
  qTag,
  tTag,
  dTag,
  kTag,
  altTag,
  contentWarning,
  text('title', 'Title'),
  text('summary', 'Summary'),
  url('image', 'Image'),
  url('r', 'URL reference'),
  time('expiration', 'Expires at (NIP-40)'),
  { name: 'client', label: 'Client', values: [{ label: 'Name', type: 'text' }] },
];
