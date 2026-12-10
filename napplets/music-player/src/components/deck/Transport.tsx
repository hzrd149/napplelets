import { useServices } from '../../context';
import { useStore } from '../../hooks/useStore';
import { can, hasNext, hasPrevious, isActive, REPEAT_LABEL } from '../../state/player';
import { Icon } from '../Icon';

/** Transport keys, shuffle/repeat toggles and the volume slider. */
export function Transport({ onPlay, onEject }: { onPlay: () => void; onEject: () => void }) {
  const { player, engine, has } = useServices();
  const s = useStore(player);
  const { playlist, status, session, prefs, actions } = s;
  const volume = Math.round(prefs.volume * 100);
  const repeatLabel = REPEAT_LABEL[prefs.repeat];
  return (
    <div class="transport">
      <div class="keys">
        <button
          id="prev"
          class="key"
          title="Previous (Z)"
          aria-label="Previous"
          disabled={!hasPrevious(s)}
          onClick={engine.previous}
        >
          <Icon name="prev" hidden={false} />
        </button>
        <button
          id="play"
          class={'key main' + (isActive(s) ? ' lit' : '')}
          title="Play (X)"
          aria-label="Play"
          disabled={!has.media || (!playlist.length && !has.outbox)}
          onClick={onPlay}
        >
          <Icon name="play" hidden={false} />
        </button>
        <button
          id="pause"
          class={'key' + (status === 'paused' ? ' lit' : '')}
          title="Pause (C)"
          aria-label="Pause"
          disabled={!session || !(can(s, 'pause') || can(s, 'play'))}
          onClick={engine.pausePressed}
        >
          <Icon name="pause" hidden={false} />
        </button>
        <button
          id="stop"
          class="key"
          title="Stop (V)"
          aria-label="Stop"
          disabled={!session && status !== 'loading'}
          onClick={engine.stop}
        >
          <Icon name="stop" hidden={false} />
        </button>
        <button
          id="next"
          class="key"
          title="Next (B)"
          aria-label="Next"
          disabled={!hasNext(s)}
          onClick={() => engine.advance(false)}
        >
          <Icon name="next" hidden={false} />
        </button>
        <button
          id="eject"
          class="key eject"
          title="Open library (L)"
          aria-label="Open library"
          onClick={onEject}
        >
          <Icon name="eject" hidden={false} />
        </button>
      </div>
      <div class="mods">
        <button
          id="shuffle"
          class="toggle"
          title="Shuffle (S)"
          aria-label="Shuffle"
          aria-pressed={prefs.shuffle ? 'true' : 'false'}
          onClick={engine.toggleShuffle}
        >
          <Icon name="shuffle" hidden={false} />
        </button>
        <button
          id="repeat"
          class="toggle"
          title={repeatLabel + ' (R)'}
          aria-label={repeatLabel}
          aria-pressed={prefs.repeat !== 'off' ? 'true' : 'false'}
          data-repeat={prefs.repeat}
          onClick={engine.cycleRepeat}
        >
          <Icon name="repeat" hidden={false} />
          <span class="one">1</span>
        </button>
        <label
          class="volume"
          title={
            session && !actions.includes('volume')
              ? 'This shell does not expose volume control'
              : `Volume ${volume}%`
          }
        >
          <Icon name="volume" />
          <input
            id="volume"
            type="range"
            min="0"
            max="100"
            step="1"
            value={volume}
            style={{ '--fill': `${volume}%` }}
            aria-label="Volume"
            onInput={(event) => engine.setVolume(Number(event.currentTarget.value) / 100)}
          />
        </label>
      </div>
    </div>
  );
}
