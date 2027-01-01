import type { NotificationPrefs, NotificationType, NotifyFrequency, SendTime } from './types';

export const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  sales: 'WEEKLY',
  attention: 'DAILY',
  seats: 'DAILY',
  winBack: 'WEEKLY',
  sendTime: 'MORNING',
};

export const FREQUENCY_LABELS: Record<NotifyFrequency, string> = {
  OFF: 'Off',
  INSTANT: 'As it happens',
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
};

export const SEND_TIME_LABELS: Record<SendTime, string> = {
  MORNING: 'Morning',
  MIDDAY: 'Midday',
  EVENING: 'Evening',
};

export const NOTIFICATION_TYPES: ReadonlyArray<{
  key: NotificationType;
  title: string;
  description: string;
  options: readonly NotifyFrequency[];
}> = [
  {
    key: 'sales',
    title: 'Sales report',
    description: 'Revenue for the last full day, week or month.',
    options: ['OFF', 'DAILY', 'WEEKLY', 'MONTHLY'],
  },
  {
    key: 'attention',
    title: 'Needs attention',
    description: 'Numbers that are behind goal.',
    options: ['OFF', 'INSTANT', 'DAILY', 'WEEKLY'],
  },
  {
    key: 'seats',
    title: 'Unfilled seats',
    description: 'Open chair time you can still fill.',
    options: ['OFF', 'INSTANT', 'DAILY', 'WEEKLY'],
  },
  {
    key: 'winBack',
    title: 'Win-back clients',
    description: 'Clients from last month with no next booking.',
    options: ['OFF', 'DAILY', 'WEEKLY', 'MONTHLY'],
  },
];

export function scheduleLabel(frequency: NotifyFrequency, sendTime: SendTime): string {
  const label = FREQUENCY_LABELS[frequency];
  return frequency === 'INSTANT' || frequency === 'OFF' ? label : `${label} · ${SEND_TIME_LABELS[sendTime]}`;
}
