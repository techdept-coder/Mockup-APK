import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { SampleBadge } from './LiveStatus';

import { useTween } from '../lib/motion';
import { BPM_DAYS, BPM_STATUS_LABELS, changeText, isScored, pendingText, type Bpm } from '../mock/bpm';
import { useStore } from '../mock/store';
import { BpmRing } from './BpmRing';

/** The salon's score in one row above Pulse. It covers the last 28 finished days, whatever dates Pulse shows. */
export function BpmWidget() {
  const navigate = useNavigate();
  const { activeSalon, bpm } = useStore();
  const found = bpm();
  if (!activeSalon || !found) return null;
  return (
    <button type="button" className="bpm-widget" data-dev="pulse.bpm" onClick={() => navigate('/trends/bpm', { state: { from: '/dashboard' } })}>
      {isScored(found) ? (
        <Scored key={activeSalon.id} salonId={activeSalon.id} bpm={found} />
      ) : (
        <>
          <BpmRing value={(found.have / found.need) * 100} size={44} />
          <span className="bpm-words">
            <strong>Your Pulse</strong>
            <span>{pendingText(found)}</span>
          </span>
        </>
      )}
      <SampleBadge what="Sample" />
    </button>
  );
}

function Scored({ salonId, bpm: { now, change } }: { salonId: string; bpm: Bpm }) {
  const { bpmSeen, markBpmSeen } = useStore();
  const { score, status } = now;
  // Moves from the score last seen here, so it is still unless there is something new.
  const [shown = score] = useTween([score], { duration: 900, from: [bpmSeen[salonId] ?? score] });

  useEffect(() => {
    if (bpmSeen[salonId] !== score) markBpmSeen(salonId, score);
  });

  return (
    <>
      <BpmRing value={shown} size={44} text={String(Math.round(shown))} beating />
      <span className="bpm-words">
        <strong>
          Your Pulse<span className="sr-only"> {score} of 100</span> · {BPM_STATUS_LABELS[status]}
        </strong>
        <span>{[changeText(change), `Last ${BPM_DAYS} days`].filter(Boolean).join(' · ')}</span>
      </span>
    </>
  );
}

/** The score beside the Analytics title. Nothing until there is one. */
export function BpmTitleRing() {
  const navigate = useNavigate();
  const { bpm } = useStore();
  const found = bpm();
  if (!isScored(found)) return null;
  const { score, status } = found.now;
  return (
    <button
      type="button"
      className="bpm-title-ring"
      data-dev="analytics.bpm"
      aria-label={`Your Pulse ${score} of 100, ${BPM_STATUS_LABELS[status].toLowerCase()}. Open Pulse breakdown`}
      onClick={() => navigate('/trends/bpm', { state: { from: '/trends' } })}
    >
      <BpmRing value={score} size={38} text={String(score)} />
    </button>
  );
}
