// Parallax: things marked with data-drift move a little slower or faster than the page.
import { useEffect, type RefObject } from 'react';

export function useFlow(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let things: { el: HTMLElement; rate: number; rest: number }[] = [], at = scrollY, frame = 0, last = 0;
    const strength = innerWidth < 900 ? 0.4 : 1;
    const measure = () => {
      things = [...root.current!.querySelectorAll<HTMLElement>('[data-drift]')].map(el => {
        el.style.transform = '';
        const b = el.getBoundingClientRect(), middle = b.top + scrollY + b.height / 2;
        return { el, rate: Number(el.dataset.drift) * strength, rest: Math.max(0, middle - innerHeight / 2) }; // the scroll position where it sits in its normal place
      });
      place();
    };
    const place = () => { for (const t of things) if (Math.abs(at - t.rest) < innerHeight * 1.3) t.el.style.transform = `translate3d(0, ${((at - t.rest) * t.rate).toFixed(2)}px, 0)`; };
    const tick = (now: number) => {
      const gap = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
      at += (scrollY - at) * Math.min(1, gap * 11);
      const settled = Math.abs(scrollY - at) < 0.2; if (settled) at = scrollY;
      place(); frame = settled ? 0 : requestAnimationFrame(tick); if (settled) last = 0;
    };
    const go = () => { if (!frame) frame = requestAnimationFrame(tick); };
    const sizes = new ResizeObserver(measure); sizes.observe(root.current!);
    addEventListener('scroll', go, { passive: true });
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); removeEventListener('scroll', go); };
  }, [root]);
}
