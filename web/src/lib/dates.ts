/** Formats an ISO date (YYYY-MM-DD) as "24 September 2026" or "24 Eylül 2026", independent of the build
 * machine's time zone. */
export function formatDate(iso: string | Date, locale = 'en-GB'): string {
  const date = typeof iso === 'string' ? new Date(`${iso}T00:00:00Z`) : iso;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    date,
  );
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
