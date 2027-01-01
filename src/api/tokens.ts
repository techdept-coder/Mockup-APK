/**
 * Where the sign-in tokens live: a 15-minute access token sent with every request, and a 30-day refresh token used
 * only to get a new one. Both stay in localStorage, which in the Android app is the WebView's storage inside the
 * app's own data folder, so a person stays signed in across restarts.
 *
 * The Android app keeps a copy natively too, for the home screen widget, and there only the native side refreshes
 * (see `refreshTokens` in backend.ts), because each refresh replaces the refresh token.
 */
import { sparkWidget } from '../lib/native';
import { API_BASE_URL } from './config';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

const ACCESS_KEY = 'spark_pulse_live_access_token';
const REFRESH_KEY = 'spark_pulse_live_refresh_token';

export function getTokens(): Tokens | null {
  try {
    const accessToken = localStorage.getItem(ACCESS_KEY);
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    return accessToken && refreshToken ? { accessToken, refreshToken } : null;
  } catch {
    return null;
  }
}

function keep(tokens: Tokens): void {
  localStorage.setItem(ACCESS_KEY, tokens.accessToken);
  localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

export function setTokens(tokens: Tokens): void {
  keep(tokens);
  sparkWidget()
    ?.setSession({ ...tokens, apiBase: API_BASE_URL || undefined })
    .catch(() => undefined);
}

export function clearTokens(): void {
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    // Already gone is the same outcome.
  }
  sparkWidget()
    ?.clearSession()
    .catch(() => undefined);
}

/**
 * Takes the native copy when the widget refreshed while the app was closed. If there's no native copy yet, as after
 * updating from a build without the widget, it gives it this one.
 */
export async function adoptNativeTokens(): Promise<void> {
  const widget = sparkWidget();
  if (!widget) return;
  const current = getTokens();
  const native = await widget.getSession().catch(() => null);
  if (native?.accessToken && native.refreshToken) {
    if (current && native.refreshToken !== current.refreshToken) keep({ accessToken: native.accessToken, refreshToken: native.refreshToken });
  } else if (current) {
    setTokens(current);
  }
}
