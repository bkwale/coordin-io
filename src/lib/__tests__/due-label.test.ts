import { describe, it, expect } from 'vitest'
import { dueLabel, dueDayDiff } from '@/lib/tasks/due-label'

// Ticket 84QVM9: a completed task ("Renders", due 7 Dec, done 7 Dec) showed "2d overdue" in red.
describe('dueLabel', () => {
  const due = '2026-12-07T00:00:00.000Z'
  const now = new Date(2026, 11, 9, 11, 20) // 9 Dec, local time

  it('never marks a completed task overdue', () => {
    const l = dueLabel(due, 'COMPLETED', now)
    expect(l.overdue).toBe(false)
    expect(l.text).toBe('Was due 7 Dec')
  })

  it('still marks an open task overdue', () => {
    const l = dueLabel(due, 'IN_PROGRESS', now)
    expect(l.overdue).toBe(true)
    expect(l.text).toBe('2d overdue')
  })

  it('counts calendar days, not hours', () => {
    expect(dueDayDiff('2026-12-10T00:00:00.000Z', new Date(2026, 11, 10, 0, 30))).toBe(0)
    expect(dueDayDiff('2026-12-10T00:00:00.000Z', new Date(2026, 11, 10, 23, 30))).toBe(0)
    expect(dueDayDiff('2026-12-11T00:00:00.000Z', new Date(2026, 11, 10, 23, 30))).toBe(1)
  })

  it('handles no date', () => {
    expect(dueLabel(null, 'COMPLETED', now)).toEqual({ text: 'No due date', overdue: false, days: null })
  })
})
