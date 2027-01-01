import { useId } from 'react';

import { STAR_GOLD, STAR_PATH } from '../lib/stellaHair';

/** The logo's gold star, placed where it sits in the logo's square. */
export function GoldStar({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="38" y1="0" x2="65" y2="0">
        {STAR_GOLD.map((color, i) => (
          <stop key={color} offset={i / (STAR_GOLD.length - 1)} stopColor={color} />
        ))}
      </linearGradient>
      <path d={STAR_PATH} fill={`url(#${id})`} />
    </svg>
  );
}
