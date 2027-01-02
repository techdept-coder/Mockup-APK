import { Link } from 'react-router-dom';

import { canManagePhorest } from '../lib/roles';
import { PRICE, daysLeftText, trialOf } from '../lib/trial';
import { useStore } from '../mock/store';

/** What Pulse shows in place of its panel until the salon has numbers. */
export function NoNumbersYet() {
  const { live, session, activeSalon } = useStore();
  const canAdd = canManagePhorest(session?.user.role ?? null, activeSalon?.memberRole);
  // Connecting Phorest for real isn't in this app yet, so the sample's add-numbers steps would only pretend.
  if (live) {
    return (
      <section className="start-card" data-dev="pulse.empty">
        <h2>Your numbers go here</h2>
        <p>{canAdd ? 'Connect Phorest in Salon Pulse, and your numbers appear here after the first sync.' : 'Your salon’s owner can connect Phorest.'}</p>
      </section>
    );
  }
  return (
    <section className="start-card" data-dev="pulse.empty">
      <h2>Your numbers go here</h2>
      <p>{canAdd ? 'Connect Phorest or send Stella a report.' : 'Your salon’s owner can add them.'}</p>
      {canAdd ? (
        <Link to="/add-numbers" className="onb-btn">
          Add your numbers
        </Link>
      ) : null}
    </section>
  );
}

/** Quiet until the last 3 days. Nothing locks when the trial ends. */
export function TrialReminder() {
  const { activeSalon, setupForSalon } = useStore();
  const setup = setupForSalon(activeSalon?.id ?? null);
  if (!setup) return null;
  const { daysLeft } = trialOf(setup.trialStartedOn);
  if (daysLeft > 3) return null;
  return (
    <p className="trial-note" data-dev="pulse.empty">
      <strong>{daysLeftText(daysLeft)}.</strong> {daysLeft ? `Then ${PRICE} a month.` : `Pulse is ${PRICE} a month.`}
    </p>
  );
}
