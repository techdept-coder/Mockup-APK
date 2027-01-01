import { useEffect, useRef, useState } from 'react';

import type { OwnerNote, StylistReport } from '../lib/types';
import { DEFAULT_OWNER, OWNER_SALON_IDS } from '../mock/fixtures';
import { useStore } from '../mock/store';
import { firstNameOf } from '../mock/stylists';
import { Icons } from './Icons';
import { Card } from './ui';

/** Short enough that the report still prints on one page. */
const MAX_NOTE = 200;

export function ownerNoteTitle(note: OwnerNote, salonName: string): string {
  return `A note from ${note.from.trim() || salonName}`;
}

/** The note as it will be read, or null when nothing has been written. */
export function writtenNote(note: OwnerNote | null): OwnerNote | null {
  const text = note?.text.replace(/\s+/g, ' ').trim();
  return note && text ? { from: note.from.trim(), text } : null;
}

/** Lets the salon owner add a few words to a stylist's report. It saves as they type, so printing always matches. */
export function OwnerNoteCard({ report }: { report: StylistReport }) {
  const { session, ownerNoteFor, setOwnerNote } = useStore();
  const [editing, setEditing] = useState(false);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const openRef = useRef<HTMLButtonElement | null>(null);
  const wasEditing = useRef(false);

  const user = session?.user;
  const owner = user?.role === 'salon_client' ? (user.name ?? '') : OWNER_SALON_IDS.includes(report.salonId) ? DEFAULT_OWNER.name : '';
  const saved = ownerNoteFor(report);
  const note = saved ?? { from: owner, text: '' };
  const written = writtenNote(saved);

  // Focus follows the card between its button and its form, but stays put when the page first opens.
  useEffect(() => {
    if (editing) textRef.current?.focus();
    else if (wasEditing.current) openRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (editing) {
    return (
      <Card data-dev="stylist.note">
        <form
          className="note-form"
          onSubmit={(event) => {
            event.preventDefault();
            setOwnerNote(report, writtenNote(note));
            setEditing(false);
          }}
        >
          <label className="field">
            <span>Note to {firstNameOf(report.stylist.displayName)}</span>
            <textarea ref={textRef} rows={5} maxLength={MAX_NOTE} value={note.text} onChange={(event) => setOwnerNote(report, { ...note, text: event.target.value })} />
          </label>
          <p className="caption muted note-count">
            {note.text.length} of {MAX_NOTE}
          </p>
          <label className="field">
            <span>From</span>
            <input maxLength={40} placeholder="Salon owner’s name" value={note.from} onChange={(event) => setOwnerNote(report, { ...note, from: event.target.value })} />
          </label>
          <div className="report-actions">
            <button type="submit" className="btn btn-primary">
              Done
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setOwnerNote(report, null);
                setEditing(false);
              }}
            >
              {written ? 'Remove' : 'Cancel'}
            </button>
          </div>
        </form>
      </Card>
    );
  }

  if (!written) {
    return (
      <button ref={openRef} type="button" className="note-add" data-dev="stylist.note" onClick={() => setEditing(true)}>
        <Icons.plus size={18} />
        {owner ? `Add a note from ${firstNameOf(owner)}` : 'Add a note from the owner'}
      </button>
    );
  }

  return (
    <Card data-dev="stylist.note">
      <div className="note-head">
        <h2 className="heading">{ownerNoteTitle(written, report.salonName)}</h2>
        <button ref={openRef} type="button" aria-label="Edit note" onClick={() => setEditing(true)}>
          Edit
        </button>
      </div>
      <p className="body note-text">{written.text}</p>
    </Card>
  );
}
