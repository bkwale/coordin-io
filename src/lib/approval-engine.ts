import { prisma } from '@/lib/prisma'
import { isSoleOwner, SELF_APPROVED_ACTION } from './sole-owner'
import { createNotification, NOTIFICATION_EVENTS } from '@/lib/notifications'
import { notifyMentions } from '@/lib/mentions'
import { recordAuditEvent, AuditActions } from '@/lib/audit'
import type {
  ApprovalRequestType,
  ApproverType,
  ApprovalStepStatus,
} from '@/generated/prisma/client'

// ── Types ────────────────────────────────────────────────────

export interface ApprovalRouteConditions {
  minAmount?: number
  maxAmount?: number
  department?: string
  leaveType?: string
}

export interface ResolvedApprover {
  profileId: string
  label: string
}

interface SubmitContext {
  organisationId: string
  requestType: ApprovalRequestType
  entityId: string
  submitterId: string
  /** Amount for condition matching (expenses, travel) */
  amount?: number
  /** Department for condition matching */
  department?: string
  /** Leave type for condition matching */
  leaveType?: string
  /** Submitter's managerId for LINE_MANAGER resolution */
  submitterManagerId?: string | null
  /** Project manager ID for PROJECT_MANAGER resolution */
  projectManagerId?: string | null
}

// ── Route Matching ───────────────────────────────────────────

/**
 * Find the best matching approval route for a given request.
 * Priority: highest priority matching route, then default route.
 */
export async function findMatchingRoute(
  organisationId: string,
  requestType: ApprovalRequestType,
  context: { amount?: number; department?: string; leaveType?: string },
) {
  const routes = await prisma.approvalRoute.findMany({
    where: {
      organisationId,
      requestType,
      isActive: true,
    },
    include: {
      steps: { orderBy: { stepOrder: 'asc' } },
    },
    orderBy: { priority: 'desc' },
  })

  if (routes.length === 0) return null

  // Try conditional routes first (highest priority)
  for (const route of routes) {
    if (!route.isDefault && route.conditions) {
      const conds = route.conditions as ApprovalRouteConditions
      if (matchesConditions(conds, context)) {
        return route
      }
    }
  }

  // Fall back to default route
  return routes.find((r: any) => r.isDefault) ?? routes[0]
}

function matchesConditions(
  conditions: ApprovalRouteConditions,
  context: { amount?: number; department?: string; leaveType?: string },
): boolean {
  if (conditions.minAmount != null && (context.amount ?? 0) < conditions.minAmount) {
    return false
  }
  if (conditions.maxAmount != null && (context.amount ?? 0) > conditions.maxAmount) {
    return false
  }
  if (conditions.department && context.department !== conditions.department) {
    return false
  }
  if (conditions.leaveType && context.leaveType !== conditions.leaveType) {
    return false
  }
  return true
}

// ── Approver Resolution ──────────────────────────────────────

/**
 * Resolve who the actual approver should be for a route step.
 */
async function resolveApprover(
  step: { approverType: ApproverType; approverRole: string | null; approverId: string | null },
  context: SubmitContext,
): Promise<string | null> {
  switch (step.approverType) {
    case 'LINE_MANAGER':
      return context.submitterManagerId ?? null

    case 'PROJECT_MANAGER':
      return context.projectManagerId ?? null

    case 'SPECIFIC_PERSON':
      return step.approverId ?? null

    case 'ROLE': {
      if (!step.approverRole) return null
      // Find the first active person with this org role
      const person = await prisma.profile.findFirst({
        where: {
          organisationId: context.organisationId,
          orgPermission: step.approverRole as any,
          status: 'ACTIVE',
        },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      })
      return person?.id ?? null
    }

    default:
      return null
  }
}

/**
 * Nobody approves their own request. When a step would land on the submitter (they are the named approver,
 * the only Finance person, their own manager…), hand it to someone else instead of leaving it stuck:
 * their line manager → the firm's owner → the longest-serving admin. Returns null if there is nobody else;
 * the step then waits for an admin, and submitWithoutApprover() below reports it.
 */
