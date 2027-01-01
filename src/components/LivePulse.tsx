import { useMemo, type CSSProperties, type ReactNode } from 'react';

import { brandVars } from '../lib/brand';
import { computeDelta, formatOfGoal } from '../lib/format';
import { isPositive } from '../lib/kpis';
import type { DateRangeSelection, PulseKpi, Salon, SalonTheme, User } from '../lib/types';
import { StoreProvider, useStore, type SampleState } from '../mock/store';
import { MOCK_SALONS, mockDashboardForRange } from '../mock/fixtures';
import { AlertsScreen } from '../screens/alerts';
import { ReportsScreen } from '../screens/reports';
import { StellaScreen } from '../screens/stella';
import { AppHeader } from './AppHeader';
import { Icons } from './Icons';
import { RangeChips } from './RangeChips';
import { StellaInsight } from './StellaInsight';
import { KpiCard, shortName } from './ui';

/** Made up for the welcome page, so no real salon's name or numbers are on show. */
const SHOWN_OWNER: User = { id: 'user_shown', email: 'ava@willowhair.example', name: 'Ava Reed', role: 'salon_client', salonIds: ['salon_tantrum'] };
const SHOWN_SALON: Salon = { ...MOCK_SALONS[0]!, name: 'Willow Hair', location: undefined, syncStatus: 'ok' };

const nothing = () => undefined;

/** The most recent dates with revenue up, so a first look at Pulse isn't a bad week. */
export function risingRange(salon: Salon): DateRangeSelection {
  const ranges: DateRangeSelection[] = [{ key: 'LAST_WEEK' }, { key: 'THIS_WEEK' }, { key: 'LAST_MONTH' }];
  const rose = (kpi?: PulseKpi) => (kpi?.value ?? 0) > (kpi?.previousValue ?? 0);
  return ranges.find((range) => rose(mockDashboardForRange(salon.id, range, salon).kpis.find((kpi) => kpi.key === 'REVENUE'))) ?? ranges[0]!;
}

export type LiveScreen = 'home' | 'metrics' | 'stella' | 'team' | 'alerts';

function Home({ metrics = false }: { metrics?: boolean }) {
  const { pulseDashboard, pulseRange } = useStore();
  const data = pulseDashboard();
  if (!data) return null;
  return (
    <>
      <RangeChips value={pulseRange} onChange={nothing} datesOpen={false} onDatesOpenChange={nothing} />
      {metrics ? null : <StellaInsight intro />}
      <div className="kpi-grid">
        {data.kpis.slice(metrics ? 0 : 1).map((kpi) => (
          <KpiCard key={kpi.key} kpi={kpi} currency={data.currency} />
        ))}
      </div>
    </>
  );
}

function Screen({ screen }: { screen: LiveScreen }) {
  if (screen === 'stella') return <StellaScreen demo />;
  return (
    <div className="live-scroll">
      {screen === 'team' ? <ReportsScreen /> : screen === 'alerts' ? <AlertsScreen /> : <Home metrics={screen === 'metrics'} />}
    </div>
  );
}

/** One thing worth noticing on the screen, lifted out beside the phone. Read from the same numbers. */
function Fact({ screen }: { screen: LiveScreen }) {
  const { pulseDashboard, rankings, alerts } = useStore();
  let icon: ReactNode = null;
  let text: string | null = null;
  if (screen === 'home') {
    const revenue = pulseDashboard()?.kpis.find((kpi) => kpi.key === 'REVENUE');
    const share = revenue ? formatOfGoal(revenue.value, revenue.target) : null;
    icon = <Icons.flag size={18} />;
    text = share && `${share} of goal`;
  } else if (screen === 'metrics') {
    const best = pulseDashboard()?.kpis.find((kpi) => kpi.key !== 'REVENUE' && isPositive(kpi) && computeDelta(kpi)?.direction === 'up');
    icon = <Icons.chart size={18} />;
    text = best ? `${best.label} ${computeDelta(best)?.arrowLabel}` : null;
  } else if (screen === 'team') {
    const top = rankings()?.items.find((item) => item.rank === 1)?.stylist;
    icon = <Icons.star size={18} />;
    text = top ? `${shortName(top.displayName)} leads` : null;
  } else if (screen === 'alerts') {
    icon = <Icons.bell size={18} />;
    text = alerts.find((alert) => alert.type === 'winBack')?.title ?? null;
  }
  return text ? (
    <div className={`live-fact ${screen}`}>
      {icon}
      {text}
    </div>
  ) : null;
}

/**
 * Pulse itself, running small inside a phone: the same screens as the app, on sample numbers. It is there to look at,
 * so it can't be tapped or tabbed into, and screen readers skip it.
 */
export function LivePulse({
  screen = 'home',
  scene = 0,
  theme,
  facts = false,
}: {
  screen?: LiveScreen;
  /** Changing this plays the screen again from the start. */
  scene?: number;
  theme: SalonTheme;
  facts?: boolean;
}) {
  const sample = useMemo<SampleState>(() => {
    const range = risingRange(SHOWN_SALON);
    return {
      session: { user: SHOWN_OWNER, isOnboarding: false },
      salons: [SHOWN_SALON],
      activeSalonId: SHOWN_SALON.id,
      pulseRange: range,
      teamRange: range,
      compareTo: 'PREVIOUS',
    };
  }, []);

  return (
    <StoreProvider sample={sample}>
      <div className="live-stand" style={brandVars(theme) as CSSProperties} inert aria-hidden="true">
        <div className="live">
          <div className={`live-app ${screen}`} key={`${screen}-${scene}`}>
            <AppHeader calendarOpen={false} hasDates onToggleCalendar={nothing} />
            <div className="live-page">
              <Screen screen={screen} />
            </div>
          </div>
        </div>
        {facts ? <Fact screen={screen} key={scene} /> : null}
      </div>
    </StoreProvider>
  );
}
