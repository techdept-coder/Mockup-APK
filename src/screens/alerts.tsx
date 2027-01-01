import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ContactActions } from '../components/ContactActions';
import { Icons } from '../components/Icons';
import { SampleBadge } from '../components/LiveStatus';
import { Card, ScreenHeader } from '../components/ui';
import { NOTIFICATION_TYPES } from '../lib/notifications';
import { canAddQuests } from '../lib/roles';
import type { PulseAlert } from '../mock/alerts';
import { useStore } from '../mock/store';

const ROWS_SHOWN = 4;

function AlertCard({ alert, isNew }: { alert: PulseAlert; isNew: boolean }) {
  const navigate = useNavigate();
  const { session, activeSalon, questWeek, addQuest, setPulseRange, setCompareTo } = useStore();
  const [showAll, setShowAll] = useState(false);
  const { action, quest, rows = [] } = alert;
  const canAdd = canAddQuests(session?.user.role ?? null, activeSalon?.memberRole);
  const added = Boolean(quest && questWeek?.items.some((item) => item.title === quest.title && item.status !== 'DISMISSED'));
  const visible = showAll ? rows : rows.slice(0, ROWS_SHOWN);
  const type = NOTIFICATION_TYPES.find((item) => item.key === alert.type);

  return (
    <Card>
      <div className="alert-meta caption muted">
        <span>
          {type?.title} · {alert.schedule}
        </span>
        {isNew ? <span className="alert-new">New</span> : null}
      </div>
      <h2 className="heading alert-title">{alert.title}</h2>
      <p className="body muted">{alert.body}</p>
      {visible.length ? (
        <ul className="alert-rows">
          {visible.map((row) => (
            <li key={row.id}>
              {alert.type === 'winBack' ? (
                <>
                  <span className="grow">
                    <span className="body-strong">{row.name}</span>
                    <span className="caption muted">{row.detail}</span>
                  </span>
                  <ContactActions compact name={row.name} message="It’s been a while since your last visit. Would you like to book in?" />
                </>
              ) : (
                <>
                  <span className="body-strong">{row.name}</span>
                  <span className="caption muted">{row.detail}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {rows.length > ROWS_SHOWN ? (
        <button type="button" className="alert-more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      ) : null}
      {action ? (
        <button
          type="button"
          className="btn btn-secondary alert-action"
          onClick={() => {
            setPulseRange(action.range);
            // Alerts always measure against the previous period, so the screen they open must too.
            setCompareTo('PREVIOUS');
            navigate(action.to, { state: { from: '/alerts' } });
          }}
        >
          {action.label}
        </button>
      ) : null}
      {quest && canAdd ? (
        added ? (
          <button type="button" className="btn btn-secondary alert-action" onClick={() => navigate('/quests')}>
            <Icons.check size={18} />
            Added. View quests
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary alert-action"
            onClick={() => addQuest(quest.title, quest.detail, quest.urgency, quest.kpi)}
          >
            Add to quests
          </button>
        )
      ) : null}
    </Card>
  );
}

export function AlertsScreen() {
  const navigate = useNavigate();
  const { activeSalon, alerts, unreadAlerts, markAlertsRead, notificationsForSalon } = useStore();
  // Keep the "New" labels for this visit, even though opening the page marks everything read.
  const [newIds] = useState(() => new Set(unreadAlerts));
  const prefs = notificationsForSalon(activeSalon?.id ?? null);
  const allOff = NOTIFICATION_TYPES.every((type) => prefs[type.key] === 'OFF');
  const unreadCount = unreadAlerts.length;

  useEffect(() => {
    if (unreadCount) markAlertsRead();
  }, [unreadCount, markAlertsRead]);

  return (
    <div data-dev="alerts.list">
      <ScreenHeader
        title="Alerts"
        onBack={() => navigate('/dashboard')}
        action={{ label: 'Settings', onClick: () => navigate('/customise/notifications') }}
      />
      <SampleBadge what="Sample alerts" />
      {alerts.map((alert) => (
        <AlertCard key={alert.id} alert={alert} isNew={newIds.has(alert.id)} />
      ))}
      {alerts.length === 0 ? (
        <div className="empty">
          <h2 className="heading">{allOff ? 'Alerts are off' : 'No alerts right now'}</h2>
          <p className="body muted" style={{ margin: '8px 0 20px' }}>
            {allOff
              ? 'Turn on the ones you want to hear about.'
              : activeSalon?.syncStatus === 'not_connected'
                ? 'They start once your numbers are in.'
                : 'Nothing needs you at the moment.'}
          </p>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/customise/notifications')}>
            Notification settings
          </button>
        </div>
      ) : null}
    </div>
  );
}
