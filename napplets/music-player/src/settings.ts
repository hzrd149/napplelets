import {
  DEFAULT_RELAYS,
  normalizeRelay,
  type CatalogSettings,
  type CatalogSource,
  type CatalogSourceMode,
} from './catalog-source';

const ORIGIN_LABEL = {
  napplet: 'Set in this player',
  shell: 'Following shell settings',
  default: 'Built-in default',
} as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * Compact catalog-source editor shown as an overlay inside the napplet.
 * Applies only to catalog reads; playback still goes through NAP-MEDIA.
 */
export function createSettingsView(source: CatalogSource) {
  const root = el('div', 'settings');
  root.id = 'settings';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'settings-title');

  const sheet = el('div', 'sheet');
  const head = el('div', 'sheet-head');
  const title = el('strong', '', 'Catalog source');
  title.id = 'settings-title';
  const close = el('button', 'icon', '✕');
  close.title = 'Close';
  close.setAttribute('aria-label', 'Close settings');
  head.append(title, close);

  const modes = el('div', 'modes');
  modes.setAttribute('role', 'radiogroup');
  modes.setAttribute('aria-label', 'Catalog source');
  const choice = (value: CatalogSourceMode, label: string, hint: string) => {
    const option = el('label', 'mode');
    const input = el('input');
    input.type = 'radio';
    input.name = 'catalog-source';
    input.value = value;
    const text = el('span', 'mode-text');
    text.append(el('span', 'mode-label', label), el('span', 'mode-hint', hint));
    option.append(input, text);
    modes.append(option);
    return input;
  };
  const shellInput = choice(
    'shell',
    'Shell relays',
    'Let the shell route catalog reads over NAP-OUTBOX.',
  );
  const relaysInput = choice('relays', 'Specific relays', 'Read albums, artists and songs from these relays.');

  const relayBox = el('div', 'relays');
  const list = el('ul', 'relay-list');
  const addRow = el('div', 'relay-add');
  const input = el('input');
  input.type = 'text';
  input.placeholder = 'wss://relay.example.com';
  input.setAttribute('aria-label', 'Relay URL');
  input.spellcheck = false;
  input.autocapitalize = 'off';
  const add = el('button', 'ghost', 'Add');
  addRow.append(input, add);
  const error = el('p', 'settings-error');
  error.setAttribute('role', 'alert');
  const restore = el('button', 'link', 'Restore Wavlake default');
  relayBox.append(list, addRow, error, restore);

  const origin = el('p', 'settings-origin');
  const foot = el('div', 'sheet-foot');
  const follow = el('button', 'ghost', 'Use shell settings');
  follow.title = 'Forget the choice saved in this player and follow the shell setting';
  const shellSettings = el('button', 'ghost', 'Shell settings…');
  const cancel = el('button', 'ghost', 'Cancel');
  const save = el('button', 'cta', 'Save');
  const spacer = el('span', 'grow');
  foot.append(follow, shellSettings, spacer, cancel, save);

  sheet.append(head, modes, relayBox, origin, foot);
  root.append(sheet);

  let draft: CatalogSettings = { source: 'relays', relays: [] };
  let opener: HTMLElement | null = null;

  function paint() {
    shellInput.checked = draft.source === 'shell';
    relaysInput.checked = draft.source === 'relays';
    relayBox.hidden = draft.source !== 'relays';
    list.replaceChildren(
      ...draft.relays.map((relay, i) => {
        const item = el('li', 'relay');
        const url = el('span', 'relay-url', relay);
        url.dataset.nappletSelect = 'text';
        const remove = el('button', 'icon', '✕');
        remove.title = 'Remove relay';
        remove.setAttribute('aria-label', 'Remove ' + relay);
        remove.onclick = () => {
          draft.relays = draft.relays.filter((_, j) => j !== i);
          paint();
        };
        item.append(url, remove);
        return item;
      }),
    );
    if (!draft.relays.length) list.append(el('li', 'relay empty', 'No relays. Add one below.'));
    const { origin: from } = source.current();
    origin.textContent = ORIGIN_LABEL[from] + (source.hasStorage ? '' : ' · cannot save without storage');
    follow.hidden = !source.hasConfig;
    follow.disabled = from !== 'napplet';
    shellSettings.hidden = !source.hasConfig;
    save.disabled = !source.hasStorage || (draft.source === 'relays' && !draft.relays.length);
  }

  function addRelay() {
    const relay = normalizeRelay(input.value);
    if (!relay) {
      error.textContent = 'Enter a wss:// relay URL.';
      return;
    }
    error.textContent = '';
    if (!draft.relays.includes(relay)) draft.relays = [...draft.relays, relay];
    input.value = '';
    paint();
  }

  function open() {
    const { settings } = source.current();
    draft = { source: settings.source, relays: [...settings.relays] };
    error.textContent = '';
    input.value = '';
    opener = document.activeElement as HTMLElement | null;
    root.hidden = false;
    paint();
    (draft.source === 'shell' ? shellInput : relaysInput).focus();
  }
  function hide() {
    root.hidden = true;
    opener?.focus?.();
  }

  shellInput.onchange = relaysInput.onchange = () => {
    draft.source = shellInput.checked ? 'shell' : 'relays';
    paint();
  };
  add.onclick = addRelay;
  input.onkeydown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addRelay();
    }
  };
  input.oninput = () => (error.textContent = '');
  restore.onclick = () => {
    draft.relays = [...DEFAULT_RELAYS];
    paint();
  };
  close.onclick = cancel.onclick = hide;
  root.onclick = (event) => {
    if (event.target === root) hide();
  };
  root.onkeydown = (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') hide();
  };
  save.onclick = async () => {
    if (input.value.trim()) addRelay();
    if (error.textContent) return;
    save.disabled = true;
    try {
      await source.save(draft);
      hide();
    } catch {
      error.textContent = 'Could not save settings.';
      paint();
    }
  };
  follow.onclick = async () => {
    try {
      await source.reset();
      hide();
    } catch {
      error.textContent = 'Could not reset settings.';
    }
  };
  shellSettings.onclick = () => {
    source.openShellSettings();
    hide();
  };

  document.body.append(root);
  return { open, close: hide, get isOpen() {
    return !root.hidden;
  } };
}
