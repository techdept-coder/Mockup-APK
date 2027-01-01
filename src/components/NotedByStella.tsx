import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type { EmptyDay } from '../mock/timeOff';
import { useStore } from '../mock/store';
import { Icons } from './Icons';
import { StellaStar } from './StellaStar';

/** Who was away and what it did to the number, for the Team page's dates. Give it a new key when they change, so an old answer goes. */
export function NotedByStella() {
  const navigate = useNavigate();
  const { timeOffNote, answerEmptyDay } = useStore();
  const [said, setSaid] = useState<string | null>(null);
  const note = timeOffNote();
  if (!note && !said) return null;
  const answer = (day: EmptyDay, away: boolean) => setSaid(answerEmptyDay(day, away));
  return (
    <section className="card noted" data-dev="team.noted">
      <h2 className="heading report-stella">
        <StellaStar className="report-star" />
        Noted by Stella
      </h2>
      {note?.text ? <p className="body">{note.text}</p> : null}
      {note?.ask ? (
        <div className="noted-ask">
          <p className="body-strong">{note.ask.question}</p>
          <div className="stella-choices">
            <button type="button" className="btn btn-primary" onClick={() => answer(note.ask!, true)}>
              Yes, note it
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => answer(note.ask!, false)}>
              No
            </button>
          </div>
        </div>
      ) : null}
      <p role="status" className="caption muted">
        {said}
      </p>
      {note?.text ? (
        <button type="button" className="noted-link" onClick={() => navigate(`/reports/absences?from=${note.start}&to=${note.end}`)}>
          See time off
          <Icons.chevron size={16} />
        </button>
      ) : null}
    </section>
  );
}
