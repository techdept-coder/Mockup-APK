import { computeDelta } from '../lib/format';
import type { PulseKpi } from '../lib/types';

/** "↑ 1.4%", coloured by whether it helps. The arrow carries the meaning too, so colour is never the only cue. */
export function DeltaText({ kpi, onPanel = false }: { kpi: Pick<PulseKpi, 'value' | 'previousValue' | 'higherIsBetter' | 'unit'>; onPanel?: boolean }) {
  const delta = computeDelta(kpi);
  if (!delta) return null;
  const tone = delta.direction === 'flat' ? 'flat' : delta.isGood ? 'good' : 'bad';
  const spoken = delta.direction === 'flat' ? 'no change' : `${delta.direction} ${delta.label.replace(/^[+-]/, '')}`;
  return (
    <span className={`delta-text ${tone} ${onPanel ? 'on-panel' : ''}`}>
      <span aria-hidden="true">{delta.arrowLabel}</span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}
