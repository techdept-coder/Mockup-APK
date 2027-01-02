import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { computeDelta, formatGoal, formatKpiValue, goalProgress } from '../lib/format';
import { goalColor, isPositive } from '../lib/kpis';
import type { PulseKpi, User } from '../lib/types';
import { DeltaText } from './DeltaText';
import { Icons } from './Icons';

export function Button({
  label,
  variant = 'primary',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse' | 'onDark';
}) {
  return (
    <button type="button" className={`btn btn-${variant}`} {...props}>
      {label}
    </button>
  );
}

export function UserAvatar({ user }: { user: User | undefined }) {
  if (user?.photoUrl) return <img className="avatar user-avatar" src={user.photoUrl} alt="" />;
  return <span className="avatar user-avatar">{(user?.name ?? '?').charAt(0).toUpperCase()}</span>;
}

export function Card({
  children,
  muted,
  onClick,
  className = '',
  'data-dev': dev,
}: {
  children: ReactNode;
  muted?: boolean;
  onClick?: () => void;
  className?: string;
  /** The Dev mode section this belongs to. */
  'data-dev'?: string;
}) {
  const cls = `card ${muted ? 'muted-tone' : ''} ${onClick ? 'pressable' : ''} ${className}`.trim();
  if (onClick) {
    return (
      <button type="button" className={cls} data-dev={dev} onClick={onClick}>
        {children}
      </button>
    );
  }
  return (
    <div className={cls} data-dev={dev}>
      {children}
    </div>
  );
}

