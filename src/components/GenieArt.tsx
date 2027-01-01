import { useEffect, useRef } from 'react';

import { animateHair } from '../lib/hairLoop';
import { prefersReducedMotion } from '../lib/motion';
import { createHair, WHITE, type HairScene } from '../lib/stellaHair';
import { GoldStar } from './GoldStar';
import { SparkMark } from './SparkMark';
import { SparkWords } from './SparkWords';

/** Seconds to rise out of the light, as in Stella's call. */
const RISE = 1.3;
/** How much each key adds to her movement, and how quickly it settles again. */
const KEY = 0.4;
const SETTLE = 1.5;

/**
 * The top of Sign in and Create account: the logo as Stella's genie, rising in strands of hair from a light, with the
 * name under it. Typing anywhere on the page sends waves through the hair. Decoration only.
 */
export function GenieArt() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLSpanElement | null>(null);
  const nameRef = useRef<HTMLSpanElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const [root, mark, name, canvas] = [rootRef.current, markRef.current, nameRef.current, canvasRef.current];
    const ctx = canvas?.getContext('2d');
    if (!root || !mark || !name || !canvas || !ctx) return;
    const held = prefersReducedMotion();
    const draw = createHair({ still: held });
    let scene: HairScene | null = null;
    let behind = { top: 0, bottom: 0 };
    let formed = held ? 1 : 0;
    let typed = 0;
    let level = 0;

    const paint = (elapsed: number) => {
      if (!scene) return;
      if (!held) {
        formed = Math.min(1, formed + elapsed / RISE);
        typed = Math.max(0, typed - elapsed / SETTLE);
        level += (typed - level) * (1 - Math.exp(-elapsed * 8));
      }
      // The star lights last, once the hair has come together around it.
      mark.style.setProperty('--mark-star', Math.max(0, (formed - 0.8) / 0.2).toFixed(3));
      const phase = formed < 1 ? 'connecting' : level > 0.02 ? 'speaking' : 'listening';
      draw(ctx, scene, { formed, level, phase, elapsed, behind });
    };

    const measure = () => {
      const size = mark.offsetWidth;
      // Too little room, so the small logo shows instead.
      if (!size) {
        scene = null;
        return;
      }
      const [width, height] = [root.clientWidth, root.clientHeight];
      const [x, y] = [mark.offsetLeft, mark.offsetTop];
      const sharp = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(height * sharp);
      // The drawing sits inside the logo's box, between the star and its glow, but covers the whole picture.
      Object.assign(canvas.style, { left: `${-x}px`, top: `${-y}px`, width: `${width}px`, height: `${height}px` });
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      scene = { width, height, mark: { x, y, size }, look: WHITE };
      behind = { top: name.offsetTop - 4, bottom: name.offsetTop + name.offsetHeight + 4 };
      paint(0);
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(root);
    resized.observe(mark);
    if (held) return () => resized.disconnect();

    // Only that something was typed, never what.
    const page = root.closest('.onb');
    const onType = (event: Event) => {
      if (event.target instanceof HTMLInputElement && event.target.type !== 'checkbox') typed = Math.min(1, typed + KEY);
    };
    page?.addEventListener('input', onType);
    const stop = animateHair(root, paint, () => 0);
    return () => {
      stop();
      page?.removeEventListener('input', onType);
      resized.disconnect();
    };
  }, []);

  return (
    <div className="genie" aria-hidden="true" ref={rootRef}>
      <i className="genie-light" />
      <span className="hair-mark genie-mark" ref={markRef}>
        <canvas ref={canvasRef} />
        <GoldStar className="hair-mark-star" />
      </span>
      <span className="genie-name" ref={nameRef}>
        <SparkWords layout="name" />
      </span>
      <SparkMark />
    </div>
  );
}
