// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createVisualizer } from '../visualizer';

let frames: FrameRequestCallback[] = [];
let clock = 0;
/** Run queued animation frames, `count` times. */
function step(count = 1) {
  for (let i = 0; i < count; i++) {
    const queue = frames;
    frames = [];
    clock += 16;
    queue.forEach((cb) => cb(clock));
  }
}

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('stops scheduling frames while idle and wakes for playback (bug 10)', () => {
  const vis = createVisualizer(document.createElement('canvas'));
  step();
  expect(vis.running).toBe(false);
  expect(frames).toHaveLength(0);

  vis.setActive(true);
  step(30);
  expect(vis.running).toBe(true);

  // Stopping lets the bars fall, then the loop goes quiet.
  vis.setActive(false);
  step(400);
  expect(vis.running).toBe(false);
  expect(frames).toHaveLength(0);

  // Switching the display off while playing also idles it.
  vis.setActive(true);
  step(5);
  vis.setMode('off');
  step();
  expect(vis.running).toBe(false);
  vis.close();
  vis.setActive(true);
  expect(frames).toHaveLength(0);
});
