import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useNavigationType, useOutletContext } from 'react-router-dom';

import { AppHeader } from '../components/AppHeader';
import { HairLoader } from '../components/HairLoader';
import { Icons } from '../components/Icons';
import { CheckingSession, LiveBanner } from '../components/LiveStatus';
import { StellaStar } from '../components/StellaStar';
import { prefersReducedMotion } from '../lib/motion';
import { useStore } from '../mock/store';

const TABS = [
  { to: '/dashboard', label: 'Pulse', icon: Icons.pulse },
  { to: '/trends', label: 'Analytics', icon: Icons.chart },
  { to: '/stella', label: 'Stella', icon: Icons.stella },
  { to: '/reports', label: 'Team', icon: Icons.team },
  { to: '/customise', label: 'Account', icon: Icons.person },
];

function tabIsActive(pathname: string, to: string): boolean {
  if (to === '/dashboard') return pathname === '/dashboard' || pathname.startsWith('/dashboard/') || pathname === '/alerts' || pathname === '/quests';
  if (to === '/trends') return pathname.startsWith('/trends');
  if (to === '/stella') return pathname.startsWith('/stella');
  if (to === '/reports') return pathname.startsWith('/reports');
  if (to === '/customise') {
    return pathname.startsWith('/customise') || pathname.startsWith('/review') || pathname.startsWith('/connect-phorest');
  }
  return pathname === to;
}

/** Set on bottom-bar links, so switching tabs fades instead of sliding. */
const TAB_STATE = { tab: true };

/** Slides a new screen in from the right, and an earlier one back in from the left. Bottom-bar tabs only fade. */
function useScreenTransition(screenRef: RefObject<HTMLDivElement | null>) {
  const { pathname, state } = useLocation();
  const type = useNavigationType();
  const trail = useRef([pathname]);
  const historyIndex = useRef(0);
  const running = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    const wentBack = index < historyIndex.current;
    historyIndex.current = index;
    const visited = trail.current;
    if (visited[visited.length - 1] === pathname) return;

    let from = 24;
    const earlier = visited.lastIndexOf(pathname);
    if (type === 'REPLACE' || (type === 'PUSH' && (state as { tab?: boolean } | null)?.tab)) {
      from = 0;
      trail.current = [pathname];
    } else if (type === 'POP' ? wentBack : earlier >= 0) {
      from = -24;
      trail.current = earlier >= 0 ? visited.slice(0, earlier + 1) : [pathname];
    } else {
      trail.current = [...visited, pathname];
    }

    running.current?.cancel();
    if (prefersReducedMotion()) return;
    running.current =
      screenRef.current?.animate(
        [
          { opacity: 0, transform: `translateX(${from}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: from ? 340 : 200, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      ) ?? null;
  }, [pathname, state, type, screenRef]);
}

interface ShellContext {
  calendarOpen: boolean;
  setCalendarOpen: (open: boolean) => void;
}

const NO_CALENDAR: ShellContext = { calendarOpen: false, setCalendarOpen: () => undefined };

/** The header's calendar, for pages that show the date fields. Closed for a page previewed outside the shell. */
export function useCalendar(): ShellContext {
  return useOutletContext<ShellContext | undefined>() ?? NO_CALENDAR;
}

export function TabShell() {
  const { live, session, activeSalon, pulseDashboard } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const screenRef = useRef<HTMLDivElement | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const openOnArrival = useRef(false);
  const hasDates =
    (location.pathname.startsWith('/dashboard') && location.pathname !== '/dashboard/attention') ||
    location.pathname === '/trends' ||
    /^\/reports\/stylist\/[^/]+$/.test(location.pathname) ||
    (location.pathname === '/reports' && !location.search.includes('view=salon'));

  // Each page starts with the calendar closed, unless the calendar is what brought you here.
  useLayoutEffect(() => {
    setCalendarOpen(openOnArrival.current);
    openOnArrival.current = false;
  }, [location.pathname]);

  // The scroll area outlives each page, so a new page would otherwise open partway down.
  useLayoutEffect(() => {
    if (screenRef.current) screenRef.current.scrollTop = 0;
  }, [location.pathname, activeSalon?.id]);

  useScreenTransition(screenRef);

  if (live?.checking) return <CheckingSession />;
  if (!session) return <Navigate to="/sign-in" replace />;
  // Every tab reads the salon's numbers, so they come first. A failure shows the banner instead.
  const waiting = Boolean(live && activeSalon && activeSalon.syncStatus !== 'not_connected' && !pulseDashboard() && !live.error);
  // The first-time setup steps come before there is anything to move between.
  if (session.isOnboarding) return <Navigate to="/setup" replace />;

  const context: ShellContext = { calendarOpen, setCalendarOpen };

  return (
    <>
      <AppHeader
        calendarOpen={calendarOpen}
        hasDates={hasDates}
        onToggleCalendar={() => {
          if (hasDates) return setCalendarOpen(!calendarOpen);
          openOnArrival.current = true;
          navigate('/dashboard');
        }}
      />
      <LiveBanner />
      {location.pathname.startsWith('/connect-phorest') ? (
        <Outlet key={activeSalon?.id} context={context} />
      ) : (
        <div className="screen screen-pad-bottom" ref={screenRef}>
          {/* A new location starts each page fresh, so nothing typed or asked carries over. */}
          {waiting ? <HairLoader label="Loading your numbers…" /> : <Outlet key={activeSalon?.id} context={context} />}
        </div>
      )}
      <nav className="tabbar-wrap" data-dev="shell.tabs" aria-label="Main">
        <div className="tabbar">
          {TABS.map((tab) => {
            const active = tabIsActive(location.pathname, tab.to);
            const isStella = tab.to === '/stella';
            return (
              <Link key={tab.to} to={tab.to} state={TAB_STATE} aria-label={tab.label} className={`${active ? 'active' : ''} ${isStella ? 'tab-stella' : ''}`} aria-current={active ? 'page' : undefined}>
                {isStella ? (
                  <>
                    <span className="tab-stella-disc">
                      <StellaStar onPanel />
                    </span>
                    {/* Shown where the tabs are a labelled list. */}
                    <span className="tab-stella-name">{tab.label}</span>
                  </>
                ) : (
                  <>
                    <tab.icon size={22} />
                    <span>{tab.label}</span>
                  </>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
