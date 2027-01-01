import { DATA_MODE } from '../api/config';
import { COMPARE_OPTIONS, compareText, soFar } from '../lib/dates';
import { formatPeriod } from '../lib/format';
import type { CompareTo, DateWindow } from '../lib/types';
import { PickPill } from './PickPill';

/** Names what the number beside it is measured against. Tapping it lists the choices with their dates. */
export function CompareControl({
  range,
  value,
  onChange,
  'data-dev': dev = 'pulse.dates',
}: {
  /** The dates on screen. */
  range: DateWindow;
  value: CompareTo;
  onChange: (compareTo: CompareTo) => void;
  /** The Dev mode section this belongs to. */
  'data-dev'?: string;
}) {
  // The live API always compares with the period before, so there is nothing to choose.
  if (DATA_MODE === 'api') return null;
  const text = compareText(range, value);
  const current = COMPARE_OPTIONS.find((option) => option.value === value)?.label;
  return (
    <PickPill
      text={text}
      label={`${text}. Compared with ${current?.toLowerCase()}. Change`}
      options={COMPARE_OPTIONS.map((option) => ({ ...option, detail: formatPeriod(soFar(range, option.value).before) }))}
      value={value}
      onChange={onChange}
      data-dev={dev}
    />
  );
}
