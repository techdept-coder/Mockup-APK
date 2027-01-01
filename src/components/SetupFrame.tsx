import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';

import { Icons } from './Icons';
import { SparkMark } from './SparkMark';
import { StepLine } from './StepLine';

/** What the last page showed, kept across steps because each step is its own component. */
let lastView: string | null = null;

/**
 * One full-screen setup page: heading, one thing to do, and the main button at the bottom. `view` names what is showing,
 * so each change starts at the top with its heading focused, and a screen reader announces it.
 */
export function SetupFrame({
  view,
  step,
  onBack,
  title,
  text,
  children,
  footer,
  onSubmit,
  className = '',
  top,
  'data-dev': dev,
}: {
  view: string;
  /** The Dev mode section this step belongs to. */
  'data-dev'?: string;
  className?: string;
  /** Fills the space above the heading, behind the back button. */
  top?: ReactNode;
  /** Position out of the four setup steps. */
  step?: number;
  onBack?: () => void;
  title: string;
  text?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  onSubmit?: () => void;
}) {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (lastView === view) return;
    const first = lastView === null;
    lastView = view;
    pageRef.current?.scrollTo(0, 0);
    if (!first) titleRef.current?.focus({ preventScroll: true });
  }, [view]);

  const content = (
    <>
      <div className="onb-copy" key={view}>
        <h1 ref={titleRef} tabIndex={-1}>
          {title}
        </h1>
        {text ? <p>{text}</p> : null}
      </div>
      {children}
      {footer ? <div className="onb-foot">{footer}</div> : null}
    </>
  );

  return (
    <div className={`onb ${top ? '' : 'onb-setup'} ${className}`} ref={pageRef} data-dev={dev}>
      <div className="onb-top">
        {onBack ? (
          <button type="button" className="onb-back" aria-label="Back" onClick={onBack}>
            <Icons.back />
          </button>
        ) : (
          <span />
        )}
        {top ? <span /> : <SparkMark />}
        <span />
      </div>
      {step ? <StepLine step={step} /> : null}
      {top}
      {onSubmit ? (
        <form
          className="onb-body"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {content}
        </form>
      ) : (
        <div className="onb-body">{content}</div>
      )}
    </div>
  );
}

/** A labelled input with its own error underneath. With an `icon`, the label shows inside the field instead of above it. */
export function SetupField({
  label,
  hint,
  error,
  icon,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; hint?: string; error?: string; icon?: ReactNode }) {
  const note = error ?? hint;
  return (
    <div className={`onb-field ${icon ? 'with-icon' : ''}`}>
      <label htmlFor={props.id} className={icon ? 'sr-only' : undefined}>
        {label}
      </label>
      {icon}
      <input {...props} placeholder={icon ? label : (props.placeholder ?? ' ')} aria-invalid={error ? true : undefined} aria-describedby={note ? `${props.id}-note` : undefined} />
      {note ? (
        <p id={`${props.id}-note`} className={error ? 'error' : ''} role={error ? 'alert' : undefined}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
