import { useEffect, useState } from 'react';

import { StellaStar } from '../components/StellaStar';
import { useProgress } from '../components/SetupParts';
import { prefersReducedMotion } from '../lib/motion';

/** The logo forms, then the page shows through. Together they take 1.6 seconds. */
const FORM_MS = 1300;
const FADE_MS = 300;
/** The hair is whole by here, so the star is fully lit before the page shows. */
const WHOLE_AT = 0.86;
/** With reduced motion the finished logo only shows for a moment. */
const STILL_MS = 400;

/** Once for each full page load. */
let played = false;

/** Whether the opening screen is up, and whether the page can start behind it. */
export function useOpening() {
  const [stage, setStage] = useState<'forming' | 'fading' | 'done'>(played ? 'done' : 'forming');

  useEffect(() => {
    if (stage === 'forming') return;
    played = true;
    if (stage === 'done') return;
    const id = window.setTimeout(() => setStage('done'), FADE_MS);
    return () => window.clearTimeout(id);
  }, [stage]);

  return {
    stage,
    finish: () => setStage((now) => (now === 'forming' ? (prefersReducedMotion() ? 'done' : 'fading') : now)),
  };
}

/** The first thing anyone sees: loose strands of hair gather into the logo and its star lights. A tap or a key skips it. */
export function Opening({ fading, spark, onFinish }: { fading: boolean; /** Spark's own midnight, before there is a salon to dress it. */ spark: boolean; onFinish: () => void }) {
  const value = useProgress(prefersReducedMotion() ? STILL_MS : FORM_MS, onFinish, !fading);

  useEffect(() => {
    if (fading) return;
    window.addEventListener('keydown', onFinish);
    return () => window.removeEventListener('keydown', onFinish);
  }, [fading, onFinish]);

  return (
    <div className={`opening ${spark ? 'is-spark' : ''} ${fading ? 'is-fading' : ''}`} role="status" aria-label="Opening Spark Pulse" onClick={onFinish}>
      <StellaStar tone={spark ? 'white' : 'auto'} progress={fading ? 1 : Math.min(1, value / WHOLE_AT)} />
    </div>
  );
}
