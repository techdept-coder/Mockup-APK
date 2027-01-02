import { useStore } from '../mock/store';
import { HairLoader } from './HairLoader';

/** Shown while a saved sign-in is checked with the live API, before anything knows who is signed in. */
export function CheckingSession() {
  return (
    <div className="live-wait">
      <HairLoader label="Opening your salon…" />
    </div>
  );
}

/** What went wrong loading from the live API, with a way to try again. Nothing shows for the sample build. */
export function LiveBanner() {
  const { live } = useStore();
  if (!live?.error) return null;
  return (
    <div className="live-banner" role="alert">
      <span>{live.error}</span>
      <button type="button" onClick={live.retry}>
        Try again
      </button>
    </div>
  );
}

/** Marks a part of the app that shows sample numbers, because the live API has none for it. */
export function SampleBadge({ what = 'Sample numbers' }: { what?: string }) {
  const { live } = useStore();
  if (!live) return null;
  return (
    <span className="sample-badge" title="The live API doesn’t have this yet, so these are sample numbers.">
      {what}
    </span>
  );
}
