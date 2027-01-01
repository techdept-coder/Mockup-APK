import type { VoicePhase } from './voiceCall';

/*
 * The Spark S, drawn as hair. On a call, Stella is a genie whose smoke is hair: strands rise from a light at the bottom
 * of the screen and come together as the S, with a tail still running down to the light. Everywhere else it is the S
 * alone, gathering from loose strands around it. This only draws. StellaCall.tsx and StellaStar.tsx decide when.
 */

type Point = [number, number];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export interface HairScene {
  width: number;
  height: number;
  /** Where the logo sits, as a square. */
  mark: { x: number; y: number; size: number };
  look: Look;
}

export interface HairMoment {
  /** 0 is all in the light at the bottom, 1 is fully formed. */
  formed: number;
  /** 0 to 1. */
  level: number;
  phase: VoicePhase | 'muted';
  /** Seconds since the last frame. */
  elapsed: number;
  /** Words the tail passes behind, where it fades so they stay easy to read. */
  behind?: { top: number; bottom: number } | null;
}

/** An edge of the S, traced from the brand's S and spaced evenly. 100 is the logo's full width. */
const edge = (points: string): Point[] => points.split(' ').map((pair) => pair.split(',').map(Number) as Point);

/** The lower half grows from the tail to the star, and the upper half from the star to the top tip. */
const HALVES = [
  {
    from: edge(
      '9.5,96.9 12.5,94.6 15.9,92.7 19.4,91.3 23.2,90.4 26.9,89.8 30.8,89.4 34.6,89.3 38.5,89.1 42.3,89.1 46.1,89.2 50,89.2 53.8,89 57.7,88.6 61.5,88 65.2,87.1 68.9,86 72.4,84.5 75.8,82.7 79,80.5 81.8,77.9 84.3,75 86.3,71.7 87.7,68.1 88.5,64.4 88.3,60.6 87.3,56.9 85.4,53.5 82.9,50.6 80,48.1 76.8,46 73.3,44.3 69.7,42.9 66.1,41.8 62.4,40.5 59.1,38.6',
    ),
    to: edge(
      '9.5,96.9 10,93.9 10.9,91 12.2,88.3 13.8,85.8 15.7,83.4 17.8,81.3 20.2,79.4 22.7,77.8 25.4,76.4 28.2,75.2 31,74.2 34,73.5 36.9,72.9 39.9,72.5 42.9,72.2 45.9,71.7 48.9,71.3 51.9,70.8 54.8,70.1 57.7,69.3 60.5,68.3 63.3,67.1 65.9,65.6 68.4,63.8 70.6,61.7 72.4,59.4 73.6,56.6 73,53.7 70.9,51.6 68.5,49.8 66.1,47.9 63.8,45.9 61.8,43.7 60.1,41.2 59.1,38.6',
    ),
    fade: [59.1, 38.6] as Point,
    flow: [0.34, 0.74] as Point,
  },
  {
    from: edge(
      '33.6,65.7 36.1,63.8 34.9,61.2 32.4,59.2 29.8,57.4 27.3,55.4 25.6,52.8 25.9,49.7 27.8,47.1 30.1,45 32.7,43.3 35.5,41.8 38.4,40.5 41.3,39.3 44.3,38.3 47.4,37.4 50.5,36.7 53.5,36 56.7,35.5 59.8,35 62.9,34.4 66,33.8 69.1,33.1 72.1,32.1 75,31 77.9,29.6 80.5,27.9 83,26 85.3,23.8 87.2,21.3 88.8,18.5 89.9,15.6 90.5,12.5 90.7,9.3 90.3,6.2 89.4,3.1',
    ),
    to: edge(
      '33.6,65.7 30.1,64.8 26.6,63.9 23.2,62.5 20.1,60.7 17.3,58.4 15,55.6 13.4,52.4 12.7,48.9 12.8,45.3 13.7,41.7 15,38.4 16.9,35.3 19.1,32.4 21.6,29.8 24.3,27.4 27.2,25.3 30.3,23.4 33.6,21.8 36.9,20.4 40.3,19.2 43.8,18.3 47.4,17.7 51,17.2 54.6,16.8 58.2,16.5 61.8,16.2 65.4,15.9 69,15.5 72.5,14.9 76,14 79.4,12.7 82.6,10.9 85.4,8.7 87.6,5.8 89.4,3.1',
    ),
    fade: [33.6, 65.7] as Point,
    flow: [0.6, 1] as Point,
  },
];

