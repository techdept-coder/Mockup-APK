import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';

import { Collapse } from '../components/Collapse';
import { GenieArt } from '../components/GenieArt';
import { Icons } from '../components/Icons';
import { LivePulse, type LiveScreen } from '../components/LivePulse';
import { SetupField, SetupFrame } from '../components/SetupFrame';
import { SparkMark } from '../components/SparkMark';
import { prefersReducedMotion } from '../lib/motion';
import { remember, remembered } from '../lib/remembered';
import { ROLE_LABELS } from '../lib/roles';
import { themeFromColor } from '../lib/sampleBrand';
import { isEmail } from '../lib/share';
import { PRICE, TRIAL_DAYS } from '../lib/trial';
import type { SalonTheme } from '../lib/types';
import { DEFAULT_THEME, MOCK_USERS } from '../mock/fixtures';
import { useStore } from '../mock/store';

interface Slide {
  title: string;
  body: string;
  screen: LiveScreen;
}

const SLIDES: Slide[] = [
  { title: 'Your salon’s week, sorted', body: 'Eight numbers. One quick look.', screen: 'home' },
  { title: 'See what’s growing', body: 'Filled cards are up or on goal.', screen: 'metrics' },
  { title: 'Ask Stella anything', body: 'Plain answers from your own numbers.', screen: 'stella' },
  { title: 'Know who’s shining', body: 'Every stylist, against their goal.', screen: 'team' },
  { title: 'Fill empty chairs', body: 'Alerts for open time and quiet clients.', screen: 'alerts' },
  { title: 'Made to look like you', body: 'Pulse wears your salon’s own colours.', screen: 'home' },
];
const BRAND_SLIDE = SLIDES.length - 1;
const SLIDE_MS = 3500;

/** Tried on in turn on the last slide, which rests on the final one. */
const BRANDS = ['#A3324F', '#F4B8CB', '#0F5C4C'].map((color) => themeFromColor(color, DEFAULT_THEME.applyTo));

/** Spark's colours until the brand slide is showing, then each brand once. */
function useBrandTour(showing: boolean): SalonTheme {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    if (!showing) return setAt(-1);
    if (prefersReducedMotion()) return setAt(BRANDS.length - 1);
    const timers = BRANDS.map((_, i) => window.setTimeout(() => setAt(i), 300 + i * 1000));
    return () => timers.forEach(window.clearTimeout);
  }, [showing]);
  return BRANDS[at] ?? DEFAULT_THEME;
}

export function WelcomeScreen() {
  const { session } = useStore();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());
  const [held, setHeld] = useState(false);
  const running = playing && !held;
  const theme = useBrandTour(index === BRAND_SLIDE);

  function show(next: number) {
    const track = trackRef.current;
    // Only a neighbour slides across. Going further would flick through every screen between.
    const smooth = Math.abs(next - index) === 1 && !prefersReducedMotion();
    track?.scrollTo({ left: next * track.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
  }

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => show((index + 1) % SLIDES.length), SLIDE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, running]);

  if (session) return <Navigate to="/" replace />;
  const current = SLIDES[index] ?? SLIDES[0]!;

  return (
    <div className="onb onb-welcome" data-dev="entry.welcome" style={{ '--slide-time': `${SLIDE_MS}ms` } as CSSProperties}>
      <div className="onb-brand">
        <SparkMark gathers />
      </div>
      <div className="onb-stage" onTouchStart={() => setHeld(true)} onTouchEnd={() => setHeld(false)} onTouchCancel={() => setHeld(false)}>
        <div
          ref={trackRef}
          className="onb-track"
          role="group"
          aria-label="What Pulse does"
          onScroll={({ currentTarget: track }) => setIndex(Math.min(SLIDES.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth))))}
        >
          {SLIDES.map((slide, at) => (
            <section key={slide.title} className={`onb-slide onb-copy ${at === index ? 'active' : ''}`} aria-hidden={at !== index}>
              <h1>
                {slide.title.split(' ').map((word, i) => (
                  <Fragment key={word}>
                    {i ? ' ' : null}
                    <span style={{ '--i': i } as CSSProperties}>{word}</span>
                  </Fragment>
                ))}
              </h1>
              <p>{slide.body}</p>
            </section>
          ))}
        </div>
        {/* One phone for every slide, so moving on changes what it shows. */}
        <LivePulse screen={current.screen} scene={index} theme={theme} facts={index !== BRAND_SLIDE} />
      </div>
      <div className="onb-dots">
        {SLIDES.map((slide, at) => (
          <button key={slide.title} type="button" aria-label={`${slide.title}, ${at + 1} of ${SLIDES.length}`} aria-current={at === index ? 'true' : undefined} onClick={() => show(at)}>
            <i className={at === index && running ? 'timed' : ''} />
          </button>
        ))}
        <button type="button" className="onb-play" aria-label={playing ? 'Pause slides' : 'Play slides'} onClick={() => setPlaying(!playing)}>
          {playing ? <Icons.pause size={20} /> : <Icons.play size={20} />}
        </button>
      </div>
      <div className="onb-start">
        <Link to="/sign-up" className="onb-btn">
          Start free trial
        </Link>
        <p>
          {TRIAL_DAYS} days free, then {PRICE} a month. No card needed.
        </p>
        <p>
          Already have an account? <Link to="/sign-in">Sign in</Link>
        </p>
      </div>
    </div>
  );
}

