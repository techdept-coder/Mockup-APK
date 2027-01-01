import { useEffect, useRef, useState, type ReactNode } from 'react';

import { prefersReducedMotion } from '../lib/motion';

const DURATION = 320;

/**
 * Opens and closes its content smoothly. Closed content cannot be reached by keyboard or screen reader, and it leaves
 * the page once the closing motion ends. `inline` uses spans, for use inside a button.
 */
export function Collapse({ open, id, inline, children }: { open: boolean; id?: string; inline?: boolean; children: ReactNode }) {
  const [present, setPresent] = useState(open);
  // What was showing when it was last open, so it stays in view while closing.
  const kept = useRef(children);
  if (open) kept.current = children;
  if (open && !present) setPresent(true);

  useEffect(() => {
    if (open || !present) return;
    const timer = setTimeout(() => setPresent(false), prefersReducedMotion() ? 0 : DURATION);
    return () => clearTimeout(timer);
  }, [open, present]);

  const Tag = inline ? 'span' : 'div';
  return (
    <Tag id={id} className={`collapse ${open ? 'open' : ''}`} inert={!open}>
      <Tag>{open ? children : present ? kept.current : null}</Tag>
    </Tag>
  );
}
