import { useCallback } from 'preact/hooks';
import { useServices } from '../context';
import type { MusicTarget } from '../share/target';

/**
 * Open the share sheet for an album, track or artist, where the user picks
 * the NIP-19 address or the napplet intent link to copy.
 */
export function useShare() {
  const { shareSheet, source } = useServices();
  return useCallback(
    (target: MusicTarget | null) => {
      if (!target) return;
      const { settings } = source.get();
      // Hint the catalog relays the item was found on; shell routing has no fixed relays to hint.
      const relays = target.relays.length ? target.relays : settings.source === 'relays' ? settings.relays : [];
      shareSheet.set({ target: { ...target, relays }, manual: null });
    },
    [shareSheet, source],
  );
}
