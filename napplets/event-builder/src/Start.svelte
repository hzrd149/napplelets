<script lang="ts">
  import { getKindInfo, kindName, searchKinds, type Draft } from '@napplelets/event-kit';
  import type { SavedTemplate } from './templates';

  interface Props {
    templates: SavedTemplate[];
    saved: SavedTemplate[];
    resume: Draft | null;
    onKind(kind: number): void;
    onTemplate(template: SavedTemplate): void;
    onResume(): void;
    onPaste(): void;
    onDeleteSaved(index: number): void;
  }

  let { templates, saved, resume, onKind, onTemplate, onResume, onPaste, onDeleteSaved }: Props =
    $props();

  let query = $state('');
  const q = $derived(query.trim().toLowerCase());
  const kinds = $derived(searchKinds(query).filter((info) => info.tags || info.content));
  const customKind = $derived(
    /^\d{1,5}$/.test(q) && Number(q) <= 65535 && !getKindInfo(Number(q)) ? Number(q) : null,
  );
  const matches = (t: SavedTemplate) =>
    !q || t.name.toLowerCase().includes(q) || String(t.draft.kind).startsWith(q);
  const shownTemplates = $derived(templates.filter(matches));
  const shownSaved = $derived(saved.map((t, i) => ({ t, i })).filter(({ t }) => matches(t)));

  function onSearchKey(e: KeyboardEvent): void {
    if (e.key !== 'Enter') return;
    if (customKind !== null) onKind(customKind);
    else if (kinds.length === 1) onKind(kinds[0].kind);
  }
</script>

<div class="start">
  <div class="search-row">
    <input
      class="input input-sm grow"
      type="search"
      placeholder="Search kinds, NIPs or templates — or type a kind number"
      aria-label="Search kinds"
      bind:value={query}
      onkeydown={onSearchKey}
    />
    <button type="button" class="btn btn-sm" onclick={onPaste}>Paste JSON</button>
  </div>

  <div class="start-scroll">
    {#if resume && !q}
      <button type="button" class="choice resume" onclick={onResume}>
        <span class="choice-kind">{resume.kind}</span>
        <span class="choice-main">
          <strong>Resume draft</strong>
          <small>
            {kindName(resume.kind)}{resume.content ? ` · ${resume.content.slice(0, 60)}` : ''}
          </small>
        </span>
      </button>
    {/if}

    {#if customKind !== null}
      <button type="button" class="choice" onclick={() => onKind(customKind)}>
        <span class="choice-kind">{customKind}</span>
        <span class="choice-main">
          <strong>Use kind {customKind}</strong><small>
            {kindName(customKind)} range · start from scratch
          </small>
        </span>
      </button>
    {/if}

    {#if shownSaved.length}
      <h3 class="group">My templates</h3>
      <div class="choices">
        {#each shownSaved as { t, i } (i)}
          <div class="choice-wrap">
            <button type="button" class="choice" onclick={() => onTemplate(t)}>
              <span class="choice-kind">{t.draft.kind}</span>
              <span class="choice-main">
                <strong>{t.name}</strong><small>{kindName(t.draft.kind)}</small>
              </span>
            </button>
            <button
              type="button"
              class="btn btn-ghost btn-xs remove"
              aria-label="Delete template {t.name}"
              title="Delete template"
              onclick={() => onDeleteSaved(i)}
            >
              ✕
            </button>
          </div>
        {/each}
      </div>
    {/if}

    {#if shownTemplates.length}
      <h3 class="group">Templates</h3>
      <div class="choices">
        {#each shownTemplates as t (t.name)}
          <button type="button" class="choice" onclick={() => onTemplate(t)}>
            <span class="choice-kind">{t.draft.kind}</span>
            <span class="choice-main">
              <strong>{t.name}</strong><small>{t.description ?? kindName(t.draft.kind)}</small>
            </span>
          </button>
        {/each}
      </div>
    {/if}

    <h3 class="group">Kinds</h3>
    <div class="choices">
      {#each kinds as info (info.kind)}
        <button type="button" class="choice" onclick={() => onKind(info.kind)}>
          <span class="choice-kind">{info.kind}</span>
          <span class="choice-main">
            <strong>{info.name}</strong>
            <small>
              {info.nip ? `NIP-${info.nip}` : 'Community'}{info.tags?.length
                ? ` · ${info.tags.map((t) => t.name).join(' ')}`
                : ''}
            </small>
          </span>
        </button>
      {:else}
        {#if customKind === null}<p class="muted">
            No kind matches “{query}”. Type a number to use any kind.
          </p>{/if}
      {/each}
    </div>
  </div>
</div>
