import { useEffect, useRef } from 'react';

import { animateHair } from '../lib/hairLoop';
import { prefersReducedMotion } from '../lib/motion';
import { createHair, DARK, inkLook, LIGHT, WHITE, type Look } from '../lib/stellaHair';
import { GoldStar } from './GoldStar';
import '../hairMark.css';

/**
 * `auto` is indigo, or lilac in dark mode. `panel` is the panel's text colour, because indigo would disappear on it.
 * `light` is for buttons that stay light in dark mode. `white` is Spark's own white logo.
 */
type Tone = 'auto' | 'panel' | 'light' | 'white';

/** How far the drawing runs past the logo's box on each side, as a share of it, so loose ends aren't cut off. */
const PAD = 0.3;
/** Smaller logos start formed, so icons don't gather again on every page. */
const GATHERS_FROM = 56;
const GATHER = 1.2;
/** With progress, the loose strands show from the start and the logo is whole a little before the end. */
const LOOSE = 0.28;
const WHOLE_AT = 0.9;
/** A held logo is drawn once at this size, and sharp enough to print. */
const STILL_SIZE = 36;
const STILL_SHARP = 6;

const probe = document.createElement('canvas').getContext('2d');

/** Any CSS colour as #rrggbb, ignoring how see-through it is. */
function toHex(color: string, fallback: string): string {
  if (!probe) return fallback;
  probe.fillStyle = fallback;
  probe.fillStyle = color.trim();
  const value = String(probe.fillStyle);
  if (value.startsWith('#')) return value;
  const parts = value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
  return parts.length === 3 ? `#${parts.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}` : fallback;
}

function lookFor(element: Element, tone: Tone): Look {
  if (tone === 'white') return WHITE;
  if (tone === 'auto') return element.closest('.phone.dark') ? DARK : LIGHT;
  const style = getComputedStyle(element);
  const ink = toHex(style.color, '#ffffff');
  if (tone === 'panel') return inkLook(ink, toHex(style.getPropertyValue('--panel-to'), '#5251d4'));
  // A pale brand turns these buttons dark with light text, where the lilac S is the one that shows.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)) as [number, number, number];
  return r * 0.3 + g * 0.59 + b * 0.11 > 150 ? DARK : LIGHT;
}

/** Stella's mark, which is also Spark's: the S in hair, with its gold star. Decorative, so it is hidden from screen readers. */
export function StellaStar({
  onPanel = false,
  tone = onPanel ? 'panel' : 'auto',
  thinking = false,
  progress,
  gathers,
  still = false,
  className = '',
}: {
  onPanel?: boolean;
  tone?: Tone;
  /** Loosens her hair and makes the star twinkle. */
  thinking?: boolean;
  /** From 0 to 1, forms the logo as something loads instead of by itself. */
  progress?: number;
  /** Whether it gathers from loose strands when it appears. Left out, only larger logos do. */
  gathers?: boolean;
  /** Holds one pose, for print. */
  still?: boolean;
  className?: string;
}) {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const busy = useRef(thinking);
  const done = useRef(progress);

  useEffect(() => {
    busy.current = thinking;
    done.current = progress;
  }, [thinking, progress]);

  useEffect(() => {
    const [root, canvas] = [rootRef.current, canvasRef.current];
    const ctx = canvas?.getContext('2d');
    if (!root || !canvas || !ctx) return;
    const held = still || prefersReducedMotion();
    const draw = createHair({ still: held, tail: false });
    let look = lookFor(root, tone);
    let size = 0;
    let formed = held ? 1 : -1;

    const paint = (elapsed: number) => {
      if (!size) return;
      if (formed < 1) {
        const from = Math.max(0, formed);
        if (done.current === undefined) formed = Math.min(1, from + elapsed / GATHER);
        else {
          // Eased, so a step in the progress never shows as a jump.
          const goal = LOOSE + (1 - LOOSE) * Math.min(1, done.current / WHOLE_AT);
          formed = from + (goal - from) * (1 - Math.exp(-elapsed * 9));
          if (formed > 0.995) formed = 1;
        }
        // The star lights last, once the hair has come together around it.
        root.style.setProperty('--mark-star', Math.max(0, (formed - 0.7) / 0.3).toFixed(3));
      }
      const full = size * (1 + PAD * 2);
      draw(ctx, { width: full, height: full, mark: { x: size * PAD, y: size * PAD, size }, look }, { formed, level: 0, phase: busy.current ? 'thinking' : 'listening', elapsed });
    };
    const measure = () => {
      // A printed page is hidden until it prints, so a held logo can't wait to be measured.
      const next = still ? STILL_SIZE : root.offsetWidth;
      if (!next || next === size) return;
      size = next;
      if (formed < 0) {
        formed = done.current !== undefined || (gathers ?? size >= GATHERS_FROM) ? 0 : 1;
        root.style.setProperty('--mark-star', String(formed));
      }
      const sharp = still ? STILL_SHARP : 2;
      canvas.width = canvas.height = Math.round(size * (1 + PAD * 2) * sharp);
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      paint(0);
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(root);

    // Dark mode and a salon's colours are set on the elements around it.
    const recoloured = new MutationObserver(() => {
      look = lookFor(root, tone);
      if (held) paint(0);
    });
    for (let node = root.parentElement; node; node = node.parentElement) recoloured.observe(node, { attributes: true, attributeFilter: ['class', 'style'] });

    const stop = held ? null : animateHair(root, paint, () => (size < 48 ? 1 / 30 : 0));
    return () => {
      stop?.();
      resized.disconnect();
      recoloured.disconnect();
    };
  }, [tone, still, gathers]);

  return (
    <span className={`hair-mark ${thinking ? 'is-thinking' : ''} ${className}`} aria-hidden="true" ref={rootRef}>
      <canvas className="hair-mark-hair" ref={canvasRef} />
      <GoldStar className="hair-mark-star" />
    </span>
  );
}