const ROOT: Point = [9.5, 96.9];
/** The star's middle, as a share of the logo. */
export const STAR: Point = [0.514, 0.5325];
/** The gold star, on the same scale as the edges. Its tips are where the brand's are, and its waist is slimmer. */
export const STAR_PATH = 'M51.5 38.7Q52.1 52.8 66.2 53.4Q52.1 54 51.5 68.1Q50.9 54 36.8 53.4Q50.9 52.8 51.5 38.7Z';
/** Its gold, from the left tip to the right. */
export const STAR_GOLD = ['#fdd980', '#f1bf59', '#da9c38'] as const;

export interface Look {
  body: [string, string];
  /** Colour, width and how many in every hundred strands. */
  strands: [color: string, width: number, share: number][];
  shine: string;
  /** The star's light on her hair. Gold over indigo turns grey, so light mode uses a rosier one. */
  warm: [color: string, strength: number];
}

export const DARK: Look = {
  body: ['#a3a1f4', '#b9b7fb'],
  strands: [
    ['#c9c8ff', 1.3, 34],
    ['#e6e5ff', 0.9, 20],
    ['#8a88ea', 1.1, 20],
    ['#6b69d2', 0.9, 12],
    ['#f2a2dc', 0.9, 8],
    ['#ffd48a', 0.8, 6],
  ],
  shine: '#ffffff',
  warm: ['#ffba50', 1],
};

export const LIGHT: Look = {
  body: ['#5251d4', '#121672'],
  strands: [
    ['#4544c6', 1.3, 32],
    ['#7675ee', 0.9, 22],
    ['#2a299c', 1.1, 20],
    ['#10135f', 1, 14],
    ['#e254b4', 0.8, 7],
    ['#ffb94d', 0.8, 5],
  ],
  shine: '#b9b8ff',
  warm: ['#ff8f86', 0.62],
};

/** A mix of two #rrggbb colours. */
function blend(a: string, b: string, k: number): string {
  const [x, y] = [parseInt(a.slice(1), 16), parseInt(b.slice(1), 16)];
  return `#${[16, 8, 0].map((shift) => Math.round(mix((x >> shift) & 255, (y >> shift) & 255, k)).toString(16).padStart(2, '0')).join('')}`;
}

/** Hair in one colour, with the panel showing through as its shading. Both are #rrggbb. */
export function inkLook(ink: string, panel: string): Look {
  return {
    body: [blend(ink, panel, 0.2), blend(ink, panel, 0.1)],
    strands: [
      [ink, 1.3, 34],
      [blend(ink, panel, 0.12), 0.9, 20],
      [blend(ink, panel, 0.3), 1.1, 20],
      [blend(ink, panel, 0.46), 0.9, 12],
      [blend(ink, panel, 0.22), 0.9, 8],
      [blend(ink, panel, 0.38), 0.8, 6],
    ],
    shine: ink,
    warm: ['#ffba50', 0.7],
  };
}

const PLAIN = inkLook('#ffffff', '#5251d4');
/** Spark's own white logo. */
export const WHITE: Look = { ...PLAIN, strands: [...PLAIN.strands.slice(0, 4), ['#f2a2dc', 0.9, 8], ['#ffd48a', 0.8, 6]] };

interface Motion {
  /** How far the whole S drifts, how far single strands stray, how fast, and how much her voice moves it. */
  sway: number;
  loose: number;
  speed: number;
  voice: number;
}

const MOTION: Record<VoicePhase | 'muted', Motion> = {
  connecting: { sway: 0.8, loose: 0.7, speed: 1.3, voice: 0 },
  listening: { sway: 0.8, loose: 0.45, speed: 0.75, voice: 0 },
  thinking: { sway: 1, loose: 2.3, speed: 2.3, voice: 0 },
  speaking: { sway: 0.7, loose: 0.7, speed: 1.3, voice: 1 },
  muted: { sway: 0.15, loose: 0.12, speed: 0.25, voice: 0 },
};

