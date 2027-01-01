import { useState } from 'react';

import { HairLoader } from './HairLoader';
import { SetupField } from './SetupFrame';
import { useProgress } from './SetupParts';

export const SYNC_STEPS = ['Checking your account', 'Team', 'Clients', 'Appointments', 'Sales', 'Building your Pulse'];

const FIELDS = [
  { id: 'businessId', label: 'Business ID', type: 'text', error: 'Enter your business ID.' },
  { id: 'username', label: 'API username', type: 'text', error: 'Enter your API username.' },
  { id: 'password', label: 'API password', type: 'password', error: 'Enter your API password.' },
] as const;

type FieldId = (typeof FIELDS)[number]['id'];

/** The Phorest details form. Setup and Account share it. */
export function PhorestDetails({ onSubmit }: { onSubmit: (businessId: string) => void }) {
  const [values, setValues] = useState<Record<FieldId, string>>({ businessId: '', username: '', password: '' });
  const [missing, setMissing] = useState<FieldId | null>(null);

  return (
    <form
      className="onb-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const empty = FIELDS.find((field) => !values[field.id].trim());
        setMissing(empty?.id ?? null);
        if (empty) document.getElementById(empty.id)?.focus();
        else onSubmit(values.businessId.trim());
      }}
    >
      <div className="onb-fields">
        {FIELDS.map((field) => (
          <SetupField
            key={field.id}
            id={field.id}
            label={field.label}
            type={field.type}
            autoComplete="off"
            value={values[field.id]}
            error={missing === field.id ? field.error : undefined}
            onChange={(event) => {
              setValues({ ...values, [field.id]: event.target.value });
              if (missing === field.id) setMissing(null);
            }}
          />
        ))}
      </div>
      <button type="submit" className="onb-btn">
        Connect
      </button>
    </form>
  );
}

export function PhorestSync({ onDone }: { onDone: () => void }) {
  const value = useProgress(SYNC_STEPS.length * 380, onDone);
  return <HairLoader label="Adding your numbers" steps={SYNC_STEPS} value={value} size={132} percent />;
}
