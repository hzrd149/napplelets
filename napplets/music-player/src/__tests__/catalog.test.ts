import { expect, it } from 'vitest';
import { newest, references, trackFilter, playable } from '../catalog';
const author = 'a'.repeat(64);
const ref = '36787:' + author + ':first:mix';
const event = {
  pubkey: author,
  kind: 34139,
  id: 'b',
  created_at: 1,
  tags: [
    ['d', 'release'],
    ['a', ref],
    ['a', 'bad'],
    ['a', ref],
  ],
};
it('retains album order and duplicates and resolves the entire identifier', () => {
  expect(references(event)).toEqual([ref, ref]);
  expect(trackFilter(ref)['#d']).toEqual(['first:mix']);
});
it('selects the current address version deterministically', () => {
  expect([...newest([event, { ...event, id: 'a' }]).values()][0]?.id).toBe('a');
});
it('uses only a public HTTPS playback URL', () => {
  expect(playable({ ...event, tags: [['audio', 'https://example.com/full']] })).toBeNull();
});
