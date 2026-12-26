import { randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { ApprovalGateway } from '@ai-employee/approvals';
import { ModelGateway } from '@ai-employee/runtime';
import { buildEmployeeExecutionContext } from './employeeContextBuilder.js';
import { deliverTaskResult, DeliveryChannel } from './taskDeliveryService.js';
import { checkEmergencyBlock, getSecurityControlServices } from '../routes/securityControlRoutes.js';

export type RoutineCadence = 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY';

export interface ScheduledRoutineRecord {
  id: string;
  tenantId: string;
  title: string;
  roleKey: string;
  displayName: string;
  department: string;
  instruction: string;
  cadence: RoutineCadence;
  hourUtc: number;
  minuteUtc: number;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  outputFormat: 'PDF' | 'DOCX' | 'XLSX' | 'TXT';
  deliveryChannel?: 'IN_APP' | 'EMAIL' | 'WHATSAPP';
  deliveryRecipient?: string | null;
  active: boolean;
  nextRunAt: string;
  lastRunAt?: string | null;
  lastTaskId?: string | null;
  lastStatus?: string | null;
  runCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineRunRecord {
  id: string;
  routineId: string;
  tenantId: string;
  roleKey: string;
  title: string;
  triggerType: 'MANUAL' | 'SCHEDULED';
  status: 'COMPLETED' | 'PENDING_HUMAN_APPROVAL' | 'FAILED';
  taskId?: string | null;
  approvalId?: string | null;
  provider?: string | null;
  error?: string | null;
  executedBy: string;
  executedAt: string;
}

export function computeNextRunAt(
  spec: {
    cadence: RoutineCadence;
    hourUtc: number;
    minuteUtc: number;
    dayOfWeek?: number | null;
    dayOfMonth?: number | null;
  },
  fromDate = new Date()
): string {
  const hour = Math.max(0, Math.min(23, Math.floor(Number(spec.hourUtc) || 0)));
  const minute = Math.max(0, Math.min(59, Math.floor(Number(spec.minuteUtc) || 0)));
  const base = new Date(fromDate.getTime());

  if (spec.cadence === 'DAILY') {
    const candidate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hour, minute, 0, 0));
    if (candidate.getTime() <= base.getTime()) {
      candidate.setUTCDate(candidate.getUTCDate() + 1);
    }
    return candidate.toISOString();
  }

  if (spec.cadence === 'WEEKDAYS') {
    const candidate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hour, minute, 0, 0));
    if (candidate.getTime() <= base.getTime()) {
      candidate.setUTCDate(candidate.getUTCDate() + 1);
    }
    while (candidate.getUTCDay() === 0 || candidate.getUTCDay() === 6) {
      candidate.setUTCDate(candidate.getUTCDate() + 1);
    }
    return candidate.toISOString();
  }

  if (spec.cadence === 'WEEKLY') {
    const targetDay = typeof spec.dayOfWeek === 'number' && spec.dayOfWeek >= 0 && spec.dayOfWeek <= 6
      ? Math.floor(spec.dayOfWeek)
      : 1;
    const candidate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hour, minute, 0, 0));
    let diff = (targetDay - candidate.getUTCDay() + 7) % 7;
    if (diff === 0 && candidate.getTime() <= base.getTime()) diff = 7;
    candidate.setUTCDate(candidate.getUTCDate() + diff);
    return candidate.toISOString();
  }

  // MONTHLY
  const targetDate = typeof spec.dayOfMonth === 'number' && spec.dayOfMonth >= 1 && spec.dayOfMonth <= 28
    ? Math.floor(spec.dayOfMonth)
    : 1;
  const candidate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), targetDate, hour, minute, 0, 0));
  if (candidate.getTime() <= base.getTime()) {
    candidate.setUTCMonth(candidate.getUTCMonth() + 1);
  }
  return candidate.toISOString();
}

