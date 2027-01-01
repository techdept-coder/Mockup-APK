/*
 * The Android app (apps/android) runs this same build inside Capacitor, which puts `window.Capacitor` on the page.
 * On the website none of this exists, so each helper does nothing there.
 */

/** `metric:REVENUE` opens that number from its home screen tile. */
export type WidgetAction = 'call' | 'chat' | 'pulse' | `metric:${string}`;

/** What the metric tiles compare. */
export type TilePeriod = 'WEEK' | 'TODAY';

/** The tiles' switches, and the numbers they draw, as `/kpis/dashboard` sent them. */
export interface MetricTiles {
  metrics: MetricTileState[];
  period: TilePeriod;
  weekKpis?: string | null;
  todayKpis?: string | null;
  currency?: string;
}

export interface MetricTileState {
  key: string;
  on: boolean;
  placed: number;
  /** A key from `TILE_TONES`: the chosen colour, or the tile's own. */
  color?: string;
}

interface NativeTokens {
  accessToken?: string;
  refreshToken?: string;
}

export interface WidgetSnapshot {
  weekRevenue: number;
  weekChangePct: number | null;
  todayRevenue?: number;
  currency: string;
  sample: boolean;
  /** Every number on Pulse for this week, in the API's shape, for the metric tiles. */
  weekKpis?: string;
}

/** The switches, and the widget's own words as it's drawn right now. */
export interface WidgetSettings {
  notificationOn: boolean;
  canPin: boolean;
  widgets: number;
  headline?: string;
  amount?: string;
  change?: string | null;
  down?: boolean;
  detail: string;
  updated: string;
  /** Stella's line on what moved revenue, from `Surfaces.insight`. */
  insight?: string | null;
}

interface SparkWidgetPlugin {
  setSession(options: { accessToken: string; refreshToken: string; apiBase?: string }): Promise<void>;
  getSession(): Promise<NativeTokens>;
  clearSession(): Promise<void>;
  setBranch(options: { branchId: string | null; currency?: string }): Promise<void>;
  refreshTokens(): Promise<NativeTokens & { signedOut?: boolean }>;
  pushSnapshot(options: WidgetSnapshot): Promise<void>;
  refreshNow(): Promise<void>;
  getSettings(): Promise<WidgetSettings>;
  setNotificationOn(options: { on: boolean }): Promise<{ notificationOn: boolean }>;
  requestPinWidget(): Promise<{ asked: boolean }>;
  getMetricWidgets(): Promise<MetricTiles>;
  setMetricWidget(options: { key: string; on: boolean }): Promise<{ on: boolean; asked?: boolean }>;
  setTileColor(options: { key: string; color: string }): Promise<void>;
  setTilePeriod(options: { period: TilePeriod }): Promise<void>;
  takeLaunchAction(): Promise<{ action?: WidgetAction | null }>;
  addListener(event: 'widgetAction', listener: (data: { action: WidgetAction }) => void): Promise<{ remove(): Promise<void> }>;
}

interface CapacitorPlugins {
  SparkPrint?: { print(options: { title: string }): Promise<unknown> };
  SystemBars?: { setStyle(options: { style: 'DARK' | 'LIGHT' }): Promise<unknown> };
  SparkWidget?: SparkWidgetPlugin;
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

/** The home screen widget and pinned notification, in the Android app only. */
export function sparkWidget(): SparkWidgetPlugin | null {
  return plugins()?.SparkWidget ?? null;
}

/** Shows these numbers on the widget and notification straight away. */
export function pushWidgetSnapshot(snapshot: WidgetSnapshot) {
  sparkWidget()
    ?.pushSnapshot(snapshot)
    .catch(() => undefined);
}

/** Calls `listener` with each Stella or Pulse tap on the widget or notification, including the one that opened the app. */
export function onWidgetAction(listener: (action: WidgetAction) => void): () => void {
  const widget = sparkWidget();
  if (!widget) return () => undefined;
  let stopped = false;
  const handle = widget.addListener('widgetAction', ({ action }) => listener(action));
  void widget
    .takeLaunchAction()
    .then(({ action }) => {
      if (action && !stopped) listener(action);
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    void handle.then((h) => h.remove()).catch(() => undefined);
  };
}
