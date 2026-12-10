// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';

const { store, configValues, subscribers, openSettings } = vi.hoisted(() => ({
  store: new Map<string, string>(),
  configValues: { current: {} as Record<string, unknown> },
  subscribers: [] as ((values: Record<string, unknown>) => void)[],
  openSettings: vi.fn(),
}));
vi.mock('@napplet/sdk', () => ({
  storageGetItem: async (key: string) => store.get(key) ?? null,
  storageSetItem: async (key: string, value: string) => void store.set(key, value),
  storageRemoveItem: async (key: string) => void store.delete(key),
  config: {
    registerSchema: async () => undefined,
    get: async () => configValues.current,
    subscribe: (cb: (values: Record<string, unknown>) => void) => {
      subscribers.push(cb);
      return { close: vi.fn() };
    },
    openSettings,
  },
}));
import {
  createCatalogSource,
  normalizeRelay,
  parseSettings,
  queryOptions,
} from '../catalog-source';
import { createSettingsView } from '../settings';

beforeEach(() => {
  store.clear();
  subscribers.length = 0;
  configValues.current = {};
  document.body.innerHTML = '';
  vi.stubGlobal('napplet', { config: {}, storage: {} });
});

it('accepts only wss relays and canonicalizes them', () => {
  expect(normalizeRelay(' relay.example.com ')).toBe('wss://relay.example.com');
  expect(normalizeRelay('wss://Relay.Example.com/')).toBe('wss://relay.example.com');
  expect(normalizeRelay('wss://relay.example.com/inbox')).toBe('wss://relay.example.com/inbox');
  expect(normalizeRelay('ws://relay.example.com')).toBeNull();
  expect(normalizeRelay('https://relay.example.com')).toBeNull();
  expect(normalizeRelay('wss://user:pw@relay.example.com')).toBeNull();
});

it('falls back to Wavlake when a relay list is empty, and omits relays for shell mode', () => {
  expect(parseSettings('relays', ['nope'])?.relays).toEqual(['wss://relay.wavlake.com']);
  expect(parseSettings('other', [])).toBeNull();
  expect(queryOptions({ source: 'shell', relays: ['wss://a.example'] })).toEqual({ timeoutMs: 8000 });
  expect(queryOptions({ source: 'relays', relays: ['wss://a.example'] }).relays).toEqual([
    'wss://a.example',
  ]);
});

it('prefers the in-napplet choice over shell config over the default', async () => {
  const changes = vi.fn();
  const source = createCatalogSource(changes);
  expect((await source.load()).relays).toEqual(['wss://relay.wavlake.com']);
  expect(source.current().origin).toBe('default');

  subscribers[0]!({ catalogSource: 'shell' });
  expect(source.current()).toMatchObject({ origin: 'shell', settings: { source: 'shell' } });
  expect(changes).toHaveBeenCalledTimes(1);

  await source.save({ source: 'relays', relays: ['wss://mine.example'] });
  expect(source.current()).toMatchObject({ origin: 'napplet', settings: { relays: ['wss://mine.example'] } });
  subscribers[0]!({ catalogSource: 'relays', catalogRelays: ['wss://other.example'] });
  expect(source.current().settings.relays).toEqual(['wss://mine.example']);

  await source.reset();
  expect(source.current().settings.relays).toEqual(['wss://other.example']);
  expect(store.size).toBe(0);
});

it('restores a saved choice on the next load', async () => {
  store.set('catalog-source', JSON.stringify({ source: 'shell', relays: [] }));
  configValues.current = { catalogSource: 'relays' };
  const source = createCatalogSource(vi.fn());
  expect((await source.load()).source).toBe('shell');
});

it('edits relays in the settings view and saves them', async () => {
  const changes = vi.fn();
  const source = createCatalogSource(changes);
  await source.load();
  const view = createSettingsView(source);
  view.open();
  const root = document.getElementById('settings')!;
  const input = root.querySelector<HTMLInputElement>('.relay-add input')!;
  input.value = 'not a relay!';
  root.querySelector<HTMLButtonElement>('.relay-add button')!.click();
  expect(root.querySelector('.settings-error')!.textContent).toContain('wss://');
  input.value = 'nos.example';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect([...root.querySelectorAll('.relay-url')].map((e) => e.textContent)).toEqual([
    'wss://relay.wavlake.com',
    'wss://nos.example',
  ]);
  root.querySelector<HTMLButtonElement>('.cta')!.click();
  await vi.waitFor(() => expect(view.isOpen).toBe(false));
  expect(changes).toHaveBeenLastCalledWith({
    source: 'relays',
    relays: ['wss://relay.wavlake.com', 'wss://nos.example'],
  });
});
