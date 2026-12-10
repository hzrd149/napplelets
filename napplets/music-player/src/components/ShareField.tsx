import { createPortal } from 'preact/compat';
import { useEffect, useRef } from 'preact/hooks';
import { useServices } from '../context';
import { useStore } from '../hooks/useStore';

/** Manual-copy fallback when the shell does not grant clipboard-write: the link, selected for Ctrl+C. */
export function ShareField() {
  const { shareField } = useServices();
  const { value } = useStore(shareField);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [value]);
  if (value === null) return null;
  const close = () => shareField.set({ value: null });
  return createPortal(
    <div
      id="share-field"
      class="settings share-field"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-title"
      onClick={(event) => event.target === event.currentTarget && close()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') close();
      }}
    >
      <div class="sheet">
        <div class="sheet-head">
          <strong id="share-title">Copy link</strong>
          <button class="icon" title="Close" aria-label="Close" onClick={close}>
            ✕
          </button>
        </div>
        <input
          ref={input}
          id="share-value"
          type="text"
          readOnly
          value={value}
          aria-label="Link to copy"
          onFocus={(event) => event.currentTarget.select()}
        />
        <span class="share-hint">The clipboard is not available here. Press Ctrl+C to copy.</span>
      </div>
    </div>,
    document.body,
  );
}
