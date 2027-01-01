const KEY = 'salon-pulse-remembered';

/** Who ticked Remember me in this browser: enough to greet them and fill in their email. Never the password. */
export interface Remembered {
  email: string;
  name: string;
}

export function remembered(): Remembered | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Remembered> | null;
    return typeof saved?.email === 'string' && typeof saved.name === 'string' ? { email: saved.email, name: saved.name } : null;
  } catch {
    return null;
  }
}

export function remember(person: Remembered | null): void {
  try {
    if (person) localStorage.setItem(KEY, JSON.stringify(person));
    else localStorage.removeItem(KEY);
  } catch {
    // Private windows can refuse storage. Signing in still works.
  }
}
