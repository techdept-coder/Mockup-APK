import { useState } from 'react';

import { isAdjusted } from '../lib/brand';
import { hexColor, secondColor } from '../lib/sampleBrand';
import type { SalonTheme } from '../lib/types';

const DIRECTIONS = [
  { angle: 135, label: 'Diagonal, down' },
  { angle: 180, label: 'Top to bottom' },
  { angle: 90, label: 'Left to right' },
  { angle: 45, label: 'Diagonal, up' },
];

/** A colour to pick or type. What is typed only counts once it is a whole colour. */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div className="gradient-color">
      <span aria-hidden="true">{label}</span>
      <div>
        <input type="color" aria-label={label} value={value.toLowerCase()} onChange={(event) => onChange(event.target.value)} />
        <input
          type="text"
          aria-label={`${label} code`}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          value={typed ?? value.toUpperCase()}
          onChange={(event) => {
            setTyped(event.target.value);
            const color = hexColor(event.target.value);
            if (color) onChange(color);
          }}
          onBlur={() => setTyped(null)}
        />
      </div>
    </div>
  );
}

/** Solid or gradient, its colours and its direction. Each change is passed on straight away. */
export function GradientControl({ theme, onChange, pickMode = true }: { theme: SalonTheme; onChange: (theme: SalonTheme) => void; pickMode?: boolean }) {
  const isGradient = theme.mode === 'GRADIENT';
  const angle = theme.gradient?.angle ?? 135;
  const second = theme.gradient?.stops.at(-1)?.color ?? secondColor(theme.color);

  // The second colour and direction are kept while Solid is on, so switching back returns to them.
  const change = (next: { mode?: SalonTheme['mode']; color?: string; second?: string; angle?: number }) => {
    const color = next.color ?? theme.color;
    onChange({
      ...theme,
      mode: next.mode ?? theme.mode,
      color,
      gradient: {
        angle: next.angle ?? angle,
        stops: [
          { color, position: 0 },
          { color: next.second ?? second, position: 100 },
        ],
      },
    });
  };

  return (
    <div className="gradient-control">
      {pickMode ? (
        <div className="gradient-mode" role="group" aria-label="Fill">
          {(['SOLID', 'GRADIENT'] as const).map((mode) => (
            <button key={mode} type="button" aria-pressed={theme.mode === mode} onClick={() => change({ mode })}>
              {mode === 'SOLID' ? 'Solid' : 'Gradient'}
            </button>
          ))}
        </div>
      ) : null}
      <div className="gradient-colors">
        <ColorField label="Colour 1" value={theme.color} onChange={(color) => change({ color })} />
        {isGradient ? <ColorField label="Colour 2" value={second} onChange={(color) => change({ second: color })} /> : null}
      </div>
      {isGradient ? (
        <div className="gradient-directions" role="group" aria-label="Direction">
          {DIRECTIONS.map((direction) => (
            <button key={direction.angle} type="button" aria-label={direction.label} aria-pressed={angle === direction.angle} onClick={() => change({ angle: direction.angle })}>
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ rotate: `${direction.angle}deg` }}
                aria-hidden="true"
              >
                <path d="M12 20V4" />
                <path d="M6 10l6-6 6 6" />
              </svg>
            </button>
          ))}
        </div>
      ) : null}
      {isAdjusted(theme) ? <p role="status">Softened so text stays easy to read.</p> : null}
    </div>
  );
}
