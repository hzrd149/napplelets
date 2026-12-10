import { useLayoutEffect, useRef } from 'preact/hooks';

/** One-line LCD text that scrolls (doubled, so it loops) only when it overflows. */
export function Marquee({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null);
  const span = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const b = box.current;
      const s = span.current;
      if (!b || !s) return;
      b.classList.remove('scroll');
      s.textContent = text;
      if (s.scrollWidth > b.clientWidth + 1) {
        s.textContent = `${text}  ✦  ${text}  ✦  `;
        s.style.setProperty('--marquee-duration', `${Math.max(8, text.length / 4)}s`);
        b.classList.add('scroll');
      }
    };
    fit();
    if (typeof ResizeObserver !== 'function' || !box.current) return;
    const observer = new ResizeObserver(fit);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [text]);
  return (
    <div id="marquee" ref={box} class="marquee" aria-live="polite">
      <span id="marquee-text" ref={span} />
    </div>
  );
}
