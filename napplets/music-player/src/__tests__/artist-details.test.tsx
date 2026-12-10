// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/preact';
import { afterEach, expect, it, vi } from 'vitest';

const { bytes, getProfile } = vi.hoisted(() => ({ bytes: vi.fn(), getProfile: vi.fn() }));
vi.mock('@napplet/sdk', () => ({
  resourceBytes: bytes,
  common: { getProfile },
  outbox: { query: vi.fn(async () => ({ events: [] })) },
  storageGetItem: vi.fn(async () => null),
  storageSetItem: vi.fn(async () => undefined),
  mediaCreateSession: vi.fn(),
  mediaDestroySession: vi.fn(),
  mediaSendCommand: vi.fn(),
  mediaOnState: vi.fn(),
  mediaOnEnded: vi.fn(),
  mediaOnCapabilities: vi.fn(),
  mediaOnCommand: vi.fn(),
}));
import { ArtistDetailsView } from '../components/library/ArtistDetailsView';
import { ServicesContext } from '../context';
import { createServices } from '../services';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('loads the publisher portrait through resource and releases it on unmount', async () => {
  vi.stubGlobal('napplet', { common: {}, resource: {} });
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local');
  bytes.mockResolvedValue(new Blob());
  const key = 'a'.repeat(64);
  getProfile.mockResolvedValue({
    ok: true,
    pubkey: key,
    profile: { name: 'Publisher', picture: 'https://example.org/portrait' },
  });
  const album = {
    kind: 34139,
    pubkey: key,
    id: 'event',
    created_at: 1,
    tags: [['image', 'https://example.org/cover']],
  };
  const view = render(
    <ServicesContext.Provider value={createServices()}>
      <ArtistDetailsView album={album} />
    </ServicesContext.Provider>,
  );
  const details = document.getElementById('artist-details') as HTMLDetailsElement;
  await waitFor(() => expect(details.querySelector('img')).toBeTruthy());
  expect(details.hidden).toBe(false);
  expect(details.querySelector('strong')!.textContent).toBe('Release publisher · Publisher');
  expect(details.querySelector('img')!.getAttribute('src')).toBe('blob:local');
  expect(bytes.mock.calls.map((c) => c[0])).toEqual(['https://example.org/portrait']);
  view.unmount();
  // Preact 11 runs passive effect cleanups of unmounted components after paint.
  await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
});
