<script lang="ts">
  import { formatEvent, shortKey, templateWarnings, type Template } from '@napplelets/event-kit';

  interface Props {
    template: Template | null;
    error: string;
    signer: string | null;
    relays: string;
    publishing: boolean;
    publishError: string;
    onPublish(): void;
    onCopy(): void;
    onSaveTemplate(name: string): void;
  }

  let {
    template,
    error,
    signer,
    relays = $bindable(),
    publishing,
    publishError,
    onPublish,
    onCopy,
    onSaveTemplate,
  }: Props = $props();

  const warnings = $derived(template ? templateWarnings(template) : []);
  let saving = $state(false);
  let templateName = $state('');

  function save(): void {
    if (!templateName.trim()) return;
    onSaveTemplate(templateName.trim());
    saving = false;
    templateName = '';
  }
</script>

<div class="review">
  {#if error}
    <p class="field-error" role="alert">{error}</p>
  {:else if template}
    {#if warnings.length}
      <ul class="warnings" aria-label="Warnings">
        {#each warnings as warning (warning)}<li>{warning}</li>{/each}
      </ul>
    {/if}
    <pre class="preview-json" aria-label="Event preview">{formatEvent(template)}</pre>
    <p class="muted small">
      {#if signer}The shell signs this as <code title={signer}>{shortKey(signer)}</code>.{:else}The
        shell signs this with your active account.{/if}
      The id and signature are added when it is signed.
    </p>
    <label class="field">
      <span>
        Extra relays <small class="muted">
          (optional, comma separated; the shell may add or refuse relays)
        </small>
      </span>
      <input
        class="input input-sm"
        type="text"
        inputmode="url"
        placeholder="wss://relay.example.com"
        spellcheck="false"
        bind:value={relays}
      />
    </label>
    {#if publishError}<p class="field-error" role="alert">{publishError}</p>{/if}
    <div class="review-actions">
      <button type="button" class="btn btn-sm btn-ghost" onclick={onCopy}>Copy JSON</button>
      {#if saving}
        <input
          class="input input-sm save-name"
          placeholder="Template name"
          aria-label="Template name"
          bind:value={templateName}
          onkeydown={(e) => e.key === 'Enter' && save()}
        />
        <button type="button" class="btn btn-sm" disabled={!templateName.trim()} onclick={save}>
          Save
        </button>
      {:else}
        <button type="button" class="btn btn-sm btn-ghost" onclick={() => (saving = true)}>
          Save as template
        </button>
      {/if}
      <span class="spacer"></span>
      <button
        type="button"
        class="btn btn-sm btn-primary"
        disabled={publishing}
        onclick={onPublish}
      >
        {publishing ? 'Publishing…' : 'Sign & publish'}
      </button>
    </div>
  {/if}
</div>
