import { DEVICES, type DeviceState } from './devices';

/** Beside Dev mode: which device the frame shows, and how it is held. */
export function DeviceSwitch({ state, onChange }: { state: DeviceState; onChange: (next: DeviceState) => void }) {
  const { device, duoOpen } = state;
  const canTurn = device === 'ipad' || (device === 'duo' && duoOpen);

  return (
    <>
      {device === 'duo' ? (
        <button type="button" className="stage-btn" onClick={() => onChange({ ...state, duoOpen: !duoOpen })}>
          {duoOpen ? 'Close' : 'Open'}
        </button>
      ) : null}
      {canTurn ? (
        <button
          type="button"
          className="stage-btn"
          onClick={() => onChange(device === 'ipad' ? { ...state, ipadTurned: !state.ipadTurned } : { ...state, duoTurned: !state.duoTurned })}
        >
          Rotate
        </button>
      ) : null}
      <div className="device-switch" role="group" aria-label="Device">
        {DEVICES.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={value === device} onClick={() => onChange({ ...state, device: value })}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
