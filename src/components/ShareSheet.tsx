import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { formatSpan } from '../lib/dates';
import { copyText, dialable, isEmail, shareUrl, shortUrl, smsHref } from '../lib/share';
import type { OwnerNote, StylistReport } from '../lib/types';
import { isSameNote, isSameReport, useStore } from '../mock/store';
import { firstNameOf, stylistContact } from '../mock/stylists';
import { Icons } from './Icons';
import { Sheet } from './Sheet';
import { SegmentedControl, StylistAvatar } from './ui';

type Tab = 'email' | 'sms' | 'more';

/** Kept by the report screen, so closing the sheet by accident never loses a message. */
export interface ShareDraft {
  tab: Tab;
  format: 'pdf' | 'link';
  toStylist: boolean;
  others: string[];
  message: string;
  includeNote: boolean;
  includeOwnerNote: boolean;
  mobile: string;
  text: string;
}

export function newShareDraft(report: StylistReport): ShareDraft {
  const name = firstNameOf(report.stylist.displayName);
  const dates = formatSpan(report.start, report.end);
  return {
    tab: 'email',
    format: 'pdf',
    toStylist: true,
    others: [],
    message: `Hi ${name}, here is your report for ${dates}.`,
    includeNote: true,
    includeOwnerNote: true,
    mobile: stylistContact(report.stylist.id).mobile,
    text: `Hi ${name}, your report for ${dates} is ready:`,
  };
}

export function ShareSheet({
  report,
  ownerNote,
  draft,
  onChange,
  onPrint,
  onClose,
}: {
  report: StylistReport;
  ownerNote: OwnerNote | null;
  draft: ShareDraft;
  onChange: (patch: Partial<ShareDraft>) => void;
  onPrint: () => void;
  onClose: () => void;
}) {
  const { shareLinks, createShareLink, turnOffShareLinks } = useStore();
  const [sent, setSent] = useState(false);
  const name = firstNameOf(report.stylist.displayName);

  const sentNote = draft.includeOwnerNote ? ownerNote : null;
  const links = shareLinks.filter((link) => isSameReport(link.report, report));
  const link = links.find((item) => item.on && item.includeNote === draft.includeNote && isSameNote(item.ownerNote, sentNote));
  const turnedOff = links.length > 0 && links.every((item) => !item.on);
  const needsLink = !sent && (draft.tab !== 'email' || draft.format === 'link');

  // Makes a link when one is first needed. After being turned off, only the button makes another.
  useEffect(() => {
    if (needsLink && !link && !turnedOff) createShareLink(report, draft.includeNote, sentNote);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsLink, Boolean(link), turnedOff, draft.includeNote, draft.includeOwnerNote]);

  useEffect(() => {
    if (sent) document.querySelector<HTMLElement>('.sheet [data-sent]')?.focus({ preventScroll: true });
  }, [sent]);

  const linkRow = (
    <LinkRow
      code={link?.code ?? null}
      turnedOff={turnedOff}
      onTurnOff={() => turnOffShareLinks(report)}
      onCreate={() => createShareLink(report, draft.includeNote, sentNote)}
    />
  );
  const noteSwitch = (
    <>
      <NoteSwitch label="Include the coaching note" hint="Stella’s next step" on={draft.includeNote} onChange={(includeNote) => onChange({ includeNote })} />
      {ownerNote ? (
        <NoteSwitch
          label="Include the owner’s note"
          hint={`From ${ownerNote.from || report.salonName}`}
          on={draft.includeOwnerNote}
          onChange={(includeOwnerNote) => onChange({ includeOwnerNote })}
        />
      ) : null}
    </>
  );

  return (
    <Sheet title={`Share ${name}’s report`} subtitle={formatSpan(report.start, report.end)} onClose={onClose} data-dev="stylist.share">
      {(close) =>
        sent ? (
          <Sent report={report} ownerNote={sentNote} draft={draft} code={link?.code ?? null} onEdit={() => setSent(false)} onDone={close} />
        ) : (
          <div className="sheet-body">
            <SegmentedControl
              options={[
                { value: 'email', label: 'Email' },
                { value: 'sms', label: 'SMS' },
                { value: 'more', label: 'More' },
              ]}
              value={draft.tab}
              onChange={(tab) => onChange({ tab })}
            />
            {draft.tab === 'email' ? (
              <EmailTab
                report={report}
                draft={draft}
                onChange={onChange}
                linkRow={linkRow}
                noteSwitch={noteSwitch}
                hasLink={Boolean(link)}
                onSend={() => setSent(true)}
              />
            ) : draft.tab === 'sms' ? (
              <SmsTab draft={draft} onChange={onChange} linkRow={linkRow} noteSwitch={noteSwitch} code={link?.code ?? null} />
            ) : (
              <MoreTab report={report} linkRow={linkRow} noteSwitch={noteSwitch} code={link?.code ?? null} onPrint={onPrint} />
            )}
          </div>
        )
      }
    </Sheet>
  );
}