/** Simulated: neither opens Google or Apple. */
function SocialButtons({ onPick }: { onPick: () => void }) {
  return (
    <>
      <div className="login-or">or</div>
      <div className="login-social">
        <button type="button" aria-label="Continue with Google" onClick={onPick}>
          <Icons.google size={24} />
        </button>
        <button type="button" aria-label="Continue with Apple" onClick={onPick}>
          <Icons.apple size={26} />
        </button>
      </div>
    </>
  );
}

export function SignInScreen() {
  const { session, signIn, userFor } = useStore();
  const navigate = useNavigate();
  const [known] = useState(remembered);
  const [email, setEmail] = useState(known?.email ?? '');
  const [password, setPassword] = useState('');
  const [keep, setKeep] = useState(Boolean(known));
  const [forgot, setForgot] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const accountsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountsOpen) return;
    // Once it has finished opening.
    const timer = window.setTimeout(() => accountsRef.current?.scrollIntoView({ block: 'end', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }), 340);
    return () => window.clearTimeout(timer);
  }, [accountsOpen]);

  if (session) return <Navigate to="/" replace />;

  function enter(as: string) {
    signIn(as);
    navigate('/');
  }

  return (
    <SetupFrame
      data-dev="entry.sign-in"
      view="sign-in"
      className="onb-login"
      top={<GenieArt />}
      onBack={() => navigate('/welcome')}
      title={known && email === known.email ? `Welcome back, ${known.name}!` : 'Welcome back!'}
      text="See how your salon is doing."
      onSubmit={() => {
        const user = userFor(email);
        remember(keep && email.trim() ? { email: email.trim(), name: user.name.split(' ')[0] ?? user.name } : null);
        enter(email);
      }}
    >
      <SetupField id="email" label="Your email" icon={<Icons.mail />} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      <SetupField id="password" label="Your password" icon={<Icons.lock />} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      <div className="login-row">
        <label>
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span>
            <Icons.check size={14} strokeWidth={3} />
          </span>
          Remember me
        </label>
        <button type="button" onClick={() => setForgot(true)}>
          Forgot password?
        </button>
        <p role="status">{forgot ? 'Demo. Any password works.' : null}</p>
      </div>
      <button type="submit" className="onb-btn">
        Sign in
      </button>
      <SocialButtons onPick={() => enter(email)} />
      <div className="onb-foot">
        <p>
          New here? <Link to="/sign-up">Start free trial</Link>
        </p>
        <button type="button" className="login-demo" aria-expanded={accountsOpen} aria-controls="demo-accounts" onClick={() => setAccountsOpen(!accountsOpen)}>
          Demo. Any sign-in works. <span>Sample accounts</span>
        </button>
        <Collapse open={accountsOpen} id="demo-accounts">
          <div className="mock-box" ref={accountsRef}>
            {MOCK_USERS.map((user) => (
              <button key={user.id} type="button" className="mock-account" onClick={() => enter(user.email)}>
                <span>
                  <span className="body-strong">{ROLE_LABELS[user.role]}</span>
                  <span className="caption muted">{user.email}</span>
                </span>
                <Icons.chevron size={18} />
              </button>
            ))}
          </div>
        </Collapse>
      </div>
    </SetupFrame>
  );
}

type SignUpField = 'name' | 'email' | 'password';

export function SignUpScreen() {
  const { session, signUp } = useStore();
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<SignUpField, string>>({ name: '', email: '', password: '' });
  const [error, setError] = useState<{ field: SignUpField; text: string } | null>(null);
  if (session) return <Navigate to="/" replace />;

  function fail(field: SignUpField, text: string) {
    setError({ field, text });
    document.getElementById(field)?.focus();
  }

  function submit() {
    if (!values.name.trim()) return fail('name', 'Enter your name.');
    if (!isEmail(values.email)) return fail('email', 'Enter your full email address.');
    if (values.password.length < 8) return fail('password', 'Use at least 8 characters.');
    if (!signUp(values.name.trim(), values.email)) return fail('email', 'This email already has an account. Sign in instead.');
    navigate('/setup');
  }

  const field = (id: SignUpField) => ({
    id,
    value: values[id],
    error: error?.field === id ? error.text : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setValues({ ...values, [id]: event.target.value });
      if (error?.field === id) setError(null);
    },
  });

  /** Google and Apple would send these. The sample email is new each time, so it never clashes with an account here. */
  function submitSample() {
    const email = isEmail(values.email) ? values.email : `alex.${Date.now()}@salon.example`;
    if (!signUp(values.name.trim() || 'Alex Morgan', email)) return fail('email', 'This email already has an account. Sign in instead.');
    navigate('/setup');
  }

  return (
    <SetupFrame data-dev="entry.sign-up" view="sign-up" className="onb-login" top={<GenieArt />} onBack={() => navigate('/welcome')} title="Create your account" text={`${TRIAL_DAYS} days free. No card needed.`} onSubmit={submit}>
      <SetupField {...field('name')} label="Your name" icon={<Icons.person />} autoComplete="name" />
      <SetupField {...field('email')} label="Your email" icon={<Icons.mail />} type="email" autoComplete="email" />
      <SetupField {...field('password')} label="Password, 8+ characters" icon={<Icons.lock />} type="password" autoComplete="new-password" />
      <button type="submit" className="onb-btn">
        Continue
      </button>
      <SocialButtons onPick={submitSample} />
      <div className="onb-foot">
        <p>
          Already have an account? <Link to="/sign-in">Sign in</Link>
        </p>
        <p className="login-note">Demo. Google and Apple use sample details.</p>
      </div>
    </SetupFrame>
  );
}
