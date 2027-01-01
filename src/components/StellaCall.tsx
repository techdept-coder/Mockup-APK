import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { createHair, DARK, drawSweep, type HairScene } from '../lib/stellaHair';
import type { VoiceCall, VoiceTurn } from '../lib/voiceCall';
import { prefersReducedMotion } from '../lib/motion';
import { GoldStar } from './GoldStar';
import { Icons } from './Icons';
import '../stellaCall.css';

/** Seconds for night to spread from the control that was tapped, and to drain into the light at the end. */
const NIGHT = 0.7;
const DRAIN = 0.45;
/** Seconds to rise out of the light, and to be drawn back into it. She starts while night is still spreading. */
const RISE_AFTER = 0.3;
const RISE = 1.3;
const RETURN = 0.6;
/** Seconds for the bottom light to kindle. */
const KINDLE = 0.7;
/** How far past the corners night spreads, so its soft edge ends off screen. */
const EDGE = 90;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

interface Night {
  x: number;
  y: number;
  radius: number;
}

/** `onEnd` hands back the conversation while night still covers the page, and `onClosed` says the page is showing again. */
export function StellaCall({ call, onEnd, onClosed }: { call: VoiceCall; onEnd: (turns: VoiceTurn[]) => void; onClosed: () => void }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const markRef = useRef<HTMLButtonElement | null>(null);
  const captionRef = useRef<HTMLParagraphElement | null>(null);
  const behind = useRef<{ top: number; bottom: number } | null>(null);
  const closing = useRef(false);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const closed = useRef(onClosed);
  closed.current = onClosed;
  const [leaving, setLeaving] = useState(false);
  const [, setTick] = useState(0);
  const reduced = prefersReducedMotion();

  useEffect(() => call.subscribe(() => setTick((n) => n + 1)), [call]);

  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const root = rootRef.current;
    if (root && opener && opener !== document.body && opener !== root) {
      // The drawn phone may be scaled to fit the window.
      const [from, screen] = [opener.getBoundingClientRect(), root.getBoundingClientRect()];
      const fit = screen.width / root.offsetWidth || 1;
      origin.current = { x: (from.x + from.width / 2 - screen.x) / fit, y: (from.y + from.height / 2 - screen.y) / fit };
    }
    const app = document.querySelector<HTMLElement>('.app-root');
    app?.setAttribute('inert', '');
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      app?.removeAttribute('inert');
      opener?.focus({ preventScroll: true });
    };
  }, []);

  // The browser stops this by itself while the tab is hidden.
  useEffect(() => {
    const [root, canvas, mark] = [rootRef.current, canvasRef.current, markRef.current];
    const ctx = canvas?.getContext('2d');
    if (!root || !canvas || !mark || !ctx) return;
    const draw = createHair({ still: reduced });
    let scene: HairScene | null = null;
    const measure = () => {
      const [width, height] = [root.clientWidth, root.clientHeight];
      const sharp = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(height * sharp);
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      scene = { width, height, mark: { x: mark.offsetLeft, y: mark.offsetTop, size: mark.offsetWidth }, look: DARK };
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(root);
    resized.observe(mark);

    let frame = 0;
    let last = performance.now();
    let level = 0;
    let formed = reduced ? 1 : 0;
    /** How far through spreading, 0 to 1. */
    let spread = 0;
    let night: Night | null = null;
    let drain: { from: Night; edge: number; wait: number; at: number } | null = null;
    /** How bright the edge is, how far its strands have swept, and how lit the bottom light is. */
    let edge = 0;
    let turn = 0;
    let lit = reduced ? 1 : 0;
    if (reduced) {
      root.dataset.night = 'full';
      root.toggleAttribute('data-over-clock', true);
      root.toggleAttribute('data-over-home', true);
    }

    /** Moves night on by one frame. */
    const moveNight = ({ width, height }: HairScene, elapsed: number) => {
      const reach = (x: number, y: number) => Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + EDGE;
      const light = { x: width / 2, y: height };
      if (!closing.current) {
        if (spread === 1) return;
        spread = Math.min(1, spread + elapsed / NIGHT);
        const { x, y } = origin.current ?? light;
        night = { x, y, radius: reach(x, y) * (1 - (1 - spread ** 1.3) ** 3) };
        if (spread === 1) root.dataset.night = 'full';
        edge = clamp(spread / 0.1) * (1 - smooth((spread - 0.6) / 0.4));
        turn += elapsed * 2.1;
      } else {
        if (!drain) {
          // Once it covers everything, it can close on the light. Before that, it carries on from where it is.
          const from = spread === 1 || !night ? { ...light, radius: reach(light.x, light.y) } : night;
          drain = { from, edge, wait: Math.max(0, formed * RETURN - 0.1), at: 0 };
          delete root.dataset.night;
        }
        drain.at += elapsed;
        const k = smooth((drain.at - drain.wait) / DRAIN);
        const { from } = drain;
        night = { x: mix(from.x, light.x, k), y: mix(from.y, light.y, k), radius: from.radius * (1 - k) };
        edge = mix(drain.edge, 0.85, clamp(k / 0.12)) * (1 - smooth((k - 0.75) / 0.25));
        turn -= elapsed * 1.6;
      }
      const { x, y, radius } = night;
      // The clock and home bar sit above the call, so they change colour as night passes behind them.
      root.toggleAttribute('data-over-clock', radius - 38 > Math.hypot(width / 2 - x, 24 - y));
      root.toggleAttribute('data-over-home', radius - 38 > Math.hypot(width / 2 - x, height - 12 - y));
      root.style.setProperty('--call-x', `${x.toFixed(1)}px`);
      root.style.setProperty('--call-y', `${y.toFixed(1)}px`);
      root.style.setProperty('--call-night', `${radius.toFixed(1)}px`);
      root.style.setProperty('--call-edge', edge.toFixed(3));
    };

    const next = (time: number) => {
      const elapsed = Math.min(0.05, Math.max(0, (time - last) / 1000));
      last = time;
      // Eased, so moving between states swells instead of jumping.
      level += (call.level() - level) * 0.16;
      if (scene && !reduced) {
        moveNight(scene, elapsed);
        const rising = spread * NIGHT >= RISE_AFTER;
        if (closing.current) formed = clamp(formed - elapsed / RETURN);
        else if (rising) {
          formed = clamp(formed + elapsed / RISE);
          lit = clamp(lit + elapsed / KINDLE);
        }
      }
      // The light goes out as the last of the night reaches it.
      const kindle = drain && night ? Math.min(smooth(lit), night.radius / 260) : smooth(lit);
      root.style.setProperty('--call-kindle', kindle.toFixed(3));
      root.style.setProperty('--voice-level', level.toFixed(3));
      // The star lights last, once the hair has come together around it.
      root.style.setProperty('--call-star', Math.min(1, Math.max(0, (formed - 0.8) / 0.2)).toFixed(3));
      root.toggleAttribute('data-formed', formed > 0.9);
      if (scene) draw(ctx, scene, { formed, level, phase: call.muted ? 'muted' : call.phase, elapsed, behind: behind.current });
      if (night && edge) drawSweep(ctx, { ...night, strength: edge, turn });
      if (drain && drain.at >= drain.wait + DRAIN) return closed.current();
      frame = window.requestAnimationFrame(next);
    };
    frame = window.requestAnimationFrame(next);
    return () => {
      window.cancelAnimationFrame(frame);
      resized.disconnect();
    };
  }, [call, reduced]);

  // Only long captions reach the tail. Short ones sit beside it.
  useLayoutEffect(() => {
    const caption = captionRef.current;
    const text = caption?.firstElementChild as HTMLElement | null;
    if (!caption || !text) return;
    const range = document.createRange();
    range.selectNodeContents(text);
    const fit = text.getBoundingClientRect().width / text.offsetWidth || 1;
    const wide = range.getBoundingClientRect().width / fit > 120;
    behind.current = wide ? { top: caption.offsetTop, bottom: caption.offsetTop + text.offsetHeight } : null;
  }, [call.caption]);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) call.pause();
      else call.resume();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [call]);

  const phase = call.muted ? 'muted' : call.phase;

  function finish() {
    if (closing.current) return;
    closing.current = true;
    onEnd(call.end());
    if (reduced) return onClosed();
    // The frame loop draws her back into the light, then the night after her.
    setLeaving(true);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      finish();
    }
  }

  const host = document.querySelector('.phone');
  if (!host) return null;

  return createPortal(
    <div
      className="stella-call"
      data-phase={phase}
      data-leaving={leaving || undefined}
      data-dev="stella.voice"
      role="dialog"
      aria-modal="true"
      aria-label="Call with Stella"
      tabIndex={-1}
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <div className="stella-call-night" aria-hidden="true" />
      <div className="stella-call-light" aria-hidden="true" />
      <div className="stella-call-edge" aria-hidden="true" />
      <canvas className="stella-call-hair" aria-hidden="true" ref={canvasRef} />
      <div className="stella-call-center">
        <button
          type="button"
          className="stella-call-mark"
          ref={markRef}
          aria-label={call.phase === 'listening' ? 'Ask the next question' : 'Stop Stella and listen'}
          onClick={() => call.interrupt()}
        >
          <span className="stella-call-glow">
            <span />
          </span>
          <span className="stella-call-halo" />
          <span className="stella-call-star">
            <span className="stella-call-glint" />
            <GoldStar />
          </span>
        </button>
        <p className="stella-call-caption" aria-live="polite" ref={captionRef}>
          {/* Keyed, so each new caption plays its entrance. */}
          <span key={call.caption}>{call.caption}</span>
        </p>
      </div>
      <div className="stella-call-actions">
        <button type="button" className="stella-call-btn" aria-pressed={call.muted} aria-label={call.muted ? 'Unmute' : 'Mute'} onClick={() => call.setMuted(!call.muted)}>
          {call.muted ? <Icons.micOff size={22} /> : <Icons.mic size={22} />}
        </button>
        <button type="button" className="stella-call-btn is-end" aria-label="End call" onClick={finish}>
          <Icons.close size={22} />
        </button>
      </div>
    </div>,
    host,
  );
}