function NoteSwitch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div className="sheet-switch">
      <div className="grow">
        <div className="body-strong" id={id}>
          {label}
        </div>
        <div className="caption muted">{hint}</div>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-labelledby={id} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />
    </div>
  );
}

function LinkRow({
  code,
  turnedOff,
  onTurnOff,
  onCreate,
}: {
  code: string | null;
  turnedOff: boolean;
  onTurnOff: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="sheet-link">
      <Icons.link size={18} />
      <div className="grow" role="status">
        <div className="body-strong">{code ? shortUrl(code) : 'This link is turned off'}</div>
        <div className="caption muted">{code ? 'Sample link. Opens in this browser only.' : 'Nobody can open the report with it.'}</div>
      </div>
      {code ? (
        <button type="button" onClick={onTurnOff}>
          Turn off
        </button>
      ) : turnedOff ? (
        <button type="button" onClick={onCreate}>
          New link
        </button>
      ) : null}
    </div>
  );
}

function EmailTab({
  report,
  draft,
  onChange,
  linkRow,
  noteSwitch,
  hasLink,
  onSend,
}: {
  report: StylistReport;
  draft: ShareDraft;
  onChange: (patch: Partial<ShareDraft>) => void;
  linkRow: ReactNode;
  noteSwitch: ReactNode;
  hasLink: boolean;
  onSend: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [entry, setEntry] = useState('');
  const [error, setError] = useState<string | null>(null);
  const entryRef = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const { email } = stylistContact(report.stylist.id);
  const name = firstNameOf(report.stylist.displayName);

  /** Adds the typed address and returns the full list, or null when it needs fixing. */
  function addEntry(): string[] | null {
    const address = entry.trim();
    if (!address) return draft.others;
    const known = [...draft.others, ...(draft.toStylist ? [email] : [])].map((item) => item.toLowerCase());
    const problem = !isEmail(address)
      ? 'Enter a full email address, like name@example.com.'
      : known.includes(address.toLowerCase())
        ? 'That address is already on the list.'
        : null;
    if (problem) {
      setError(problem);
      entryRef.current?.focus();
      return null;
    }
    const others = [...draft.others, address];
    onChange({ others });
    setEntry('');
    setError(null);
    setAdding(false);
    return others;
  }

  function send() {
    const others = addEntry();
    if (!others) return;
    if (!draft.toStylist && !others.length) return setError('Choose at least one person to send it to.');
    if (draft.format === 'link' && !hasLink) return setError('Make a new link first, or send the PDF.');
    onSend();
  }

  return (
    <>
      <fieldset className="sheet-group">
        <legend>Send as</legend>
        <div className="sheet-cards">
          {(
            [
              ['pdf', 'PDF', 'Opens anywhere', Icons.report],
              ['link', 'Secure link', 'Turn off any time', Icons.link],
            ] as const
          ).map(([value, label, hint, Icon]) => (
            <label key={value} className="sheet-card">
              <input
                type="radio"
                name={`${id}-format`}
                checked={draft.format === value}
                onChange={() => {
                  setError(null);
                  onChange({ format: value });
                }}
              />
              <span>
                <Icon size={20} />
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
            </label>
          ))}
        </div>
        {draft.format === 'link' ? linkRow : null}
      </fieldset>

      <fieldset className="sheet-group">
        <legend>Send to</legend>
        <label className="sheet-person">
          <StylistAvatar id={report.stylist.id} name={report.stylist.displayName} />
          <span className="grow">
            <span className="body-strong">{report.stylist.displayName}</span>
            <span className="caption muted">{email}</span>
          </span>
          <input
            type="checkbox"
            checked={draft.toStylist}
            onChange={(event) => {
              setError(null);
              onChange({ toStylist: event.target.checked });
            }}
          />
        </label>
        {draft.others.map((address) => (
          <div key={address} className="sheet-other">
            <span className="grow">{address}</span>
            <button type="button" aria-label={`Remove ${address}`} onClick={() => onChange({ others: draft.others.filter((item) => item !== address) })}>
              <Icons.close size={16} />
            </button>
          </div>
        ))}
        {adding ? (
          <div className="sheet-entry">
            <input
              ref={entryRef}
              type="email"
              autoFocus
              aria-label="Another email"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : undefined}
              placeholder="name@example.com"
              value={entry}
              onChange={(event) => {
                setEntry(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addEntry();
                }
              }}
            />
            <button type="button" onClick={addEntry}>
              Add
            </button>
          </div>
        ) : (
          <button type="button" className="sheet-add" onClick={() => setAdding(true)}>
            <Icons.plus size={18} />
            Add another email
          </button>
        )}
      </fieldset>

      <label className="field sheet-message">
        <span>Message to {name}</span>
        <textarea rows={3} value={draft.message} onChange={(event) => onChange({ message: event.target.value })} />
      </label>

      {noteSwitch}
      {error ? (
        <p className="sheet-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
      <button type="button" className="btn btn-primary" onClick={send}>
        Send email
      </button>
    </>
  );
}

function SmsTab({
  draft,
  onChange,
  linkRow,
  noteSwitch,
  code,
}: {
  draft: ShareDraft;
  onChange: (patch: Partial<ShareDraft>) => void;
  linkRow: ReactNode;
  noteSwitch: ReactNode;
  code: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const mobileRef = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const number = dialable(draft.mobile);
  const body = (url: string) => [draft.text.trim(), url].filter(Boolean).join(' ');

  return (
    <>
      <label className="field">
        <span>Mobile number</span>
        <input
          ref={mobileRef}
          type="tel"
          value={draft.mobile}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setError(null);
            onChange({ mobile: event.target.value });
          }}
        />
      </label>
      {error ? (
        <p className="sheet-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
      <label className="field sheet-message">
        <span>Message</span>
        <textarea rows={3} value={draft.text} onChange={(event) => onChange({ text: event.target.value })} />
      </label>
      <div className="sheet-group">
        <div className="sheet-label">Preview</div>
        <p className="sheet-bubble">{body(code ? shortUrl(code) : '')}</p>
      </div>
      {linkRow}
      {noteSwitch}
      {code ? (
        <a
          className="btn btn-primary"
          href={smsHref(number ?? '', body(shareUrl(code)))}
          onClick={(event) => {
            if (number) return;
            event.preventDefault();
            setError('Enter a mobile number with 8 to 15 digits.');
            mobileRef.current?.focus();
          }}
        >
          Send text
        </a>
      ) : (
        <button type="button" className="btn btn-primary" disabled>
          Send text
        </button>
      )}
      <p className="caption muted sheet-hint">Opens your messages app with this filled in. You press send.</p>
    </>
  );
}

function MoreTab({
  report,
  linkRow,
  noteSwitch,
  code,
  onPrint,
}: {
  report: StylistReport;
  linkRow: ReactNode;
  noteSwitch: ReactNode;
  code: string | null;
  onPrint: () => void;
}) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const canShare = typeof navigator.share === 'function';

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <>
      {linkRow}
      {noteSwitch}
      <div className="sheet-actions">
        {canShare ? (
          <button
            type="button"
            disabled={!code}
            onClick={() => {
              if (!code) return;
              // Closing the share menu without choosing an app rejects, and needs no message.
              navigator.share({ title: `${report.stylist.displayName}’s report`, url: shareUrl(code) }).catch(() => undefined);
            }}
          >
            <Icons.share size={20} />
            Share with another app
          </button>
        ) : null}
        <button type="button" disabled={!code} onClick={async () => code && setCopied((await copyText(shareUrl(code))) ? 'yes' : 'failed')}>
          {copied === 'yes' ? <Icons.check size={20} /> : <Icons.copy size={20} />}
          {copied === 'yes' ? 'Link copied' : copied === 'failed' ? 'Couldn’t copy. Select the link above.' : 'Copy link'}
        </button>
        <span role="status" className="sr-only">
          {copied === 'yes' ? 'Link copied' : copied === 'failed' ? 'Couldn’t copy the link' : ''}
        </span>
        <button type="button" onClick={onPrint}>
          <Icons.print size={20} />
          Save as PDF or print
        </button>
      </div>
    </>
  );
}

function Sent({
  report,
  ownerNote,
  draft,
  code,
  onEdit,
  onDone,
}: {
  report: StylistReport;
  ownerNote: OwnerNote | null;
  draft: ShareDraft;
  code: string | null;
  onEdit: () => void;
  onDone: () => void;
}) {
  const to = [...(draft.toStylist ? [stylistContact(report.stylist.id).email] : []), ...draft.others];
  return (
    <div className="sheet-body fade-in">
      <div className="sheet-sent" data-sent tabIndex={-1}>
        <span className="sheet-sent-mark">
          <Icons.check size={26} />
        </span>
        <h3 className="heading">Your email is ready</h3>
        <p className="body muted">This is a sample, so nothing was sent.</p>
      </div>
      <dl className="sheet-summary">
        <div>
          <dt>To</dt>
          <dd>{to.join(', ')}</dd>
        </div>
        <div>
          <dt>{draft.format === 'pdf' ? 'Attached' : 'Link'}</dt>
          <dd>{draft.format === 'pdf' ? 'PDF report, 1 page' : code ? shortUrl(code) : 'Turned off'}</dd>
        </div>
        <div>
          <dt>Coaching note</dt>
          <dd>{draft.includeNote ? 'Included' : 'Left out'}</dd>
        </div>
        {ownerNote ? (
          <div>
            <dt>Owner’s note</dt>
            <dd>{ownerNote.text}</dd>
          </div>
        ) : null}
        {draft.message.trim() ? (
          <div>
            <dt>Message</dt>
            <dd className="sheet-quote">{draft.message.trim()}</dd>
          </div>
        ) : null}
      </dl>
      <button type="button" className="btn btn-primary" onClick={onDone}>
        Done
      </button>
      <button type="button" className="btn btn-secondary" onClick={onEdit}>
        Edit email
      </button>
    </div>
  );
}