export async function approverOtherThanSubmitter(context: SubmitContext): Promise<string | null> {
  const mgr = context.submitterManagerId
  if (mgr && mgr !== context.submitterId) {
    const m = await prisma.profile.findFirst({ where: { id: mgr, organisationId: context.organisationId, status: 'ACTIVE' }, select: { id: true } })
    if (m) return m.id
  }
  const seniors = await prisma.profile.findMany({
    where: { organisationId: context.organisationId, status: 'ACTIVE', orgPermission: { in: ['OWNER', 'ADMIN'] as any }, id: { not: context.submitterId } },
    select: { id: true, orgPermission: true },
    orderBy: { createdAt: 'asc' },
  })
  return (seniors.find((p: { orgPermission: string }) => p.orgPermission === 'OWNER') ?? seniors[0])?.id ?? null
}

/**
 * Resolve multiple approvers for an AND step.
 * Returns an array of profile IDs.
 */
async function resolveApprovers(
  step: { approverType: ApproverType; approverRole: string | null; approverId: string | null; approverIds?: string[] },
  context: SubmitContext,
): Promise<string[]> {
  // If explicit approverIds are set (SPECIFIC_PERSON with multiple), use those
  if (step.approverIds && step.approverIds.length > 0) {
    return step.approverIds
  }

  // For ROLE type with requireAll, find ALL people with that role
  if (step.approverType === 'ROLE' && step.approverRole) {
    const people = await prisma.profile.findMany({
      where: {
        organisationId: context.organisationId,
        orgPermission: step.approverRole as any,
        status: 'ACTIVE',
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    })
    return people.map((p: { id: string }) => p.id)
  }

  // Fall back to single approver resolution
  const single = await resolveApprover(step, context)
  return single ? [single] : []
}

// ── Create Approval Instance ─────────────────────────────────

/**
 * Create an approval instance for a submitted request.
 * Returns the instance ID, or null if no matching route found.
 */
export async function createApprovalInstance(
  context: SubmitContext,
): Promise<string | null> {
  const route = await findMatchingRoute(context.organisationId, context.requestType, {
    amount: context.amount,
    department: context.department,
    leaveType: context.leaveType,
  })

  if (!route || route.steps.length === 0) return null

  // Create instance + all step instances in a transaction
  const instance = await prisma.$transaction(async (tx: any) => {
    const inst = await tx.approvalInstance.create({
      data: {
        organisationId: context.organisationId,
        routeId: route.id,
        requestType: context.requestType,
        entityId: context.entityId,
        submitterId: context.submitterId,
        currentStepOrder: 1,
        status: 'IN_PROGRESS',
        ccRecipientIds: route.ccRecipientIds ?? [],
      },
    })

    // Create step instances
    let previousApproverId: string | null = null
    for (const step of route.steps) {
      let approverId = await resolveApprover(step, context)
      let rerouted = false
      if (approverId && approverId === context.submitterId) {
        approverId = await approverOtherThanSubmitter(context)
        rerouted = true
      }

      // AND step: resolve multiple approvers (the submitter never counts as one of them)
      const isAndStep = (step as any).requireAll === true
      let stepApproverIds: string[] = []
      if (isAndStep) {
        const all = await resolveApprovers(step as any, context)
        stepApproverIds = all.filter((id) => id !== context.submitterId)
        if (all.length > 0 && stepApproverIds.length === 0) {
          const other = await approverOtherThanSubmitter(context)
          stepApproverIds = other ? [other] : []
          rerouted = true
        }
      }

      // Skip if same as previous and canSkipIfSameAsPrevious is true
      const shouldSkip = step.canSkipIfSameAsPrevious &&
        approverId != null &&
        approverId === previousApproverId

      const escalationDueAt = step.escalationDays
        ? new Date(Date.now() + step.escalationDays * 24 * 60 * 60 * 1000)
        : null

      await tx.approvalStepInstance.create({
        data: {
          instanceId: inst.id,
          stepOrder: step.stepOrder,
          label: rerouted ? `${step.label} (reassigned — the requester can't approve their own request)`.slice(0, 190) : step.label,
          approverId: isAndStep ? null : approverId,
          approverIds: isAndStep ? stepApproverIds : (approverId ? [approverId] : []),
          approvedByIds: [],
          status: shouldSkip ? 'SKIPPED' : 'PENDING',
          escalationDueAt: shouldSkip ? null : (step.stepOrder === 1 ? escalationDueAt : null),
        },
      })

      previousApproverId = approverId
    }

    return inst
  })

  // Notify the first non-skipped step's approver
  const firstStep = await prisma.approvalStepInstance.findFirst({
    where: {
      instanceId: instance.id,
      status: 'PENDING',
    },
    orderBy: { stepOrder: 'asc' },
  })

  if (firstStep?.approverId) {
    await createNotification({
      profileId: firstStep.approverId,
      type: NOTIFICATION_EVENTS.APPROVAL_REQUESTED,
      title: `Approval required: ${context.requestType.toLowerCase().replace('_', ' ')}`,
      body: `A ${context.requestType.toLowerCase().replace('_', ' ')} request needs your approval.`,
      linkUrl: `/approvals`,
    })
  }
  if (firstStep && !firstStep.approverId) {
    const named = (firstStep.approverIds as string[] | null) ?? []
    // AND step: tell every named approver. No approver at all (e.g. no line manager set): tell owners and admins,
    // who can action it from their Approvals page, so the request never sits unseen.
    const recipients = named.length > 0
      ? named
      : (await prisma.profile.findMany({
          where: { organisationId: context.organisationId, status: 'ACTIVE', orgPermission: { in: ['OWNER', 'ADMIN'] as any }, id: { not: context.submitterId } },
          select: { id: true },
        })).map((p: { id: string }) => p.id)
    const kind = context.requestType.toLowerCase().replace('_', ' ')
    for (const id of recipients) {
      await createNotification({
        profileId: id,
        type: NOTIFICATION_EVENTS.APPROVAL_REQUESTED,
        title: `Approval required: ${kind}`,
        body: named.length > 0
          ? `A ${kind} request needs your approval.`
          : `A ${kind} request has no approver (the requester has no line manager set). An owner or admin needs to action it.`,
        linkUrl: `/approvals`,
      }).catch(() => {})
    }
  }

  // Notify CC recipients about new approval request
  const ccIds = (route.ccRecipientIds ?? []) as string[]
  for (const ccId of ccIds) {
    await createNotification({
      profileId: ccId,
      type: NOTIFICATION_EVENTS.APPROVAL_REQUESTED,
      title: `CC: ${context.requestType.toLowerCase().replace('_', ' ')} submitted for approval`,
      body: `You are CC'd on a ${context.requestType.toLowerCase().replace('_', ' ')} request.`,
      linkUrl: `/approvals`,
    }).catch(() => {})
  }

  return instance.id
}

// ── Process Approval Step ────────────────────────────────────

export type ApprovalAction = 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES'

export interface ProcessResult {
  instanceStatus: string
  stepStatus: ApprovalStepStatus
  nextStepOrder: number | null
  isComplete: boolean
}

/**
 * Process an approval action (approve or reject) on the current step.
 * Wrapped in an interactive $transaction to prevent TOCTOU races.
 */
export async function processApprovalStep(
  instanceId: string,
  approverId: string,
  action: ApprovalAction,
  comment?: string,
): Promise<ProcessResult> {
  const result = await prisma.$transaction(async (tx: any) => {
    const instance = await tx.approvalInstance.findUnique({
      where: { id: instanceId },
      include: {
        steps: { orderBy: { stepOrder: 'asc' } },
      },
    })

    if (!instance) {
      throw new Error('Approval instance not found')
    }

    if (instance.status !== 'IN_PROGRESS') {
      throw new Error(`Approval is already ${instance.status}`)
    }

    // Find the current pending step
    const currentStep = instance.steps.find(
      (s: any) => s.status === 'PENDING' && s.stepOrder === instance.currentStepOrder,
    )

    // If current step was skipped, find next pending
    const effectiveStep = currentStep ?? instance.steps.find((s: any) => s.status === 'PENDING')

    if (!effectiveStep) {
      throw new Error('No pending step found')
    }

    // Who is acting: must be in the same firm, and never the person who submitted the request
    const actor = await tx.profile.findUnique({ where: { id: approverId }, select: { orgPermission: true, organisationId: true, managerId: true } })
    if (!actor || (instance.organisationId && actor.organisationId !== instance.organisationId)) {
      throw new Error('Approval instance not found')
    }
    if (instance.submitterId === approverId && action !== 'REQUEST_CHANGES') {
      // The one exception: the owner of a firm with nobody else who could approve (always audited)
      const sole = await isSoleOwner({ id: approverId, organisationId: actor.organisationId, orgPermission: actor.orgPermission, managerId: actor.managerId }, tx as any)
      if (!sole) throw new Error("You can't approve or reject your own request — another approver must do it")
      await tx.auditEvent.create({
        data: { organisationId: actor.organisationId, actorId: approverId, action: SELF_APPROVED_ACTION, entityType: 'approval_instance', entityId: instance.id, metadata: { decision: action, reason: 'Sole owner — no other owner, admin or line manager to approve' } },
      })
    }
    // A step with no named approver can only be actioned by an admin (never by any member)
    const namedIds = (effectiveStep.approverIds as string[] ?? [])
    if (namedIds.length === 0 && !effectiveStep.approverId && !['ADMIN', 'OWNER'].includes(actor.orgPermission)) {
      throw new Error('This step has no approver assigned — an admin must action it')
    }

    // Verify the approver matches (or is admin)
    const stepApproverIds = (effectiveStep.approverIds as string[] ?? [])
    if (stepApproverIds.length > 1) {
      // AND step: check if approver is in the approverIds list
      if (!stepApproverIds.includes(approverId)) {
        const approverProfile = await tx.profile.findUnique({
          where: { id: approverId },
          select: { orgPermission: true },
        })
        if (!approverProfile || !['ADMIN', 'OWNER'].includes(approverProfile.orgPermission)) {
          throw new Error('You are not an assigned approver for this step')
        }
      }
      // Check if already approved
      if ((effectiveStep.approvedByIds as string[] ?? []).includes(approverId)) {
        throw new Error('You have already approved this step')
      }
    } else if (!effectiveStep.approverId && stepApproverIds.length === 1 && stepApproverIds[0] !== approverId) {
      // A one-name approverIds list (approverId left null) — only that person or an admin
      if (!['ADMIN', 'OWNER'].includes(actor.orgPermission)) {
        throw new Error('You are not the assigned approver for this step')
      }
    } else if (effectiveStep.approverId && effectiveStep.approverId !== approverId) {
      const approverProfile = await tx.profile.findUnique({
        where: { id: approverId },
        select: { orgPermission: true },
      })
      if (!approverProfile || !['ADMIN', 'OWNER'].includes(approverProfile.orgPermission)) {
        throw new Error('You are not the assigned approver for this step')
      }
    }

    const now = new Date()

    if (action === 'REQUEST_CHANGES') {
      // Mark step as changes requested — instance stays IN_PROGRESS so
      // the submitter can resubmit and the same step re-evaluates.
      await tx.approvalStepInstance.update({
        where: { id: effectiveStep.id },
        data: { status: 'CHANGES_REQUESTED', comment, actionedAt: now },
      })

      return {
        instanceStatus: 'IN_PROGRESS' as const,
        stepStatus: 'CHANGES_REQUESTED' as ApprovalStepStatus,
        nextStepOrder: effectiveStep.stepOrder, // stays on same step
        isComplete: false,
        _submitterId: instance.submitterId,
        _requestType: instance.requestType,
        _nextApproverId: null as string | null,
      }
    }

    if (action === 'REJECT') {
      await tx.approvalStepInstance.update({
        where: { id: effectiveStep.id },
        data: { status: 'REJECTED', comment, actionedAt: now },
      })
      await tx.approvalInstance.update({
        where: { id: instanceId },
        data: { status: 'REJECTED', completedAt: now },
      })

      return {
        instanceStatus: 'REJECTED' as const,
        stepStatus: 'REJECTED' as ApprovalStepStatus,
        nextStepOrder: null,
        isComplete: true,
        _submitterId: instance.submitterId,
        _requestType: instance.requestType,
        _nextApproverId: null as string | null,
      }
    }

    // AND step: check if all approvers have approved
    const isAndStep = (effectiveStep.approverIds as string[] ?? []).length > 1
    if (action === 'APPROVE' && isAndStep) {
      const currentApproved = [...(effectiveStep.approvedByIds as string[] ?? []), approverId]
      const allApproverIds = effectiveStep.approverIds as string[]
      const allApproved = allApproverIds.every((id: string) => currentApproved.includes(id))

      if (!allApproved) {
        // Not everyone has approved yet — record this approval and stay on step
        await tx.approvalStepInstance.update({
          where: { id: effectiveStep.id },
          data: {
            approvedByIds: currentApproved,
            comment: comment ? `${effectiveStep.comment ? effectiveStep.comment + '\n' : ''}${approverId}: ${comment}` : effectiveStep.comment,
          },
        })

        return {
          instanceStatus: 'IN_PROGRESS' as const,
          stepStatus: 'PENDING' as ApprovalStepStatus,
          nextStepOrder: effectiveStep.stepOrder, // stays on same step
          isComplete: false,
          _submitterId: instance.submitterId,
          _requestType: instance.requestType,
          _nextApproverId: null as string | null,
        }
      }
      // All approved — fall through to normal advance logic below
    }

    // APPROVE — advance to next step or complete
    const nextPendingStep = instance.steps.find(
      (s: any) => s.stepOrder > effectiveStep.stepOrder && s.status === 'PENDING',
    )

    if (nextPendingStep) {
      await tx.approvalStepInstance.update({
        where: { id: effectiveStep.id },
        data: { status: 'APPROVED', comment, actionedAt: now },
      })
      await tx.approvalInstance.update({
        where: { id: instanceId },
        data: { currentStepOrder: nextPendingStep.stepOrder },
      })

      return {
        instanceStatus: 'IN_PROGRESS' as const,
        stepStatus: 'APPROVED' as ApprovalStepStatus,
        nextStepOrder: nextPendingStep.stepOrder,
        isComplete: false,
        _submitterId: instance.submitterId,
        _requestType: instance.requestType,
        _nextApproverId: nextPendingStep.approverId,
      }
    }

    // No more steps — approval complete
    await tx.approvalStepInstance.update({
      where: { id: effectiveStep.id },
      data: { status: 'APPROVED', comment, actionedAt: now },
    })
    await tx.approvalInstance.update({
      where: { id: instanceId },
      data: { status: 'APPROVED', completedAt: now },
    })

    return {
      instanceStatus: 'APPROVED' as const,
      stepStatus: 'APPROVED' as ApprovalStepStatus,
      nextStepOrder: null,
      isComplete: true,
      _submitterId: instance.submitterId,
      _requestType: instance.requestType,
      _nextApproverId: null as string | null,
    }
  })

  // Notifications outside the transaction (non-critical)
  if (result._nextApproverId) {
    await createNotification({
      profileId: result._nextApproverId,
      type: NOTIFICATION_EVENTS.APPROVAL_REQUESTED,
      title: `Approval required (step ${result.nextStepOrder})`,
      body: `A ${result._requestType.toLowerCase().replace('_', ' ')} request needs your approval.`,
      linkUrl: `/approvals`,
    }).catch(() => {})
  }

  if (result.stepStatus === 'CHANGES_REQUESTED') {
    await createNotification({
      profileId: result._submitterId,
      type: NOTIFICATION_EVENTS.APPROVAL_REQUESTED,
      title: `Changes requested`,
      body: `Your ${result._requestType.toLowerCase().replace('_', ' ')} request needs changes before it can be approved.`,
      linkUrl: `/approvals`,
    }).catch(() => {})
  }

  if (result.isComplete && result.instanceStatus === 'APPROVED') {
    await createNotification({
      profileId: result._submitterId,
      type: NOTIFICATION_EVENTS.APPROVAL_COMPLETED,
      title: `Request approved`,
      body: `Your ${result._requestType.toLowerCase().replace('_', ' ')} request has been fully approved.`,
      linkUrl: `/approvals`,
    }).catch(() => {})
  }

  // Notify CC recipients on completion/rejection
  if (result.isComplete) {
    const inst = await prisma.approvalInstance.findUnique({
      where: { id: instanceId },
      select: { ccRecipientIds: true },
    })
    const ccIds = (inst?.ccRecipientIds ?? []) as string[]
    for (const ccId of ccIds) {
      await createNotification({
        profileId: ccId,
        type: NOTIFICATION_EVENTS.APPROVAL_COMPLETED,
        title: `CC: ${result._requestType.toLowerCase().replace('_', ' ')} ${result.instanceStatus.toLowerCase()}`,
        body: `A ${result._requestType.toLowerCase().replace('_', ' ')} request you were CC'd on has been ${result.instanceStatus.toLowerCase()}.`,
        linkUrl: `/approvals`,
      }).catch(() => {})
    }
  }

  // Notify @mentioned users in the comment
  if (comment) {
    const approverProfile = await prisma.profile.findUnique({
      where: { id: approverId },
      select: { fullName: true, organisationId: true },
    })
    if (approverProfile) {
      await notifyMentions(comment, {
        organisationId: approverProfile.organisationId,
        mentionedById: approverId,
        mentionedByName: approverProfile.fullName,
        entityType: result._requestType.toLowerCase().replace('_', ' '),
        entityId: instanceId,
        linkUrl: '/approvals',
      }).catch(() => {})
    }
  }

  return {
    instanceStatus: result.instanceStatus,
    stepStatus: result.stepStatus,
    nextStepOrder: result.nextStepOrder,
    isComplete: result.isComplete,
  }
}

// ── Force Approve (Admin) ────────────────────────────────────

/**
 * Admin force-approve: skip all remaining steps and approve the instance.
 */
export async function forceApprove(
  instanceId: string,
  adminId: string,
  comment?: string,
): Promise<void> {
  const instance = await prisma.approvalInstance.findUnique({
    where: { id: instanceId },
    include: { steps: true },
  })

  if (!instance || instance.status !== 'IN_PROGRESS') {
    throw new Error('Cannot force-approve: instance not found or not in progress')
  }

  // Verify org isolation: admin must belong to the same org
  const admin = await prisma.profile.findUnique({
    where: { id: adminId },
    select: { organisationId: true },
  })
  if (!admin || admin.organisationId !== instance.organisationId) {
    throw new Error('Cannot force-approve: admin not in same organisation')
  }

  const now = new Date()

  await prisma.$transaction([
    // Mark all pending steps as skipped
    prisma.approvalStepInstance.updateMany({
      where: {
        instanceId,
        status: 'PENDING',
      },
      data: {
        status: 'SKIPPED',
        comment: `Force-approved by admin: ${comment ?? ''}`.trim(),
        actionedAt: now,
      },
    }),
    // Complete the instance
    prisma.approvalInstance.update({
      where: { id: instanceId },
      data: {
        status: 'APPROVED',
        completedAt: now,
      },
    }),
  ])

  // Notify submitter
  await createNotification({
    profileId: instance.submitterId,
    type: NOTIFICATION_EVENTS.APPROVAL_COMPLETED,
    title: `Request approved (admin override)`,
    body: `Your ${instance.requestType.toLowerCase().replace('_', ' ')} request has been approved by an administrator.`,
    linkUrl: `/approvals`,
  })

  await recordAuditEvent({
    organisationId: instance.organisationId,
    actorId: adminId,
    action: AuditActions.APPROVAL_FORCE_APPROVED,
    entityType: 'ApprovalInstance',
    entityId: instanceId,
    metadata: { comment, requestType: instance.requestType, entityId: instance.entityId },
  })
}

// ── Cancel Approval ──────────────────────────────────────────

/**
 * Cancel an in-progress approval instance (e.g. when request is withdrawn).
 */
export async function cancelApproval(instanceId: string): Promise<void> {
  await prisma.$transaction([
    prisma.approvalStepInstance.updateMany({
      where: { instanceId, status: 'PENDING' },
      data: { status: 'SKIPPED', actionedAt: new Date() },
    }),
    prisma.approvalInstance.update({
      where: { id: instanceId },
      data: { status: 'CANCELLED', completedAt: new Date() },
    }),
  ])
}

// ── Query Helpers ────────────────────────────────────────────

/**
 * Get pending approvals for a specific approver.
 */
export async function getPendingApprovalsForUser(
  approverId: string,
  organisationId: string,
  orgPermission?: string,
) {
  const isAdmin = orgPermission === 'ADMIN' || orgPermission === 'OWNER'
  const steps = await prisma.approvalStepInstance.findMany({
    where: {
      status: 'PENDING',
      instance: {
        organisationId,
        status: 'IN_PROGRESS',
      },
      OR: [
        { approverId },
        // AND steps keep their approvers in approverIds, with approverId left empty
        { approverIds: { has: approverId } },
        // Nobody could be resolved (e.g. the requester has no line manager): owners and admins pick it up
        ...(isAdmin ? [{ approverId: null, approverIds: { isEmpty: true } }] : []),
      ],
    },
    include: {
      instance: {
        select: {
          id: true,
          requestType: true,
          entityId: true,
          submitterId: true,
          currentStepOrder: true,
          createdAt: true,
          submitter: {
            select: { id: true, fullName: true, email: true },
          },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  })
  // Only the step that is actually waiting: the lowest pending step of each request. An AND step the user
  // has already approved, and their own requests, are left out.
  const instanceIds = [...new Set(steps.map((s: any) => s.instanceId))]
  const firstPending = instanceIds.length
    ? await prisma.approvalStepInstance.groupBy({ by: ['instanceId'], where: { instanceId: { in: instanceIds }, status: 'PENDING' }, _min: { stepOrder: true } })
    : []
  const current = new Map(firstPending.map((g: any) => [g.instanceId, g._min.stepOrder]))
  return steps.filter((s: any) =>
    current.get(s.instanceId) === s.stepOrder &&
    !((s.approvedByIds as string[] | null) ?? []).includes(approverId) &&
    !(s.approverId == null && s.instance.submitterId === approverId),
  )
}

/**
 * Get the approval instance for a specific entity.
 */
export async function getApprovalForEntity(
  entityId: string,
  requestType: ApprovalRequestType,
  organisationId?: string,
) {
  return prisma.approvalInstance.findFirst({
    where: { entityId, requestType, ...(organisationId ? { organisationId } : {}) },
    include: {
      steps: {
        orderBy: { stepOrder: 'asc' },
        include: {
          approver: { select: { id: true, fullName: true } },
        },
      },
      route: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  })
}

// ── Seed Default Routes ──────────────────────────────────────

/**
 * Create default approval routes for a new organisation.
 */
export async function seedDefaultApprovalRoutes(organisationId: string): Promise<void> {
  const defaults: Array<{
    requestType: ApprovalRequestType
    name: string
    isDefault: boolean
    priority: number
    conditions: ApprovalRouteConditions | null
    steps: Array<{
      stepOrder: number
      label: string
      approverType: ApproverType
      approverRole?: string
      canSkipIfSameAsPrevious?: boolean
      escalationDays?: number
    }>
  }> = [
    {
      requestType: 'LEAVE',
      name: 'Standard Leave',
      isDefault: true,
      priority: 0,
      conditions: null,
      steps: [
        { stepOrder: 1, label: 'Line Manager Review', approverType: 'LINE_MANAGER', escalationDays: 3 },
        { stepOrder: 2, label: 'HR Review', approverType: 'ROLE', approverRole: 'HR', escalationDays: 5 },
      ],
    },
    {
      requestType: 'EXPENSE',
      name: 'Standard Expense',
      isDefault: true,
      priority: 0,
      conditions: null,
      steps: [
        { stepOrder: 1, label: 'Line Manager Approval', approverType: 'LINE_MANAGER', escalationDays: 3 },
        { stepOrder: 2, label: 'Finance Review', approverType: 'ROLE', approverRole: 'FINANCE', escalationDays: 5 },
      ],
    },
    {
      requestType: 'EXPENSE',
      name: 'Large Expense (>5000)',
      isDefault: false,
      priority: 10,
      conditions: { minAmount: 5000 },
      steps: [
        { stepOrder: 1, label: 'Line Manager Approval', approverType: 'LINE_MANAGER', escalationDays: 2 },
        { stepOrder: 2, label: 'Commercial Manager Approval', approverType: 'ROLE', approverRole: 'COMMERCIAL', canSkipIfSameAsPrevious: true, escalationDays: 3 },
        { stepOrder: 3, label: 'Finance Review', approverType: 'ROLE', approverRole: 'FINANCE', escalationDays: 5 },
      ],
    },
    {
      requestType: 'TRAVEL',
      name: 'Travel Approval',
      isDefault: true,
      priority: 0,
      conditions: null,
      steps: [
        { stepOrder: 1, label: 'Line Manager / Design Lead', approverType: 'LINE_MANAGER', escalationDays: 2 },
        { stepOrder: 2, label: 'Finance Review', approverType: 'ROLE', approverRole: 'FINANCE', escalationDays: 3 },
      ],
    },
    {
      requestType: 'SERVICE_REQUEST',
      name: 'Standard Service Request',
      isDefault: true,
      priority: 0,
      conditions: null,
      steps: [
        { stepOrder: 1, label: 'Line Manager Approval', approverType: 'LINE_MANAGER', escalationDays: 3 },
      ],
    },
    {
      requestType: 'INBOUND_INVOICE',
      name: 'Standard Invoice Approval',
      isDefault: true,
      priority: 0,
      conditions: null,
      steps: [
        { stepOrder: 1, label: 'Project Manager Review', approverType: 'LINE_MANAGER', escalationDays: 3 },
        { stepOrder: 2, label: 'Finance Approval', approverType: 'ROLE', approverRole: 'FINANCE', escalationDays: 5 },
      ],
    },
    {
      requestType: 'INBOUND_INVOICE',
      name: 'Large Invoice (>10000)',
      isDefault: false,
      priority: 10,
      conditions: { minAmount: 10000 },
      steps: [
        { stepOrder: 1, label: 'Project Manager Review', approverType: 'LINE_MANAGER', escalationDays: 2 },
        { stepOrder: 2, label: 'Commercial Manager Approval', approverType: 'ROLE', approverRole: 'COMMERCIAL', canSkipIfSameAsPrevious: true, escalationDays: 3 },
        { stepOrder: 3, label: 'Finance Approval', approverType: 'ROLE', approverRole: 'FINANCE', escalationDays: 5 },
      ],
    },
  ]

  for (const route of defaults) {
    const created = await prisma.approvalRoute.create({
      data: {
        organisationId,
        requestType: route.requestType,
        name: route.name,
        isDefault: route.isDefault,
        priority: route.priority,
        conditions: route.conditions ? (route.conditions as any) : undefined,
      },
    })

    for (const step of route.steps) {
      await prisma.approvalRouteStep.create({
        data: {
          routeId: created.id,
          stepOrder: step.stepOrder,
          label: step.label,
          approverType: step.approverType,
          approverRole: step.approverRole ?? null,
          canSkipIfSameAsPrevious: step.canSkipIfSameAsPrevious ?? false,
          escalationDays: step.escalationDays ?? null,
        },
      })
    }
  }
}
