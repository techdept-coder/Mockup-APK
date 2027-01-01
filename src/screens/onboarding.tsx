import { useState, type CSSProperties } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { AddNumbers } from '../components/AddNumbers';
import { Collapse } from '../components/Collapse';
import { GradientControl } from '../components/GradientControl';
import { Icons } from '../components/Icons';
import { SetupField, SetupFrame } from '../components/SetupFrame';
import { SalonCard } from '../components/SalonCard';
import { HairLoader } from '../components/HairLoader';
import { DemoNote, useProgress } from '../components/SetupParts';
import { brandVars } from '../lib/brand';
import { canManagePhorest } from '../lib/roles';
import { sameLook, samplePalette, themeFromColor, websiteHost } from '../lib/sampleBrand';
import { PRICE, formatTrialEnd, localToday, trialOf } from '../lib/trial';
import type { SalonTheme } from '../lib/types';
import { DEFAULT_THEME } from '../mock/fixtures';
import { firstNameOf } from '../mock/stylists';
import { useStore } from '../mock/store';

/** Setup after signing up: salon, colours, numbers, trial. The step is saved, so a refresh comes back to it. */
export function SetupScreen() {
  const { session, activeSalon, setupForSalon, saveSetup } = useStore();
  if (!session) return <Navigate to="/welcome" replace />;
  if (!session.isOnboarding || !activeSalon) return <Navigate to="/dashboard" replace />;

  const step = setupForSalon(activeSalon.id)?.step ?? 'salon';
  if (step === 'salon') return <SalonStep />;
  if (step === 'colours') return <ColoursStep />;
  if (step === 'numbers') {
    const ready = () => saveSetup({ step: 'ready' });
    return <AddNumbers step={3} onBack={() => saveSetup({ step: 'colours' })} onDone={ready} onLater={ready} />;
  }
  return <ReadyStep />;
}

/** The numbers step again, for a salon that skipped it. */
export function AddNumbersScreen() {
  const { session, activeSalon } = useStore();
  const navigate = useNavigate();
  if (!session) return <Navigate to="/welcome" replace />;
  if (session.isOnboarding) return <Navigate to="/setup" replace />;
  if (!canManagePhorest(session.user.role, activeSalon?.memberRole)) return <Navigate to="/dashboard" replace />;
  const home = () => navigate('/dashboard', { replace: true });
  return <AddNumbers onBack={home} onDone={home} />;
}

