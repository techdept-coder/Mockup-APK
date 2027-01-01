import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { useStore } from '../mock/store';
import { StellaStar } from './StellaStar';

/** What Stella sees across all the numbers, above the metric cards. Hidden until the salon has data. */
export function StellaInsights() {
  const navigate = useNavigate();
  const { activeSalon, pulseRange, compareTo, hiddenInsights } = useStore();
  // Reads every record in both periods, so only when what it reads changes.
  const insights = useMemo(hiddenInsights, [activeSalon, pulseRange, compareTo]);
  if (!insights) return null;

  return (
    <section className="stella-insights" data-dev="metrics.insights" aria-labelledby="stella-insights-title">
      <h2 id="stella-insights-title" className="body-strong">
        <span className="insight-beat">
          <StellaStar className="insight-star" />
        </span>
        Stella’s Insights
      </h2>
      {insights.length ? (
        <ul>
          {insights.map((insight) => (
            <li key={insight.id}>
              <button type="button" onClick={() => navigate(`/dashboard/${insight.kpi}`, { state: { from: '/dashboard/all' } })}>
                <strong>
                  {insight.figure}
                  {insight.unit ? <small>{insight.unit}</small> : null}
                </strong>
                <span>
                  <span className="insight-title">{insight.title}</span>
                  <span className="insight-note">{insight.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Too few visits to see a pattern yet. Choose a longer range.</p>
      )}
    </section>
  );
}
