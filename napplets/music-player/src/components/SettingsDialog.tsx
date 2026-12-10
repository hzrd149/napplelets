import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  DEFAULT_RELAYS,
  normalizeRelay,
  type CatalogSettings,
  type CatalogSource,
} from '../catalog-source';

const ORIGIN_LABEL = {
  napplet: 'Set in this player',
  shell: 'Following shell settings',
  default: 'Built-in default',
} as const;

interface Props {
  source: CatalogSource;
  onClose: () => void;
}

/**
 * Compact catalog-source editor shown as an overlay inside the napplet. It
 * edits a draft and applies only on Save; playback still goes through NAP-MEDIA.
 * Mounted only while open, so every open starts from the current settings.
 */
export function SettingsDialog({ source, onClose }: Props) {
  const [draft, setDraft] = useState<CatalogSettings>(() => {
    const { settings } = source.current();
    return { source: settings.source, relays: [...settings.relays] };
  });
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shellRadio = useRef<HTMLInputElement>(null);
  const relaysRadio = useRef<HTMLInputElement>(null);

  // Focus the active choice on open; hand focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    (draft.source === 'shell' ? shellRadio : relaysRadio).current?.focus();
    return () => opener?.focus?.();
  }, []);

  const { origin } = source.current();
  function addRelay(): CatalogSettings | null {
    const relay = normalizeRelay(input);
    if (!relay) {
      setError('Enter a wss:// relay URL.');
      return null;
    }
    setError('');
    setInput('');
    const next = draft.relays.includes(relay)
      ? draft
      : { ...draft, relays: [...draft.relays, relay] };
    setDraft(next);
    return next;
  }
  async function save() {
    let next: CatalogSettings | null = draft;
    if (input.trim()) next = addRelay();
    if (!next) return;
    setBusy(true);
    try {
      await source.save(next);
      onClose();
    } catch {
      setError('Could not save settings.');
      setBusy(false);
    }
  }
  async function follow() {
    try {
      await source.reset();
      onClose();
    } catch {
      setError('Could not reset settings.');
    }
  }
  const choice = (value: CatalogSettings['source'], label: string, hint: string) => (
    <label class="mode">
      <input
        ref={value === 'shell' ? shellRadio : relaysRadio}
        type="radio"
        name="catalog-source"
        value={value}
        checked={draft.source === value}
        onChange={() => setDraft({ ...draft, source: value })}
      />
      <span class="mode-text">
        <span class="mode-label">{label}</span>
        <span class="mode-hint">{hint}</span>
      </span>
    </label>
  );

  return createPortal(
    <div
      id="settings"
      class="settings"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') onClose();
      }}
    >
      <div class="sheet">
        <div class="sheet-head">
          <strong id="settings-title">Catalog source</strong>
          <button class="icon" title="Close" aria-label="Close settings" onClick={onClose}>
            ✕
          </button>
        </div>
        <div class="modes" role="radiogroup" aria-label="Catalog source">
          {choice('shell', 'Shell relays', 'Let the shell route catalog reads over NAP-OUTBOX.')}
          {choice('relays', 'Specific relays', 'Read albums, artists and songs from these relays.')}
        </div>
        <div class="relays" hidden={draft.source !== 'relays'}>
          <ul class="relay-list">
            {draft.relays.map((relay, i) => (
              <li class="relay" key={relay}>
                <span class="relay-url" data-napplet-select="text">
                  {relay}
                </span>
                <button
                  class="icon"
                  title="Remove relay"
                  aria-label={'Remove ' + relay}
                  onClick={() =>
                    setDraft({ ...draft, relays: draft.relays.filter((_, j) => j !== i) })
                  }
                >
                  ✕
                </button>
              </li>
            ))}
            {!draft.relays.length && <li class="relay empty">No relays. Add one below.</li>}
          </ul>
          <div class="relay-add">
            <input
              type="text"
              placeholder="wss://relay.example.com"
              aria-label="Relay URL"
              spellcheck={false}
              autocapitalize="off"
              value={input}
              onInput={(e) => {
                setInput(e.currentTarget.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addRelay();
              }}
            />
            <button class="ghost" onClick={addRelay}>
              Add
            </button>
          </div>
          <p class="settings-error" role="alert">
            {error}
          </p>
          <button class="link" onClick={() => setDraft({ ...draft, relays: [...DEFAULT_RELAYS] })}>
            Restore Wavlake default
          </button>
        </div>
        <p class="settings-origin">
          {ORIGIN_LABEL[origin] + (source.hasStorage ? '' : ' · cannot save without storage')}
        </p>
        <div class="sheet-foot">
          <button
            class="ghost"
            title="Forget the choice saved in this player and follow the shell setting"
            hidden={!source.hasConfig}
            disabled={origin !== 'napplet'}
            onClick={() => void follow()}
          >
            Use shell settings
          </button>
          <button
            class="ghost"
            hidden={!source.hasConfig}
            onClick={() => {
              source.openShellSettings();
              onClose();
            }}
          >
            Shell settings…
          </button>
          <span class="grow" />
          <button class="ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            class="cta"
            disabled={
              busy || !source.hasStorage || (draft.source === 'relays' && !draft.relays.length)
            }
            onClick={() => void save()}
          >
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