function SalonStep() {
  const { activeSalon, setupForSalon, saveSetup, signOut } = useStore();
  const setup = setupForSalon(activeSalon?.id ?? null);
  const [name, setName] = useState(activeSalon?.name ?? '');
  const [website, setWebsite] = useState(setup?.website ?? '');
  const [error, setError] = useState<{ field: 'salon' | 'website'; text: string } | null>(null);

  function submit() {
    const host = websiteHost(website);
    const problem = !name.trim()
      ? ({ field: 'salon', text: 'Enter your salon’s name.' } as const)
      : website.trim() && !host
        ? ({ field: 'website', text: 'Check the address. It should look like yoursalon.com' } as const)
        : null;
    setError(problem);
    if (problem) return document.getElementById(problem.field)?.focus();
    const same = (host ?? '') === setup?.website && setup?.coloursReady;
    saveSetup({ salonName: name.trim(), website: host ?? '', coloursReady: host ? Boolean(same) : true, step: 'colours' });
  }

  return (
    <SetupFrame
      data-dev="setup.salon"
      view="salon"
      step={1}
      title="Name your salon"
      onSubmit={submit}
      footer={
        <>
          <button type="submit" className="onb-btn">
            Continue
          </button>
          <button type="button" className="onb-link" onClick={signOut}>
            Sign out
          </button>
        </>
      }
    >
      {activeSalon ? <SalonCard salon={{ ...activeSalon, name: name.trim() }} website={websiteHost(website) ?? undefined} theme={DEFAULT_THEME} /> : null}
      <div className="onb-fields">
        <SetupField
          id="salon"
          label="Salon name"
          autoComplete="off"
          value={name}
          error={error?.field === 'salon' ? error.text : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
        <SetupField
          id="website"
          label="Website (optional)"
          placeholder="yoursalon.com"
          type="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          hint="We’ll match your colours to it."
          value={website}
          error={error?.field === 'website' ? error.text : undefined}
          onChange={(event) => {
            setWebsite(event.target.value);
            setError(null);
          }}
        />
      </div>
    </SetupFrame>
  );
}

/** Offered when there is no website to match. */
const STARTERS = ['#0F5C4C', '#A3324F', '#F4B8CB'];

const SITE_STEPS = ['Opening your website', 'Picking out your colours', 'Dressing Pulse to match'];

function ColoursStep() {
  const { activeSalon, setupForSalon, saveSetup, themeForSalon, saveTheme } = useStore();
  const setup = setupForSalon(activeSalon?.id ?? null);
  const website = setup?.website ?? '';
  const reading = Boolean(website) && !setup?.coloursReady;
  const theme = themeForSalon(activeSalon?.id ?? null);
  const found = website ? samplePalette(website) : STARTERS;
  const [mixing, setMixing] = useState(false);
  const wear = (next: SalonTheme) => activeSalon && saveTheme(activeSalon.id, next);
  const from = (color: string) => themeFromColor(color, [...DEFAULT_THEME.applyTo]);

  const value = useProgress(
    SITE_STEPS.length * 1200,
    () => {
      wear(from(found[0]!));
      saveSetup({ coloursReady: true });
    },
    reading,
  );

  const options = [
    ...found.map((color, at) => ({ look: from(color), label: website ? `Website colour ${at + 1}` : `Colour ${at + 1}` })),
    { look: from(DEFAULT_THEME.color), label: 'Spark’s colours' },
  ];
  const custom = !options.some((option) => sameLook(option.look, theme));

  return (
    <SetupFrame
      data-dev="setup.colours"
      view={reading ? 'reading-site' : 'colours'}
      step={2}
      onBack={() => saveSetup({ step: 'salon' })}
      title={reading ? 'Finding your colours' : website ? 'We found your colours' : 'Pick your colour'}
      text={reading ? website : mixing ? undefined : 'Pulse will wear the one you choose.'}
      footer={
        reading ? undefined : (
          <button type="button" className="onb-btn" onClick={() => saveSetup({ step: 'numbers' })}>
            Looks like us
          </button>
        )
      }
    >
      {activeSalon ? <SalonCard salon={activeSalon} website={setup?.website} theme={reading ? null : theme} /> : null}
      {reading ? (
        <>
          <div className="onb-swatches" aria-hidden="true">
            {found.map((color, i) => (
              <i key={color}>{value >= (i + 1) / (found.length + 1) ? <b style={{ background: color }} /> : null}</i>
            ))}
          </div>
          <HairLoader label="Finding your colours" steps={SITE_STEPS} value={value} tone="white" />
        </>
      ) : (
        <>
          <div className="onb-swatches" role="group" aria-label="Colours">
            {options.map((option) => (
              <button
                key={option.label}
                type="button"
                aria-label={option.label}
                aria-pressed={sameLook(option.look, theme)}
                style={{ background: option.look.color }}
                onClick={() => wear(option.look)}
              />
            ))}
            <button
              type="button"
              className={`own ${custom ? 'on' : ''}`}
              aria-label={custom ? 'Your own colours, selected' : 'Your own colours'}
              aria-expanded={mixing}
              aria-controls="own-colours"
              style={custom ? (brandVars(theme) as CSSProperties) : undefined}
              onClick={() => setMixing(!mixing)}
            >
              <Icons.plus size={20} />
            </button>
          </div>
          <Collapse open={mixing} id="own-colours">
            <GradientControl theme={theme} onChange={wear} />
          </Collapse>
          {website && !mixing ? <DemoNote>Sample colours. Your website wasn’t read.</DemoNote> : null}
        </>
      )}
    </SetupFrame>
  );
}

function ReadyStep() {
  const { session, activeSalon, setupForSalon, saveSetup, themeForSalon, finishOnboarding } = useStore();
  const navigate = useNavigate();
  const setup = setupForSalon(activeSalon?.id ?? null);
  const { endsOn } = trialOf(setup?.trialStartedOn ?? localToday());

  return (
    <SetupFrame
      data-dev="setup.trial"
      view="ready"
      step={4}
      onBack={setup?.numbersFrom ? undefined : () => saveSetup({ step: 'numbers' })}
      title={`You’re in, ${firstNameOf(session?.user.name ?? '')}`}
      footer={
        <button
          type="button"
          className="onb-btn"
          onClick={() => {
            finishOnboarding();
            navigate('/dashboard');
          }}
        >
          Open Pulse
        </button>
      }
    >
      {activeSalon ? <SalonCard salon={activeSalon} website={setup?.website} theme={themeForSalon(activeSalon.id)} real={Boolean(setup?.numbersFrom)} /> : null}
      <dl className="onb-group onb-found">
        <div>
          <dt>Free until</dt>
          <dd>{formatTrialEnd(endsOn)}</dd>
        </div>
        <div>
          <dt>Then</dt>
          <dd>{PRICE} a month</dd>
        </div>
      </dl>
      <p className="demo-note">No card needed today.{setup?.numbersFrom ? '' : ' Add your numbers any time from Pulse.'}</p>
    </SetupFrame>
  );
}
