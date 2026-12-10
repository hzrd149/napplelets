import type { RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';

const callbacks = new Map<Element, () => void>();
let observer: IntersectionObserver | undefined;

function watch(element: Element, onVisible: () => void) {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const callback = callbacks.get(entry.target);
        unwatch(entry.target);
        callback?.();
      }
    },
    { rootMargin: '120px' },
  );
  callbacks.set(element, onVisible);
  observer.observe(element);
}
function unwatch(element: Element) {
  if (!callbacks.delete(element)) return;
  observer?.unobserve(element);
}

/** Elements currently waiting to scroll into view (for tests). */
export const watchedCount = () => callbacks.size;

/**
 * Whether the element has come near the viewport. One shared observer serves
 * every lazy element, and an element is unobserved as soon as it unmounts.
 */
export function useVisible(ref: RefObject<Element | null>, lazy: boolean): boolean {
  const [seen, setSeen] = useState(() => !lazy || typeof IntersectionObserver !== 'function');
  useEffect(() => {
    const element = ref.current;
    if (seen || !element) return;
    watch(element, () => setSeen(true));
    return () => unwatch(element);
  }, [seen]);
  return seen;
}
