import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { useLocation } from 'react-router-dom';

import { HairLoader } from '../components/HairLoader';
import { brandVars } from '../lib/brand';
import { setBarIcons } from '../lib/native';
import { useStore } from '../mock/store';
import { DeviceSwitch } from './DeviceSwitch';
import { fitDevice, saveDevice, savedDevice, screenOf } from './devices';
import { Opening, useOpening } from './Opening';

const DEV_KEY = 'salon-pulse-dev-mode';
const DevMode = lazy(() => import('../dev/DevMode'));

function savedDevMode(): boolean {
  try {
    return localStorage.getItem(DEV_KEY) === 'on';
  } catch {
    return false;
  }
}

function clock(): string {
  return new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' }).format(new Date());
}

export function PhoneFrame({ children }: { children: ReactNode }) {
  const { session, activeSalon, themeForSalon, uiMode, darkMode } = useStore();
  const { pathname } = useLocation();
  const [time, setTime] = useState(clock);
  const [dev, setDev] = useState(savedDevMode);
  const [held, setHeld] = useState(savedDevice);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const screen = screenOf(held);
  const { width, height } = screen;
  const [{ fit, row }, setFit] = useState(() => fitDevice(screen, dev, 0));
  const theme = session && activeSalon ? themeForSalon(activeSalon.id) : null;
  // Signing in and setup keep their own indigo.
  const spark = !session || session.isOnboarding || pathname === '/add-numbers';
  const dark = darkMode && !spark;
  const opening = useOpening();
  const vars = brandVars(theme, dark) as CSSProperties;

  useEffect(() => setBarIcons(spark || dark ? 'dark' : 'light'), [spark, dark]);

  useEffect(() => {
    const id = window.setInterval(() => setTime(clock()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useLayoutEffect(() => {
    const update = () => setFit(fitDevice(screenOf(held), dev, controlsRef.current?.offsetWidth ?? 0));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [dev, held]);

  function toggleDev() {
    setDev(!dev);
    try {
      localStorage.setItem(DEV_KEY, dev ? 'off' : 'on');
    } catch {
      // Without storage it still opens, it just isn't remembered.
    }
  }

  return (
    <div className={`stage ${dev ? 'with-dev' : ''} ${row ? 'with-row' : ''}`}>
      <div className="phone-fit" style={{ '--phone-fit': fit, '--device-w': `${width}px`, '--device-h': `${height}px` } as CSSProperties}>
        <div className={`phone ${held.device} ${screen.strip ? 'strip' : ''} ${dark ? 'dark' : ''}`} style={vars}>
          <div className="phone-status">
            <span>{time}</span>
            <span>5G ▮</span>
          </div>
          <div className="phone-notch" />
          <div className={`app-root ${uiMode === 'focus' ? 'ui-focus' : ''}`}>{opening.stage === 'forming' ? null : children}</div>
          {opening.stage === 'done' ? null : <Opening fading={opening.stage === 'fading'} spark={spark} onFinish={opening.finish} />}
          <div className="phone-home" />
        </div>
      </div>
      <div className="stage-controls" ref={controlsRef}>
        <DeviceSwitch
          state={held}
          onChange={(next) => {
            setHeld(next);
            saveDevice(next);
          }}
        />
        <button type="button" className="stage-btn dev-toggle" aria-pressed={dev} onClick={toggleDev}>
          Dev mode
        </button>
      </div>
      {dev ? (
        <div className="dev-side">
          <Suspense fallback={<HairLoader label="Opening Dev mode…" tone="white" />}>
            <DevMode />
          </Suspense>
        </div>
      ) : null}
    </div>
  );
}
