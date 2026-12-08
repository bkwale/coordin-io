import { NextRequest } from 'next/server'
import { success } from '@/lib/api-response'
import { withAuth } from '@/lib/with-auth'
import { modulesPrisma } from '@/lib/prisma-modules'
import { recordAuditEvent } from '@/lib/audit'
import { requireString, requireNumber, requireDate, parseBody } from '@/lib/validation'
import { ValidationError, PermissionError } from '@/lib/errors'
import { hasStaffingDashboardAccess } from '@/lib/staffing-utils'
import { createNotification, NOTIFICATION_EVENTS } from '@/lib/notifications'
import type { OrgPermission } from '@/generated/prisma/client'

/**
 * GET /api/staffing/allocations — Resource allocations.
 *
 * Permission: MANAGER+ only (staffing:view_project_allocations).
 * MEMBERs cannot see resource allocation data.
 *
 * Query params:
 * - weekStarting: ISO date string (required for weekly view)
 * - profileId: filter by person
 * - projectId: filter by project
 * - weeks: number of weeks to return (default 4)
 */
export const GET = withAuth(async (request: NextRequest, { profile }) => {
  // Permission guard: MANAGER+ required
  if (!hasStaffingDashboardAccess(profile.orgPermission as OrgPermission)) {
    throw new PermissionError('Only managers and above can view resource allocations')
  }

  const url = new URL(request.url)
  const weekParam = url.searchParams.get('weekStarting')
  const profileIdFilter = url.searchParams.get('profileId')
  const projectIdFilter = url.searchParams.get('projectId')
  const weeksCount = parseInt(url.searchParams.get('weeks') ?? '4', 10)

  // Default to current week's Monday — always normalise to UTC midnight
  const now = new Date()
  let weekStart: Date
  if (weekParam) {
    // Accept date-only "2026-10-26" or full ISO — always normalise to UTC midnight
    const dateOnly = weekParam.split('T')[0]
    weekStart = new Date(dateOnly + 'T00:00:00.000Z')
  } else {
    weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    const day = weekStart.getUTCDay()
    weekStart.setUTCDate(weekStart.getUTCDate() - day + (day === 0 ? -6 : 1)) // Monday
  }

  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekStart.getDate() + weeksCount * 7)

  const where: Record<string, unknown> = {
    weekStarting: { gte: weekStart, lt: weekEnd },
    profile: { organisationId: profile.organisationId },
  }
  if (profileIdFilter) where.profileId = profileIdFilter
  if (projectIdFilter) where.projectId = projectIdFilter

  const allocations = await modulesPrisma.resourceAllocation.findMany({
    where,
    include: {
      profile: { select: { id: true, fullName: true, jobTitle: true } },
      project: { select: { id: true, name: true, code: true, status: true } },
    },
    orderBy: [{ weekStarting: 'asc' }, { profileId: 'asc' }],
  })

  // Also fetch approved leave for the same period to show on the grid
  let approvedLeave: unknown[] = []
  try {
    approvedLeave = await modulesPrisma.leaveRequest.findMany({
      where: {
        profile: { organisationId: profile.organisationId },
        // Any approval stage counts as away for planning
        status: { in: ['APPROVED', 'HR_APPROVED', 'LINE_MANAGER_APPROVED'] },
        startDate: { lte: weekEnd },
        endDate: { gte: weekStart },
        ...(profileIdFilter ? { profileId: profileIdFilter } : {}),
      },
      select: {
        id: true,
        profileId: true,
        leaveType: true,
        startDate: true,
        endDate: true,
        days: true,
        profile: { select: { fullName: true } },
      },
    })
  } catch {
    // Leave tables may not exist
  }

  // Fetch all active employees for the grid
  const activeEmployees = await modulesPrisma.profile.findMany({
    where: {
      organisationId: profile.organisationId,
      status: { in: ['ACTIVE', 'ONBOARDING'] },
      ...(profileIdFilter ? { id: profileIdFilter } : {}),
    },
    select: {
      id: true,
      fullName: true,
      jobTitle: true,
      office: { select: { name: true } },
    },
    orderBy: { fullName: 'asc' },
  })

  // Aggregate actual timesheet hours for the same period
  let timesheetActuals: Record<string, number> = {}
  try {
    const timesheetEntries = await modulesPrisma.timesheetEntry.findMany({
      where: {
        week: {
          weekStarting: { gte: weekStart, lt: weekEnd },
          organisationId: profile.organisationId,
          ...(profileIdFilter ? { profileId: profileIdFilter } : {}),
        },
        ...(projectIdFilter ? { projectId: projectIdFilter } : {}),
      },
      select: {
        hours: true,
        projectId: true,
        week: { select: { profileId: true, weekStarting: true } },
      },
    })

    for (const entry of timesheetEntries) {
      const weekKey = entry.week.weekStarting.toISOString().split('T')[0]
      // Keyed by profileId::weekStart for the grid (total across all projects)
      const key = `${entry.week.profileId}::${weekKey}`
      timesheetActuals[key] = (timesheetActuals[key] || 0) + entry.hours
    }
  } catch {
    // Timesheet tables may not exist yet
  }

  // Active projects for the project dropdown
  const activeProjects = await modulesPrisma.project.findMany({
    where: {
      organisationId: profile.organisationId,
      status: 'ACTIVE',
    },
    select: {
      id: true,
      name: true,
      code: true,
    },
    orderBy: { name: 'asc' },
  })

  return success({
    allocations,
    approvedLeave,
    employees: activeEmployees,
    projects: activeProjects,
    weekStarting: weekStart.toISOString().split('T')[0] + 'T00:00:00.000Z',
    weeksCount,
    timesheetActuals,
  })
})

