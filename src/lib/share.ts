import { isNativeApp, nativePrint } from './native';
import type { StylistReport } from './types';

export function isEmail(value: string): boolean {
  return /^[^\s@,;<>]+@[^\s@,;<>.]+(\.[^\s@,;<>.]+)+$/.test(value.trim());
}

/** The digits a phone can dial, keeping a leading +, or null when it is not a phone number. */
export function dialable(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return `${trimmed.startsWith('+') ? '+' : ''}${digits}`;
}

/** Opens the messages app with everything filled in. `?&body=` is the form both iPhone and Android accept. */
export function smsHref(number: string, body: string): string {
  return `sms:${number}?&body=${encodeURIComponent(body)}`;
}

/** Opens the mail app with a new message filled in. */
export function mailHref(email: string, subject: string, body: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** The app's own address is https://localhost, so it links to the website instead. */
export function shareUrl(code: string): string {
  const site = isNativeApp() && import.meta.env.VITE_SITE_URL ? import.meta.env.VITE_SITE_URL.replace(/\/$/, '') : window.location.origin;
  return `${site}/r/${code}`;
}

/** The link as people read it, without https://. */
export function shortUrl(code: string): string {
  return shareUrl(code).replace(/^https?:\/\//, '');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Prints the page's A4 report. The title is swapped for a moment because browsers use it to name a saved PDF. */
export function printReport(report: StylistReport) {
  const title = document.title;
  document.title = `${report.stylist.displayName} - stylist report ${report.start} to ${report.end}`;
  const native = nativePrint(document.title);
  if (native) {
    void native.finally(() => (document.title = title));
    return;
  }
  window.addEventListener('afterprint', () => (document.title = title), { once: true });
  window.print();
}
