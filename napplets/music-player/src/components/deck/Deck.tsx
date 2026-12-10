import { useEffect, useRef } from 'preact/hooks';
import { artwork, isPreview, playable, tag, titleOf } from '../../catalog';
import { useServices } from '../../context';
import { trackFavorite } from '../../favorites';
import { useStore } from '../../hooks/useStore';
import { clock } from '../../queue';
import { can, STATUS_LABEL } from '../../state/player';
import { VIS_MODES } from '../../visualizer';
import { Art } from '../Art';
import { ShareButton } from '../ShareButton';
import { StarButton } from '../StarButton';
import { targetFromEvent } from '../../share/target';
import { Marquee } from './Marquee';
import { Transport } from './Transport';
import { Visualizer } from './Visualizer';

const pad = (n: number) => String(n).padStart(2, '0');
export const CLOCK_MS = 250;

/**
 * The player deck. The clock and seek position are written straight to the
 * DOM on a timer, so the deck only re-renders when player state changes.
 */
export function Deck({ onPlay, onEject }: { onPlay: () => void; onEject: () => void }) {
  const { player, engine, has } = useServices();
  const s = useStore(player);
  const { playlist, current, status, prefs, length } = s;
  const event = playlist[current]?.event;
  const time = useRef<HTMLButtonElement>(null);
  const seek = useRef<HTMLInputElement>(null);
  const seeking = useRef(false);
  const repaint = useRef(() => undefined as void);

  useEffect(() => {
    const paint = () => {
      const t = time.current;
      const bar = seek.current;
      if (!t || !bar) return;
      const { prefs, length, status, session, flash } = player.get();
      const now = engine.livePosition();
      if (!seeking.current) bar.value = String(now);
      const shown = seeking.current ? Number(bar.value) : now;
      t.textContent =
        flash ||
        (prefs.remaining && length
          ? '-' + clock(length - shown)
          : status === 'stopped' && !session
            ? clock(0)
            : clock(shown));
      bar.style.setProperty('--fill', `${length ? (shown / length) * 100 : 0}%`);
    };
    repaint.current = paint;
    paint();
    const timer = setInterval(paint, CLOCK_MS);
    const unsubscribe = player.subscribe(paint);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [player, engine]);

  const artist = event ? tag(event, 'artist') : '';
  const title = titleOf(event);
  const marquee = event
    ? `${current + 1}. ${artist ? artist + ' – ' : ''}${title}${length ? ` (${clock(length)})` : ''}`
    : !has.media
      ? 'Playback needs a shell with media support'
      : playlist.length
        ? `${playlist.length} tracks loaded · press play`
        : 'Ready · pick a release from the library';
  const glyph = status === 'loading' ? 'buffering' : status;
  useEffect(() => {
    document.body.dataset.status = glyph;
  }, [glyph]);

  return (
    <section id="deck" aria-label="Player">
      <div class="lcd">
        <Art id="art" url={artwork(event)} block />
        <div class="readout">
          <div class="top">
            <span id="glyph" class="glyph" data-status={glyph} aria-hidden="true" />
            <button
              id="time"
              ref={time}
              class={'time' + (status === 'paused' ? ' blink' : '')}
              type="button"
              title="Toggle elapsed / remaining"
              onClick={() => engine.setPrefs({ remaining: !player.get().prefs.remaining })}
            />
            <Visualizer
              mode={prefs.vis}
              active={status === 'playing'}
              seed={event?.id ?? ''}
              onCycle={() =>
                engine.setPrefs({
                  vis: VIS_MODES[(VIS_MODES.indexOf(prefs.vis) + 1) % VIS_MODES.length]!,
                })
              }
            />
          </div>
          <Marquee text={marquee} />
          <div class="badges">
            <span id="b-track" class="badge">
              {event ? `${pad(current + 1)}/${pad(playlist.length)}` : `--/${pad(playlist.length)}`}
            </span>
            <span id="b-preview" class="badge" hidden={!isPreview(playable(event))}>
              PREVIEW
            </span>
            <span id="b-state" class="badge state" role="status">
              {STATUS_LABEL[status]}
            </span>
            <span id="b-shuffle" class={'badge flag' + (prefs.shuffle ? ' on' : '')}>
              SHF
            </span>
            <span id="b-repeat" class={'badge flag' + (prefs.repeat !== 'off' ? ' on' : '')}>
              {prefs.repeat === 'one' ? 'RPT1' : 'RPT'}
            </span>
            <StarButton
              id="fav-current"
              class="star mini"
              label="Favorite current track"
              item={event ? trackFavorite(event) : null}
            />
            <ShareButton
              id="share-current"
              class="share mini"
              label="Copy current track link"
              target={event ? targetFromEvent(event) : null}
            />
          </div>
        </div>
      </div>

      <input
        id="seek"
        ref={seek}
        class="seek"
        type="range"
        min="0"
        max={String(length || 0)}
        step="0.1"
        aria-label="Seek"
        disabled={!can(s, 'seek') || !length}
        onInput={() => {
          seeking.current = true;
          repaint.current();
        }}
        onChange={(e) => {
          seeking.current = false;
          engine.seek(Number(e.currentTarget.value));
          repaint.current();
        }}
      />

      <Transport onPlay={onPlay} onEject={onEject} />
    </section>
  );
}
