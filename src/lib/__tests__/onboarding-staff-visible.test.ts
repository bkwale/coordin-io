import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

// Staff who are still onboarding work, log time and take leave. Lists that show
// people (team leave calendar, resource plan grid, a manager's timesheet reports)
// must include them. Ayo, 8 Dec: Muhammed's approved leave was missing from the
// calendar because his profile was ONBOARDING.
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('people lists include staff who are onboarding', () => {
  it.each([
    'src/app/api/leave/team/route.ts',
    'src/app/api/staffing/allocations/route.ts',
    'src/app/api/timesheets/route.ts',
  ])('%s includes ONBOARDING profiles', (file) => {
    const src = read(file)
    expect(src).toMatch(/\['ACTIVE', 'ONBOARDING'\]/)
  })
})
