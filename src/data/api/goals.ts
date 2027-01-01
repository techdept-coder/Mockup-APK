import { api, dataOf, succeeded } from '../../api/backend';
import type { DashboardPreference, Goal } from '../../lib/types';

/** The salon-wide goals. Branch and stylist overrides stay on the API and aren't edited here. */
export async function loadGoals(): Promise<Goal[]> {
  const rows = await dataOf(api.GET('/api/v1/goals'));
  return rows.filter((row) => row.scope === 'ORGANIZATION').map((row) => ({ kpi: row.kpi, weeklyTarget: row.weeklyTarget }));
}

/** Saves each changed goal, and removes the ones taken away. */
export async function saveGoals(before: Goal[], after: Goal[]): Promise<Goal[]> {
  const rows = await dataOf(api.GET('/api/v1/goals'));
  const salonWide = rows.filter((row) => row.scope === 'ORGANIZATION');
  for (const goal of after) {
    const old = before.find((item) => item.kpi === goal.kpi);
    if (old?.weeklyTarget !== goal.weeklyTarget) await dataOf(api.PUT('/api/v1/goals', { body: { kpi: goal.kpi, weeklyTarget: goal.weeklyTarget } }));
  }
  for (const row of salonWide) {
    if (!after.some((goal) => goal.kpi === row.kpi)) await succeeded(api.DELETE('/api/v1/goals/{id}', { params: { path: { id: row.id } } }));
  }
  return loadGoals();
}

export async function loadPrefs(): Promise<DashboardPreference> {
  const data = await dataOf(api.GET('/api/v1/dashboard/preferences'));
  return { metrics: data.metrics, heroMode: data.heroMode, heroKpi: data.heroKpi };
}

export async function savePrefs(prefs: DashboardPreference): Promise<DashboardPreference> {
  const data = await dataOf(
    api.PUT('/api/v1/dashboard/preferences', {
      body: { metrics: prefs.metrics, heroMode: prefs.heroMode, ...(prefs.heroMode === 'FIXED' ? { heroKpi: prefs.heroKpi } : {}) },
    }),
  );
  return { metrics: data.metrics, heroMode: data.heroMode, heroKpi: data.heroKpi };
}
