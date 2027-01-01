/** The devices the frame can stand in for, and how each is held. */
export type DeviceName = 'iphone' | 'duo' | 'ipad';

export interface DeviceState {
  device: DeviceName;
  duoOpen: boolean;
  duoTurned: boolean;
  ipadTurned: boolean;
}

export const DEVICES: ReadonlyArray<{ value: DeviceName; label: string }> = [
  { value: 'iphone', label: 'iPhone' },
  { value: 'duo', label: 'Duo' },
  { value: 'ipad', label: 'iPad' },
];

/** The Duo starts open and the iPad starts in landscape, where their layouts differ most from the iPhone's. */
const FIRST: DeviceState = { device: 'iphone', duoOpen: true, duoTurned: false, ipadTurned: false };
const DEVICE_KEY = 'salon-pulse-device';

export function savedDevice(): DeviceState {
  try {
    const saved = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? '{}') as Partial<DeviceState>;
    return { ...FIRST, ...saved, device: DEVICES.some((item) => item.value === saved.device) ? saved.device! : 'iphone' };
  } catch {
    return FIRST;
  }
}

export function saveDevice(state: DeviceState) {
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(state));
  } catch {
    // Without storage it still switches, it just isn't remembered.
  }
}

/** `strip`: the camera and clock sit down the right side instead of along the top. */
export interface Screen {
  width: number;
  height: number;
  strip: boolean;
}

/**
 * Screen sizes in points. The iPhone is an 18 Pro Max, and the iPad is the 11-inch, the same as the iPad Air. Apple
 * doesn't publish the Duo's, so those were measured in its simulator.
 */
export function screenOf({ device, duoOpen, duoTurned, ipadTurned }: DeviceState): Screen {
  if (device === 'duo') {
    if (!duoOpen) return { width: 466, height: 678, strip: true };
    return duoTurned ? { width: 669, height: 951, strip: false } : { width: 951, height: 669, strip: true };
  }
  if (device === 'ipad') return ipadTurned ? { width: 820, height: 1180, strip: false } : { width: 1180, height: 820, strip: false };
  return { width: 440, height: 956, strip: false };
}

const EDGE = 24;
/** The controls' own row, when there is one. */
const ROW = 84;
/** The docs need about 400px, with 92px of gaps around the two. */
const DOCS = 492;
/** Below this the docs are hidden. The same number is in index.css. */
const DOCS_FROM = 860;

/**
 * How much to shrink the whole device so it fits the window, and whether the controls need a row above it. Its layout
 * keeps its real size, so its shape never changes.
 */
export function fitDevice({ width, height }: Screen, dev: boolean, controlsWidth: number): { fit: number; row: boolean } {
  const docs = dev && window.innerWidth > DOCS_FROM;
  const room = window.innerWidth - (docs ? DOCS : EDGE * 2);
  const fitUnder = (top: number) => Math.max(0.3, Math.min(1, (window.innerHeight - top - EDGE) / height, room / width));
  const fit = fitUnder(EDGE);
  const besideDevice = (window.innerWidth - width * fit) / 2 - 36;
  const aboveDevice = (window.innerHeight - height * fit) / 2 - 76;
  const row = docs || (besideDevice < controlsWidth && aboveDevice < 0);
  return { fit: row ? fitUnder(ROW) : fit, row };
}
