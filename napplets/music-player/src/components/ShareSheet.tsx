import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useServices } from '../context';
import { useStore } from '../hooks/useStore';
import { copyText, shareLinks } from '../share/share';

const NOUN = { album: 'album', track: 'song', artist: 'artist' } as const;
type Choice = 'nostr' | 'intent';

/**
 * Asks what to copy for the shared item: its Nostr address (naddr/nprofile)
 * or a napplet intent link that opens it in this player. A copy flashes on
 * the LCD and closes the sheet; when the shell withholds the clipboard the
 * chosen value is shown selected for Ctrl+C instead.
 */
export function ShareSheet() {
  const { shareSheet, engine } = useServices();
  const { target, manual } = useStore(shareSheet);
  const [links, setLinks] = useState<{ nostr: string; intent: string } | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLinks(null);
    if (!target) return;
    let live = true;
    void shareLinks(target).then((value) => live && setLinks(value));
    return () => {
      live = false;
    };
  }, [target]);

  // Focus the first choice on open; hand focus back to the opener on close.
  useEffect(() => {
    if (!target) return;
    const opener = document.activeElement as HTMLElement | null;
    first.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, [target]);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [manual]);

  if (!target) return null;
  const close = () => shareSheet.set({ target: null, manual: null });
  const copy = async (choice: Choice) => {
    if (!links) return;
    const value = links[choice];
    if ((await copyText(value)) === 'copied') {
      engine.flash('COPIED');
      close();
    } else shareSheet.set((s) => ({ ...s, manual: value }));
  };
  const noun = NOUN[target.kind];
  const option = (choice: Choice, label: string) => (
    <button
      ref={choice === 'nostr' ? first : undefined}
      id={`share-${choice}`}
      class="share-choice"
      disabled={!links}
      aria-pressed={manual !== null && links?.[choice] === manual}
      onClick={() => void copy(choice)}
    >
      <strong>{label}</strong>
      <span class="share-preview">{links?.[choice] ?? '…'}</span>
    </button>
  );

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
          <strong id="share-title">Share {noun}</strong>
          <button class="icon" title="Close" aria-label="Close" onClick={close}>
            ✕
          </button>
        </div>
        <div class="share-choices">
          {option('nostr', `Nostr ${noun} address`)}
          {option('intent', 'Napplet link')}
        </div>
        {manual !== null && (
          <>
            <input
              ref={input}
              id="share-value"
              type="text"
              readOnly
              value={manual}
              aria-label="Link to copy"
              onFocus={(event) => event.currentTarget.select()}
            />
            <span class="share-hint">The clipboard is not available here. Press Ctrl+C to copy.</span>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
