import { useEffect, useRef } from 'preact/hooks';
import { createVisualizer, type VisMode } from '../../visualizer';

interface Props {
  mode: VisMode;
  active: boolean;
  /** Per-track seed so each song moves a little differently. */
  seed: string;
  onCycle: () => void;
}

/** The decorative canvas; animation runs in the visualizer's own rAF loop, never through renders. */
export function Visualizer({ mode, active, seed, onCycle }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const vis = useRef<ReturnType<typeof createVisualizer>>(null);
  useEffect(() => {
    const instance = createVisualizer(canvas.current!);
    vis.current = instance;
    return () => {
      instance.close();
      vis.current = null;
    };
  }, []);
  useEffect(() => vis.current?.setMode(mode), [mode]);
  useEffect(() => vis.current?.setActive(active), [active]);
  useEffect(() => {
    if (seed) vis.current?.setSeed(seed);
  }, [seed]);
  return (
    <canvas
      id="vis"
      ref={canvas}
      title="Change visualizer"
      aria-label="Visualizer"
      onClick={onCycle}
    />
  );
}
