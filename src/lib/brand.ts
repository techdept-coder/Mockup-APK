import type { SalonTheme } from './types';

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableOn(hex: string): string {
  return luminance(hex) > 0.28 ? '#121672' : '#ffffff';
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The same hue at another lightness, 0 to 1. Pale colours keep their colour as they darken, instead of turning brown. */
function atLightness(rgb: [number, number, number], lightness: number): string {
  const parts = rgb.map((c) => c / 255);
  const [high, low] = [Math.max(...parts), Math.min(...parts)];
  const spread = high - low;
  const middle = (high + low) / 2;
  // Near-white and near-black have almost no colour to keep.
  const strength = spread ? (spread / (1 - Math.abs(2 * middle - 1))) * Math.min(1, spread / 0.12) : 0;
  const reach = strength * (1 - Math.abs(2 * lightness - 1));
  return `#${parts
    .map((c) => Math.round(Math.min(1, Math.max(0, lightness + (spread ? ((c - middle) / spread) * reach : 0))) * 255))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Darkens or lightens a colour, only as far as needed for text in `ink` to stay readable on it, or it on `ink`. */
function readableStop(hex: string, ink: string, least = 6): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const end = ink === '#ffffff' ? 0 : 1;
  const start = (Math.max(...rgb) + Math.min(...rgb)) / 510;
  for (let step = 0; step < 40; step += 1) {
    const mixed = step ? atLightness(rgb, start + ((end - start) * step) / 40) : hex;
    // 6:1 leaves room for the panel's softer text and its translucent pill to stay above 4.5:1.
    if (contrast(mixed, ink) >= least) return mixed;
  }
  return end === 0 ? '#000000' : '#ffffff';
}

/** One text colour that suits both ends of a gradient, with each end moved only as far as that text needs. */
function readablePair(from: string, to: string, least?: number): { from: string; to: string; ink: string } {
  const worst = (ink: string) => Math.min(contrast(from, ink), contrast(to, ink));
  const ink = worst('#ffffff') >= worst('#121672') ? '#ffffff' : '#121672';
  return { from: readableStop(from, ink, least), to: readableStop(to, ink, least), ink };
}

/** Up and down use a paler tint, then the text colour, when they would be hard to read on the panel. */
function panelVars({ from, to, ink }: ReturnType<typeof readablePair>): Record<string, string> {
  const accent = (...tints: string[]) => tints.find((tint) => [from, to].every((stop) => contrast(stop, tint) >= 4.5)) ?? ink;
  return {
    '--panel-from': from,
    '--panel-to': to,
    '--panel-ink': ink,
    '--panel-up': accent('#ffc86b', '#ffe0a3'),
    '--panel-down': accent('#ffb8e2', '#ffd6ee'),
  };
}

/** The two ends of a theme. A solid colour is the same at both. */
function endsOf({ mode, color, gradient }: SalonTheme): [string, string] {
  const stops = mode === 'GRADIENT' && gradient ? gradient.stops : [];
  return [stops[0]?.color ?? color, stops.at(-1)?.color ?? color];
}

/** Whether the panel had to move a chosen colour far enough to notice, so its text can be read. */
export function isAdjusted(theme: SalonTheme): boolean {
  const [from, to] = endsOf(theme);
  const panel = readablePair(from, to);
  const moved = (a: string, b: string) => {
    const [x, y] = [hexToRgb(a), hexToRgb(b)];
    return x && y ? x.reduce((sum, c, i) => sum + Math.abs(c - y[i]!), 0) : 0;
  };
  return moved(from, panel.from) > 45 || moved(to, panel.to) > 45;
}

/** The lightest surface salon highlights sit on in dark mode: --surface in theme/tokens.css. */
const DARK_SURFACE = '#151519';

/** Highlights on dark cards: light enough to read as text, or deep enough to sit behind white text and still show. */
function darkHighlights(stops: [string, string], onWhite: string): Record<string, string> {
  const text = stops.find((stop) => contrast(stop, DARK_SURFACE) >= 6.2) ?? readableStop(stops[0], DARK_SURFACE, 6.2);
  const fill = readableStop(onWhite, DARK_SURFACE, 2.4);
  return { '--accent': text, '--chart-line': text, '--accent-fill': fill, '--selected': fill };
}

export function brandVars(theme: SalonTheme | null, dark = false): Record<string, string> {
  if (!theme || theme.mode === 'IMAGE') return {};
  const [from, to] = endsOf(theme);
  const angle = theme.gradient?.angle ?? 135;
  const vars: Record<string, string> = {};
  if (theme.applyTo.includes('header')) {
    const panel = readablePair(from, to);
    const { ink } = panel;
    Object.assign(vars, panelVars(panel));
    vars['--hero-from'] = panel.from;
    vars['--hero-to'] = panel.to;
    vars['--hero-ink'] = ink;
    vars['--hero-ink-muted'] = ink === '#ffffff' ? 'rgba(255,255,255,0.86)' : '#3d4274';
    vars['--hero-chip'] = ink === '#ffffff' ? `rgba(255,255,255,${dark ? 0.14 : 0.16})` : 'rgba(18,22,114,0.10)';
  }
  if (theme.applyTo.includes('buttons')) {
    const button = readablePair(from, to, 4.6);
    vars['--button-from'] = button.from;
    vars['--button-to'] = button.to;
    vars['--text-on-button'] = button.ink;
  }
  if (theme.applyTo.includes('highlights')) {
    // Used for text and lines on white, and behind white text, where a pale brand colour would vanish.
    // When only the second colour is strong enough as it is, that one is used.
    const strong = [from, to].find((stop) => contrast(stop, '#ffffff') >= 5.4);
    const onWhite = strong ?? readableStop(from, '#ffffff', 5.4);
    vars['--accent'] = onWhite;
    vars['--accent-fill'] = onWhite;
    vars['--selected'] = onWhite;
    vars['--chart-line'] = onWhite;
    vars['--text-on-selected'] = '#ffffff';
    if (dark) Object.assign(vars, darkHighlights([from, to], onWhite));
  }
  vars['--hero-angle'] = `${angle}deg`;
  return vars;
}
