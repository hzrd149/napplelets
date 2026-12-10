// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { store, subscribers } = vi.hoisted(() => ({
  store: new Map<string, string>(),
  subscribers: [] as ((values: Record<string, unknown>) => void)[],
}));
vi.mock('@napplet/sdk', () => ({
  storageGetItem: async (key: string) => store.get(key) ?? null,
  storageSetItem: async (key: string, value: string) => void store.set(key, value),
  storageRemoveItem: async (key: string) => void store.delete(key),
  config: {
    registerSchema: async () => undefined,
    get: async () => ({}),
    subscribe: (cb: (values: Record<string, unknown>) => void) => {
      subscribers.push(cb);
      return { close: vi.fn() };
    },
    openSettings: vi.fn(),
  },
}));
import { createCatalogSource } from '../catalog-source';
import { SettingsDialog } from '../components/SettingsDialog';

beforeEach(() => {
  store.clear();
  vi.stubGlobal('napplet', { config: {}, storage: {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('edits relays in the settings dialog and saves them', async () => {
  const changes = vi.fn();
  const source = createCatalogSource(changes);
  await source.load();
  const onClose = vi.fn();
  render(<SettingsDialog source={source} onClose={onClose} />);
  const root = document.getElementById('settings')!;
  const input = root.querySelector<HTMLInputElement>('.relay-add input')!;
  fireEvent.input(input, { target: { value: 'not a relay!' } });
  fireEvent.click(root.querySelector<HTMLButtonElement>('.relay-add button')!);
  expect(root.querySelector('.settings-error')!.textContent).toContain('wss://');
  fireEvent.input(input, { target: { value: 'nos.example' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect([...root.querySelectorAll('.relay-url')].map((e) => e.textContent)).toEqual([
    'wss://relay.wavlake.com',
    'wss://nos.example',
  ]);
  fireEvent.click(root.querySelector<HTMLButtonElement>('.cta')!);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(changes).toHaveBeenLastCalledWith({
    source: 'relays',
    relays: ['wss://relay.wavlake.com', 'wss://nos.example'],
  });
});

it('closes on Escape without letting the key reach the player shortcuts', async () => {
  const source = createCatalogSource(vi.fn());
  await source.load();
  const onClose = vi.fn();
  const shortcut = vi.fn();
  document.addEventListener('keydown', shortcut);
  render(<SettingsDialog source={source} onClose={onClose} />);
  fireEvent.keyDown(document.querySelector('#settings input')!, { key: 'Escape' });
  expect(onClose).toHaveBeenCalled();
  expect(shortcut).not.toHaveBeenCalled();
  document.removeEventListener('keydown', shortcut);
});
