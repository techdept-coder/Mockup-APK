/*
 * The Android app (apps/android) runs this same build inside Capacitor, which puts `window.Capacitor` on the page.
 * On the website none of this exists, so each helper does nothing there.
 */

interface CapacitorPlugins {
  SparkPrint?: { print(options: { title: string }): Promise<unknown> };
  SystemBars?: { setStyle(options: { style: 'DARK' | 'LIGHT' }): Promise<unknown> };
}

declare global {
  interface Window {
    Capacitor?: { isNativePlatform?: () => boolean; Plugins?: CapacitorPlugins };
  }
}

export function isNativeApp(): boolean {
  return window.Capacitor?.isNativePlatform?.() === true;
}

function plugins(): CapacitorPlugins | null {
  return isNativeApp() ? (window.Capacitor?.Plugins ?? null) : null;
}

/** Opens Android's print screen on A4. False when there isn't one, as on the website. */
export function nativePrint(title: string): Promise<unknown> | null {
  return plugins()?.SparkPrint?.print({ title }) ?? null;
}

/** Light status and navigation bar icons over dark screens, dark ones over light screens. */
export function setBarIcons(over: 'dark' | 'light') {
  plugins()
    ?.SystemBars?.setStyle({ style: over === 'dark' ? 'DARK' : 'LIGHT' })
    .catch(() => undefined);
}
