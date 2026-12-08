/**
 * Date keys that mean the same day in every time zone.
 *
 * Calling toISOString() on a date built at local midnight moves it to the previous day
 * anywhere east of UTC (Lagos, Tallinn), which put a blackout ending on the 3rd on the
 * 4th and made the Resource Plan weeks start on a Sunday (Ayo, 8 Dec).
 */

/** YYYY-MM-DD of a date as the person sees it on their calendar. */
export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Monday of the week containing the person's local date, at UTC midnight. */
export function utcMondayOf(date: Date): Date {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay()
  d.setUTCDate(d.getUTCDate() + (day === 0 ? -6 : 1 - day))
  return d
}
