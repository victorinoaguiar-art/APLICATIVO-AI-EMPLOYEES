import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { PolicyEngine } from '@ai-employee/policies';
import { checkEmergencyBlock } from '../routes/securityControlRoutes.js';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: O motor central de execução requer PostgreSQL.');
  return pool;
}

export type WorkProcessMode =
  | 'MANUAL'
  | 'AUTOMATIC'
  | 'SCHEDULED'
  | 'EVENT'
  | 'BATCH'
  | 'SEQUENTIAL'
  | 'PARALLEL'
  | 'SUPERVISED';

export type EnvironmentMode = 'OPERATIONAL' | 'TEST' | 'SIMULATION';

export interface ProcessStepInput {
  stepKey: string;
  title: string;
  hasSideEffect?: boolean;
  riskLevel?: 'R0' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5';
  simulatedOutcome?: Record<string, unknown>;
}

export interface CreateProcessInput {
  tenantId: string;
  userId: string;
  roleKey: string;
  department?: string;
  objective: string;
  executionMode?: WorkProcessMode;
  environmentMode?: EnvironmentMode;
  riskLevel?: 'R0' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5';
  idempotencyKey?: string;
  inputData?: Record<string, unknown>;
  documentIds?: string[];
  procedureRef?: string | null;
  tools?: string[];
  estimatedCostCentimos?: number | string;
  deadlineAt?: string | null;
  steps: ProcessStepInput[];
}

export async function createWorkProcess(input: CreateProcessInput) {
  if (!input.tenantId) throw new Error('INSUFFICIENT_CONTEXT: tenant_id obrigatório.');
  if (!input.objective?.trim()) throw new Error('VALIDATION_ERROR: Objectivo do processo obrigatório.');
  if (!Array.isArray(input.steps) || input.steps.length === 0) {
    throw new Error('VALIDATION_ERROR: O processo deve possuir pelo menos uma etapa.');
  }
  const pool = getPool();
  const idem = input.idempotencyKey || `wp_${createHash('sha256').update(`${input.tenantId}|${input.roleKey}|${input.objective}`).digest('hex').slice(0, 18)}`;

  // Idempotency check
  const existing = await pool.query(
    `SELECT * FROM work_processes_rel WHERE tenant_id = $1 AND idempotency_key = $2`,
    [input.tenantId, idem]
  );
  if (existing.rows.length > 0) {
    const steps = await pool.query(`SELECT * FROM work_process_steps_rel WHERE process_id = $1 ORDER BY step_index ASC`, [existing.rows[0].id]);
    return { process: existing.rows[0], steps: steps.rows, duplicatePrevented: true };
  }

  const procId = `wproc_${randomUUID().slice(0, 12)}`;
  const history = [{ event: 'CREATED', at: new Date().toISOString(), by: input.userId, mode: input.executionMode || 'MANUAL' }];
  const procRes = await pool.query(
    `INSERT INTO work_processes_rel
      (id, tenant_id, user_id, role_key, department, objective, execution_mode, environment_mode, risk_level, idempotency_key, input_data_json, document_ids_json, procedure_ref, tools_json, estimated_cost_centimos, actual_cost_centimos, currency, deadline_at, status, history_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13,$14::jsonb,$15,0,'AOA',$16,'RECEBIDA',$17::jsonb)
     RETURNING *`,
    [
      procId, input.tenantId, input.userId, input.roleKey, input.department || null,
      input.objective.trim(), input.executionMode || 'MANUAL', input.environmentMode || 'OPERATIONAL',
      input.riskLevel || 'R2', idem, JSON.stringify(input.inputData || {}),
      JSON.stringify(input.documentIds || []), input.procedureRef || null,
      JSON.stringify(input.tools || []), String(input.estimatedCostCentimos || 0),
      input.deadlineAt || null, JSON.stringify(history)
    ]
  );

  const insertedSteps = [];
  for (let i = 0; i < input.steps.length; i++) {
    const s = input.steps[i];
    const sr = await pool.query(
      `INSERT INTO work_process_steps_rel
        (id, tenant_id, process_id, step_index, step_key, title, has_side_effect, risk_level, status, output_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PENDING',$9::jsonb)
       RETURNING *`,
      [
        `wstep_${randomUUID().slice(0, 12)}`, input.tenantId, procId, i + 1,
        s.stepKey || `step_${i + 1}`, s.title || `Etapa ${i + 1}`,
        Boolean(s.hasSideEffect), s.riskLevel || 'R1',
        s.simulatedOutcome ? JSON.stringify({ configured: s.simulatedOutcome }) : null
      ]
    );
    insertedSteps.push(sr.rows[0]);
  }
  return { process: procRes.rows[0], steps: insertedSteps, duplicatePrevented: false };
}

