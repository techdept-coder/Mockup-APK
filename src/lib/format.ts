import type { KpiUnit, PulseKpi } from './types';

export function formatValue(value: number, unit: KpiUnit, currency = 'AUD'): string {
  switch (unit) {
    case 'currency':
      return new Intl.NumberFormat('en-AU', {
        style: 'currency',
        currency,
        maximumFractionDigits: value >= 1000 ? 0 : 2,
      }).format(value);
    case 'percent':
      return `${value.toFixed(1)}%`;
    case 'count':
      return new Intl.NumberFormat('en-AU').format(Math.round(value));
  }
}

export function formatKpiValue(value: number | null, unit: KpiUnit, currency = 'AUD'): string {
  return value === null ? '—' : formatValue(value, unit, currency);
}

/** A day still to come is only an estimate, so it is rounded: "$3,100", "$98" or "47%". */
export function formatExpected(value: number, unit: KpiUnit, currency = 'AUD'): string {
  if (unit === 'percent') return formatWholePercent(value);
  return formatValue(unit === 'currency' && value >= 1000 ? Math.round(value / 100) * 100 : Math.round(value), unit, currency);
}

/** Goals are round numbers, so "65%" rather than "65.0%". */
export function formatGoal(value: number | null, unit: KpiUnit, currency = 'AUD'): string {
  return formatKpiValue(value, unit, currency).replace(/\.0+(?=%|$)/, '');
}

/** "98%" of goal. Rounds down when short of it, so 99.6% never reads as met. */
export function formatOfGoal(value: number | null, target: number | null): string | null {
  if (value === null || !target) return null;
  const share = (value / target) * 100;
  return `${share < 100 ? Math.floor(share) : Math.round(share)}%`;
}

export function formatShortCurrency(value: number, currency = 'AUD'): string {
  if (Math.abs(value) < 10_000) return formatValue(Math.round(value), 'currency', currency);
  const thousands = new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value / 1000);
  return `${thousands}k`;
}

/** For the values up the side of a chart: "$24k", "$2.5k", "40%" or "120". */
export function formatTick(value: number, unit: KpiUnit, currency = 'AUD'): string {
  if (unit === 'percent') return `${Math.round(value * 10) / 10}%`;
  return new Intl.NumberFormat('en-AU', {
    ...(unit === 'currency' ? { style: 'currency', currency } : {}),
    notation: 'compact',
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  })
    .format(value)
    .replace('K', 'k');
}

export function formatWholePercent(value: number): string {
  return `${Math.round(value)}%`;
}

export function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(isoDate);
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
  }).format(date);
}

/** "30 Nov", for lists where the year is already clear. */
export function formatDayMonth(isoDate: string): string {
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(isoDate));
}

export function formatPeriod(period: { start: string; end: string; label: string }): string {
  const start = new Date(period.start);
  const end = new Date(period.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return period.label;
  if (period.start.slice(0, 10) === period.end.slice(0, 10)) {
    return new Intl.DateTimeFormat('en-AU', {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(start);
  }
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const startText = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(start);
  const endText = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(end);
  return `${startText} – ${endText}`;
}

export function formatRelative(isoDate: string | null): string {
  if (!isoDate) return 'never';
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return 'unknown';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function formatChairHours(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} chair-hour${hours === 1 ? '' : 's'}`;
}

export function formatShortDay(isoDate: string): string {
  return new Intl.DateTimeFormat('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(isoDate));
}

export interface Delta {
  amount: number;
  direction: 'up' | 'down' | 'flat';
  isGood: boolean;
  label: string;
  arrowLabel: string;
}

export function computeDelta(kpi: Pick<PulseKpi, 'value' | 'previousValue' | 'higherIsBetter' | 'unit'>): Delta | null {
  const { value, previousValue, higherIsBetter, unit } = kpi;
  if (value === null || previousValue === null) return null;
  const inPoints = unit === 'percent';
  if (!inPoints && previousValue === 0) return null;
  const raw = inPoints ? value - previousValue : ((value - previousValue) / Math.abs(previousValue)) * 100;
  const amount = Math.round(raw * 10) / 10;
  if (Math.abs(amount) < 0.5) {
    return { amount, direction: 'flat', isGood: true, label: 'No change', arrowLabel: 'No change' };
  }
  const direction = amount > 0 ? 'up' : 'down';
  const isGood = higherIsBetter ? amount > 0 : amount < 0;
  const size = inPoints ? `${Math.abs(amount).toFixed(1)} pts` : `${Math.abs(amount)}%`;
  return {
    amount,
    direction,
    isGood,
    label: `${amount > 0 ? '+' : '-'}${size}`,
    arrowLabel: `${amount > 0 ? '↑' : '↓'} ${size}`,
  };
}

export function goalProgress(kpi: Pick<PulseKpi, 'value' | 'target' | 'higherIsBetter'>): number | null {
  const { value, target, higherIsBetter } = kpi;
  if (value === null || target === null) return null;
  if (target <= 0) return higherIsBetter || value <= 0 ? 1 : 0;
  const ratio = higherIsBetter ? value / target : value <= 0 ? 1 : target / value;
  return Math.max(0, Math.min(1, ratio));
}

export function formatGapToGoal(
  kpi: Pick<PulseKpi, 'value' | 'target' | 'higherIsBetter' | 'unit'>,
  currency = 'AUD',
): string | null {
  const { value, target, higherIsBetter, unit } = kpi;
  if (value === null || target === null) return null;
  const gap = higherIsBetter ? target - value : value - target;
  if (gap <= 0) return null;
  if (unit === 'percent') return `${(Math.round(gap * 10) / 10).toFixed(1)} pts`;
  return formatValue(gap, unit, currency);
}