export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
    </label>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  compact,
}: {
  /** `name` is what a screen reader says for a short label, such as "4 weeks" for "4W". */
  options: ReadonlyArray<{ value: T; label: string; name?: string }>;
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
}) {
  const selected = options.findIndex((option) => option.value === value);
  return (
    <div
      className={`segmented sliding ${compact ? 'compact' : ''}`}
      role="tablist"
      style={{ '--count': options.length, '--selected-index': selected } as CSSProperties}
    >
      {selected >= 0 ? <span className="segmented-thumb" aria-hidden="true" /> : null}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-label={option.name}
          aria-selected={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  action,
  onBack,
}: {
  title: string;
  subtitle?: string;
  action?: { label: string; onClick: () => void };
  onBack?: () => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="header-row">
      <button type="button" className="icon-btn" aria-label="Back" onClick={onBack ?? (() => navigate(-1))}>
        <Icons.back />
      </button>
      <div className="grow">
        <div className="heading">{title}</div>
        {subtitle ? <div className="caption muted">{subtitle}</div> : null}
      </div>
      {action ? (
        <button type="button" className="btn btn-secondary" style={{ width: 'auto', minHeight: 40, padding: '0 14px' }} onClick={action.onClick}>
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

/** Filled with the salon's colours when the number improved or reached its goal, and white otherwise. */
export function KpiCard({ kpi, currency, onClick }: { kpi: PulseKpi; currency: string; onClick?: () => void }) {
  const filled = isPositive(kpi);
  const reached = kpi.status === 'ON_TRACK';

  return (
    <Card onClick={onClick} className={`kpi-card ${filled ? 'filled' : ''}`}>
      <span className="kpi-name">{kpi.label}</span>
      <span className="metric">{formatKpiValue(kpi.value, kpi.unit, currency)}</span>
      {computeDelta(kpi) ? <DeltaText kpi={kpi} onPanel={filled} /> : <span className="delta-text flat">{kpi.value === null ? (kpi.unavailable ?? 'No data') : 'New'}</span>}
      {kpi.target !== null ? (
        <span className="kpi-goal">
          <span className="track">
            <span style={{ width: `${Math.round((goalProgress(kpi) ?? 0) * 100)}%`, background: filled ? undefined : goalColor(kpi.status) }} />
          </span>
          <span className="kpi-goal-text">
            Goal {formatGoal(kpi.target, kpi.unit, currency)}
            {reached ? (
              <>
                <Icons.check size={14} />
                <span className="sr-only">reached</span>
              </>
            ) : null}
          </span>
        </span>
      ) : null}
    </Card>
  );
}

export function TrendBars({
  values,
  labels,
  target,
  highlight,
  selectedIndex,
  onBarClick,
  barNames,
  expected,
  scroll,
}: {
  values: Array<number | null>;
  labels: string[];
  target: number | null;
  highlight: string;
  selectedIndex?: number | null;
  onBarClick?: (index: number) => void;
  /** What a screen reader calls each bar. Defaults to its label and raw value. */
  barNames?: Array<string | undefined>;
  /** Which bars are still to come. They are outlined, and the last one before them stands out instead. */
  expected?: boolean[];
  scroll?: boolean;
}) {
  const max = Math.max(...values.map((v) => v ?? 0), target ?? 0) * 1.15 || 1;
  const clickable = Boolean(onBarClick);
  const latest = values.length - 1 - (expected ?? []).filter(Boolean).length;
  return (
    <div className={scroll ? 'chart-scroll' : undefined}>
      <div
        className={`chart ${scroll ? 'chart-wide' : ''}`}
        style={{ position: 'relative', minWidth: scroll ? Math.max(560, values.length * 28) : undefined }}
      >
        {target !== null ? (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: `${(target / max) * 100}%`,
              borderTop: '1px dashed var(--text-faint)',
            }}
          />
        ) : null}
        {values.map((value, i) => {
          const active = selectedIndex == null ? i === latest : i === selectedIndex;
          const bar = (
            <div
              className={`chart-bar ${selectedIndex === i ? 'selected' : ''} ${expected?.[i] ? 'expected' : ''}`}
              style={{
                height: `${Math.max(4, ((value ?? 0) / max) * 100)}%`,
                background: expected?.[i] || (expected?.some(Boolean) && !active) ? undefined : active ? highlight : 'var(--accent-soft)',
              }}
            />
          );
          return (
            <div className="chart-col" key={`${labels[i] ?? i}-${i}`}>
              {clickable ? (
                <button
                  type="button"
                  className="chart-hit"
                  aria-label={barNames?.[i] ?? `${labels[i] ?? `Bar ${i + 1}`}, ${value ?? 0}`}
                  aria-pressed={selectedIndex === i}
                  onClick={() => onBarClick?.(i)}
                >
                  {bar}
                </button>
              ) : (
                bar
              )}
            </div>
          );
        })}
      </div>
      <div
        className={`row chart-labels ${scroll ? 'chart-wide' : ''}`}
        style={{ marginTop: 6, minWidth: scroll ? Math.max(560, values.length * 28) : undefined }}
      >
        {labels.map((label, i) => (
          <div key={`${label}-${i}`} className="caption faint" style={{ flex: 1, textAlign: 'center' }}>
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Stylists without a place in a pie share its first four colours. */
function badgeIndex(id: string): number {
  const match = /_(\d+)$/.exec(id);
  if (match) {
    const idx = Math.max(0, Number(match[1]) - 1);
    return idx % 4;
  }
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % 4;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function shortName(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0] ?? name;
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

/** `slice` gives the badge the colour of that slice in the pie beside it. */
export function StylistAvatar({ id, name, slice }: { id: string; name: string; slice?: number }) {
  return (
    <div className={`stylist-avatar badge-${(slice ?? badgeIndex(id)) % 6}`}>
      {initials(name)}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; bg: string; fg: string }> = {
    PUBLISHED: { label: 'Approved', bg: 'var(--positive-soft)', fg: 'var(--positive)' },
    PENDING_REVIEW: { label: 'Awaiting review', bg: 'var(--warning-soft)', fg: 'var(--warning)' },
    CHANGES_REQUESTED: { label: 'Changes requested', bg: 'var(--negative-soft)', fg: 'var(--negative)' },
    DRAFT: { label: 'Draft', bg: 'var(--surface-muted)', fg: 'var(--text-muted)' },
    ok: { label: 'Synced', bg: 'var(--positive-soft)', fg: 'var(--positive)' },
    stale: { label: 'Stale', bg: 'var(--warning-soft)', fg: 'var(--warning)' },
    not_connected: { label: 'Not connected', bg: 'var(--surface-muted)', fg: 'var(--text-muted)' },
    syncing: { label: 'Syncing', bg: 'var(--accent-soft)', fg: 'var(--accent)' },
    error: { label: 'Error', bg: 'var(--negative-soft)', fg: 'var(--negative)' },
  };
  const item = map[status] ?? { label: status, bg: 'var(--surface-muted)', fg: 'var(--text-muted)' };
  return (
    <span className="badge" style={{ background: item.bg, color: item.fg }}>
      {item.label}
    </span>
  );
}
