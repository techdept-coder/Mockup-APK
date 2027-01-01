import { useCallback, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { formatDayNumber, utcToday } from '../lib/dates';
import type { Salon } from '../lib/types';
import { useStore } from '../mock/store';
import { Icons } from './Icons';
import { UserAvatar } from './ui';
import { useDismiss } from './useDismiss';

/** Where to land after changing location. A page about one stylist or one report has no match at the next one. */
function pageAtNewSalon(pathname: string): string {
  if (/^\/reports\/(?!absences|log-absence)/.test(pathname)) return '/reports';
  if (pathname.startsWith('/review/')) return '/review';
  return pathname;
}

function salonLine(salon: Salon | null | undefined): string {
  if (!salon) return '';
  return salon.location ? `${salon.name} - ${salon.location}` : salon.name;
}

/** On narrow phones the salon name shortens first, so the location always shows. */
function SalonLine({ salon }: { salon: Salon | null | undefined }) {
  return (
    <>
      <span className="home-salon-name">{salon?.name}</span>
      {salon?.location ? <span className="home-salon-place">- {salon.location}</span> : null}
    </>
  );
}

function SalonSwitcher({ greeting }: { greeting: string }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { activeSalon, salonsForUser, setActiveSalonId } = useStore();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const listId = useId();

  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, wrapRef, toggleRef);

  return (
    <div className="home-salon" ref={wrapRef}>
      <button
        ref={toggleRef}
        type="button"
        className="home-salon-toggle"
        aria-label={`${greeting} ${salonLine(activeSalon)}. Change location`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
      >
        <span className="home-salon-text">
          <span className="heading">{greeting}</span>
          <span className="home-salon-line">
            <SalonLine salon={activeSalon} />
            <Icons.chevron size={14} />
          </span>
        </span>
      </button>
      <ul id={listId} className={`pick-list ${open ? 'open' : ''}`} inert={!open}>
        {salonsForUser.map((salon) => {
          const current = salon.id === activeSalon?.id;
          return (
            <li key={salon.id}>
              <button
                type="button"
                aria-current={current ? 'true' : undefined}
                onClick={() => {
                  setOpen(false);
                  toggleRef.current?.focus();
                  if (current) return;
                  setActiveSalonId(salon.id);
                  navigate(pageAtNewSalon(pathname), { replace: true });
                }}
              >
                <span>
                  {salon.location ?? salon.name}
                  {salon.location ? <span className="caption muted">{salon.name}</span> : null}
                </span>
                {current ? <Icons.check size={18} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** On every signed-in page: profile, greeting, salon, calendar and alerts. */
export function AppHeader({
  calendarOpen,
  hasDates,
  onToggleCalendar,
}: {
  calendarOpen: boolean;
  /** Whether this page has date fields of its own. Elsewhere the calendar opens them on Pulse. */
  hasDates: boolean;
  onToggleCalendar: () => void;
}) {
  const navigate = useNavigate();
  const { session, activeSalon, salonsForUser, unreadAlerts } = useStore();
  const canSwitch = salonsForUser.length > 1;
  const unread = unreadAlerts.length;
  const greeting = session?.user.name ? `Hi, ${session.user.name}!` : 'Hi!';

  return (
    <header className="home-header" data-dev="shell.header">
      <button type="button" className="home-profile" aria-label="Open account" onClick={() => navigate('/customise')}>
        <UserAvatar user={session?.user} />
      </button>
      {canSwitch ? (
        <SalonSwitcher greeting={greeting} />
      ) : (
        <div className="home-salon home-salon-text">
          <span className="heading">{greeting}</span>
          <span className="home-salon-line">
            <SalonLine salon={activeSalon} />
          </span>
        </div>
      )}
      <button
        type="button"
        className="home-icon"
        aria-label={hasDates ? 'Choose dates' : 'Choose dates on Pulse'}
        aria-expanded={hasDates ? calendarOpen : undefined}
        onClick={onToggleCalendar}
      >
        <Icons.calendar size={26} day={formatDayNumber(utcToday())} />
      </button>
      <button type="button" className="home-icon" aria-label={unread ? `Alerts, ${unread} new` : 'Alerts'} onClick={() => navigate('/alerts')}>
        <Icons.bell size={26} />
        {unread ? <span className="home-dot" /> : null}
      </button>
    </header>
  );
}
