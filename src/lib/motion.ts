import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Fades the whole page from how it looks now to how it looks after a change. Without support, or with reduced motion, it just changes. */
export function fadeThrough(change: () => void) {
  if (prefersReducedMotion() || !document.startViewTransition) return change();
  document.startViewTransition(() => flushSync(change));
}

/**
 * Moves a set of numbers to their new values. A change partway through carries on from the numbers on screen.
 * With `fromZero`, the first render grows from nothing, and with `from`, it starts at those numbers. Reduced motion jumps straight to the new values.
 */
export function useTween(target: number[], { duration = 500, fromZero = false, from: first }: { duration?: number; fromZero?: boolean; from?: number[] } = {}): number[] {
  const reduced = prefersReducedMotion();
  const [shown, setShown] = useState(() => (reduced ? target : fromZero ? target.map(() => 0) : (first ?? target)));
  const shownRef = useRef(shown);
  const key = target.join(',');

  useEffect(() => {
    const to = key === '' ? [] : key.split(',').map(Number);
    const from = shownRef.current;
    const show = (values: number[]) => {
      shownRef.current = values;
      setShown(values);
    };
    if (from.join(',') === key) return;
    if (prefersReducedMotion()) {
      show(to);
      return;
    }
    const slots = Array.from({ length: Math.max(from.length, to.length) }, (_, i) => i);
    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / duration));
      if (progress === 1) {
        show(to);
        return;
      }
      const eased = 1 - (1 - progress) ** 4;
      show(slots.map((i) => (from[i] ?? 0) + ((to[i] ?? 0) - (from[i] ?? 0)) * eased));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, duration]);

  return reduced ? target : shown;
}
