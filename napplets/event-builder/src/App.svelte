<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { identity, intent, outbox, type NostrEvent, type Subscription } from '@napplet/sdk';
  import {
    extractVariableNames,
    formatEvent,
    getKindInfo,
    isAddressableKind,
    newDraft,
    renderDraft,
    syncVariables,
    type Draft,
    type Variable,
  } from '@napplelets/event-kit';
  import Editor from './Editor.svelte';
  import Result from './Result.svelte';
  import Review from './Review.svelte';
  import Start from './Start.svelte';
  import { copyText, has } from './runtime';
  import {
    isBlankDraft,
    loadDraft,
    loadTemplates,
    parseEditIntent,
    saveDraft,
    saveTemplates,
  } from './store';
  import { BUILT_IN_TEMPLATES, type SavedTemplate } from './templates';

  type Stage = 'start' | 'edit' | 'review' | 'done';
  const EDIT_CONVENTIONS = ['napplet:event-editor/edit', 'napplet:event-editor/open'];

  let stage = $state<Stage>('start');
  let mode = $state<'form' | 'json'>('form');
  let draft = $state<Draft>(newDraft(1));
  let variables = $state<Variable[]>([]);
  let defaults: Variable[] = [];
  let saved = $state<SavedTemplate[]>([]);
  let resume = $state<{ draft: Draft; variables: Variable[] } | null>(null);
  let signer = $state<string | null>(null);
  let relays = $state('');
  let publishing = $state(false);
  let publishError = $state('');
  let published = $state<{
    event: NostrEvent | null;
    eventId: string;
    relays: Record<string, boolean>;
  } | null>(null);
  let toast = $state('');
  let fallbackText = $state('');
  let fallbackDialog: HTMLDialogElement | undefined = $state();
  let fallbackArea: HTMLTextAreaElement | undefined = $state();
  let editorKey = $state(0);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let intentSub: Subscription | undefined;
  let loaded = false;

  const rendered = $derived(
    stage === 'review' ? renderDraft($state.snapshot(draft), $state.snapshot(variables)) : null,
  );
  const variableNames = $derived(extractVariableNames(draft).join('\u0000'));

  // Keep the variables panel in step with the {{names}} the draft uses.
  $effect(() => {
    void variableNames;
    untrack(() => {
      const next = syncVariables($state.snapshot(draft), $state.snapshot(variables), defaults);
      if (next.map((v) => v.name).join('\u0000') !== variables.map((v) => v.name).join('\u0000'))
        variables = next;
    });
  });

  // Autosave the working draft so closing the frame loses nothing.
  $effect(() => {
    const snapshot = { draft: $state.snapshot(draft), variables: $state.snapshot(variables) };
    if (!loaded || stage === 'start' || stage === 'done') return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(
      () => void saveDraft(isBlankDraft(snapshot.draft) ? null : snapshot),
      600,
    );
  });

  function open(next: Draft, vars: Variable[] = [], nextMode: 'form' | 'json' = 'form'): void {
    defaults = vars;
    draft = structuredClone(next);
    variables = syncVariables(draft, [], vars);
    mode = nextMode;
    publishError = '';
    relays = '';
    editorKey++;
    stage = 'edit';
  }

  function startKind(kind: number): void {
    const next = newDraft(kind);
    const info = getKindInfo(kind);
    // Pre-add the tags the kind cannot do without, so the form starts useful.
    for (const spec of info?.tags ?? []) if (spec.required) next.tags.push([spec.name, '']);
    if (isAddressableKind(kind) && !next.tags.some((t) => t[0] === 'd'))
      next.tags.unshift(['d', '']);
    open(next);
  }

  function flash(text: string): void {
    toast = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = ''), 2500);
  }

  async function copy(label: string, text: string): Promise<void> {
    if (await copyText(text)) {
      flash(`${label} copied`);
      return;
    }
    fallbackText = text;
    fallbackDialog?.showModal();
    queueMicrotask(() => fallbackArea?.select());
  }

  function parseRelays(text: string): string[] {
    return text
      .split(/[\s,]+/)
      .map((r) => r.trim())
      .filter(Boolean)
      .map((r) => (/^wss?:\/\//i.test(r) ? r : `wss://${r}`));
  }

  async function publish(): Promise<void> {
    if (!rendered || 'error' in rendered) return;
    publishing = true;
    publishError = '';
    try {
      const hints = parseRelays(relays);
      const result = await outbox.publish(
        rendered.template,
        hints.length ? { relays: hints } : undefined,
      );
      if (!result.ok) {
        publishError = result.error ?? 'The shell did not publish the event.';
        return;
      }
      published = {
        event: result.event ?? null,
        eventId: result.eventId ?? result.event?.id ?? '',
        relays: result.relays ?? {},
      };
      stage = 'done';
      resume = null;
      void saveDraft(null);
    } catch (error) {
      publishError = error instanceof Error ? error.message : String(error);
    } finally {
      publishing = false;
    }
  }

  function saveTemplate(name: string): void {
    saved = [
      { name, draft: $state.snapshot(draft), variables: $state.snapshot(variables) },
      ...saved.filter((t) => t.name !== name),
    ];
    void saveTemplates($state.snapshot(saved));
    flash(`Saved template “${name}”`);
  }

  function deleteSaved(index: number): void {
    saved = saved.filter((_, i) => i !== index);
    void saveTemplates($state.snapshot(saved));
  }

  function goBack(): void {
    if (stage === 'review') stage = 'edit';
    else if (stage === 'edit') {
      resume = isBlankDraft(draft)
        ? resume
        : { draft: $state.snapshot(draft), variables: $state.snapshot(variables) };
      stage = 'start';
    }
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      if (stage === 'edit') {
        e.preventDefault();
        stage = 'review';
      } else if (stage === 'review' && !publishing) {
        e.preventDefault();
        void publish();
      }
    }
  }

  onMount(() => {
    void loadTemplates().then((list) => (saved = list));
    void loadDraft().then((state) => {
      if (state && !isBlankDraft(state.draft) && stage === 'start') resume = state;
      loaded = true;
    });
    if (has('identity')) {
      void identity
        .getPublicKey()
        .then((pk) => (signer = pk || null))
        .catch(() => undefined);
    }
    if (has('intent')) {
      try {
        intentSub = intent.onDelivery((delivery) => {
          if (!EDIT_CONVENTIONS.includes(delivery.convention) || delivery.payload === undefined)
            return;
          const request = parseEditIntent(delivery.payload);
          if ('problem' in request) {
            flash(request.problem);
            return;
          }
          open(request.draft);
          flash('Loaded a draft from another napplet');
        });
      } catch {
        // A shell that cannot route intents never delivers one.
      }
    }
  });

  onDestroy(() => {
    intentSub?.close();
    clearTimeout(toastTimer);
    clearTimeout(saveTimer);
  });
</script>

<svelte:window onkeydown={onKeydown} />

<main class="builder" data-stage={stage}>
  {#if stage === 'edit' || stage === 'review'}
    <div class="topbar">
      <button type="button" class="btn btn-sm btn-ghost" onclick={goBack}>
        ← {stage === 'edit' ? 'Kinds' : 'Edit'}
      </button>
      <ol class="stepper" aria-label="Steps">
        <li class:current={stage === 'edit'}>Edit</li>
        <li class:current={stage === 'review'}>Review</li>
      </ol>
      <span class="spacer"></span>
      {#if toast}<span class="notice">{toast}</span>{/if}
      {#if stage === 'edit'}
        <button
          type="button"
          class="btn btn-sm btn-primary"
          onclick={() => (stage = 'review')}
          title="Ctrl+Enter"
        >
          Review →
        </button>
      {/if}
    </div>
  {:else if toast}
    <div class="topbar"><span class="spacer"></span><span class="notice">{toast}</span></div>
  {/if}

  <div class="stage">
    {#if stage === 'start'}
      <Start
        templates={BUILT_IN_TEMPLATES}
        {saved}
        resume={resume?.draft ?? null}
        onKind={startKind}
        onTemplate={(t) => open(t.draft, t.variables)}
        onResume={() => resume && open(resume.draft, resume.variables)}
        onPaste={() => open(newDraft(1), [], 'json')}
        onDeleteSaved={deleteSaved}
      />
    {:else if stage === 'edit'}
      {#key editorKey}
        <Editor bind:draft bind:variables bind:mode {signer} />
      {/key}
    {:else if stage === 'review'}
      <Review
        template={rendered && 'template' in rendered ? rendered.template : null}
        error={rendered && 'error' in rendered ? rendered.error : ''}
        {signer}
        bind:relays
        {publishing}
        {publishError}
        onPublish={publish}
        onCopy={() =>
          rendered && 'template' in rendered && copy('Event JSON', formatEvent(rendered.template))}
        onSaveTemplate={saveTemplate}
      />
    {:else if stage === 'done' && published}
      <Result
        event={published.event}
        eventId={published.eventId}
        relays={published.relays}
        onCopy={copy}
        onEditAgain={() => (stage = 'edit')}
        onNew={() => {
          published = null;
          stage = 'start';
        }}
      />
    {/if}
  </div>

  <dialog class="modal" bind:this={fallbackDialog}>
    <div class="modal-box">
      <p class="muted small">
        The clipboard is not available here. Copy the selected text with Ctrl+C.
      </p>
      <textarea class="textarea fallback" readonly bind:this={fallbackArea} value={fallbackText}
      ></textarea>
      <div class="modal-action">
        <button type="button" class="btn btn-sm" onclick={() => fallbackDialog?.close()}>
          Close
        </button>
      </div>
    </div>
  </dialog>
</main>
