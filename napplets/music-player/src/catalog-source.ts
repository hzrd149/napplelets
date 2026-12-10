import { config, storageGetItem, storageRemoveItem, storageSetItem } from '@napplet/sdk';
import type { NappletConfigSchema } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability';

/**
 * Where catalog reads (releases, tracks, artist albums) go:
 * - `shell`: omit `relays` so NAP-OUTBOX routes the query with the shell's own plan.
 * - `relays`: ask OUTBOX for the listed relays (the shell may still filter them).
 */
export type CatalogSourceMode = 'shell' | 'relays';
export interface CatalogSettings {
  source: CatalogSourceMode;
  relays: string[];
}
/** Which layer the active settings came from. */
export type SettingsOrigin = 'napplet' | 'shell' | 'default';

export const DEFAULT_RELAYS = ['wss://relay.wavlake.com'];
export const DEFAULT_SETTINGS: CatalogSettings = { source: 'relays', relays: DEFAULT_RELAYS };
const STORAGE_KEY = 'catalog-source';

export const configSchema = {
  type: 'object',
  properties: {
    catalogSource: {
      type: 'string',
      title: 'Catalog source',
      description:
        'Read albums, artists and songs through the shell relay routing (NAP-OUTBOX), or from the relays listed below.',
      enum: ['relays', 'shell'],
      default: 'relays',
      'x-napplet-section': 'catalog',
      'x-napplet-order': 1,
    },
    catalogRelays: {
      type: 'array',
      title: 'Catalog relays',
      description: 'wss:// relays to read the music catalog from when the source is "relays".',
      items: { type: 'string' },
      default: DEFAULT_RELAYS,
      'x-napplet-section': 'catalog',
      'x-napplet-order': 2,
    },
  },
} satisfies NappletConfigSchema;

/** Canonical `wss://` relay URL, or null when the input is not one. */
export function normalizeRelay(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'wss://' + raw);
    if (url.protocol !== 'wss:' || url.username || url.password) return null;
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    url.hash = '';
    const href = url.href;
    return url.pathname === '/' && !url.search ? href.slice(0, -1) : href;
  } catch {
    return null;
  }
}

export function normalizeRelays(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out = new Set<string>();
  for (const item of value) {
    const relay = typeof item === 'string' ? normalizeRelay(item) : null;
    if (relay) out.add(relay);
  }
  return [...out];
}

/** Validate settings from storage or config; null when nothing usable is there. */
export function parseSettings(source: unknown, relays: unknown): CatalogSettings | null {
  if (source !== 'shell' && source !== 'relays') return null;
  const list = normalizeRelays(relays);
  return { source, relays: list.length ? list : [...DEFAULT_RELAYS] };
}

/** OUTBOX query options for the given settings. */
export function queryOptions(settings: CatalogSettings, timeoutMs = 8000) {
  return settings.source === 'shell'
    ? { timeoutMs }
    : { relays: [...settings.relays], timeoutMs };
}

export const describe = (s: CatalogSettings) =>
  s.source === 'shell'
    ? 'Shell relays (OUTBOX)'
    : s.relays.length === 1
      ? s.relays[0]!.replace(/^wss:\/\//, '')
      : `${s.relays.length} relays`;

/**
 * Layered catalog settings: an in-napplet choice saved in NAP-STORAGE wins,
 * then the shell-owned NAP-CONFIG value, then the built-in Wavlake default.
 * NAP-CONFIG is read-only to napplets, so the in-napplet editor cannot write it.
 */
export function createCatalogSource(onChange: (settings: CatalogSettings) => void) {
  const hasConfig = runtimeHasDomain('config');
  const hasStorage = runtimeHasDomain('storage');
  let local: CatalogSettings | null = null;
  let shell: CatalogSettings | null = null;
  let subscription: { close(): void } | undefined;
  let last = '';

  const current = (): { settings: CatalogSettings; origin: SettingsOrigin } =>
    local
      ? { settings: local, origin: 'napplet' }
      : shell
        ? { settings: shell, origin: 'shell' }
        : { settings: DEFAULT_SETTINGS, origin: 'default' };

  function emit() {
    const { settings } = current();
    const key = JSON.stringify(settings);
    if (key === last) return;
    last = key;
    onChange(settings);
  }

  /** Shell values; a shell that has no stored value yet leaves the default in charge. */
  const fromConfig = (values: Record<string, unknown>) =>
    values.catalogSource === undefined ? null : parseSettings(values.catalogSource, values.catalogRelays);

  return {
    hasConfig,
    hasStorage,
    current,
    /** Load stored and shell settings; resolves once the first value is known. */
    async load() {
      if (hasStorage) {
        try {
          const raw = JSON.parse((await storageGetItem(STORAGE_KEY)) ?? 'null') as {
            source?: unknown;
            relays?: unknown;
          } | null;
          local = raw ? parseSettings(raw.source, raw.relays) : null;
        } catch {
          local = null;
        }
      }
      if (hasConfig) {
        try {
          await config.registerSchema(configSchema);
          shell = fromConfig(await config.get());
          subscription = config.subscribe((values) => {
            shell = fromConfig(values);
            emit();
          });
        } catch {
          shell = null;
        }
      }
      last = JSON.stringify(current().settings);
      return current().settings;
    },
    /** Save an in-napplet override. */
    async save(settings: CatalogSettings) {
      local = parseSettings(settings.source, settings.relays);
      if (hasStorage && local) await storageSetItem(STORAGE_KEY, JSON.stringify(local));
      emit();
    },
    /** Drop the in-napplet override and follow the shell setting again. */
    async reset() {
      local = null;
      if (hasStorage) await storageRemoveItem(STORAGE_KEY);
      emit();
    },
    openShellSettings() {
      if (hasConfig) config.openSettings({ section: 'catalog' });
    },
    close() {
      subscription?.close();
    },
  };
}
export type CatalogSource = ReturnType<typeof createCatalogSource>;
