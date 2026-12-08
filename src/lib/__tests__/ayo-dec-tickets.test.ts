import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  tasks: [] as any[],
  notifications: [] as any[],
  created: [] as any[],
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    task: { findMany: vi.fn(async () => db.tasks) },
    notification: { findFirst: vi.fn(async ({ where }: any) => db.notifications.find((n) => n.profileId === where.profileId && n.linkUrl === where.linkUrl) ?? null) },
  },
}))
vi.mock('@/lib/notifications', () => ({
  NOTIFICATION_EVENTS: { TASK_DUE: 'task.due' },
  createNotification: vi.fn(async (n: any) => { db.created.push(n); return {} }),
}))

import { runTaskDueReminders, dueRecipients, dayIn } from '@/lib/tasks/due-reminders'

const task = (over: any = {}) => ({
  id: 't1', title: 'Issue stage 3 drawings', dueDate: new Date('2026-12-08T00:00:00Z'), ownerId: 'o1', reviewerId: 'r1',
  project: { name: 'Lekki Towers', organisation: { settings: { regional: { timezone: 'Africa/Lagos' } } } }, ...over,
})

describe('task due reminders (ticket 17AJGQ)', () => {
  beforeEach(() => { db.tasks = []; db.notifications = []; db.created = [] })

  it('tells owner and reviewer on the due day', async () => {
    db.tasks = [task()]
    const r = await runTaskDueReminders(new Date('2026-12-08T06:00:00Z'))
    expect(r.notified).toBe(2)
    expect(db.created.map((n) => n.profileId).sort()).toEqual(['o1', 'r1'])
    expect(db.created[0]).toMatchObject({ type: 'task.due', title: 'Due today: Issue stage 3 drawings', linkUrl: '/tasks/t1' })
  })
  it('owner who is also reviewer gets one message', () => {
    expect(dueRecipients({ ownerId: 'a', reviewerId: 'a' })).toEqual(['a'])
    expect(dueRecipients({ ownerId: null, reviewerId: 'b' })).toEqual(['b'])
  })
  it('skips tasks not due today in the firm time zone', async () => {
    db.tasks = [task({ dueDate: new Date('2026-12-09T00:00:00Z') })]
    expect((await runTaskDueReminders(new Date('2026-12-08T06:00:00Z'))).notified).toBe(0)
  })
  it('uses the firm time zone for "today"', () => {
    expect(dayIn(new Date('2026-12-07T23:30:00Z'), 'Africa/Lagos')).toBe('2026-12-08')
    expect(dayIn(new Date('2026-12-07T23:30:00Z'), 'Europe/London')).toBe('2026-12-07')
  })
  it('does not repeat a reminder already sent today', async () => {
    db.tasks = [task()]
    db.notifications = [{ profileId: 'o1', linkUrl: '/tasks/t1' }]
    const r = await runTaskDueReminders(new Date('2026-12-08T06:00:00Z'))
    expect(db.created.map((n) => n.profileId)).toEqual(['r1'])
    expect(r.notified).toBe(1)
  })
  it('falls back to London when the firm has no time zone set', async () => {
    db.tasks = [task({ project: { name: 'X', organisation: { settings: null } } })]
    expect((await runTaskDueReminders(new Date('2026-12-08T10:00:00Z'))).notified).toBe(2)
  })
})
