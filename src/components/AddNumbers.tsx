import { useEffect, useRef, useState } from 'react';

import { formatKpiValue } from '../lib/format';
import type { NumbersSource } from '../lib/types';
import { useStore } from '../mock/store';
import { HairLoader } from './HairLoader';
import { Icons } from './Icons';
import { PhorestDetails, SYNC_STEPS } from './PhorestConnect';
import { SalonCard } from './SalonCard';
import { SetupFrame } from './SetupFrame';
import { DemoNote, useProgress } from './SetupParts';

const REPORT_TYPES = ['xlsx', 'csv', 'pdf'];

type View =
  | { name: 'choose' }
  | { name: 'phorest' }
  | { name: 'syncing'; businessId: string }
  | { name: 'reading' | 'found'; source: 'UPLOAD' | 'PHOTO'; file: string; photo: string | null };

/** What is wrong with a chosen file, or null when it can be used. Only its name, type and size are looked at. */
function problemWith(file: File, source: 'UPLOAD' | 'PHOTO'): string | null {
  const type = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (source === 'PHOTO' && !file.type.startsWith('image/')) return 'That isn’t a photo. Choose a picture of your report.';
  if (source === 'UPLOAD' && type === 'xls') return 'That’s an older Excel file. Save it as .xlsx and try again.';
  if (source === 'UPLOAD' && !REPORT_TYPES.includes(type)) return 'We can’t open that type. Choose an .xlsx, .csv or .pdf file.';
  if (!file.size) return 'That file is empty. Choose another one.';
  return null;
}

/** The salon's card filling in as Phorest's numbers arrive. */
function Syncing({ step, onDone }: { step?: number; onDone: () => void }) {
  const { activeSalon, setupForSalon, themeForSalon } = useStore();
  const value = useProgress(SYNC_STEPS.length * 600, onDone);
  return (
    <SetupFrame data-dev="setup.numbers" view="syncing" step={step} title="Adding your numbers">
      {activeSalon ? <SalonCard salon={activeSalon} website={setupForSalon(activeSalon.id)?.website} theme={themeForSalon(activeSalon.id)} real progress={value} /> : null}
      <HairLoader label="Adding your numbers" steps={SYNC_STEPS} value={value} tone="white" />
    </SetupFrame>
  );
}

/** The report's numbers, filling in one by one, then there to check. */
function ReportNumbers({
  step,
  source,
  file,
  photo,
  found,
  onFound,
  onBack,
  onUse,
}: {
  step?: number;
  source: 'UPLOAD' | 'PHOTO';
  file: string;
  photo: string | null;
  found: boolean;
  onFound: () => void;
  onBack: () => void;
  onUse: () => void;
}) {
  const { activeSalon, numbersToAdd } = useStore();
  const [kpis] = useState(numbersToAdd);
  const value = useProgress(kpis.length * 420, onFound, !found);
  return (
    <SetupFrame
      data-dev="setup.numbers"
      view={found ? 'found' : 'reading'}
      step={step}
      onBack={onBack}
      title={found ? `${kpis.length} of ${kpis.length} numbers found` : 'Reading your report'}
      text={found ? 'This week. Do these look right?' : <span className="onb-file">{file}</span>}
      footer={
        found ? (
          <>
            <button type="button" className="onb-btn" onClick={onUse}>
              Use these numbers
            </button>
            <button type="button" className="onb-link" onClick={onBack}>
              Choose another
            </button>
          </>
        ) : undefined
      }
    >
      {photo || !found ? (
        <div className="onb-reading">
          {photo ? (
            <div className="onb-photo">
              <img src={photo} alt="The report you chose" />
            </div>
          ) : null}
          {/* Stays beside the photo when it is done, so the photo doesn't move. */}
          <HairLoader label="Reading your report" value={value} size={56} tone="white" />
        </div>
      ) : null}
      <dl className="onb-group onb-found">
        {kpis.map((kpi, i) => (
          <div key={kpi.key}>
            <dt>{kpi.label}</dt>
            <dd>{found || value * kpis.length >= i + 1 ? <span>{formatKpiValue(kpi.value, kpi.unit, activeSalon?.currency)}</span> : <i />}</dd>
          </div>
        ))}
      </dl>
      {found ? <DemoNote>These are sample numbers. Your {source === 'PHOTO' ? 'photo' : 'file'} wasn’t read or sent.</DemoNote> : null}
    </SetupFrame>
  );
}

