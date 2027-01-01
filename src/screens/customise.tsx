import { useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { GradientControl } from '../components/GradientControl';
import { Icons } from '../components/Icons';
import { Button, Card, Field, ScreenHeader, SegmentedControl, StatusBadge, UserAvatar } from '../components/ui';
import { brandVars } from '../lib/brand';
import { CONTEXT_COUNT, answeredCount } from '../lib/businessContext';
import { FREQUENCY_LABELS, NOTIFICATION_TYPES, SEND_TIME_LABELS } from '../lib/notifications';
import { KPI_INFO, KPI_KEYS, KPI_UNITS, LOWER_IS_BETTER } from '../lib/kpis';
import { fadeThrough } from '../lib/motion';
import { MEMBER_ROLE_LABELS, ROLE_LABELS, canManagePhorest, canReviewReports } from '../lib/roles';
import type { DashboardPreference, KpiKey, SalonTheme, SendTime, ThemeMode, ThemeTarget } from '../lib/types';
import { themeFromColor } from '../lib/sampleBrand';
import { PRICE, formatTrialEnd, trialOf } from '../lib/trial';
import { BRAND_PRESETS } from '../mock/fixtures';
import { BPM_WEIGHTS, type BpmMetric } from '../mock/bpm';
import { useStore } from '../mock/store';

export function CustomiseScreen() {
  const navigate = useNavigate();
  const { session, activeSalon, salonsForUser, signOut, prefsForSalon, goalsForSalon, themeForSalon, phorestForSalon, notificationsForSalon, uiMode, setUiMode, darkMode, setDarkMode, setupForSalon, contextForSalon } = useStore();
  const setup = setupForSalon(activeSalon?.id ?? null);
  const trial = setup ? trialOf(setup.trialStartedOn) : null;
  const prefs = prefsForSalon(activeSalon?.id ?? null);
  const goals = goalsForSalon(activeSalon?.id ?? null);
  const theme = themeForSalon(activeSalon?.id ?? null);
  const phorest = phorestForSalon(activeSalon?.id ?? null);
  const context = contextForSalon(activeSalon?.id ?? null);
  const answered = answeredCount(context.answers);
  const canConnect = canManagePhorest(session?.user.role ?? null, activeSalon?.memberRole);
  const notifications = notificationsForSalon(activeSalon?.id ?? null);
  const alertsOn = NOTIFICATION_TYPES.filter((type) => notifications[type.key] !== 'OFF').length;

  return (
    <div className="wide" data-dev="account.home">
      <div className="title">Account</div>
      <div className="caption muted">Make Pulse yours</div>

      <div className="cols">
        <div>
          <div className="focus-layout-pick" data-dev="account.layout">
            <div className="body-strong">Home layout</div>
            <p className="caption muted">Classic keeps the full Pulse board. Focus shows fewer numbers, clearer status, and Stella’s next step first.</p>
            <div className="segmented" style={{ marginTop: 12 }}>
              <button type="button" role="tab" aria-selected={uiMode === 'classic'} onClick={() => setUiMode('classic')}>
                Classic
              </button>
              <button type="button" role="tab" aria-selected={uiMode === 'focus'} onClick={() => setUiMode('focus')}>
                Focus
              </button>
            </div>
          </div>

          <button type="button" className="switch-row" role="switch" aria-checked={darkMode} data-dev="account.appearance" onClick={() => fadeThrough(() => setDarkMode(!darkMode))}>
            <span className="body-strong">Dark mode</span>
            <span className={`switch ${darkMode ? 'on' : ''}`} />
          </button>

          <button type="button" className="hero" style={{ width: '100%', textAlign: 'left', border: 0, margin: '24px 0 16px' }} onClick={() => navigate('/customise/brand')}>
            <div className="heading">Your branding</div>
            <div className="caption hero-ink-muted">Colours, gradients and backgrounds</div>
            <div className="row" style={{ marginTop: 16 }}>
              <div style={{ width: 44, height: 44, borderRadius: 14, background: theme.color, border: '2px solid var(--hero-ink)' }} />
              <div style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--fuchsia)' }} />
              <div style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--gold)' }} />
              <div style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--accent)' }} />
            </div>
            <div className="row" style={{ marginTop: 16 }}>
              {(['SOLID', 'GRADIENT', 'IMAGE'] as ThemeMode[]).map((look) => (
                <span
                  key={look}
                  className="chip"
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    background: look === theme.mode ? 'var(--surface)' : 'var(--hero-chip)',
                    color: look === theme.mode ? 'var(--text)' : 'var(--hero-ink)',
                  }}
                >
                  {look === 'SOLID' ? 'Solid' : look === 'GRADIENT' ? 'Gradient' : 'Image'}
                </span>
              ))}
            </div>
          </button>

          {canConnect ? (
            <HubRow
              icon={<Icons.stella />}
              title="Business context"
              subtitle={context.finishedOn ? 'Stella knows your business' : answered ? `${answered} of ${CONTEXT_COUNT} answered` : 'Tell Stella how your salon works'}
              onClick={() => navigate('/business-context')}
              tint="var(--accent-fill)"
            />
          ) : null}
          <HubRow icon={<Icons.grid />} title="Metrics on screen" subtitle={`${prefs.metrics.length} of ${KPI_KEYS.length} showing`} onClick={() => navigate('/customise/metrics')} tint="var(--accent-fill)" />
          <HubRow icon={<Icons.flag />} title="Weekly goals" subtitle={`${goals.length} salon goals`} onClick={() => navigate('/customise/goals')} tint="var(--gold)" />
          <HubRow icon={<Icons.bell />} title="Notifications" subtitle={alertsOn ? `${alertsOn} of ${NOTIFICATION_TYPES.length} alerts on` : 'All alerts off'} onClick={() => navigate('/customise/notifications')} tint="var(--accent-fill)" />
          {canReviewReports(session?.user.role ?? null) ? (
            <HubRow icon={<Icons.sparkles />} title="Spark review" subtitle="Salons and reports you look after" onClick={() => navigate('/review')} tint="var(--fuchsia)" />
          ) : null}
          <HubRow
            icon={<Icons.link />}
            title="Phorest"
            subtitle={phorest.connected ? 'Connected' : canConnect ? 'Connect it to fill in your numbers' : "Your salon's owner can connect it"}
            onClick={phorest.connected || canConnect ? () => navigate('/connect-phorest') : undefined}
            tint="var(--fuchsia)"
          />

        </div>
        <div>
          <div className="overline muted" style={{ margin: '24px 0 12px' }}>
            ACCOUNT
          </div>
          {session ? (
            <Card>
              <div className="row">
                <UserAvatar user={session.user} />
                <div className="grow">
                  <div className="heading">{session.user.name}</div>
                  <div className="caption muted">{session.user.email}</div>
                </div>
              </div>
              <div style={{ marginTop: 8 }}>
                <span className="badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                  {ROLE_LABELS[session.user.role]}
                </span>
              </div>
            </Card>
          ) : null}

          {trial ? (
            <Card data-dev="account.plan">
              <div className="heading">Plan</div>
              <div className="body-strong" style={{ marginTop: 8 }}>
                {trial.daysLeft ? `Free trial, ${trial.daysLeft} ${trial.daysLeft === 1 ? 'day' : 'days'} left` : 'Free trial ended'}
              </div>
              <div className="caption muted">{trial.daysLeft ? `${PRICE} a month after ${formatTrialEnd(trial.endsOn)}` : `${PRICE} a month`}</div>
            </Card>
          ) : null}

          <Card>
            <div className="overline muted">SALON ACCESS</div>
            {salonsForUser.map((salon) => (
              <div key={salon.id} className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
                <div>
                  <div className="body-strong">{salon.location ? `${salon.name}, ${salon.location}` : salon.name}</div>
                  <div className="caption faint">
                    {salon.memberRole ? MEMBER_ROLE_LABELS[salon.memberRole] : ''}
                  </div>
                </div>
                <StatusBadge status={salon.syncStatus} />
              </div>
            ))}
          </Card>

          <Card muted>
            <div className="overline muted">BUILD</div>
            <InfoRow label="App version" value="0.1.0 web prototype" />
            <InfoRow label="Platform" value="browser" />
            <InfoRow label="Data source" value="Mock data" />
          </Card>

          <Button
            label="Sign out"
            variant="danger"
            onClick={() => {
              signOut();
              navigate('/welcome');
            }}
          />
        </div>
      </div>
    </div>
  );
}

