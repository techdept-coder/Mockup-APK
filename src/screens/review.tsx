import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';

import { Button, Card, ScreenHeader, SegmentedControl, StatusBadge } from '../components/ui';
import { formatDate, formatValue } from '../lib/format';
import { ROLE_LABELS, canReviewReports } from '../lib/roles';
import { useStore } from '../mock/store';

export function ReviewScreen() {
  const { session, salonsForUser, activeSalon, setActiveSalonId, reports, generateReport } = useStore();
  const navigate = useNavigate();
  const [section, setSection] = useState<'salons' | 'queue'>('salons');
  const [filter, setFilter] = useState<'ALL' | 'PENDING_REVIEW' | 'CHANGES_REQUESTED' | 'PUBLISHED'>('ALL');

  if (!session) return <Navigate to="/sign-in" replace />;
  if (!canReviewReports(session.user.role)) return <Navigate to="/dashboard" replace />;

  const queue = reports.filter((r) => filter === 'ALL' || r.status === filter);

  return (
    <div data-dev="spark.salons">
      <div className="title">Spark</div>
      <div className="caption muted">
        {ROLE_LABELS[session.user.role]} · salons and reports you look after
      </div>
      <div style={{ margin: '16px 0' }}>
        <SegmentedControl
          options={[
            { value: 'salons', label: 'Salons' },
            { value: 'queue', label: 'Review queue' },
          ]}
          value={section}
          onChange={setSection}
        />
      </div>

      {section === 'salons' ? (
        <>
          <p className="caption muted" style={{ marginBottom: 12 }}>
            {salonsForUser.length} salon{salonsForUser.length === 1 ? '' : 's'} · tap one to open it
          </p>
          {salonsForUser.map((salon) => (
            <Card
              key={salon.id}
              onClick={() => {
                setActiveSalonId(salon.id);
                navigate('/dashboard');
              }}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <div className="heading">{salon.name}</div>
                  <div className="caption muted">{salon.id === activeSalon?.id ? 'Currently open' : 'Tap to open'}</div>
                </div>
                <StatusBadge status={salon.syncStatus} />
              </div>
            </Card>
          ))}
        </>
      ) : (
        <>
          <div className="salon-pills">
            {(['ALL', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'PUBLISHED'] as const).map((item) => (
              <button key={item} type="button" className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>
                {item === 'ALL' ? 'All' : item === 'PENDING_REVIEW' ? 'Waiting' : item === 'CHANGES_REQUESTED' ? 'Sent back' : 'Published'}
              </button>
            ))}
          </div>
          {activeSalon ? (
            <div style={{ marginBottom: 12 }}>
              <Button label="Generate report" variant="secondary" onClick={() => generateReport(activeSalon.id)} />
            </div>
          ) : null}
          {queue.map((report) => (
            <Card key={report.id} onClick={() => navigate(`/review/${report.id}`)}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <div className="body-strong">{report.salonName}</div>
                  <div className="caption muted">{report.label}</div>
                </div>
                <StatusBadge status={report.status} />
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

export function ReviewReportScreen() {
  const { reportId } = useParams();
  const navigate = useNavigate();
  const { session, reportById, updateReport } = useStore();
  const report = reportId ? reportById(reportId) : undefined;
  const [notes, setNotes] = useState(report?.notes ?? '');
  const [nextStep, setNextStep] = useState(report?.nextStep ?? '');

  if (!session || !canReviewReports(session.user.role)) return <Navigate to="/dashboard" replace />;
  if (!report) return <div className="empty">Report not found.</div>;

  const published = report.status === 'PUBLISHED';

  return (
    <div data-dev="spark.review">
      <ScreenHeader title={report.salonName} subtitle={report.label} />
      <StatusBadge status={report.status} />
      <div style={{ height: 12 }} />
      {report.snapshot.kpis.map((kpi) => (
        <Card key={kpi.key}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <div className="body-strong">{kpi.label}</div>
              <div className="caption muted">{kpi.value !== null ? formatValue(kpi.value, kpi.unit, report.currency) : '—'}</div>
            </div>
            <span className="badge" style={{ background: 'var(--surface-muted)' }}>
              {kpi.status.replaceAll('_', ' ').toLowerCase()}
            </span>
          </div>
        </Card>
      ))}

      <label className="field">
        <span>Spark&apos;s notes</span>
        <textarea rows={4} value={notes} disabled={published} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div style={{ height: 12 }} />
      <label className="field">
        <span>One next step</span>
        <textarea rows={3} value={nextStep} disabled={published} onChange={(e) => setNextStep(e.target.value)} />
      </label>

      {!published ? (
        <div className="stack" style={{ marginTop: 16 }}>
          <Button
            label="Save notes"
            variant="secondary"
            onClick={() => updateReport(report.id, { notes, nextStep })}
          />
          {report.status === 'DRAFT' || report.status === 'CHANGES_REQUESTED' ? (
            <Button
              label="Send for review"
              onClick={() => {
                updateReport(report.id, { notes, nextStep, status: 'PENDING_REVIEW' });
                navigate('/review');
              }}
            />
          ) : null}
          {report.status === 'PENDING_REVIEW' ? (
            <>
              <Button
                label="Publish"
                onClick={() => {
                  updateReport(report.id, {
                    notes,
                    nextStep,
                    status: 'PUBLISHED',
                    publishedAt: new Date().toISOString(),
                  });
                  navigate('/review');
                }}
              />
              <Button
                label="Send back"
                variant="danger"
                onClick={() => {
                  updateReport(report.id, { notes, nextStep, status: 'CHANGES_REQUESTED' });
                  navigate('/review');
                }}
              />
            </>
          ) : null}
        </div>
      ) : (
        <p className="caption muted" style={{ marginTop: 16 }}>
          Published {report.publishedAt ? formatDate(report.publishedAt) : ''}. Salon clients can read this report.
        </p>
      )}
    </div>
  );
}