/** Phorest, a report, a photo, or later. Used in setup and from an empty Pulse. */
export function AddNumbers({ step, onBack, onDone, onLater }: { step?: number; onBack: () => void; onDone: () => void; onLater?: () => void }) {
  const { activeSalon, setupForSalon, addNumbers, themeForSalon } = useStore();
  const [view, setView] = useState<View>({ name: 'choose' });
  const [problem, setProblem] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const photoRef = useRef<HTMLInputElement | null>(null);
  const photo = 'photo' in view ? view.photo : null;

  useEffect(() => (photo ? () => URL.revokeObjectURL(photo) : undefined), [photo]);

  function choose(source: 'UPLOAD' | 'PHOTO', input: HTMLInputElement) {
    const file = input.files?.[0];
    // Lets the same file be chosen again after an error.
    input.value = '';
    if (!file) return;
    const found = problemWith(file, source);
    setProblem(found);
    if (!found) setView({ name: 'reading', source, file: file.name, photo: source === 'PHOTO' ? URL.createObjectURL(file) : null });
  }

  function save(source: NumbersSource, businessId?: string) {
    addNumbers(source, businessId);
    onDone();
  }

  const choices = () => setView({ name: 'choose' });

  if (view.name === 'phorest') {
    return (
      <SetupFrame data-dev="setup.numbers" view="phorest" step={step} onBack={choices} title="Connect Phorest">
        <PhorestDetails onSubmit={(businessId) => setView({ name: 'syncing', businessId })} />
        <DemoNote>Nothing is sent to Phorest. Any details work.</DemoNote>
      </SetupFrame>
    );
  }

  if (view.name === 'syncing') return <Syncing step={step} onDone={() => save('PHOREST', view.businessId)} />;

  if (view.name === 'reading' || view.name === 'found') {
    return (
      <ReportNumbers
        step={step}
        source={view.source}
        file={view.file}
        photo={view.photo}
        found={view.name === 'found'}
        onFound={() => setView({ ...view, name: 'found' })}
        onBack={choices}
        onUse={() => save(view.source)}
      />
    );
  }

  return (
    <SetupFrame
      data-dev="setup.numbers"
      view="choose"
      step={step}
      onBack={onBack}
      title="Add your numbers"
      footer={
        onLater ? (
          <button type="button" className="onb-link" onClick={onLater}>
            I’ll do this later
          </button>
        ) : undefined
      }
    >
      {activeSalon ? <SalonCard salon={activeSalon} website={setupForSalon(activeSalon.id)?.website} theme={themeForSalon(activeSalon.id)} /> : null}
      <div className="onb-group onb-choices">
        <button type="button" className="onb-choice" onClick={() => setView({ name: 'phorest' })}>
          <Icons.link />
          <span>
            <strong>Connect Phorest</strong>
            <small>Updates on its own</small>
          </span>
          <Icons.chevron size={18} />
        </button>
        <button type="button" className="onb-choice" onClick={() => uploadRef.current?.click()}>
          <Icons.report />
          <span>
            <strong>Upload a report</strong>
            <small>Excel, CSV or PDF</small>
          </span>
          <Icons.chevron size={18} />
        </button>
        <button type="button" className="onb-choice" onClick={() => photoRef.current?.click()}>
          <Icons.camera />
          <span>
            <strong>Take a photo</strong>
            <small>Of your sales report</small>
          </span>
          <Icons.chevron size={18} />
        </button>
      </div>
      <input ref={uploadRef} type="file" hidden aria-label="Report file" accept=".xlsx,.csv,.pdf" onChange={(event) => choose('UPLOAD', event.target)} />
      <input ref={photoRef} type="file" hidden aria-label="Report photo" accept="image/*" capture="environment" onChange={(event) => choose('PHOTO', event.target)} />
      {problem ? (
        <p className="onb-problem" role="alert">
          {problem}
        </p>
      ) : null}
    </SetupFrame>
  );
}
