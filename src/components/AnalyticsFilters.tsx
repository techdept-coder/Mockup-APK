import { useId, useState } from 'react';

import type { AnalyticsView, Stylist } from '../lib/types';
import { SERVICE_OPTIONS } from '../mock/analytics';
import { firstNameOf } from '../mock/stylists';
import { Sheet } from './Sheet';
import { Button } from './ui';

type Filters = Pick<AnalyticsView, 'stylistId' | 'service'>;

/** Nothing on the page changes until Show results. */
export function AnalyticsFilters({ team, value, onApply, onClose }: { team: Stylist[]; value: Filters; onApply: (filters: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  const apply = (filters: Filters, close: () => void) => {
    onApply(filters);
    close();
  };
  return (
    <Sheet title="Filters" onClose={onClose} data-dev="analytics.filters">
      {(close) => (
        <div className="sheet-body">
          <Choices
            legend="Stylist"
            all="Everyone"
            options={team.map((stylist) => ({ value: stylist.id, label: firstNameOf(stylist.displayName) }))}
            value={draft.stylistId}
            onChange={(stylistId) => setDraft({ ...draft, stylistId })}
          />
          <Choices legend="Service" all="All services" options={SERVICE_OPTIONS} value={draft.service} onChange={(service) => setDraft({ ...draft, service })} />
          <div className="filter-actions">
            {draft.stylistId || draft.service ? <Button label="Clear" variant="secondary" onClick={() => apply({ stylistId: null, service: null }, close)} /> : null}
            <Button label="Show results" onClick={() => apply(draft, close)} />
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Choices({
  legend,
  all,
  options,
  value,
  onChange,
}: {
  legend: string;
  all: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const name = useId();
  return (
    <fieldset className="filter-group">
      <legend className="body-strong">{legend}</legend>
      {[{ value: null, label: all }, ...options].map((option) => (
        <label key={option.value ?? ''}>
          <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
