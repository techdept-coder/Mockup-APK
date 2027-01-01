import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { PhorestDetails, PhorestSync } from '../components/PhorestConnect';
import { Button, ScreenHeader } from '../components/ui';
import { canManagePhorest } from '../lib/roles';
import { useStore } from '../mock/store';

/** Phorest from Account. New salons meet the same form during setup. */
export function ConnectPhorestScreen() {
  const { session, activeSalon, phorestForSalon, addNumbers } = useStore();
  const navigate = useNavigate();
  const connected = phorestForSalon(activeSalon?.id ?? null).connected;
  const [syncing, setSyncing] = useState<string | null>(null);
  const canManage = canManagePhorest(session?.user.role ?? null, activeSalon?.memberRole);

  return (
    <div className="screen" data-dev="account.phorest">
      <ScreenHeader title="Phorest" subtitle={activeSalon?.name} onBack={() => navigate(-1)} />
      <div className="stack">
        {syncing !== null ? (
          <>
            <div className="heading">Adding your numbers</div>
            <PhorestSync
              onDone={() => {
                addNumbers('PHOREST', syncing);
                setSyncing(null);
              }}
            />
          </>
        ) : connected ? (
          <>
            <div className="hero">
              <div className="heading">Phorest is connected</div>
              <p className="body hero-ink-muted" style={{ marginTop: 8 }}>
                {activeSalon?.name} fills in its numbers from the booking system.
              </p>
            </div>
            <Button label="Go to Pulse" onClick={() => navigate('/dashboard')} />
          </>
        ) : canManage ? (
          <>
            <p className="body muted">Your numbers fill in on their own. In this demo, nothing is sent to Phorest.</p>
            <PhorestDetails onSubmit={setSyncing} />
          </>
        ) : (
          <p className="body muted">Your salon’s owner can connect Phorest.</p>
        )}
      </div>
    </div>
  );
}