function HubRow({
  icon,
  title,
  subtitle,
  onClick,
  tint,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onClick?: () => void;
  tint: string;
}) {
  return (
    <Card onClick={onClick}>
      <div className="row">
        <div className="avatar" style={{ background: tint, width: 40, height: 40, borderRadius: 14, color: '#fff' }}>
          {icon}
        </div>
        <div className="grow">
          <div className="body-strong">{title}</div>
          <div className="caption muted">{subtitle}</div>
        </div>
        {onClick ? <Icons.chevron size={18} /> : null}
      </div>
    </Card>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
      <span className="caption muted">{label}</span>
      <span className="caption">{value}</span>
    </div>
  );
}

function ChoiceGroup<T extends string>({
  name,
  title,
  description,
  options,
  value,
  onChange,
}: {
  name: string;
  title: string;
  description: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="choice-group" aria-describedby={`${name}-hint`}>
      <legend className="body-strong">{title}</legend>
      <p id={`${name}-hint`} className="caption muted">
        {description}
      </p>
      <div className="choice-row">
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const SEND_TIMES = (Object.keys(SEND_TIME_LABELS) as SendTime[]).map((value) => ({ value, label: SEND_TIME_LABELS[value] }));

export function NotificationsScreen() {
  const navigate = useNavigate();
  const { activeSalon, notificationsForSalon, saveNotifications } = useStore();
  if (!activeSalon) return <div className="empty">No salon selected.</div>;
  const prefs = notificationsForSalon(activeSalon.id);

  return (
    <div data-dev="account.notifications">
      <ScreenHeader
        title="Notifications"
        onBack={() => navigate('/customise')}
        action={{ label: 'Alerts', onClick: () => navigate('/alerts') }}
      />
      <Card className="choice-card">
        {NOTIFICATION_TYPES.map((type) => (
          <ChoiceGroup
            key={type.key}
            name={type.key}
            title={type.title}
            description={type.description}
            options={type.options.map((value) => ({ value, label: FREQUENCY_LABELS[value] }))}
            value={prefs[type.key]}
            onChange={(value) => saveNotifications(activeSalon.id, { ...prefs, [type.key]: value })}
          />
        ))}
        <ChoiceGroup
          name="sendTime"
          title="Send time"
          description="For daily, weekly and monthly alerts."
          options={SEND_TIMES}
          value={prefs.sendTime}
          onChange={(value) => saveNotifications(activeSalon.id, { ...prefs, sendTime: value })}
        />
      </Card>
      <p className="caption muted">Changes save as you make them. This prototype shows alerts in the app only, not on your phone.</p>
    </div>
  );
}

export function BrandStudioScreen() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { activeSalon, themeForSalon, saveTheme } = useStore();
  const saved = themeForSalon(activeSalon?.id ?? null);
  const [mode, setMode] = useState<ThemeMode>((params.get('look') as ThemeMode | null) ?? saved.mode);
  // Looks saved before gradients kept their second colour start with one that suits.
  const [look, setLook] = useState<SalonTheme>(() => ({ ...saved, gradient: saved.gradient ?? themeFromColor(saved.color, saved.applyTo).gradient }));
  const preview: SalonTheme = { ...look, mode };
  const { applyTo } = look;

  return (
    <div data-dev="account.brand">
      <ScreenHeader title="Brand Studio" subtitle="The colour Pulse wears" action={{ label: 'Save', onClick: () => {
        if (!activeSalon || mode === 'IMAGE') return;
        saveTheme(activeSalon.id, preview);
        navigate('/customise');
      } }} />
      <SegmentedControl
        options={[
          { value: 'SOLID', label: 'Solid' },
          { value: 'GRADIENT', label: 'Gradient' },
          { value: 'IMAGE', label: 'Image' },
        ]}
        value={mode}
        onChange={setMode}
      />

      {mode === 'IMAGE' ? (
        <div className="empty">
          <div className="heading">Photo backgrounds are coming</div>
          <p className="caption muted">Image looks aren&apos;t in this prototype yet.</p>
        </div>
      ) : (
        <div className="stack" style={{ marginTop: 16 }}>
          <div className="hero" style={brandVars({ ...preview, applyTo: ['header'] }) as CSSProperties}>
            <div className="heading">Preview</div>
            <div className="caption hero-ink-muted">Header card on Pulse</div>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {BRAND_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                aria-pressed={look.color.toUpperCase() === preset.color}
                onClick={() => setLook(themeFromColor(preset.color, applyTo, look.gradient?.angle))}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  border: look.color.toUpperCase() === preset.color ? '2px solid var(--text)' : '1px solid var(--border)',
                  background: preset.color,
                }}
                aria-label={preset.name}
              />
            ))}
          </div>
          <GradientControl theme={preview} onChange={setLook} pickMode={false} />
          {([
            ['header', 'Header', 'The big card at the top of Pulse'],
            ['buttons', 'Buttons', 'Main buttons across the app'],
            ['highlights', 'Highlights', 'Selected tabs, switches and charts'],
          ] as Array<[ThemeTarget, string, string]>).map(([key, label, description]) => (
            <Card key={key}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <div className="body-strong">{label}</div>
                  <div className="caption muted">{description}</div>
                </div>
                <button
                  type="button"
                  className={`switch ${applyTo.includes(key) ? 'on' : ''}`}
                  aria-pressed={applyTo.includes(key)}
                  onClick={() =>
                    setLook({ ...look, applyTo: applyTo.includes(key) ? applyTo.filter((item) => item !== key) : [...applyTo, key] })
                  }
                />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function GoalsScreen() {
  const navigate = useNavigate();
  const { activeSalon, goalsForSalon, saveGoals } = useStore();
  const existing = goalsForSalon(activeSalon?.id ?? null);
  const readOnly = activeSalon?.memberRole === 'member';
  const [typed, setTyped] = useState<Record<KpiKey, string>>(
    () => Object.fromEntries(KPI_KEYS.map((key) => [key, String(existing.find((g) => g.kpi === key)?.weeklyTarget ?? '')])) as Record<KpiKey, string>,
  );
  const [error, setError] = useState<string | null>(null);

  return (
    <div data-dev="account.goals">
      <ScreenHeader title="Weekly goals" subtitle={readOnly ? 'View only' : 'New goals count from today'} />
      <div className="stack">
        {KPI_KEYS.map((key) => (
          <Field
            key={key}
            label={`${KPI_INFO[key].label}${LOWER_IS_BETTER.has(key) ? ' (at most)' : ''}${key in BPM_WEIGHTS ? ` · ${BPM_WEIGHTS[key as BpmMetric]}% of Your Pulse` : ''}`}
            value={typed[key]}
            disabled={readOnly}
            onChange={(e) => setTyped((prev) => ({ ...prev, [key]: e.target.value }))}
            placeholder={KPI_UNITS[key] === 'PERCENT' ? '0–100' : 'Weekly target'}
          />
        ))}
      </div>
      {error ? <p className="caption" style={{ color: 'var(--negative)', marginTop: 12 }}>{error}</p> : null}
      {!readOnly ? (
        <div style={{ marginTop: 16 }}>
          <Button
            label="Save goals"
            onClick={() => {
              if (!activeSalon) return;
              const next = [];
              for (const key of KPI_KEYS) {
                const cleaned = typed[key].replace(/[,\s$%]/g, '');
                if (cleaned === '') continue;
                const value = Number(cleaned);
                if (!Number.isFinite(value) || value < 0) {
                  setError('Use a number, like 25000.');
                  return;
                }
                if (KPI_UNITS[key] === 'PERCENT' && value > 100) {
                  setError('Use a percentage up to 100.');
                  return;
                }
                next.push({ kpi: key, weeklyTarget: value });
              }
              saveGoals(activeSalon.id, next);
              navigate('/customise');
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function MetricsScreen() {
  const navigate = useNavigate();
  const { activeSalon, prefsForSalon, savePrefs } = useStore();
  const saved = prefsForSalon(activeSalon?.id ?? null);
  const [draft, setDraft] = useState<DashboardPreference>(saved);

  return (
    <div data-dev="account.metrics">
      <ScreenHeader
        title="My metrics"
        subtitle="Choose what fills your dashboard"
        action={{
          label: 'Save',
          onClick: () => {
            if (!activeSalon) return;
            savePrefs(activeSalon.id, draft);
            navigate('/customise');
          },
        }}
      />
      <div className="hero">
        <div className="title">
          {draft.metrics.length} of {KPI_KEYS.length} cards on
        </div>
        <div className="caption hero-ink-muted" style={{ marginTop: 8 }}>
          Fewer cards = faster reviews
        </div>
      </div>
      <div style={{ height: 16 }} />
      <Card>
        <div className="heading">Shown first</div>
        <div className="row" style={{ flexWrap: 'wrap', marginTop: 12 }}>
          <Chip
            label="Furthest from goal"
            selected={draft.heroMode === 'FURTHEST_FROM_GOAL'}
            onClick={() => setDraft((prev) => ({ ...prev, heroMode: 'FURTHEST_FROM_GOAL', heroKpi: null }))}
          />
          {draft.metrics.map((key) => (
            <Chip
              key={key}
              label={KPI_INFO[key].label}
              selected={draft.heroMode === 'FIXED' && draft.heroKpi === key}
              onClick={() => setDraft((prev) => ({ ...prev, heroMode: 'FIXED', heroKpi: key }))}
            />
          ))}
        </div>
      </Card>
      <Card>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="heading">On my dashboard</div>
          <button type="button" className="caption" style={{ border: 0, background: 'transparent', color: 'var(--accent)' }} onClick={() => navigate('/customise/metrics/arrange')}>
            Arrange
          </button>
        </div>
        {KPI_KEYS.map((key) => {
          const on = draft.metrics.includes(key);
          return (
            <div key={key} className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
              <div>
                <div className="body-strong">{KPI_INFO[key].label}</div>
                <div className="caption muted">{KPI_INFO[key].description}</div>
              </div>
              <button
                type="button"
                className={`switch ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    metrics: on ? prev.metrics.filter((item) => item !== key) : [...prev.metrics, key],
                  }))
                }
              />
            </div>
          );
        })}
      </Card>
    </div>
  );
}

function Chip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="chip"
      style={{
        border: 0,
        background: selected ? 'var(--selected)' : 'var(--surface-muted)',
        color: selected ? 'var(--text-on-selected)' : 'var(--text)',
      }}
    >
      {label}
    </button>
  );
}

export function ArrangeScreen() {
  const navigate = useNavigate();
  const { activeSalon, prefsForSalon, savePrefs } = useStore();
  const saved = prefsForSalon(activeSalon?.id ?? null);
  const [order, setOrder] = useState<KpiKey[]>(saved.metrics);

  function move(index: number, dir: -1 | 1) {
    const next = [...order];
    const swap = index + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[index], next[swap]] = [next[swap]!, next[index]!];
    setOrder(next);
  }

  return (
    <div data-dev="account.arrange">
      <ScreenHeader
        title="Arrange"
        subtitle="Order of the cards on Pulse"
        action={{
          label: 'Done',
          onClick: () => {
            if (!activeSalon) return;
            savePrefs(activeSalon.id, { ...saved, metrics: order });
            navigate('/customise/metrics');
          },
        }}
      />
      <div className="kpi-grid">
        {order.map((key) => (
          <Card key={key}>
            <div className="body-strong">{KPI_INFO[key].label}</div>
          </Card>
        ))}
      </div>
      <div className="heading" style={{ margin: '16px 0 12px' }}>
        Order
      </div>
      {order.map((key, index) => (
        <Card key={key}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="body-strong">{KPI_INFO[key].label}</div>
            <div className="row">
              <button type="button" className="icon-btn" onClick={() => move(index, -1)} aria-label="Move up">
                ↑
              </button>
              <button type="button" className="icon-btn" onClick={() => move(index, 1)} aria-label="Move down">
                ↓
              </button>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
