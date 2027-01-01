import type { PulseKpi } from './types';

/** The change against the last period as a share, such as 0.037, or null. */
function growth(kpi: PulseKpi | undefined): number | null {
  if (!kpi || kpi.value === null || kpi.previousValue === null || kpi.previousValue <= 0) return null;
  return kpi.value / kpi.previousValue - 1;
}

function percent(share: number): string {
  return `${share >= 0 ? '+' : '−'}${Math.abs(share * 100).toFixed(0)}%`;
}

/**
 * Stella's line on the widget about what moved revenue, or null. The same rules as `Surfaces.insight` on Android:
 * revenue is visits times the average ticket, so those two explain it, and a change under 1% doesn't count.
 */
export function revenueInsight(kpis: PulseKpi[]): string | null {
  const rev = growth(kpis.find((kpi) => kpi.key === 'REVENUE'));
  const ticket = growth(kpis.find((kpi) => kpi.key === 'AVERAGE_TICKET'));
  if (rev === null || ticket === null) return null;
  if (Math.abs(rev) < 0.01) return 'Steady on last week';
  const visits = (1 + rev) / (1 + ticket) - 1;
  const up = rev > 0;
  const withIt = (share: number) => (up ? share >= 0.01 : share <= -0.01);
  const against = (share: number) => (up ? share <= -0.01 : share >= 0.01);
  const moreVisits = up ? 'More visits' : 'Fewer visits';
  const biggerTickets = up ? 'Bigger tickets' : 'Smaller tickets';
  if (withIt(visits) && withIt(ticket)) return `${moreVisits} and ${biggerTickets.toLowerCase()}`;
  if (withIt(visits) && against(ticket)) return `${moreVisits} outweighed ${up ? 'smaller tickets' : 'bigger tickets'}`;
  if (withIt(ticket) && against(visits)) return `${biggerTickets} outweighed ${up ? 'fewer visits' : 'more visits'}`;
  if (withIt(visits)) return `${moreVisits}, ${percent(visits)}`;
  if (withIt(ticket)) return `${biggerTickets}, ${percent(ticket)}`;
  return null;
}
