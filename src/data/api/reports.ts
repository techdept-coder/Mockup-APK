import { api, dataOf } from '../../api/backend';
import type { Schemas } from '../../api/client';
import type { ReportDetail, Salon } from '../../lib/types';
import { kpiOf } from './kpis';

type Row = Schemas['ReportSummaryDto'] | Schemas['ReportDto'];

/** A report from the list has no snapshot until it is opened, so its numbers start empty. */
function reportOf(row: Row, salon: Salon): ReportDetail {
  const full = 'snapshot' in row ? row : null;
  return {
    id: row.id,
    salonId: salon.id,
    salonName: salon.name,
    label: row.label,
    status: row.status as ReportDetail['status'],
    headlineRevenue: row.headlineRevenue,
    currency: row.currency ?? salon.currency,
    publishedAt: row.publishedAt,
    notes: full?.notes ?? null,
    nextStep: full?.nextStep ?? null,
    generatedAt: full?.generatedAt ?? row.periodEnd,
    snapshot: {
      currency: full?.snapshot.currency ?? row.currency ?? salon.currency,
      kpis: full?.snapshot.kpis.map(kpiOf) ?? [],
      attention: full?.snapshot.attention ?? [],
      clients: full?.snapshot.clients ?? { newClients: 0, awaitingReturn: 0 },
      attendance: full?.snapshot.attendance ?? { callOuts: 0, absences: 0, minutesLost: 0 },
    },
  };
}

/** The salon's weekly reports, newest first. Salon people only ever get published ones. */
export async function loadReports(salon: Salon): Promise<ReportDetail[]> {
  const rows = await dataOf(api.GET('/api/v1/reports', { params: { query: { limit: 50, order: 'desc' } } }));
  return rows.map((row) => reportOf(row, salon));
}

export async function loadReport(id: string, salon: Salon): Promise<ReportDetail> {
  return reportOf(await dataOf(api.GET('/api/v1/reports/{id}', { params: { path: { id } } })), salon);
}
