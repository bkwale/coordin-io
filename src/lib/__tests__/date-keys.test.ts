import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { localDayKey, utcMondayOf } from '@/lib/date-keys'

// Run in a time zone east of UTC, where the old toISOString() keys slipped a day
describe.each(['Africa/Lagos', 'Europe/Tallinn', 'Europe/London'])('date keys in %s', (tz) => {
  let prev: string | undefined
  beforeAll(() => { prev = process.env.TZ; process.env.TZ = tz })
  afterAll(() => { process.env.TZ = prev })

  it('a calendar cell for 4 Jan is keyed 4 Jan, not 3 Jan', () => {
    expect(localDayKey(new Date(2027, 0, 4))).toBe('2027-01-04')
  })

  it('the week of Tuesday 8 Dec starts Monday 7 Dec', () => {
    expect(utcMondayOf(new Date(2026, 11, 8, 20, 0)).toISOString().slice(0, 10)).toBe('2026-12-07')
  })

  it('a Sunday belongs to the Monday before it', () => {
    expect(utcMondayOf(new Date(2026, 11, 13, 9, 0)).toISOString().slice(0, 10)).toBe('2026-12-07')
  })
})
