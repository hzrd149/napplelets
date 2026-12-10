export type VisMode = 'bars' | 'scope' | 'off';
export const VIS_MODES: readonly VisMode[] = ['bars', 'scope', 'off'];

/**
 * Decorative spectrum/scope display. The shell owns playback, so the napplet
 * never sees audio samples: motion is synthesized and only follows play state.
 */
export function createVisualizer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  let mode: VisMode = 'bars';
  let active = false;
  let energy = 0;
  let seed = 1;
  let frame = 0;
  let colors = { lo: '#0f0', hi: '#ff0', peak: '#fff', grid: 'rgba(255,255,255,.06)' };
  let levels: number[] = [];
  let peaks: number[] = [];
  const reduced = matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  function readColors() {
    const style = getComputedStyle(canvas);
    const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    colors = {
      lo: read('--vis-lo', colors.lo),
      hi: read('--vis-hi', colors.hi),
      peak: read('--vis-peak', colors.peak),
      grid: read('--vis-grid', colors.grid),
    };
  }

  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function band(i: number, n: number, t: number) {
    const x = i / n;
    const shape = 0.9 - x * 0.55;
    const wobble =
      Math.sin(t * 0.0031 + i * 0.7 + seed) * 0.22 +
      Math.sin(t * 0.0083 + i * 1.9 + seed * 2) * 0.18 +
      Math.sin(t * 0.0171 + i * 0.37) * 0.12;
    const kick = Math.max(0, Math.sin(t * 0.0105 + seed)) ** 8 * (1 - x) * 0.45;
    return Math.max(0, Math.min(1, (shape + wobble + kick) * energy));
  }

  function draw(t: number) {
    if (!ctx) return;
    resize();
    if (frame++ % 60 === 0) readColors();
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    energy += ((active ? 1 : 0) - energy) * (active ? 0.08 : 0.04);
    if (mode === 'off') return;
    ctx.fillStyle = colors.grid;
    for (let y = h - 3; y > 0; y -= 4) ctx.fillRect(0, y, w, 1);
    const gradient = ctx.createLinearGradient(0, h, 0, 0);
    gradient.addColorStop(0, colors.lo);
    gradient.addColorStop(1, colors.hi);
    if (mode === 'bars') {
      const n = Math.max(8, Math.min(48, Math.floor(w / (6 * (window.devicePixelRatio || 1)))));
      if (levels.length !== n) {
        levels = Array(n).fill(0);
        peaks = Array(n).fill(0);
      }
      const gap = Math.max(1, Math.round(w / n / 5));
      const bw = w / n - gap;
      for (let i = 0; i < n; i++) {
        const target = band(i, n, t);
        levels[i] = target > levels[i]! ? target : levels[i]! * 0.86 + target * 0.14;
        peaks[i] = levels[i]! >= peaks[i]! ? levels[i]! : Math.max(0, peaks[i]! - 0.012);
        const x = i * (bw + gap);
        const bh = Math.round(levels[i]! * (h - 2));
        ctx.fillStyle = gradient;
        ctx.fillRect(x, h - bh, bw, bh);
        if (peaks[i]! > 0.02) {
          ctx.fillStyle = colors.peak;
          ctx.fillRect(x, h - Math.round(peaks[i]! * (h - 2)) - 2, bw, 2);
        }
      }
    } else {
      ctx.strokeStyle = gradient;
      ctx.lineWidth = Math.max(1, h / 40);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const p = x / w;
        const y =
          Math.sin(p * 18 + t * 0.012 + seed) * 0.5 +
          Math.sin(p * 47 - t * 0.021) * 0.25 +
          Math.sin(p * 7 + t * 0.004 + seed * 3) * 0.25;
        const py = h / 2 + y * energy * (h / 2 - 2);
        if (x) ctx.lineTo(x, py);
        else ctx.moveTo(x, py);
      }
      ctx.stroke();
    }
  }

  let raf = 0;
  let last = 0;
  let running = false;
  let closed = false;
  /** Idle once the bars have decayed (or the display is off): no frames until woken. */
  const idle = () => mode === 'off' || (!active && energy < 0.002);
  const loop = (t: number) => {
    if (reduced && t - last < 250) {
      raf = requestAnimationFrame(loop);
      return;
    }
    last = t;
    draw(t);
    if (idle()) running = false;
    else raf = requestAnimationFrame(loop);
  };
  const canAnimate = !!ctx && typeof requestAnimationFrame === 'function';
  function wake() {
    if (running || closed || !canAnimate) return;
    running = true;
    raf = requestAnimationFrame(loop);
  }
  const resizer = typeof ResizeObserver === 'function' ? new ResizeObserver(wake) : undefined;
  resizer?.observe(canvas);
  wake();

  return {
    setActive(value: boolean) {
      active = value;
      wake();
    },
    setMode(value: VisMode) {
      mode = value;
      canvas.dataset.mode = value;
      wake();
    },
    /** Vary the motion per track so each song looks a little different. */
    setSeed(value: string) {
      seed = [...value].reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) % 997, 7) / 100;
    },
    /** Whether frames are currently being scheduled. */
    get running() {
      return running;
    },
    close() {
      closed = true;
      cancelAnimationFrame(raf);
      running = false;
      resizer?.disconnect();
    },
  };
}
