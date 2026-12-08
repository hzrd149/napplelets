/** Small helpers around the runtime-injected `window.napplet`. */

type NappletWindow = typeof globalThis & { napplet?: Record<string, unknown> };

/** Whether the runtime injected a NAP domain for this load. */
export function has(domain: string): boolean {
  return Boolean((globalThis as NappletWindow).napplet?.[domain]);
}

/**
 * Copies text to the clipboard. Sandboxed frames often lack clipboard
 * permission, so this resolves false instead of throwing and callers offer a
 * selectable fallback.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
