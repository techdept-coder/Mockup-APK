import { useEffect, useState, type CSSProperties } from 'react';

import { SparkStar } from './SparkMark';

/** Where the line had reached, kept across steps because each step is its own component. */
let reached = 0;

/** Setup progress as one gold line that runs on to the new step, with Spark's star at its tip. */
export function StepLine({ step }: { step: number }) {
  const [from] = useState(() => (Math.abs(step - reached) === 1 ? reached : step - 1));
  useEffect(() => {
    reached = step;
  }, [step]);
  return (
    <div className="step-line" role="img" aria-label={`Step ${step} of 4`} style={{ '--from': from / 4, '--to': step / 4 } as CSSProperties}>
      <i />
      <span>
        <SparkStar />
      </span>
    </div>
  );
}