/**
 * Executes or resumes a durable multi-step work process (M24 + M41-M45).
 * - Checks emergency suspension BEFORE EVERY step (P11).
 * - Uses PolicyEngine proportional risk gating (low risk autonomous, high risk requires approval).
 * - Persists append-only checkpoints per step so crash/restart resumes WITHOUT repeating completed side-effects (P08).
 */
export async function executeOrResumeWorkProcess(params: {
  tenantId: string;
  processId: string;
  actorId: string;
  approvalGranted?: boolean;
  approvalId?: string | null;
  stopAfterStepIndex?: number | null;
}) {
  const pool = getPool();
  const pRes = await pool.query(`SELECT * FROM work_processes_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.processId]);
  if (!pRes.rows.length) throw new Error('PROCESS_NOT_FOUND');
  const proc = pRes.rows[0];
  if (proc.status === 'CANCELADA' || proc.status === 'REVERTIDA') {
    throw new Error(`INVALID_PROCESS_STATE: Processo em estado '${proc.status}'.`);
  }

  const stepsRes = await pool.query(
    `SELECT * FROM work_process_steps_rel WHERE tenant_id = $1 AND process_id = $2 ORDER BY step_index ASC`,
    [params.tenantId, params.processId]
  );
  const ckRes = await pool.query(
    `SELECT step_index, side_effect_committed FROM work_process_checkpoints_rel WHERE tenant_id = $1 AND process_id = $2 ORDER BY step_index ASC`,
    [params.tenantId, params.processId]
  );
  const committedSideEffects = new Set<number>(
    ckRes.rows.filter(r => Boolean(r.side_effect_committed)).map(r => Number(r.step_index))
  );

  const history = Array.isArray(proc.history_json) ? proc.history_json : [];
  let executedNow = 0;
  let skippedAlreadyDone = 0;
  let finalStatus = 'CONCLUIDA';
  let suspensionReason: string | null = null;
  let awaitingApprovalStep: string | null = null;
  const workerPid = process.pid;

  await pool.query(`UPDATE work_processes_rel SET status = 'EM_EXECUCAO', updated_at = NOW() WHERE id = $1`, [params.processId]);

  for (const step of stepsRes.rows) {
    const idx = Number(step.step_index);
    if (step.status === 'COMPLETED' || (step.has_side_effect && committedSideEffects.has(idx))) {
      skippedAlreadyDone++;
      continue;
    }

    // M45: Emergency suspension check BEFORE every step (blocks mid-execution!)
    const susp = await checkEmergencyBlock({
      tenantId: params.tenantId,
      roleKey: String(proc.role_key),
      department: proc.department ? String(proc.department) : undefined,
      operationType: String(step.step_key)
    });
    if (susp.blocked) {
      suspensionReason = susp.reason || 'Suspensão de emergência activa';
      finalStatus = 'SUSPENSA';
      await pool.query(`UPDATE work_process_steps_rel SET status = 'SUSPENDED', error_message = $1 WHERE id = $2`, [suspensionReason, step.id]);
      history.push({ event: 'SUSPENDED_MID_RUN', stepIndex: idx, reason: suspensionReason, at: new Date().toISOString(), workerPid });
      break;
    }

    // M41–M43: Proportional risk gating via PolicyEngine
    const stepRisk = (step.risk_level || 'R1') as 'R0' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5';
    const isHighRisk = stepRisk === 'R4' || stepRisk === 'R5';
    const pol = PolicyEngine.evaluatePolicy({
      intent: {
        intentId: `int_${randomUUID().slice(0, 12)}`,
        organizationId: params.tenantId,
        employeeId: `emp_${String(proc.role_key)}`,
        roleKey: String(proc.role_key),
        taskId: params.processId,
        toolKey: 'T.WORK_PROCESS.STEP',
        operation: String(step.step_key),
        arguments: { stepIndex: idx, processId: params.processId },
        reason: `Execução de etapa '${String(step.title)}' no motor central.`,
        confidence: 1.0,
        idempotencyKey: `${params.processId}_step_${idx}`,
        requestedAt: new Date().toISOString()
      },
      riskLevel: stepRisk,
      autonomyLevel: isHighRisk ? 'L2' : 'L3',
      approvalPolicy: isHighRisk ? 'AP.HUMAN_REQUIRED' : 'AP.NONE',
      permissionGranted: true,
      contextComplete: true,
      ...(params.approvalGranted ? { existingApprovalStatus: 'APPROVED' as const } : {}),
      approvalValidated: Boolean(params.approvalGranted),
      approvalReference: params.approvalId || undefined,
      userId: params.actorId
    });

    if (!pol.allowed && pol.requiresApproval) {
      finalStatus = 'AGUARDA_APROVACAO';
      awaitingApprovalStep = String(step.step_key);
      await pool.query(`UPDATE work_process_steps_rel SET status = 'AGUARDA_APROVACAO' WHERE id = $1`, [step.id]);
      history.push({ event: 'AWAITING_APPROVAL', stepIndex: idx, stepKey: step.step_key, riskLevel: stepRisk, at: new Date().toISOString() });
      break;
    }
    if (!pol.allowed) {
      finalStatus = 'FALHOU';
      await pool.query(`UPDATE work_process_steps_rel SET status = 'FAILED', error_message = $1 WHERE id = $2`, [pol.policyReason, step.id]);
      history.push({ event: 'POLICY_DENIED', stepIndex: idx, reason: pol.policyReason, at: new Date().toISOString() });
      break;
    }

    // Commit step execution + append-only checkpoint
    const stepOut = {
      stepKey: step.step_key,
      completedByPid: workerPid,
      executedAt: new Date().toISOString(),
      policyOutcome: pol.outcome,
      sideEffectCommitted: Boolean(step.has_side_effect)
    };
    await pool.query(
      `UPDATE work_process_steps_rel SET status = 'COMPLETED', output_json = $1::jsonb, executed_at = NOW(), error_message = NULL WHERE id = $2`,
      [JSON.stringify(stepOut), step.id]
    );
    await pool.query(
      `INSERT INTO work_process_checkpoints_rel (id, tenant_id, process_id, step_index, step_key, state_snapshot_json, side_effect_committed, worker_pid)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`,
      [
        `wck_${randomUUID().slice(0, 12)}`, params.tenantId, params.processId,
        idx, String(step.step_key), JSON.stringify(stepOut), Boolean(step.has_side_effect), workerPid
      ]
    );
    executedNow++;
    history.push({ event: 'STEP_COMPLETED', stepIndex: idx, stepKey: step.step_key, hasSideEffect: Boolean(step.has_side_effect), workerPid, at: new Date().toISOString() });

    if (params.stopAfterStepIndex && idx === Number(params.stopAfterStepIndex)) {
      finalStatus = 'INTERROMPIDA';
      history.push({ event: 'INTERRUPTED_CHECKPOINT', stepIndex: idx, workerPid, at: new Date().toISOString() });
      break;
    }
  }

  const up = await pool.query(
    `UPDATE work_processes_rel SET status = $1, history_json = $2::jsonb, approval_id = COALESCE($3, approval_id), updated_at = NOW()
     WHERE tenant_id = $4 AND id = $5 RETURNING *`,
    [finalStatus, JSON.stringify(history), params.approvalId || null, params.tenantId, params.processId]
  );
  const refreshedSteps = await pool.query(
    `SELECT * FROM work_process_steps_rel WHERE tenant_id = $1 AND process_id = $2 ORDER BY step_index ASC`,
    [params.tenantId, params.processId]
  );
  const checkpoints = await pool.query(
    `SELECT * FROM work_process_checkpoints_rel WHERE tenant_id = $1 AND process_id = $2 ORDER BY step_index ASC`,
    [params.tenantId, params.processId]
  );
  return {
    process: up.rows[0],
    steps: refreshedSteps.rows,
    checkpoints: checkpoints.rows,
    executedNow,
    skippedAlreadyDone,
    workerPid,
    suspensionReason,
    awaitingApprovalStep
  };
}

export async function listWorkProcesses(tenantId: string, status?: string) {
  const pool = getPool();
  const where = status ? 'tenant_id = $1 AND status = $2' : 'tenant_id = $1';
  const vals = status ? [tenantId, status.toUpperCase()] : [tenantId];
  return (await pool.query(`SELECT * FROM work_processes_rel WHERE ${where} ORDER BY updated_at DESC LIMIT 100`, vals)).rows;
}

export async function cancelWorkProcess(tenantId: string, processId: string, actorId: string, reason: string) {
  const pool = getPool();
  const cur = await pool.query(`SELECT * FROM work_processes_rel WHERE tenant_id = $1 AND id = $2`, [tenantId, processId]);
  if (!cur.rows.length) throw new Error('PROCESS_NOT_FOUND');
  const hist = Array.isArray(cur.rows[0].history_json) ? cur.rows[0].history_json : [];
  hist.push({ event: 'CANCELLED', by: actorId, reason, at: new Date().toISOString() });
  const up = await pool.query(
    `UPDATE work_processes_rel SET status = 'CANCELADA', history_json = $1::jsonb, updated_at = NOW() WHERE tenant_id = $2 AND id = $3 RETURNING *`,
    [JSON.stringify(hist), tenantId, processId]
  );
  return up.rows[0];
}

// === M46 — Isolated Simulation Sandboxes ===
export async function createSimulationSandbox(params: {
  tenantId: string;
  name: string;
  description?: string;
  syntheticData?: Record<string, unknown>;
  actorId: string;
}) {
  const pool = getPool();
  const id = `sbx_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO simulation_sandboxes_rel (id, tenant_id, name, description, environment_label, synthetic_data_json, scenarios_json, status, created_by)
     VALUES ($1,$2,$3,$4,'SIMULATION',$5::jsonb,'[]'::jsonb,'ACTIVE',$6) RETURNING *`,
    [id, params.tenantId, params.name.trim(), params.description || null, JSON.stringify(params.syntheticData || {}), params.actorId]
  );
  return r.rows[0];
}

export async function listSimulationSandboxes(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM simulation_sandboxes_rel WHERE tenant_id = $1 ORDER BY updated_at DESC`, [tenantId])).rows;
}

