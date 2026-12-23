import { LOCALES, type Locale } from '@sight-mapper/types';
import { DEFAULT_LOCALE } from './translate.js';

/**
 * Picks the first supported language of `navigator.languages` (`es-AR` -> `es`); the initial
 * locale is the browser's, then `profile.locale` takes over (ADR-004).
 */
export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.trim().toLowerCase().split(/[-_]/)[0];
    const match = LOCALES.find((locale) => locale === base);
    if (match !== undefined) return match;
  }
  return DEFAULT_LOCALE;
}

/** `,` for `es`, `.` for `en`: what `formatDecimal` (domain) needs to show a reading. */
export function decimalSeparator(locale: Locale): '.' | ',' {
  const part = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal');
  return part?.value === ',' ? ',' : '.';
}

export function formatNumber(value: number, locale: Locale, fractionDigits = 0): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/**
 * Formats an ISO instant in the device's zone (or `timeZone`). `Date.parse` only reads the
 * string; the domain never reads the clock.
 */
export function formatDateTime(iso: string, locale: Locale, timeZone?: string): string {
  const epochMs = Date.parse(iso);
  if (Number.isNaN(epochMs)) return iso;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeZone === undefined ? {} : { timeZone }),
  }).format(epochMs);
}

/** How long ago an instant was: `hace 2 h`. Never "0 min": the archer reads it as "right now". */
export function formatAgo(thenMs: number, nowMs: number, locale: Locale): string {
  const minutes = Math.max(1, Math.round((nowMs - thenMs) / 60_000));
  const [value, unit] =
    minutes < 60
      ? ([minutes, 'minute'] as const)
      : minutes < 24 * 60
        ? ([Math.round(minutes / 60), 'hour'] as const)
        : ([Math.round(minutes / (24 * 60)), 'day'] as const);
  return new Intl.RelativeTimeFormat(locale, { style: 'short' }).format(-value, unit);
}

export function formatDate(iso: string, locale: Locale, timeZone?: string): string {
  const epochMs = Date.parse(iso);
  if (Number.isNaN(epochMs)) return iso;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    ...(timeZone === undefined ? {} : { timeZone }),
  }).format(epochMs);
}
