<script lang="ts">
  import {
    COMMON_TAGS,
    formatEvent,
    getKindInfo,
    isAddressableKind,
    kindName,
    renderDraft,
    type Draft,
    type TagSpec,
    type Variable,
  } from '@napplelets/event-kit';
  import TagRow from './TagRow.svelte';
  import ValueInput from './ValueInput.svelte';
  import { currentFilter, draftFromEvent, fetchCurrent, hasCurrentVersion } from './current';
  import { has } from './runtime';
  import { isBlankDraft, parseDraftText } from './store';

  interface Props {
    draft: Draft;
    variables: Variable[];
    mode: 'form' | 'json';
    /** The signing pubkey, needed to look up the current published version. */
    signer: string | null;
  }

  let {
    draft = $bindable(),
    variables = $bindable(),
    mode = $bindable(),
    signer,
  }: Props = $props();

  const LIST_ID = 'tag-names';
  const info = $derived(getKindInfo(draft.kind));
  const contentMode = $derived(info?.content ?? 'text');

  // Stable keys for tag rows, kept parallel to draft.tags.
  let nextId = 0;
  let ids = $state<number[]>([]);
  $effect.pre(() => {
    if (ids.length !== draft.tags.length) ids = draft.tags.map(() => nextId++);
  });

  const suggestions = $derived.by(() => {
    const own = info?.tags ?? [];
    const names = new Set(own.map((t) => t.name));
    return [...own, ...COMMON_TAGS.filter((t) => !names.has(t.name))];
  });
  const used = $derived(new Set(draft.tags.map((t) => t[0])));
  const quickAdd = $derived(
    (info?.tags ?? COMMON_TAGS.slice(0, 6)).filter((spec) => spec.multiple || !used.has(spec.name)),
  );

  function addTag(spec?: TagSpec): void {
    draft.tags.push([spec?.name ?? '', '']);
    ids.push(nextId++);
  }

  function removeTag(index: number): void {
    draft.tags.splice(index, 1);
    ids.splice(index, 1);
  }

  function moveTag(index: number, delta: number): void {
    const to = index + delta;
    if (to < 0 || to >= draft.tags.length) return;
    const [tag] = draft.tags.splice(index, 1);
    draft.tags.splice(to, 0, tag);
    const [id] = ids.splice(index, 1);
    ids.splice(to, 0, id);
  }

  // Kind 0: structured fields over the JSON content, keeping unknown keys.
  const profile = $derived.by((): Record<string, unknown> | null => {
    if (!info?.contentFields) return null;
    if (!draft.content.trim()) return {};
    try {
      const value = JSON.parse(draft.content);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  });

  function setProfileField(key: string, value: string): void {
    const next = { ...(profile ?? {}) };
    if (value) next[key] = value;
    else delete next[key];
    draft.content = Object.keys(next).length ? JSON.stringify(next) : '';
  }

  let showContent = $state(false);

  // JSON mode edits a text copy; valid text is applied to the draft as you type.
  let jsonText = $state('');
  let jsonError = $state('');
  function enterJson(): void {
    jsonText = formatEvent($state.snapshot(draft));
    jsonError = '';
    mode = 'json';
  }
  function onJsonInput(): void {
    const result = parseDraftText(jsonText);
    if ('error' in result) {
      jsonError = result.error;
      return;
    }
    jsonError = '';
    draft = result.draft;
  }
  $effect(() => {
    if (mode === 'json' && !jsonText) enterJson();
  });

  // Replaceable and addressable kinds have one live version per author (and
  // d tag). Offer to start from it, since publishing replaces it entirely.
  type CurrentState = 'idle' | 'loading' | 'confirm' | 'loaded' | 'none' | 'error';
  let currentState = $state<CurrentState>('idle');
  let currentNote = $state('');
  const canLoadCurrent = $derived(
    Boolean(signer) && has('outbox') && hasCurrentVersion(draft.kind),
  );
  const identifier = $derived.by((): string | undefined => {
    if (!isAddressableKind(draft.kind)) return undefined;
    const dTag = draft.tags.find((t) => t[0] === 'd');
    if (!dTag) return undefined;
    const rendered = renderDraft(
      { ...$state.snapshot(draft), tags: [$state.snapshot(dTag)] },
      $state.snapshot(variables),
    );
    const value = 'template' in rendered ? rendered.template.tags[0]?.[1] : undefined;
    return value?.trim() ? value : undefined;
  });
  const filter = $derived(signer ? currentFilter(draft.kind, signer, identifier) : null);
  const filterKey = $derived(JSON.stringify(filter));

  // A different kind or d tag points at a different event: start over.
  $effect(() => {
    void filterKey;
    currentState = 'idle';
    currentNote = '';
  });

  async function loadCurrent(force = false): Promise<void> {
    if (!filter || !signer) return;
    // The d tag only picks which event to load, so it does not count as edits.
    const snapshot = $state.snapshot(draft);
    const edits = { ...snapshot, tags: snapshot.tags.filter((t) => t[0] !== 'd') };
    if (!force && !isBlankDraft(edits)) {
      currentState = 'confirm';
      return;
    }
    const key = filterKey;
    currentState = 'loading';
    try {
      const event = await fetchCurrent(filter, signer);
      if (key !== filterKey) return;
      if (!event) {
        currentState = 'none';
        return;
      }
      draft = draftFromEvent(event);
      if (mode === 'json') enterJson();
      currentNote = new Date(event.created_at * 1000).toLocaleString();
      // Loading replaced the draft, which re-ran the reset effect above.
      queueMicrotask(() => (currentState = 'loaded'));
    } catch (error) {
      currentState = 'error';
      currentNote = (error as Error).message;
    }
  }

  function setKind(e: Event): void {
    const value = Number((e.currentTarget as HTMLInputElement).value);
    if (!Number.isInteger(value) || value < 0 || value > 65535) return;
    draft.kind = value;
    if (mode === 'json') enterJson();
  }
</script>

<datalist id={LIST_ID}>
  {#each suggestions as spec (spec.name)}<option value={spec.name}>{spec.label}</option>{/each}
</datalist>

<div class="editor">
  <div class="editor-head">
    <label class="kind-field">
      <span class="muted">Kind</span>
      <input
        class="input input-sm kind-input"
        type="number"
        min="0"
        max="65535"
        value={draft.kind}
        onchange={setKind}
        aria-label="Kind number"
      />
      <span class="kind-name" title={info?.nip ? `NIP-${info.nip}` : undefined}>
        {kindName(draft.kind)}
      </span>
    </label>
    <div class="join">
      <button
        type="button"
        class="btn btn-xs join-item"
        class:btn-active={mode === 'form'}
        aria-pressed={mode === 'form'}
        onclick={() => (mode = 'form')}
      >
        Form
      </button>
      <button
        type="button"
        class="btn btn-xs join-item"
        class:btn-active={mode === 'json'}
        aria-pressed={mode === 'json'}
        onclick={enterJson}
      >
        JSON
      </button>
    </div>
  </div>

  {#if info?.description}<p class="notice-line">{info.description}</p>{/if}

  {#if canLoadCurrent}
    <div class="current-bar" aria-live="polite">
      {#if !filter}
        <span>Fill in the <code>d</code> tag to load your published version.</span>
      {:else if currentState === 'loading'}
        <span>Loading your published version…</span>
      {:else if currentState === 'confirm'}
        <span>Loading replaces what you have entered here.</span>
        <span class="bar-actions">
          <button type="button" class="btn btn-xs btn-warning" onclick={() => loadCurrent(true)}>
            Replace
          </button>
          <button
            type="button"
            class="btn btn-xs btn-ghost"
            onclick={() => (currentState = 'idle')}
          >
            Cancel
          </button>
        </span>
      {:else if currentState === 'loaded'}
        <span>Editing your version from {currentNote}. Publishing replaces it.</span>
      {:else if currentState === 'none'}
        <span>
          You have no published version{identifier !== undefined ? ` with d = "${identifier}"` : ''} yet.
        </span>
      {:else}
        <span>
          {#if currentState === 'error'}Could not load: {currentNote}{:else}Publishing replaces your
            current version{identifier !== undefined ? ` with d = "${identifier}"` : ''}.{/if}
        </span>
        <button type="button" class="btn btn-xs" onclick={() => loadCurrent()}>
          {currentState === 'error' ? 'Retry' : 'Load current version'}
        </button>
      {/if}
    </div>
  {/if}

  {#if variables.length}
    <section class="block fill-in" aria-label="Variables">
      <h3>Fill in</h3>
      <div class="vars">
        {#each variables as variable (variable.name)}
          <div class="var-row">
            <code class="var-name">{variable.name}</code>
            <select
              class="select select-xs var-type"
              aria-label="Type of {variable.name}"
              bind:value={variable.type}
            >
              <option value="string">text</option>
              <option value="enum">choice</option>
              <option value="timestamp">date</option>
              <option value="pubkey">pubkey</option>
            </select>
            <ValueInput
              spec={{
                label: variable.placeholder ?? variable.name,
                type:
                  variable.type === 'string'
                    ? 'text'
                    : variable.type === 'enum'
                      ? 'enum'
                      : variable.type,
                options: variable.options,
              }}
              bind:value={variable.value}
            />
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if mode === 'json'}
    <textarea
      class="textarea json-input"
      spellcheck="false"
      autocapitalize="off"
      aria-label="Event JSON"
      aria-invalid={Boolean(jsonError)}
      bind:value={jsonText}
      oninput={onJsonInput}></textarea>
    {#if jsonError}
      <p class="field-error" role="alert">{jsonError}</p>
    {:else}
      <p class="muted small">
        created_at may be <code>"now"</code> or <code>"n-1h"</code>; <code>{'{{name}}'}</code> adds a
        variable. Valid JSON updates the form.
      </p>
    {/if}
  {:else}
    <section class="block" aria-label="Content">
      {#if profile && info?.contentFields}
        <div class="fields">
          {#each info.contentFields as field (field.key)}
            <label class="field">
              <span>{field.label}</span>
              {#if field.type === 'textarea'}
                <textarea
                  class="textarea textarea-sm"
                  rows="3"
                  value={String(profile[field.key] ?? '')}
                  oninput={(e) => setProfileField(field.key, e.currentTarget.value)}></textarea>
              {:else}
                <input
                  class="input input-sm"
                  type="text"
                  inputmode={field.type === 'url' ? 'url' : 'text'}
                  value={String(profile[field.key] ?? '')}
                  oninput={(e) => setProfileField(field.key, e.currentTarget.value)}
                />
              {/if}
            </label>
          {/each}
        </div>
      {:else if contentMode === 'empty' && !draft.content && !showContent}
        <button type="button" class="btn btn-ghost btn-xs" onclick={() => (showContent = true)}>
          ＋ Add content
        </button>
      {:else}
        {#if info?.contentFields}<p class="field-error">
            Content is not a JSON object; edit it as text.
          </p>{/if}
        <textarea
          class="textarea content-input"
          class:tall={contentMode === 'markdown'}
          aria-label="Content"
          placeholder={info?.contentHint ?? 'Content'}
          bind:value={draft.content}></textarea>
      {/if}
    </section>

    <section class="block" aria-label="Tags">
      <div class="block-head">
        <h3>Tags</h3>
        <button type="button" class="btn btn-ghost btn-xs" onclick={() => addTag()}>
          ＋ Custom tag
        </button>
      </div>
      {#each draft.tags as _, i (ids[i])}
        <TagRow
          bind:tag={draft.tags[i]}
          kind={draft.kind}
          listId={LIST_ID}
          first={i === 0}
          last={i === draft.tags.length - 1}
          onRemove={() => removeTag(i)}
          onMove={(d) => moveTag(i, d)}
        />
      {:else}
        <p class="muted small">No tags yet.</p>
      {/each}
      {#if quickAdd.length}
        <div class="chips" aria-label="Suggested tags">
          {#each quickAdd as spec (spec.name)}
            <button
              type="button"
              class="chip"
              class:required={spec.required && !used.has(spec.name)}
              title={spec.label}
              onclick={() => addTag(spec)}
            >
              ＋ {spec.name} <span class="chip-label">{spec.label}</span>
            </button>
          {/each}
        </div>
      {/if}
      {#if isAddressableKind(draft.kind) && !used.has('d')}
        <p class="field-error">Addressable kinds need a <code>d</code> tag.</p>
      {/if}
    </section>

    <section class="block created" aria-label="Created at">
      <span class="muted">Created at</span>
      <ValueInput
        spec={{ label: 'now, n-1h, or a date', type: 'timestamp' }}
        bind:value={() => String(draft.created_at), (v) => (draft.created_at = v)}
      />
    </section>
  {/if}
</div>
