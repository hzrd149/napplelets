<script lang="ts">
  import { findTagSpec } from '@napplelets/event-kit';
  import ValueInput from './ValueInput.svelte';

  interface Props {
    tag: string[];
    kind: number;
    listId: string;
    first: boolean;
    last: boolean;
    onRemove(): void;
    onMove(delta: number): void;
  }

  let { tag = $bindable(), kind, listId, first, last, onRemove, onMove }: Props = $props();

  const spec = $derived(findTagSpec(kind, tag[0]?.trim() ?? ''));
  // Show every slot the spec knows about, plus any extra values already set.
  const slots = $derived(Math.max(tag.length - 1, spec?.values.length ?? 1, 1));

  // Slots past the end of the array read as blank and only extend the tag
  // once typed into, so unused optional values never appear in the JSON.
  function setValue(index: number, value: string): void {
    while (tag.length < index) tag.push('');
    tag[index] = value;
  }

  function addSlot(): void {
    while (tag.length < slots + 2) tag.push('');
  }
</script>

<div class="tag-row">
  <div class="tag-name">
    <input
      class="input input-sm"
      list={listId}
      spellcheck="false"
      autocapitalize="off"
      aria-label="Tag name"
      placeholder="tag"
      bind:value={tag[0]}
    />
    {#if spec}<small class="tag-label" title={spec.label}>{spec.label}</small>{/if}
  </div>
  <div class="tag-values">
    {#each { length: slots } as _, i (i)}
      <ValueInput
        spec={spec?.values[i]}
        bind:value={() => tag[i + 1] ?? '', (v) => setValue(i + 1, v)}
        label={spec?.values[i]?.label ?? `value ${i + 1}`}
      />
    {/each}
  </div>
  <div class="tag-actions">
    <button
      type="button"
      class="btn btn-ghost btn-xs"
      title="Add another value"
      aria-label="Add value"
      onclick={addSlot}
    >
      ＋
    </button>
    <button
      type="button"
      class="btn btn-ghost btn-xs"
      aria-label="Move up"
      title="Move up"
      disabled={first}
      onclick={() => onMove(-1)}
    >
      ↑
    </button>
    <button
      type="button"
      class="btn btn-ghost btn-xs"
      aria-label="Move down"
      title="Move down"
      disabled={last}
      onclick={() => onMove(1)}
    >
      ↓
    </button>
    <button
      type="button"
      class="btn btn-ghost btn-xs"
      aria-label="Remove tag"
      title="Remove tag"
      onclick={onRemove}
    >
      ✕
    </button>
  </div>
</div>
