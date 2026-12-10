import { useSyncExternalStore } from 'preact/compat';

interface Readable<T> {
  get(): T;
  subscribe(listener: () => void): () => void;
}

/** Re-render on every store change and return the current snapshot. */
export function useStore<T>(store: Readable<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
