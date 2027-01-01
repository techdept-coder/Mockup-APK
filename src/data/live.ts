import { useCallback, useEffect, useRef, useState } from 'react';

import { setSessionExpiredHandler } from '../api/backend';
import { toUserMessage } from '../api/errors';
import { adoptNativeTokens, getTokens } from '../api/tokens';
import { sparkWidget } from '../lib/native';
import type { LiveAccount } from './api/account';
import { apiSource } from './api';

interface Entry {
  value?: unknown;
  error?: string;
  loading: boolean;
}

export type LiveStatus = 'checking' | 'signed-out' | 'ready' | 'error';

/**
 * The live API's answers, for a store whose every read is synchronous. `read` gives back what has arrived, or
 * undefined while it loads, and the screen draws again once it is in. Each key is fetched once until it is dropped.
 */
export interface Live {
  status: LiveStatus;
  account: LiveAccount | null;
  /** Something the screens are waiting on. */
  loading: boolean;
  /** The first thing that failed to load, in words for the person. */
  error: string | null;
  retry: () => void;
  read: <T>(key: string, load: () => Promise<T>) => T | undefined;
  put: <T>(key: string, value: T) => void;
  /** Forgets every key starting with `prefix`, so the next read fetches it again. */
  drop: (prefix: string) => void;
  /** Runs a change on the API, showing its failure in the banner. */
  run: <T>(change: () => Promise<T>) => Promise<T | undefined>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string, organizationName: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export function useLive(enabled: boolean): Live | null {
  const cache = useRef(new Map<string, Entry>());
  const [, setVersion] = useState(0);
  const redraw = useCallback(() => setVersion((v) => v + 1), []);
  const [status, setStatus] = useState<LiveStatus>(() => (enabled && getTokens() ? 'checking' : 'signed-out'));
  const [account, setAccount] = useState<LiveAccount | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    setStatus('checking');
    try {
      setAccount(await apiSource.loadAccount());
      setFailure(null);
      setStatus('ready');
    } catch (error) {
      if (!getTokens()) {
        setAccount(null);
        setStatus('signed-out');
        return;
      }
      setFailure(toUserMessage(error));
      setStatus('error');
    }
  }, []);

  const forget = useCallback(() => {
    cache.current.clear();
    setAccount(null);
    setFailure(null);
    setStatus('signed-out');
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const refreshWidget = () => sparkWidget()?.refreshNow().catch(() => undefined);
    if (getTokens())
      void adoptNativeTokens().then(() => {
        void loadAccount();
        void refreshWidget();
      });
    // Back from the background: take tokens the widget refreshed meanwhile, and update the widget's numbers.
    const onShow = () => {
      if (document.visibilityState !== 'visible' || !getTokens()) return;
      void adoptNativeTokens().then(refreshWidget);
    };
    document.addEventListener('visibilitychange', onShow);
    const stopExpired = setSessionExpiredHandler(forget);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      stopExpired();
    };
  }, [enabled, loadAccount, forget]);

  const read = useCallback(<T,>(key: string, load: () => Promise<T>): T | undefined => {
    const known = cache.current.get(key);
    if (known) return known.value as T | undefined;
    const entry: Entry = { loading: true };
    cache.current.set(key, entry);
    load().then(
      (value) => {
        if (cache.current.get(key) !== entry) return;
        cache.current.set(key, { value, loading: false });
        redraw();
      },
      (error: unknown) => {
        if (cache.current.get(key) !== entry) return;
        cache.current.set(key, { error: toUserMessage(error), loading: false });
        redraw();
      },
    );
    return undefined;
  }, [redraw]);

  const put = useCallback(<T,>(key: string, value: T) => {
    cache.current.set(key, { value, loading: false });
    redraw();
  }, [redraw]);

  const drop = useCallback((prefix: string) => {
    for (const key of [...cache.current.keys()]) if (key.startsWith(prefix)) cache.current.delete(key);
    redraw();
  }, [redraw]);

  const run = useCallback(async <T,>(change: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await change();
    } catch (error) {
      setFailure(toUserMessage(error));
      return undefined;
    }
  }, []);

  const retry = useCallback(() => {
    setFailure(null);
    for (const [key, entry] of [...cache.current]) if (entry.error) cache.current.delete(key);
    if (status === 'error') void loadAccount();
    else redraw();
  }, [status, loadAccount, redraw]);

  const signIn = useCallback(async (email: string, password: string) => {
    await apiSource.signIn(email, password);
    cache.current.clear();
    await loadAccount();
  }, [loadAccount]);

  const signUp = useCallback(async (name: string, email: string, password: string, organizationName: string) => {
    await apiSource.signUp(name, email, password, organizationName);
    cache.current.clear();
    await loadAccount();
  }, [loadAccount]);

  const signOut = useCallback(async () => {
    forget();
    await apiSource.signOut();
  }, [forget]);

  const entries = [...cache.current.values()];
  const loading = status === 'checking' || entries.some((entry) => entry.loading);
  const error = failure ?? entries.find((entry) => entry.error)?.error ?? null;

  if (!enabled) return null;
  // A new object on every draw: the cache lives in a ref, so memoising this would hide what just arrived.
  return { status, account, loading, error, retry, read, put, drop, run, signIn, signUp, signOut };
}