interface Strand {
  /** 0 lower half, 1 upper half, 2 tail. */
  part: 0 | 1 | 2;
  /** Place across the width, 0 to 1. */
  across: number;
  color: number;
  phase: number;
  delay: number;
  /** How far past the tip a loose end runs. */
  extra: number;
}

const TAIL_STRANDS = 30;

/** Small logos get fewer, thicker strands, so they still read as an S. */
interface Detail {
  /** Strands in each half. */
  strands: number;
  /** Points along each strand. */
  steps: number;
  thick: number;
  /** How many of the upper strands have a loose end, 0 to 1. */
  wisps: number;
}

const FULL: Detail = { strands: 46, steps: 24, thick: 1, wisps: 0.5 };
const HALF: Detail = { strands: 22, steps: 16, thick: 1.15, wisps: 0.4 };
const FEW: Detail = { strands: 8, steps: 12, thick: 1, wisps: 0 };
const detailFor = (size: number) => (size >= 80 ? FULL : size >= 36 ? HALF : FEW);

/** The same "random" numbers every time, so she always has the same hair. */
function seeded(seed: number) {
  let n = seed;
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}

function makeStrands(detail: Detail, tail: boolean): Strand[] {
  const random = seeded(20270101);
  const shares = DARK.strands.flatMap(([, , share], color) => Array<number>(share).fill(color));
  const strand = (part: Strand['part'], i: number, count: number): Strand => ({
    part,
    across: clamp((i + 0.2 + random() * 0.6) / count),
    color: shares[Math.floor(random() * shares.length)]!,
    phase: random() * Math.PI * 2,
    delay: random() * 0.2,
    extra: part === 1 && random() < detail.wisps ? 0.05 + random() * 0.2 : 0,
  });
  return [
    ...(tail ? Array.from({ length: TAIL_STRANDS }, (_, i) => strand(2, i, TAIL_STRANDS)) : []),
    ...Array.from({ length: detail.strands }, (_, i) => strand(0, i, detail.strands)),
    ...Array.from({ length: detail.strands }, (_, i) => strand(1, i, detail.strands)),
  ];
}

