// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { albumDetails } from '../artist';
const { bytes, getProfile } = vi.hoisted(() => ({ bytes: vi.fn(), getProfile: vi.fn() }));
vi.mock('@napplet/sdk', () => ({ resource: { bytes }, common: { getProfile } }));
it('loads the publisher portrait through resource and releases it on exit', async () => {
  vi.stubGlobal('napplet', { common: {}, resource: {} });
  const revoke = vi.fn();
  class ObjectUrls extends URL {
    static override createObjectURL() {
      return 'blob:local';
    }
    static override revokeObjectURL = revoke;
  }
  vi.stubGlobal('URL', ObjectUrls);
  bytes.mockResolvedValue(new Blob());
  const key = 'a'.repeat(64);
  getProfile.mockResolvedValue({
    ok: true,
    pubkey: key,
    profile: { name: 'Publisher', picture: 'https://example.org/portrait' },
  });
  const details = document.createElement('details');
  const close = albumDetails(
    {
      kind: 34139,
      pubkey: key,
      id: 'event',
      created_at: 1,
      tags: [['image', 'https://example.org/cover']],
    },
    details,
  );
  await vi.waitFor(() => expect(details.querySelector('img')).toBeTruthy());
  expect(details.querySelector('img')?.getAttribute('src')).toBe('blob:local');
  expect(bytes.mock.calls.map((c) => c[0])).toEqual([
    'https://example.org/portrait',
  ]);
  close();
  expect(revoke).toHaveBeenCalledTimes(1);
  expect(details.querySelectorAll('img')).toHaveLength(0);
  vi.unstubAllGlobals();
});
