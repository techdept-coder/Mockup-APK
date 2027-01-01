import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { prefersReducedMotion } from '../lib/motion';
import { Icons } from './Icons';

/** Slides up over the screen. `children` gets a `close` that plays the closing motion first. */
export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  'data-dev': dev,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
  /** The Dev mode section this belongs to. */
  'data-dev'?: string;
}) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closing = useRef(false);
  const titleId = useId();

  // The screen behind is out of reach while the sheet is open, and focus goes back to the button that opened it.
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const behind = document.querySelector<HTMLElement>('.app-root');
    behind?.setAttribute('inert', '');
    sheetRef.current?.focus({ preventScroll: true });
    return () => {
      behind?.removeAttribute('inert');
      opener?.focus({ preventScroll: true });
    };
  }, []);

  function close() {
    if (closing.current) return;
    closing.current = true;
    if (prefersReducedMotion() || !sheetRef.current) return onClose();
    sheetRef.current.parentElement?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
    sheetRef.current
      .animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' })
      .finished.then(onClose, onClose);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab' || !sheetRef.current) return;
    const stops = [...sheetRef.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), textarea')];
    const first = stops[0];
    const last = stops[stops.length - 1];
    const at = document.activeElement;
    if (event.shiftKey && (at === first || at === sheetRef.current)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && at === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  const host = document.querySelector('.phone');
  if (!host) return null;

  return createPortal(
    <div className="sheet-layer" onKeyDown={onKeyDown}>
      <div className="sheet-backdrop" onClick={close} />
      <div className="sheet" data-dev={dev} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={sheetRef}>
        <div className="sheet-top">
          <div className="grow">
            <h2 className="heading" id={titleId}>
              {title}
            </h2>
            {subtitle ? <div className="caption muted">{subtitle}</div> : null}
          </div>
          <button type="button" className="sheet-close" aria-label="Close" onClick={close}>
            <Icons.close size={18} />
          </button>
        </div>
        {children(close)}
      </div>
    </div>,
    host,
  );
}
