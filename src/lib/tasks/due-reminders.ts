import { prisma } from '@/lib/prisma'
import { createNotification, NOTIFICATION_EVENTS } from '@/lib/notifications'

/** Calendar day of a date in a time zone, as YYYY-MM-DD. */
export function dayIn(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

/** Who to tell about a task due today: the owner and the reviewer, once each. */
export function dueRecipients(task: { ownerId: string | null; reviewerId: string | null }): string[] {
  return [...new Set([task.ownerId, task.reviewerId].filter((x): x is string => !!x))]
}

/**
 * Daily: tell each open task's owner and reviewer on the day it is due (in the firm's time zone).
 * Runs once a day; a notification already sent today for the same task and person is not repeated.
 */
export async function runTaskDueReminders(now = new Date()): Promise<{ checked: number; notified: number; errors: number }> {
  // Wide window (yesterday to tomorrow, UTC); the exact "today" test is done per firm time zone below
  const from = new Date(now.getTime() - 36 * 3_600_000)
  const to = new Date(now.getTime() + 36 * 3_600_000)
  const tasks = await prisma.task.findMany({
    where: {
      dueDate: { gte: from, lte: to },
      status: { not: 'COMPLETED' },
      archivedAt: null,
      OR: [{ ownerId: { not: null } }, { reviewerId: { not: null } }],
    },
    select: {
      id: true, title: true, dueDate: true, ownerId: true, reviewerId: true,
      project: { select: { name: true, organisation: { select: { settings: true } } } },
    },
  })
  let notified = 0
  let errors = 0
  const startOfToday = new Date(now.getTime() - 24 * 3_600_000)
  for (const t of tasks) {
    const settings = (t.project?.organisation?.settings ?? {}) as { regional?: { timezone?: string }; timezone?: string }
    const tz = settings.regional?.timezone || settings.timezone || 'Europe/London'
    let zone = tz
    try { dayIn(now, zone) } catch { zone = 'Europe/London' }
    // Due dates are stored as the start of the due day (UTC), so compare the stored calendar date with today in the firm's zone
    if (!t.dueDate || t.dueDate.toISOString().slice(0, 10) !== dayIn(now, zone)) continue
    for (const profileId of dueRecipients(t)) {
      try {
        const already = await prisma.notification.findFirst({
          where: { profileId, type: NOTIFICATION_EVENTS.TASK_DUE, linkUrl: `/tasks/${t.id}`, createdAt: { gte: startOfToday } },
          select: { id: true },
        })
        if (already) continue
        await createNotification({
          profileId,
          type: NOTIFICATION_EVENTS.TASK_DUE,
          title: `Due today: ${t.title}`.slice(0, 190),
          body: `${t.project?.name ? `${t.project.name} — ` : ''}this task is due today.`,
          linkUrl: `/tasks/${t.id}`,
        })
        notified++
      } catch (e) {
        errors++
        console.error('[task-due] failed', t.id, e)
      }
    }
  }
  return { checked: tasks.length, notified, errors }
}
