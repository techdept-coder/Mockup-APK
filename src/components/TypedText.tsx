import { useEffect, useMemo, useRef, useState } from 'react';

import { prefersReducedMotion } from '../lib/motion';

/** About 25 words a second: quick enough not to hold anyone up, slow enough to read along. */
const STEP_MS = 40;

/**
 * Stella's answer appearing a word at a time, as ChatGPT writes. The answer has already arrived in full, so this only
 * paces it. `onStep` runs as each word lands, to keep it in view.
 */
export function TypedText({ text, onDone, onStep }: { text: string; onDone: () => void; onStep?: () => void }) {
  // Words and the spaces between them, so line breaks in the answer are kept.
  const parts = useMemo(() => text.split(/(\s+)/), [text]);
  const [shown, setShown] = useState(0);
  const done = useRef(onDone);
  const step = useRef(onStep);
  done.current = onDone;
  step.current = onStep;

  useEffect(() => {
    if (prefersReducedMotion()) {
      done.current();
      return;
    }
    let at = 0;
    const timer = window.setInterval(() => {
      // One word and the space after it.
      at = Math.min(parts.length, at + 2);
      setShown(at);
      step.current?.();
      if (at < parts.length) return;
      window.clearInterval(timer);
      done.current();
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [parts]);

  return (
    <>
      {parts.slice(0, shown).join('')}
      <span className="typing-caret" aria-hidden="true" />
    </>
  );
}
