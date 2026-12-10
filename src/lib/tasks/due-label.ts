/**
 * One place to decide how a task's due date reads on screen.
 *
 * A completed task is never "overdue": it shows the date it was due, in grey.
 * Days are counted on calendar days (due date as stored, against the viewer's
 * local today), so the label does not change at different times of day or in
 * time zones ahead of UTC such as Lagos.
 */
export interface DueLabel {
  text: string
  overdue: boolean
  /** Whole calendar days from today to the due date. Negative = past. Null when no date. */
  days: number | null
}

const DAY_MS = 86_400_000

/** Calendar-day difference between a stored due date (UTC midnight) and the viewer's local today. */
export function dueDayDiff(iso: string, now: Date = new Date()): number {
  const due = new Date(iso)
  const dueDay = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate())
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((dueDay - today) / DAY_MS)
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function dueLabel(
  iso: string | null,
  status?: string | null,
  now: Date = new Date(),
  opts: { emptyText?: string; tomorrowText?: string } = {},
): DueLabel {
  if (!iso) return { text: opts.emptyText ?? 'No due date', overdue: false, days: null }
  const days = dueDayDiff(iso, now)
  if (status === 'COMPLETED') return { text: `Was due ${shortDate(iso)}`, overdue: false, days }
  if (days < 0) return { text: `${Math.abs(days)}d overdue`, overdue: true, days }
  if (days === 0) return { text: 'Due today', overdue: true, days }
  if (days === 1) return { text: opts.tomorrowText ?? 'Due tomorrow', overdue: false, days }
  return { text: `Due in ${days}d`, overdue: false, days }
}
