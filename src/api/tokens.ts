/**
 * Where the sign-in tokens live: a 15-minute access token sent with every request, and a 30-day refresh token used
 * only to get a new one. Both stay in localStorage, which in the Android app is the WebView's storage inside the
 * app's own data folder, so a person stays signed in across restarts.
 */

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

export function setTokens(tokens: Tokens): void {
  localStorage.setItem(ACCESS_KEY, tokens.accessToken);
  localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

export function clearTokens(): void {
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    // Already gone is the same outcome.
  }
}