function along(points: Point[], t: number): Point {
  const at = clamp(t) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(at));
  const [a, b] = [points[i]!, points[i + 1]!];
  return [mix(a[0], b[0], at - i), mix(a[1], b[1], at - i)];
}

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** A smooth line through points, added to a path. */
function curve(path: Path2D, points: Point[], join = false) {
  const first = points[0]!;
  if (join) path.lineTo(first[0], first[1]);
  else path.moveTo(first[0], first[1]);
  for (let i = 1; i < points.length - 1; i += 1) {
    const [a, b] = [points[i]!, points[i + 1]!];
    path.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  const last = points[points.length - 1]!;
  path.lineTo(last[0], last[1]);
}

/** With `still`, she holds one pose, for reduced motion and print. Without `tail`, it is the S alone. */
export function createHair({ still = false, tail: hasTail = true }: { still?: boolean; tail?: boolean } = {}) {
  let detail: Detail | null = null;
  let strands: Strand[] = [];
  const now: Motion = still ? { sway: 0, loose: 0.1, speed: 0, voice: 0 } : { ...MOTION.connecting };
  let clock = 4;
  let voiceClock = 0;
  let hush = 0;
  let hushAt = { top: 0, bottom: 1 };

  return function draw(ctx: CanvasRenderingContext2D, scene: HairScene, moment: HairMoment) {
    const { width, height, mark, look } = scene;
    const { size } = mark;
    const formed = clamp(moment.formed);
    const wanted = detailFor(size);
    if (wanted !== detail) {
      detail = wanted;
      strands = makeStrands(wanted, hasTail);
    }
    const { steps, thick } = wanted;

    if (!still) {
      // Each state is eased into, so nothing jumps.
      const ease = 1 - Math.exp(-moment.elapsed * 4);
      const next = MOTION[moment.phase];
      for (const key of ['sway', 'loose', 'speed', 'voice'] as const) now[key] = mix(now[key], next[key], ease);
      clock += moment.elapsed * now.speed;
      voiceClock += moment.elapsed * 7;
    }
    if (moment.behind) hushAt = moment.behind;
    hush = mix(hush, moment.behind ? 1 : 0, still ? 1 : 1 - Math.exp(-moment.elapsed * 7));

    const voice = now.voice * moment.level;
    /** How the whole S moves at a point along the flow, from 0 at the light to 1 at the top tip. */
    const drift = (flow: number): Point => {
      const reach = (size / 100) * now.sway * (0.4 + 0.9 * flow * flow);
      const swell = (size / 100) * 3.4 * voice * (0.5 + 0.5 * flow);
      return [
        Math.sin(clock * 1.1 - flow * 5) * reach + Math.sin(voiceClock - flow * 12) * swell * 0.7,
        Math.sin(clock * 0.8 - flow * 4 + 1.3) * reach * 0.8 + Math.cos(voiceClock - flow * 12) * swell,
      ];
    };
    const place = ([x, y]: Point): Point => [mark.x + (x / 100) * size, mark.y + (y / 100) * size];

    const middle = mark.x + size / 2;
    const floor = height + 14;
    const root = place(ROOT);
    const gap = floor - root[1];

    const tail = (strand: Strand, t: number): Point => {
      const [a, b, c, d] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
      const bend = Math.min(size * 0.55, gap * 0.5);
      const x = a * middle + b * (middle + bend) + c * (root[0] - bend * 0.9) + d * root[0];
      const y = a * floor + b * (floor - gap * 0.36) + c * (root[1] + gap * 0.4) + d * root[1];
      const sway = Math.sin(Math.PI * t) * size * 0.035 * now.sway * Math.sin(clock * 1.2 - t * 6);
      const spread = (strand.across - 0.5) * size * (0.09 * (1 - t) + 0.13 * Math.sin(Math.PI * t) ** 1.5);
      const own = Math.sin(Math.PI * t) * size * 0.014 * (0.5 + now.loose) * Math.sin(clock * 0.9 + strand.phase - t * 7);
      const swell = Math.sin(Math.PI * t) * size * 0.05 * voice * Math.sin(voiceClock - t * 4);
      const [dx, dy] = drift(0.34);
      return [x + sway + spread + own + swell + dx * t, y + dy * t];
    };

    const inHalf = (strand: Strand, t: number): Point => {
      const half = HALVES[strand.part as 0 | 1]!;
      // Kept just inside the edges, so a strand's own thickness doesn't fatten the logo.
      const across = mix(0.035, 0.965, clamp(strand.across + Math.sin(t * 5 + strand.phase) * 0.06));
      const [a, b] = [along(half.from, t), along(half.to, t)];
      const point = place([mix(a[0], b[0], across), mix(a[1], b[1], across)]);
      const [dx, dy] = drift(mix(half.flow[0], half.flow[1], Math.min(1, t)));
      // Strands stray most at the outside and towards the tips.
      const rim = Math.abs(across - 0.5) * 2;
      const stray = (size / 100) * now.loose * (0.35 + 1.5 * rim ** 3) * Math.sin(Math.PI * clamp(t)) * Math.sin(clock * 1.3 + strand.phase - t * 8);
      point[0] += dx + stray * 0.6;
      point[1] += dy + stray;
      if (t > 1) {
        // Loose ends leave the tip together, then curl back over her like a wisp of smoke.
        const past = (t - 1) * size * 1.25;
        const bend = past / (size * 0.3);
        const float = Math.sin(clock * 0.9 - bend * 2.2) * past * 0.16 + Math.sin(clock * 1.2 + strand.phase) * past * 0.07 * (1 + now.loose);
        point[0] += past * (0.42 - 0.62 * bend) + (strand.across - 0.5) * past * 0.5 + float;
        point[1] -= past * (0.9 - 0.16 * bend) - (strand.across - 0.5) * past * 0.2;
      }
      return point;
    };

    /** The stream of hair she rises in, curling like smoke from a lamp. */
    const smoke = (strand: Strand, q: number): Point => {
      const reach = size * (0.03 + 0.27 * q);
      return [
        middle + Math.sin(q * 7.5 - clock * 1.6 + Math.sin(strand.phase) * 0.35) * reach + (strand.across - 0.5) * size * (0.05 + 0.3 * q),
        mix(floor, mark.y - size * 0.04, q) + Math.cos(strand.phase + q * 6) * size * 0.05 * q,
      ];
    };

    /** Without the light, they start as a loose ring of hair winding in around the logo. */
    const ring = (strand: Strand, q: number): Point => {
      const turn = strand.phase + clock * 1.1 + q * 2.6;
      const reach = size * (0.5 - 0.14 * q + 0.05 * Math.sin(strand.phase * 3 + q * 5) + (strand.across - 0.5) * 0.1);
      return [middle + Math.cos(turn) * reach, mark.y + size * 0.5 + Math.sin(turn) * reach * 0.86];
    };
    const loose = hasTail ? smoke : ring;

    const line = (strand: Strand): Point[] => {
      const own = clamp((formed - strand.delay) / 0.8);
      const head = 1 - (1 - clamp(own / 0.62)) ** 3;
      const length = strand.part === 2 ? 1 : 0.72;
      return Array.from({ length: steps + 1 }, (_, i) => {
        const s = i / steps;
        const settle = smooth((own - 0.36 - 0.14 * (1 - s)) / 0.5);
        const end = settle > 0 ? (strand.part === 2 ? tail(strand, s) : inHalf(strand, s * (1 + strand.extra))) : null;
        if (end && settle === 1) return end;
        const start = loose(strand, head * (1 - (1 - s) * length));
        if (!end) return start;
        const curl = Math.sin(Math.PI * settle) * size * 0.12;
        return [mix(start[0], end[0], settle) + Math.sin(strand.phase + s * 5) * curl, mix(start[1], end[1], settle) + Math.cos(strand.phase + s * 5) * curl];
      });
    };

    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = hasTail ? 1 : smooth(formed / 0.3);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // A band of light that travels slowly through the hair.
    const shineAt = still ? 0.45 : 0.24 + 0.4 * (0.5 - 0.5 * Math.cos(clock * 0.45));
    /** Fades at the star end as the logo does, and past the top tip, where loose ends thin out. */
    const halfStyle = (part: 0 | 1, color: string, alpha: number, shine: string | null) => {
      const [x, y] = place(HALVES[part]!.fade);
      const style = ctx.createRadialGradient(x, y, 0, x, y, size * 1.15);
      // Until she has formed, strands are still passing through here on their way up.
      const low = mix(alpha, alpha * 0.24, smooth((formed - 0.7) / 0.3));
      style.addColorStop(0, rgba(color, low));
      style.addColorStop(0.113, rgba(color, alpha));
      if (shine) {
        style.addColorStop(shineAt - 0.1, rgba(color, alpha));
        style.addColorStop(shineAt, rgba(shine, alpha));
        style.addColorStop(shineAt + 0.07, rgba(color, alpha));
      }
      style.addColorStop(0.74, rgba(color, alpha));
      style.addColorStop(1, rgba(color, part === 1 ? 0 : alpha));
      return style;
    };
    const tailStyle = (color: string, alpha: number) => {
      const style = ctx.createLinearGradient(0, 0, 0, height);
      // Low, because strands overlap and add up.
      const quiet = alpha * mix(1, 0.14, hush);
      const stop = (y: number, a: number) => style.addColorStop(clamp(y / height), rgba(color, a));
      stop(0, alpha);
      stop(hushAt.top - 22, alpha);
      stop(hushAt.top, quiet);
      stop(hushAt.bottom, quiet);
      stop(Math.min(height * 0.96, hushAt.bottom + 26), alpha);
      stop(height, alpha * 0.45);
      return style;
    };

    // Solid hair underneath, so the S always reads as the logo.
    const solid = smooth((formed - 0.74) / 0.26);
    if (solid > 0) {
      for (const part of [0, 1] as const) {
        const half = HALVES[part]!;
        const moved = (points: Point[]) =>
          points.map((point, i) => {
            const [x, y] = place(point);
            const [dx, dy] = drift(mix(half.flow[0], half.flow[1], i / (points.length - 1)));
            return [x + dx, y + dy] as Point;
          });
        const body = new Path2D();
        curve(body, moved(half.from));
        curve(body, moved(half.to).reverse(), true);
        body.closePath();
        const [x, y] = place(half.fade);
        const fade = ctx.createRadialGradient(x, y, 0, x, y, size);
        // The brand's own shading, dark to the right in light mode. The right-hand side is far from one star end and near the other.
        const [near, far] = part === 1 ? look.body : [look.body[1], look.body[0]];
        fade.addColorStop(0, rgba(near, 0.24 * solid));
        fade.addColorStop(0.13, rgba(near, solid));
        fade.addColorStop(0.85, rgba(far, solid));
        ctx.fillStyle = fade;
        ctx.fill(body);
      }
    }

    // Smoke between the strands of the tail, so it is one lock of hair and not loose threads.
    const wisp = hasTail ? smooth((formed - 0.7) / 0.3) : 0;
    if (wisp > 0) {
      const side = (across: number) => Array.from({ length: steps + 1 }, (_, i) => tail({ part: 2, across, color: 0, phase: 0, delay: 0, extra: 0 }, i / steps));
      const lock = new Path2D();
      curve(lock, side(0));
      curve(lock, side(1).reverse(), true);
      lock.closePath();
      ctx.fillStyle = tailStyle(look.body[0], 0.34 * wisp);
      ctx.fill(lock);
    }

    // One path for each colour in each part keeps this to a few strokes a frame.
    const paths = new Map<number, Path2D>();
    for (const strand of strands) {
      const key = strand.part * 10 + strand.color;
      let path = paths.get(key);
      if (!path) paths.set(key, (path = new Path2D()));
      curve(path, line(strand));
    }
    const scale = Math.max(0.75, size / 184);
    for (const [key, path] of paths) {
      const part = Math.floor(key / 10) as Strand['part'];
      const [color, line] = look.strands[key % 10]!;
      ctx.lineWidth = line * thick * scale;
      ctx.strokeStyle = part === 2 ? tailStyle(color, 0.8) : halfStyle(part, color, 0.85, look.shine);
      ctx.stroke(path);
    }

    // The star's gold falling on the hair around it, and nowhere else.
    const lit = smooth((formed - 0.8) / 0.2) * (moment.phase === 'muted' ? 0.3 : 0.75 + moment.level * 0.35);
    if (lit > 0) {
      const [x, y] = [mark.x + size * STAR[0], mark.y + size * STAR[1]];
      const gold = ctx.createRadialGradient(x, y, size * 0.08, x, y, size * 0.36);
      const color = look.warm[0];
      // On the smallest logos it would reach most of the S.
      const strength = look.warm[1] * (size < 36 ? 0.45 : 1);
      gold.addColorStop(0, rgba(color, Math.min(0.9, 0.8 * lit * strength)));
      gold.addColorStop(0.45, rgba(color, 0.26 * lit * strength));
      gold.addColorStop(1, rgba(color, 0));
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = gold;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      ctx.globalCompositeOperation = 'source-over';
    }
  };
}

/** A few fine strands swept along the edge of a circle, as the night of a call spreads or drains. */
export function drawSweep(ctx: CanvasRenderingContext2D, { x, y, radius, strength, turn }: { x: number; y: number; radius: number; strength: number; turn: number }) {
  if (strength <= 0 || radius <= 0) return;
  const random = seeded(7919);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalAlpha = strength;
  for (let i = 0; i < 18; i += 1) {
    const [color, thick] = DARK.strands[i % DARK.strands.length]!;
    const start = random() * Math.PI * 2 + turn * (0.7 + random() * 0.9);
    const span = 0.7 + random() * 1.1;
    const inset = (random() - 0.35) * 46;
    const phase = random() * 6;
    const path = new Path2D();
    const points = Array.from({ length: 29 }, (_, step): Point => {
      const s = step / 28;
      const reach = Math.max(0, radius - inset + Math.sin(s * 5 + phase + turn * 3) * Math.min(13, radius * 0.1));
      return [x + Math.cos(start + s * span) * reach, y + Math.sin(start + s * span) * reach];
    });
    curve(path, points);
    // Thins out at both ends.
    const fade = ctx.createConicGradient(start, x, y);
    fade.addColorStop(0, rgba(color, 0));
    fade.addColorStop(span / Math.PI / 4, rgba(color, 0.95));
    fade.addColorStop(span / Math.PI / 2, rgba(color, 0));
    ctx.strokeStyle = fade;
    ctx.lineWidth = thick * 1.3;
    ctx.stroke(path);
  }
  ctx.restore();
}
