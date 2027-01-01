import type { CSSProperties } from 'react';
import { useParams } from 'react-router-dom';

import { StellaStar } from '../components/StellaStar';
import { StylistReportPage } from '../components/StylistReportPage';
import { brandVars } from '../lib/brand';
import { printReport } from '../lib/share';
import { useStore } from '../mock/store';

/** What a short link opens: one read-only report, with no sign-in and no way into the rest of the app. */
export function SharedReportScreen() {
  const { code = '' } = useParams();
  const { shareLinks, themeForSalon } = useStore();
  const link = shareLinks.find((item) => item.code === code.toUpperCase());

  if (!link?.on) {
    return (
      <main className="shared-report is-message">
        <StellaStar className="shared-star" />
        <h1 className="title">{link ? 'This link has been turned off' : 'We can’t find this report'}</h1>
        <p className="body muted">
          {link ? 'Ask the salon for a new one.' : 'Check the link. Sample links only open in the browser that made them.'}
        </p>
      </main>
    );
  }

  return (
    <main className="shared-report" data-dev="shared.report" style={brandVars(themeForSalon(link.report.salonId)) as CSSProperties}>
      <StylistReportPage report={link.report} includeNote={link.includeNote} ownerNote={link.ownerNote ?? null} />
      <button type="button" className="btn btn-primary shared-print" onClick={() => printReport(link.report)}>
        Save as PDF or print
      </button>
    </main>
  );
}