/**
 * POST /api/staffing/allocations — Create or update a resource allocation.
 */
export const POST = withAuth(async (request: NextRequest, { profile }) => {
  // MANAGER+ can manage allocations (staffing:assign_staff_project)
  if (!hasStaffingDashboardAccess(profile.orgPermission as OrgPermission)) {
    throw new PermissionError('Only managers and above can manage resource allocations')
  }

  const body = await parseBody(request)

  const targetProfileId = requireString(body.profileId, 'profileId')
  const projectId = requireString(body.projectId, 'projectId')

  const weekStarting = requireDate(body.weekStarting, 'weekStarting')
  weekStarting.setHours(0, 0, 0, 0)

  const hoursAllocated = requireNumber(body.hoursAllocated, 'hoursAllocated', { min: 0, max: 168 })

  // Verify the target profile is in the same org
  const targetProfile = await modulesPrisma.profile.findUnique({
    where: { id: targetProfileId },
    select: { organisationId: true },
  })
  if (!targetProfile || targetProfile.organisationId !== profile.organisationId) {
    throw new ValidationError('Employee not found in your organisation')
  }

  // Verify project is in the same org
  const project = await modulesPrisma.project.findUnique({
    where: { id: projectId },
    select: { organisationId: true },
  })
  if (!project || project.organisationId !== profile.organisationId) {
    throw new ValidationError('Project not found in your organisation')
  }

  // Upsert the allocation
  const allocation = await modulesPrisma.resourceAllocation.upsert({
    where: {
      profileId_projectId_weekStarting: {
        profileId: targetProfileId,
        projectId,
        weekStarting,
      },
    },
    create: {
      profileId: targetProfileId,
      projectId,
      weekStarting,
      hoursAllocated,
      role: body.role ?? null,
      stage: body.stage ?? null,
      isBillable: body.isBillable !== false,
      notes: body.notes ?? null,
    },
    update: {
      hoursAllocated,
      role: body.role ?? undefined,
      stage: body.stage ?? undefined,
      isBillable: body.isBillable !== undefined ? body.isBillable : undefined,
      notes: body.notes !== undefined ? body.notes : undefined,
    },
    include: {
      profile: { select: { id: true, fullName: true } },
      project: { select: { id: true, name: true, code: true } },
    },
  })

  await recordAuditEvent({
    organisationId: profile.organisationId,
    actorId: profile.id,
    action: 'staffing.allocation_updated',
    entityType: 'resource_allocation',
    entityId: allocation.id,
    metadata: { targetProfileId, projectId, weekStarting: weekStarting.toISOString(), hoursAllocated },
  })

  // Notify the allocated person
  if (targetProfileId !== profile.id) {
    await createNotification({
      profileId: targetProfileId,
      type: NOTIFICATION_EVENTS.PROJECT_MEMBER_ADDED,
      title: `You were allocated ${hoursAllocated}h to ${allocation.project.name}`,
      linkUrl: `/projects/${projectId}`,
    }).catch(() => {})
  }

  return success({ allocation })
}, { requiredPermission: 'ADMIN' })
