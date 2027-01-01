import { SparkWords } from './SparkWords';
import { StellaStar } from './StellaStar';

/** The four-point star on its own, in the current text colour. */
export function SparkStar({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
      <path d="M16 1c1.7 8.6 6.4 13.3 15 15-8.6 1.7-13.3 6.4-15 15-1.7-8.6-6.4-13.3-15-15 8.6-1.7 13.3-6.4 15-15z" />
    </svg>
  );
}

/**
 * Spark Salon Pulse's logo on one line, in white for dark backgrounds, with the hair S as its first letter. It keeps its
 * own colours whatever the salon's are. `gathers` has the hair come together when it appears.
 */
export function SparkMark({ gathers = false }: { gathers?: boolean }) {
  return (
    <span className="spark-mark" role="img" aria-label="Spark Salon Pulse">
      <SparkWords layout="line" />
      <StellaStar tone="white" gathers={gathers} />
    </span>
  );
}