export async function resetSimulationSandbox(tenantId: string, sandboxId: string, syntheticData?: Record<string, unknown>) {
  const pool = getPool();
  const r = await pool.query(
    `UPDATE simulation_sandboxes_rel SET synthetic_data_json = $1::jsonb, scenarios_json = '[]'::jsonb, status = 'RESET', updated_at = NOW()
     WHERE tenant_id = $2 AND id = $3 RETURNING *`,
    [JSON.stringify(syntheticData || { resetAt: new Date().toISOString() }), tenantId, sandboxId]
  );
  if (!r.rows.length) throw new Error('SANDBOX_NOT_FOUND');
  return r.rows[0];
}

// === M47 — Controlled Reversal & Accounting Storno (append-only, original preserved!) ===
export async function executeControlledReversal(params: {
  tenantId: string;
  targetType: string;
  targetId: string;
  compensationType: 'REVERSAL' | 'COMPENSATING_ENTRY' | 'ACCOUNTING_STORN';
  originalSnapshot: Record<string, unknown>;
  newSnapshot?: Record<string, unknown>;
  reason: string;
  approvalId?: string | null;
  actorId: string;
}) {
  if (!params.reason?.trim()) throw new Error('VALIDATION_ERROR: Justificação obrigatória para reversão/estorno.');
  const pool = getPool();
  const id = `rev_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO operation_reversals_rel
      (id, tenant_id, target_type, target_id, compensation_type, original_snapshot_json, new_snapshot_json, original_preserved, reason, approval_id, executed_by)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,TRUE,$8,$9,$10) RETURNING *`,
    [
      id, params.tenantId, params.targetType, params.targetId, params.compensationType,
      JSON.stringify(params.originalSnapshot || {}),
      JSON.stringify(params.newSnapshot || { reversedAt: new Date().toISOString(), status: params.compensationType }),
      params.reason.trim(), params.approvalId || null, params.actorId
    ]
  );
  if (params.targetType === 'WORK_PROCESS') {
    await pool.query(
      `UPDATE work_processes_rel SET status = 'REVERTIDA', updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
      [params.tenantId, params.targetId]
    );
  }
  return { reversal: res.rows[0], originalPreserved: true };
}

export async function listOperationReversals(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM operation_reversals_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}
