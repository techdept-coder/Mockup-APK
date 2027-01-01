import { readableOn } from './brand';
import type { SalonTheme } from './types';

/**
 * Stands in for reading a salon's website. Nothing is fetched: the address picks one of these, so the same address
 * always gives the same colours. The first colour in each is the one Pulse starts with.
 */
export const SAMPLE_PALETTES: ReadonlyArray<readonly string[]> = [
  ['#0F5C4C', '#D9A441', '#7FB5A2'],
  ['#A3324F', '#F0B8C4', '#3B1F2B'],
  ['#F5C518', '#1F1F23', '#A9551B'],
  ['#1F5FBF', '#F28C6A', '#9CC3EC'],
  ['#F4B8CB', '#8C2F55', '#C9A66B'],
  ['#6B3FA0', '#E8B04A', '#C7B2E3'],
  ['#1E1E22', '#C9A24B', '#A9ACB3'],
  ['#B3401F', '#F2D3A2', '#2F4B45'],
];

/** "tantrumhair.com.au" from whatever was typed, or null when it isn't a web address. */
export function websiteHost(value: string): string | null {
  const host = value
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#:].*$/, '');
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ? host : null;
}

export function samplePalette(host: string): readonly string[] {
  let hash = 2166136261;
  for (const letter of host) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  return SAMPLE_PALETTES[hash % SAMPLE_PALETTES.length]!;
}

/** "#0F5C4C" from a typed colour, with or without the #, or null while it is unfinished. */
export function hexColor(typed: string): string | null {
  const code = typed.trim().replace(/^#/, '');
  return /^[0-9a-f]{6}$/i.test(code) ? `#${code.toUpperCase()}` : null;
}

/** The same colour, deeper, for the far end of a gradient. Pale colours move less, so dark text still suits both ends. */
export function secondColor(hex: string): string {
  // Spark's own pair.
  if (hex.toUpperCase() === '#5251D4') return '#121672';
  const share = readableOn(hex) === '#ffffff' ? 0.55 : 0.82;
  const parts = [1, 3, 5].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * share));
  return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

export function themeFromColor(color: string, applyTo: SalonTheme['applyTo'], angle = 135): SalonTheme {
  return {
    mode: 'GRADIENT',
    color,
    gradient: { angle, stops: [{ color, position: 0 }, { color: secondColor(color), position: 100 }] },
    applyTo,
  };
}

/** Whether two themes look the same: fill, colours and direction. */
export function sameLook(a: SalonTheme, b: SalonTheme): boolean {
  const look = ({ mode, color, gradient }: SalonTheme) =>
    [mode, color, ...(mode === 'GRADIENT' ? [gradient?.angle, gradient?.stops.at(-1)?.color] : [])].join().toLowerCase();
  return look(a) === look(b);
}
