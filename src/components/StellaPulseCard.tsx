import { useId, useState, type ReactNode } from 'react';

import { Collapse } from './Collapse';
import { Icons } from './Icons';
import { StellaStar } from './StellaStar';

/** Stella's Pulse: her softly beating star, closed until asked for. Give it a new key when the dates change, so it closes again. */
export function StellaPulseCard({
  body,
  nextStep,
  children,
  'data-dev': dev,
}: {
  body: string;
  nextStep: string;
  /** Up to two buttons. */
  children: ReactNode;
  /** The Dev mode section this belongs to. */
  'data-dev'?: string;
}) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  return (
    <div className="insight-explain" data-dev={dev}>
      <button type="button" className="insight-toggle" aria-expanded={open} aria-controls={detailId} onClick={() => setOpen(!open)}>
        <span className="insight-beat">
          <StellaStar className="insight-star" />
        </span>
        <span className="body-strong">Stella’s Pulse</span>
        <Icons.chevron size={18} className="insight-chevron" />
      </button>
      <Collapse id={detailId} open={open}>
        <div className="insight-detail">
          <p className="body">{body}</p>
          <p className="body-strong">{nextStep}</p>
          <div className="stella-actions">{children}</div>
        </div>
      </Collapse>
    </div>
  );
}
