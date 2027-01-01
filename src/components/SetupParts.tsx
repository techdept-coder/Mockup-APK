import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Runs from 0 to 1 over `total` milliseconds, then reports back once. Does nothing while `running` is off. */
export function useProgress(total: number, onDone: () => void, running = true): number {
  const [value, setValue] = useState(0);
  const finish = useRef(onDone);
  finish.current = onDone;

  useEffect(() => {
    if (!running) return;
    const started = performance.now();
    const id = window.setInterval(() => {
      const next = Math.min(1, (performance.now() - started) / total);
      setValue(next);
      if (next < 1) return;
      window.clearInterval(id);
      finish.current();
    }, 40);
    return () => window.clearInterval(id);
  }, [total, running]);

  return value;
}

export function DemoNote({ children }: { children: ReactNode }) {
  return <p className="demo-note">Demo. {children}</p>;
}
