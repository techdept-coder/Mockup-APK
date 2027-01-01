/*
 * One frame loop for every hair logo on the page. Logos that are off screen or behind a call don't draw, and the
 * browser stops the whole loop while the tab is hidden.
 */

interface Logo {
  paint: (elapsed: number) => void;
  /** Seconds between drawings. Small logos don't need every frame. */
  every: () => number;
  waited: number;
  visible: boolean;
}

const logos = new Map<Element, Logo>();
let frame = 0;
let last = 0;

const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const logo = logos.get(entry.target);
    if (logo) logo.visible = entry.isIntersecting;
  }
  start();
});

function start() {
  if (frame || ![...logos.values()].some((logo) => logo.visible)) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

function tick(time: number) {
  const elapsed = Math.min(0.05, Math.max(0, (time - last) / 1000));
  last = time;
  const covered = document.querySelector(".stella-call[data-night='full']");
  let any = false;
  for (const logo of logos.values()) {
    if (!logo.visible) continue;
    any = true;
    logo.waited += elapsed;
    if (covered || logo.waited + 0.004 < logo.every()) continue;
    logo.paint(Math.min(0.05, logo.waited));
    logo.waited = 0;
  }
  frame = any ? requestAnimationFrame(tick) : 0;
}

/** Draws a logo while it can be seen. Returns a way to stop. */
export function animateHair(element: Element, paint: Logo['paint'], every: Logo['every']): () => void {
  logos.set(element, { paint, every, waited: 0, visible: false });
  seen.observe(element);
  return () => {
    seen.unobserve(element);
    logos.delete(element);
  };
}
