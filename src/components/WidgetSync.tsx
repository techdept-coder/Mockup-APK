import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { DATA_MODE } from '../api/config';
import { onWidgetAction, pushWidgetSnapshot, sparkWidget, type WidgetAction } from '../lib/native';
import { useStore } from '../mock/store';

function routeFor(action: WidgetAction): string {
  if (action.startsWith('metric:')) return `/dashboard/${action.slice('metric:'.length)}`;
  // A new value each tap, so Stella starts another call even when she's already open.
  if (action === 'call') return `/stella?call=${Date.now()}`;
  return action === 'chat' ? '/stella' : '/dashboard';
}

/**
 * Keeps the Android home screen widget and pinned notification in step with the app, and opens the screen their
 * buttons ask for. Draws nothing, and does nothing on the website.
 */
export function WidgetSync() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { live, session, activeSalon, widgetBranch, pulseDashboard, pulseRange, compareTo } = useStore();
  const [pending, setPending] = useState<WidgetAction | null>(null);

  useEffect(() => onWidgetAction(setPending), []);

  // Signing in comes first, so a tap that opened the app waits for the session, and for the start screen to send
  // the app on to Pulse, which would otherwise replace the screen opened here.
  useEffect(() => {
    if (!pending || !session || live?.checking || session.isOnboarding || pathname === '/') return;
    setPending(null);
    navigate(routeFor(pending));
  }, [pending, session, live?.checking, pathname, navigate]);

  // Live sign-out clears the widget with the tokens. Sample accounts have no tokens, so they clear it here.
  useEffect(() => {
    if (DATA_MODE === 'sample' && !session)
      sparkWidget()
        ?.clearSession()
        .catch(() => undefined);
  }, [session]);

  useEffect(() => {
    if (widgetBranch === undefined) return;
    sparkWidget()
      ?.setBranch({ branchId: widgetBranch })
      .catch(() => undefined);
  }, [widgetBranch, activeSalon?.id]);

  // The widget always means this week against last week, so only that view on Pulse can update it.
  const data = pulseRange.key === 'THIS_WEEK' && compareTo === 'PREVIOUS' ? pulseDashboard() : null;
  const revenue = data?.kpis.find((kpi) => kpi.key === 'REVENUE');
  const weekRevenue = revenue?.value ?? null;
  const before = revenue?.previousValue ?? null;
  const currency = data?.currency ?? 'USD';
  // The tiles read the API's shape, which the sample salons are given too.
  const weekKpis = data
    ? JSON.stringify(
        data.kpis.map((kpi) => ({
          key: kpi.key,
          unit: kpi.unit.toUpperCase(),
          value: kpi.value,
          previousValue: kpi.previousValue,
          target: kpi.target,
          higherIsBetter: kpi.higherIsBetter,
          trend: kpi.trend.map((point) => ({ value: point.value })),
        })),
      )
    : undefined;
  useEffect(() => {
    if (weekRevenue === null || !session) return;
    pushWidgetSnapshot({
      weekRevenue,
      weekChangePct: before !== null && before > 0 ? ((weekRevenue - before) / before) * 100 : null,
      currency,
      sample: DATA_MODE === 'sample',
      weekKpis,
    });
  }, [weekRevenue, before, currency, session, weekKpis]);

  return null;
}
