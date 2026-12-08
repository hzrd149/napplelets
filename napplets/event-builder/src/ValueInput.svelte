<script lang="ts">
  import { decodePointer, parseTimestamp, type ValueSpec } from '@napplelets/event-kit';

  interface Props {
    spec?: ValueSpec;
    value: string;
    label?: string;
  }

  let { spec, value = $bindable(), label }: Props = $props();

  const type = $derived(spec?.type ?? 'text');
  const placeholder = $derived(label ?? spec?.label ?? 'value');
  const hasVariable = $derived(/\{\{.*\}\}/.test(value));

  // A short confirmation of what a pointer or date resolves to, so pasted
  // npubs and relative dates are visibly understood before publishing.
  const note = $derived.by((): { ok: boolean; text: string } | null => {
    const v = value.trim();
    if (!v || hasVariable) return null;
    if (type === 'pubkey' || type === 'event' || type === 'address') {
      const decoded = decodePointer(v, type);
      if (!decoded) return { ok: false, text: `not a valid ${type}` };
      if (decoded.pointer !== type) return { ok: false, text: `${decoded.type} is not a ${type}` };
      return decoded.type === 'hex' || decoded.type === 'coordinate'
        ? null
        : {
            ok: true,
            text: `${decoded.type} → ${decoded.pointer === 'address' ? 'coordinate' : 'hex'}`,
          };
    }
    if (type === 'timestamp') {
      try {
        return { ok: true, text: new Date(parseTimestamp(v) * 1000).toLocaleString() };
      } catch {
        return { ok: false, text: 'not a date' };
      }
    }
    if (type === 'relay' && !/^wss?:\/\/\S+$/i.test(v))
      return { ok: false, text: 'relay URLs start with wss://' };
    if (type === 'url' && !/^[a-z][a-z0-9+.-]*:\S+$/i.test(v))
      return { ok: false, text: 'not a URL' };
    if (type === 'kind' && !/^\d+$/.test(v)) return { ok: false, text: 'kinds are numbers' };
    return null;
  });

  function pickDate(e: Event): void {
    const input = e.currentTarget as HTMLInputElement;
    if (input.value) value = String(Math.floor(new Date(input.value).getTime() / 1000));
  }
</script>

<span class="value-input">
  {#if type === 'enum' && spec?.options && !hasVariable}
    <select class="select select-sm" aria-label={placeholder} bind:value>
      {#if !spec.options.includes(value)}<option {value}>{value || `${placeholder}…`}</option>{/if}
      {#each spec.options as option (option)}
        <option value={option}>{option || '(none)'}</option>
      {/each}
    </select>
  {:else}
    <span class="value-line">
      <input
        class="input input-sm"
        class:input-error={note && !note.ok}
        type="text"
        inputmode={type === 'number' || type === 'kind'
          ? 'numeric'
          : type === 'url' || type === 'relay'
            ? 'url'
            : 'text'}
        spellcheck="false"
        autocapitalize="off"
        aria-label={placeholder}
        {placeholder}
        bind:value
      />
      {#if type === 'timestamp'}
        <!-- The native picker is invisible and stretched over the icon:
             showPicker() is refused in cross-origin (sandboxed) frames. -->
        <span class="date-pick" title="Pick a date">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path
              d="M3.5 10h17M8 3v4M16 3v4"
            />
          </svg>
          <input type="datetime-local" aria-label="Pick {placeholder}" onchange={pickDate} />
        </span>
      {/if}
    </span>
  {/if}
  {#if note}<small class="value-note" class:bad={!note.ok}>{note.text}</small>{/if}
</span>
