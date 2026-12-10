import { useEffect, useRef } from 'preact/hooks';

export interface Shortcuts {
  /** Single letters, matched case-insensitively; they fire even on a focused button. */
  keys: Record<string, () => void>;
  /** Space, arrows and other keys that a focused button or slider would also use; return false when unhandled. */
  free: Record<string, () => boolean | void>;
}

/**
 * Document-level shortcuts with one listener for the app's lifetime; the
 * latest handlers are read through a ref. Typing in a text field, modifier
 * chords and dialogs (which stop propagation) are left alone.
 */
export function useKeyboardShortcuts(shortcuts: Shortcuts) {
  const latest = useRef(shortcuts);
  latest.current = shortcuts;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (
        target.matches?.('input[type=search], input[type=text], textarea') ||
        target.isContentEditable
      )
        return;
      const letter = latest.current.keys[event.key.toLowerCase()];
      if (letter) {
        event.preventDefault();
        return letter();
      }
      if (target.matches?.('button, input')) return;
      const free = latest.current.free[event.key];
      if (free && free() !== false) event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
