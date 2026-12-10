import { useCallback } from 'preact/hooks';
import { useServices } from '../context';
import { copyText, shareString } from '../share/share';
import type { MusicTarget } from '../share/target';

/**
 * Copy a shareable NIP-19 link (naddr for albums and tracks, nprofile for
 * artists). A copy flashes on the LCD; when the shell withholds the clipboard
 * the value opens in the manual-copy field instead.
 */
export function useShare() {
  const { engine, shareField, source } = useServices();
  return useCallback(
    async (target: MusicTarget | null) => {
      if (!target) return;
      const { settings } = source.get();
      // Hint the catalog relays the item was found on; shell routing has no fixed relays to hint.
      const relays = target.relays.length ? target.relays : settings.source === 'relays' ? settings.relays : [];
      const value = await shareString({ ...target, relays });
      if ((await copyText(value)) === 'copied') engine.flash('COPIED');
      else shareField.set({ value });
    },
    [engine, shareField, source],
  );
}
