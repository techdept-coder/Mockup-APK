import type { CSSProperties, ReactNode } from 'react';

import { StellaStar } from './StellaStar';

/**
 * Every wait in the app. With a `value` from 0 to 1 the hair forms the logo as the work gets done, and the star lights
 * at the end. Without one her strands stay loose, as when Stella thinks. Only give it a `value` when progress is known.
 */
export function HairLoader({
  label,
  steps,
  value,
  size = 64,
  tone = 'auto',
  percent = false,
  children,
}: {
  /** What is being waited for. Shown when there is no `value`, and always read out. */
  label: string;
  /** Named one after another under the logo as `value` rises. */
  steps?: readonly string[];
  value?: number;
  size?: number;
  tone?: 'auto' | 'white';
  /** Shows the percentage too. */
  percent?: boolean;
  /** Sits between the logo and the words. */
  children?: ReactNode;
}) {
  const style = { '--loader': `${size}px` } as CSSProperties;
  if (value === undefined) {
    return (
      <div className="hair-loader" role="status" style={style}>
        <StellaStar tone={tone} thinking />
        {children}
        <p>{label}</p>
      </div>
    );
  }
  const at = steps ? Math.min(steps.length - 1, Math.floor(value * steps.length)) : 0;
  const done = Math.round(value * 100);
  return (
    <div className="hair-loader" style={style}>
      <StellaStar tone={tone} progress={value} />
      {children}
      {/* Nothing is left to announce once it is done, where the finished logo stays on the page. */}
      {value < 1 ? (
        <p className={steps ? undefined : 'sr-only'} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={done} aria-valuetext={steps?.[at]}>
          {percent ? <strong>{done}%</strong> : null}
          {steps ? <span key={at}>{steps[at]}</span> : null}
        </p>
      ) : null}
    </div>
  );
}
