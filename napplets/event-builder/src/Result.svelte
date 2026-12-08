<script lang="ts">
  import type { NostrEvent } from '@napplet/sdk';
  import { encodeEventLink } from '@napplelets/event-kit';

  interface Props {
    event: NostrEvent | null;
    eventId: string;
    relays: Record<string, boolean>;
    onCopy(label: string, text: string): void;
    onEditAgain(): void;
    onNew(): void;
  }

  let { event, eventId, relays, onCopy, onEditAgain, onNew }: Props = $props();

  const entries = $derived(Object.entries(relays));
  const okCount = $derived(entries.filter(([, ok]) => ok).length);
  const link = $derived.by(() => {
    if (!event) return '';
    try {
      return `nostr:${encodeEventLink(event)}`;
    } catch {
      return '';
    }
  });
</script>

<div class="result">
  <p class="result-title">
    ✓ Published{entries.length ? ` to ${okCount} of ${entries.length} relays` : ''}
  </p>
  <code class="result-id" title={eventId}>{eventId}</code>
  {#if entries.length}
    <ul class="relay-list">
      {#each entries as [url, ok] (url)}
        <li class:bad={!ok}><span>{ok ? '✓' : '✕'}</span> {url}</li>
      {/each}
    </ul>
  {/if}
  <div class="review-actions">
    <button type="button" class="btn btn-sm btn-ghost" onclick={() => onCopy('Event id', eventId)}>
      Copy id
    </button>
    {#if link}<button
        type="button"
        class="btn btn-sm btn-ghost"
        onclick={() => onCopy('Event link', link)}
      >
        Copy link
      </button>{/if}
    {#if event}<button
        type="button"
        class="btn btn-sm btn-ghost"
        onclick={() => onCopy('Signed event', JSON.stringify(event))}
      >
        Copy signed JSON
      </button>{/if}
    <span class="spacer"></span>
    <button type="button" class="btn btn-sm" onclick={onEditAgain}>Edit again</button>
    <button type="button" class="btn btn-sm btn-primary" onclick={onNew}>New event</button>
  </div>
</div>
