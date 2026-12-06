import type { NextRequest } from 'next/server'
import { withAuth } from '@/lib/with-auth'
import { prisma } from '@/lib/prisma'
import { success } from '@/lib/api-response'
import { PermissionError, ValidationError } from '@/lib/errors'
import { parseBody } from '@/lib/validation'
import { recordAuditEvent } from '@/lib/audit'
import { MADRID_HOLIDAYS_2027 } from '@/lib/region'

export const dynamic = 'force-dynamic'

/** Official calendars Coordin holds. Each is a fixed list checked against the published source; nothing is computed. */
const SETS: Record<string, { label: string; country: string; holidays: Array<{ date: string; name: string }> }> = {
  'ES-MD-2027': { label: 'Community of Madrid 2027, with Madrid city’s two local days', country: 'ES', holidays: MADRID_HOLIDAYS_2027 },
}

/**
 * POST /api/public-holidays/load-country — body { set: 'ES-MD-2027' }
 * Adds an official holiday calendar to the firm in one step (all offices). Dates the firm already has are left alone,
 * so it is safe to press twice. Administrators or HR.
 */
export const POST = withAuth(async (request: NextRequest, { profile }) => {
  if (!['ADMIN', 'OWNER', 'HR'].includes(profile.orgPermission)) throw new PermissionError('Only administrators or HR can manage public holidays')
  const body = await parseBody(request)
  const key = typeof body.set === 'string' ? body.set : ''
  const set = SETS[key]
  if (!set) throw new ValidationError('Unknown holiday calendar')

  const dates = set.holidays.map((h) => new Date(`${h.date}T00:00:00.000Z`))
  const existing = await prisma.publicHoliday.findMany({ where: { organisationId: profile.organisationId, officeId: null, date: { in: dates } }, select: { date: true } })
  const have = new Set(existing.map((e) => e.date.toISOString().slice(0, 10)))
  const toAdd = set.holidays.filter((h) => !have.has(h.date))
  if (toAdd.length > 0) {
    await prisma.publicHoliday.createMany({
      data: toAdd.map((h) => ({ organisationId: profile.organisationId, officeId: null, name: h.name, date: new Date(`${h.date}T00:00:00.000Z`), isRecurring: false, country: set.country, type: 'PUBLIC_HOLIDAY' as const })),
    })
    await recordAuditEvent({ organisationId: profile.organisationId, actorId: profile.id, action: 'holiday.calendar_loaded', entityType: 'organisation', entityId: profile.organisationId, metadata: { set: key, added: toAdd.length, skipped: set.holidays.length - toAdd.length } }).catch(() => {})
  }
  return success({ added: toAdd.length, skipped: set.holidays.length - toAdd.length, label: set.label })
})
