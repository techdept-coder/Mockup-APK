import { addDays, dayCount } from './dates';

export const TRIAL_DAYS = 15;
export const PRICE = '$99';

/** The date on the owner's own clock. A trial counts their days, not UTC ones. */
export function localToday(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The sign-up day is day 1, so the last free day is 14 days later. */
export function trialOf(startedOn: string, today = localToday()): { endsOn: string; daysLeft: number } {
  const endsOn = addDays(startedOn, TRIAL_DAYS - 1);
  return { endsOn, daysLeft: Math.min(TRIAL_DAYS, Math.max(0, dayCount(today, endsOn))) };
}

/** "12 January 2027" */
export function formatTrialEnd(isoDate: string): string {
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00.000Z`),
  );
}

export function daysLeftText(daysLeft: number): string {
  if (daysLeft === 0) return 'Free trial ended';
  return daysLeft === 1 ? 'Last day of your free trial' : `${daysLeft} days left in your free trial`;
}
