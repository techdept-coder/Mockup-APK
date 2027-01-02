import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { BpmWidget } from '../components/BpmWidget';
import { NoNumbersYet, TrialReminder } from '../components/PulseNotices';
import { RangeChips } from '../components/RangeChips';
import { StellaInsight } from '../components/StellaInsight';
import { StellaStar } from '../components/StellaStar';
import { computeDelta, formatKpiValue, formatValue } from '../lib/format';
import { goalColor } from '../lib/kpis';
import type { KpiStatus, PulseKpi } from '../lib/types';
import { useStore } from '../mock/store';
import { useCalendar } from '../shell/TabShell';

type FocusTab = 'following' | 'forYou' | 'all';

function statusCopy(status: KpiStatus): string {
  if (status === 'ON_TRACK') return 'On track';
  if (status === 'WATCH') return 'Watch';
  if (status === 'BELOW') return 'Off track';
  if (status === 'NO_DATA') return 'No data';
  return 'No goal';
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const width = 220;
  const height = 44;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * (width - 8) + 4;
    const y = height - 6 - ((value - min) / span) * (height - 12);
    return `${x},${y}`;
  });
  const last = points[points.length - 1]?.split(',') ?? ['0', '0'];
  return (
    <svg className="focus-spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-hidden>
      <polyline fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" points={points.join(' ')} />
      <circle cx={last[0]} cy={last[1]} r="3.2" fill={color} />
    </svg>
  );
}

function FocusMetricCard({
  kpi,
  currency,
  periodLabel,
  comparedWith,
}: {
  kpi: PulseKpi;
  currency: string;
  periodLabel: string;
  comparedWith: string;
}) {
  const navigate = useNavigate();
  const { kpiBreakdown, stellaKpiRead } = useStore();
  const breakdown = kpiBreakdown(kpi.key);
  const read = stellaKpiRead(kpi.key, null, periodLabel);
  const delta = computeDelta(kpi);
  const color = goalColor(kpi.status);
  const series = (breakdown?.bars ?? []).filter((bar) => !bar.expected).map((bar) => bar.value);
  const insight = read ? read.nextStep : kpi.label;

  return (
    <article className="focus-card">
      <button type="button" className="focus-card-main" onClick={() => navigate(`/dashboard/${kpi.key}`)}>
        <div className="focus-card-top">
          <div>
            <div className="body-strong">{kpi.label}</div>
            <div className="caption muted">{periodLabel}</div>
          </div>
          <span className={`focus-status ${kpi.status.toLowerCase()}`}>{kpi.unavailable ?? statusCopy(kpi.status)}</span>
        </div>
        <div className="focus-value" style={{ color }}>
          {formatKpiValue(kpi.value, kpi.unit, currency)}
        </div>
        <div className="caption" style={{ color: delta ? (delta.isGood ? 'var(--goal-met)' : 'var(--goal-missed)') : 'var(--text-muted)' }}>
          {delta
            ? `${delta.direction === 'up' ? '+' : delta.direction === 'down' ? '−' : ''}${delta.label.replace('+', '').replace('-', '')} vs. ${comparedWith}`
            : 'No comparison yet'}
          {kpi.target !== null ? ` · Goal ${formatValue(kpi.target, kpi.unit, currency)}` : ''}
        </div>
        <Sparkline values={series} color={color} />
        {read?.body ? <p className="focus-cause">{read.body}</p> : null}
        <p className="focus-insight">{insight}</p>
      </button>
      <div className="focus-actions">
        <button type="button" className="focus-ask" onClick={() => navigate(`/dashboard/${kpi.key}`)}>
          View {kpi.label.toLowerCase()}
        </button>
        <button
          type="button"
          className="focus-ask"
          onClick={() => navigate(`/stella?kpi=${kpi.key}&q=${encodeURIComponent(`What should I do about ${kpi.label.toLowerCase()}?`)}`)}
        >
          <StellaStar className="focus-ask-star" />
          Ask Stella
        </button>
      </div>
    </article>
  );
}

export function FocusDashboardScreen() {
  const { calendarOpen, setCalendarOpen } = useCalendar();
  const { activeSalon, pulseDashboard, prefsForSalon, pulseRange, setPulseRange } = useStore();
  const data = pulseDashboard();
  const prefs = prefsForSalon(activeSalon?.id ?? null);
  const [tab, setTab] = useState<FocusTab>('following');

  const shown = useMemo(() => {
    if (!data) return [];
    const byKey = new Map(data.kpis.map((kpi) => [kpi.key, kpi]));
    return prefs.metrics.map((key) => byKey.get(key)).filter((kpi): kpi is PulseKpi => Boolean(kpi));
  }, [data, prefs.metrics]);

  if (!activeSalon || !data) {
    return (
      <div className="empty">
        <div className="heading">No salons yet</div>
        <p className="caption muted">Your account isn&apos;t linked to a salon.</p>
      </div>
    );
  }

  if (activeSalon.syncStatus === 'not_connected') {
    return (
      <div className="focus-home">
        <TrialReminder />
        <NoNumbersYet />
      </div>
    );
  }

  const attention = shown.filter((kpi) => data.attention.includes(kpi.key) || kpi.status === 'BELOW' || kpi.status === 'WATCH');
  const ranked = [...attention].sort((a, b) => Number(b.status === 'BELOW') - Number(a.status === 'BELOW'));
  const forYou = ranked.slice(0, 3);
  const following = ranked.slice(0, 4);
  const comparedWith = data.comparison?.compareTo === 'PREVIOUS' ? 'previous period' : 'a year earlier';
  const list = tab === 'following' ? (following.length ? following : shown.slice(0, 3)) : tab === 'forYou' ? (forYou.length ? forYou : shown.slice(0, 3)) : shown;
  const hiddenFollowing = tab === 'following' ? Math.max(0, ranked.length - following.length) : 0;

  return (
    <div className="wide focus-home" data-dev="pulse.focus">
      <BpmWidget />
      <RangeChips value={pulseRange} onChange={setPulseRange} datesOpen={calendarOpen} onDatesOpenChange={setCalendarOpen} />

      <TrialReminder />
      <StellaInsight />

      <div className="focus-tabs" role="tablist" aria-label="Metric views">
        {(
          [
            ['following', 'Following'],
            ['forYou', 'For you'],
            ['all', 'All metrics'],
          ] as const
        ).map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>

      <p className="caption muted focus-tab-hint">
        {tab === 'following'
          ? 'Only the numbers that need you right now.'
          : tab === 'forYou'
            ? 'Stella’s three moves for this period.'
            : 'Every metric on one quiet list.'}
      </p>

      <div className="focus-list">
        {list.map((kpi) => (
          <FocusMetricCard key={kpi.key} kpi={kpi} currency={data.currency} periodLabel={data.period.label} comparedWith={comparedWith} />
        ))}
      </div>
      {hiddenFollowing ? (
        <button type="button" className="btn btn-secondary" onClick={() => setTab('all')}>
          {hiddenFollowing} more metric{hiddenFollowing === 1 ? '' : 's'}
        </button>
      ) : null}
    </div>
  );
}