export async function executeScheduledRoutine(
  routineId: string,
  tenantId: string,
  actor: string,
  triggerType: 'MANUAL' | 'SCHEDULED'
): Promise<RoutineRunRecord> {
  const db = DatabaseDriver.getInstance();
  const stored = await db.findById('scheduled_routines', routineId);
  if (!stored) {
    throw new Error(`Rotina '${routineId}' não encontrada.`);
  }

  const routine = stored.data as ScheduledRoutineRecord;
  if (tenantId && routine.tenantId && routine.tenantId !== tenantId) {
    throw new Error('CROSS_TENANT_ACCESS_FORBIDDEN');
  }

  const effectiveTenant = routine.tenantId || tenantId;
  const registry = RolePackRegistry.getInstance();
  const role = registry.get(routine.roleKey);
  const executedAt = new Date().toISOString();
  const runId = `rrun_${Date.now()}_${randomUUID().slice(0, 6)}`;

  if (!role) {
    const failedRun: RoutineRunRecord = {
      id: runId,
      routineId: routine.id,
      tenantId: effectiveTenant,
      roleKey: routine.roleKey,
      title: routine.title,
      triggerType,
      status: 'FAILED',
      error: `RolePack '${routine.roleKey}' não encontrado.`,
      executedBy: actor,
      executedAt
    };
    await db.insert('routine_runs', runId, failedRun);
    await db.update('scheduled_routines', routine.id, {
      lastRunAt: executedAt,
      lastStatus: 'FAILED',
      nextRunAt: computeNextRunAt(routine, new Date()),
      updatedAt: executedAt
    });
    return failedRun;
  }

  try {
    const taskId = `rt_task_${Date.now()}_${randomUUID().slice(0, 6)}`;

    // AE-01.1 Emergency suspension check for scheduled routines
    const emerg = await checkEmergencyBlock({
      tenantId: effectiveTenant,
      roleKey: role.role_key,
      department: role.department,
      operationType: 'scheduled_routine',
      automationId: routine.id
    });
    if (emerg.blocked) {
      const blockedRun: RoutineRunRecord = {
        id: runId,
        routineId: routine.id,
        tenantId: effectiveTenant,
        roleKey: role.role_key,
        title: routine.title,
        triggerType,
        status: 'FAILED',
        error: `SUSPENDED (${emerg.scope}): ${emerg.reason || 'Rotina suspensa por emergência.'}`,
        executedBy: actor,
        executedAt
      };
      await db.insert('routine_runs', runId, blockedRun);
      await db.update('scheduled_routines', routine.id, {
        lastRunAt: executedAt,
        lastStatus: 'SUSPENDED',
        nextRunAt: computeNextRunAt(routine, new Date()),
        updatedAt: executedAt
      });
      return blockedRun;
    }

    // Enforce HITL approval gate for AP.HUMAN_REQUIRED roles
    if (role.approval_policy === 'AP.HUMAN_REQUIRED') {
      let approvalId = `appr_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const pgSvc = getSecurityControlServices();
      if (pgSvc.available && pgSvc.approvals) {
        const created = await pgSvc.approvals.createRequest({
          tenantId: effectiveTenant,
          taskId,
          employeeId: String(role.id),
          roleKey: role.role_key,
          department: role.department,
          requestedBy: actor,
          operationType: 'scheduled_routine',
          toolKey: role.tools.required[0] || 'T.RUNTIME.LLM',
          requestedAction: `[Rotina] ${routine.title}`,
          payload: { instruction: routine.instruction, routineId: routine.id },
          riskLevel: role.risk.level,
          autonomyLevel: role.autonomy.default,
          policyKey: role.approval_policy,
          reason: `Política ${role.approval_policy} exige revisão humana`
        });
        approvalId = created.record.id;
      } else {
        await db.insert('approvals', approvalId, {
          id: approvalId,
          tenantId: effectiveTenant,
          organizationId: effectiveTenant,
          taskId,
          roleKey: role.role_key,
          riskLevel: role.risk.level,
          approvalPolicy: role.approval_policy,
          title: `[Rotina] ${routine.title}`,
          instruction: routine.instruction,
          requestedBy: actor,
          status: 'PENDING',
          sourceRoutineId: routine.id,
          createdAt: executedAt
        });
        if (process.env.NODE_ENV !== 'production') {
          ApprovalGateway.createPendingApproval(
            {
              intentId: `intent_${taskId}`,
              organizationId: effectiveTenant,
              employeeId: String(role.id),
              taskId,
              roleKey: role.role_key,
              toolKey: role.tools.required[0] || 'T.RUNTIME.LLM',
              operation: 'scheduled_routine',
              arguments: { instruction: routine.instruction, routineId: routine.id },
              reason: `[Rotina Agendada] ${routine.title}: execução de cargo ${role.risk.level} requer aprovação humana`,
              confidence: 1,
              idempotencyKey: `idemp_${taskId}`,
              requestedAt: executedAt
            },
            role.risk.level,
            `[Rotina] ${routine.title}`,
            `Política ${role.approval_policy} exige revisão humana`
          );
        }
      }

      const pendingRun: RoutineRunRecord = {
        id: runId,
        routineId: routine.id,
        tenantId: effectiveTenant,
        roleKey: role.role_key,
        title: routine.title,
        triggerType,
        status: 'PENDING_HUMAN_APPROVAL',
        taskId,
        approvalId,
        executedBy: actor,
        executedAt
      };
      await db.insert('routine_runs', runId, pendingRun);
      await db.update('scheduled_routines', routine.id, {
        lastRunAt: executedAt,
        lastTaskId: taskId,
        lastStatus: 'PENDING_HUMAN_APPROVAL',
        runCount: Number(routine.runCount || 0) + 1,
        nextRunAt: computeNextRunAt(routine, new Date()),
        updatedAt: executedAt
      });
      return pendingRun;
    }

    // Direct execution for AP.NONE roles
    const execCtx = await buildEmployeeExecutionContext(role, effectiveTenant, routine.instruction, {
      excludeTaskId: taskId
    });
    const effectiveDisplayName = execCtx.customName
      ? `${execCtx.customName} (${role.display_name})`
      : role.display_name;

    const llmResponse = await ModelGateway.getInstance().generate({
      taskId,
      roleKey: role.role_key,
      employeeName: effectiveDisplayName,
      systemPrompt: execCtx.systemPrompt,
      userInstruction: routine.instruction
    });

    const taskRecord = {
      id: taskId,
      tenantId: effectiveTenant,
      roleKey: role.role_key,
      displayName: role.display_name,
      customName: execCtx.customName,
      department: role.department,
      title: `[Rotina] ${routine.title}`,
      instruction: routine.instruction,
      output: llmResponse.output,
      status: 'COMPLETED',
      preferredOutputFormat: routine.outputFormat || 'PDF',
      provider: llmResponse.provider,
      model: llmResponse.modelUsed,
      totalTokens: llmResponse.tokensUsed?.totalTokens ?? 0,
      estimatedCostUsd: llmResponse.costs?.usdCost ?? 0,
      latencyMs: llmResponse.latencyMs ?? 0,
      sourceRoutineId: routine.id,
      contextMetadata: {
        executionMode: llmResponse.isFallback ? 'DETERMINISTIC_FALLBACK' : 'LIVE_LLM_ROUTINE',
        knowledgeSourcesUsed: execCtx.knowledgeSourcesUsed.map(k => k.title),
        sopTitle: execCtx.sopTitle
      },
      createdAt: executedAt,
      completedAt: new Date().toISOString(),
      executedBy: actor
    };
    await db.insert('tasks', taskId, taskRecord);

    await db.insert('chat_messages', `msg_out_${taskId}`, {
      id: `msg_out_${taskId}`,
      tenantId: effectiveTenant,
      roleKey: role.role_key,
      sender: 'ai',
      author: execCtx.customName || role.display_name,
      text: llmResponse.output,
      taskId,
      provider: llmResponse.provider,
      createdAt: taskRecord.completedAt
    });

    if (
      routine.deliveryChannel &&
      routine.deliveryChannel !== 'IN_APP' &&
      routine.deliveryRecipient &&
      routine.deliveryRecipient.trim()
    ) {
      const channels: DeliveryChannel[] = ['IN_APP', routine.deliveryChannel];
      await deliverTaskResult(
        taskRecord,
        {
          channels,
          ...(routine.deliveryChannel === 'EMAIL' ? { email: routine.deliveryRecipient.trim() } : {}),
          ...(routine.deliveryChannel === 'WHATSAPP' ? { whatsapp: routine.deliveryRecipient.trim() } : {}),
          subject: `[Rotina Automática] ${routine.title}`,
          attachFormat: routine.outputFormat === 'TXT' ? 'pdf' : (routine.outputFormat.toLowerCase() as 'pdf' | 'docx' | 'xlsx')
        },
        actor
      ).catch(() => {});
    }

    const doneRun: RoutineRunRecord = {
      id: runId,
      routineId: routine.id,
      tenantId: effectiveTenant,
      roleKey: role.role_key,
      title: routine.title,
      triggerType,
      status: 'COMPLETED',
      taskId,
      provider: llmResponse.provider,
      executedBy: actor,
      executedAt: taskRecord.completedAt
    };
    await db.insert('routine_runs', runId, doneRun);
    await db.update('scheduled_routines', routine.id, {
      lastRunAt: taskRecord.completedAt,
      lastTaskId: taskId,
      lastStatus: 'COMPLETED',
      runCount: Number(routine.runCount || 0) + 1,
      nextRunAt: computeNextRunAt(routine, new Date()),
      updatedAt: taskRecord.completedAt
    });
    return doneRun;
  } catch (err: any) {
    const failedRun: RoutineRunRecord = {
      id: runId,
      routineId: routine.id,
      tenantId: effectiveTenant,
      roleKey: role.role_key,
      title: routine.title,
      triggerType,
      status: 'FAILED',
      error: err?.message || 'Erro ao executar rotina.',
      executedBy: actor,
      executedAt
    };
    await db.insert('routine_runs', runId, failedRun);
    await db.update('scheduled_routines', routine.id, {
      lastRunAt: executedAt,
      lastStatus: 'FAILED',
      nextRunAt: computeNextRunAt(routine, new Date()),
      updatedAt: executedAt
    });
    return failedRun;
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerTickRunning = false;

export function startRoutineScheduler(): void {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.DISABLE_ROUTINE_SCHEDULER === 'true' ||
    schedulerTimer
  ) {
    return;
  }

  schedulerTimer = setInterval(async () => {
    if (schedulerTickRunning) return;
    schedulerTickRunning = true;
    try {
      const db = DatabaseDriver.getInstance();
      const nowIso = new Date().toISOString();
      const due = await db.findWhere(
        'scheduled_routines',
        d => Boolean(d.active) && typeof d.nextRunAt === 'string' && d.nextRunAt <= nowIso
      );
      for (const rec of due.slice(0, 5)) {
        const r = rec.data as ScheduledRoutineRecord;
        await executeScheduledRoutine(r.id, r.tenantId, 'system_scheduler', 'SCHEDULED');
      }
    } catch {
      // Never crash API server due to scheduler tick errors
    } finally {
      schedulerTickRunning = false;
    }
  }, 60_000);

  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

export function stopRoutineScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
