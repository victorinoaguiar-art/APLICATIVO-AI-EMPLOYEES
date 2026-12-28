import { randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE');
  return pool;
}

export function safeDivPct(num: number, den: number): number | null {
  if (!Number.isFinite(den) || den <= 0) return null;
  return Number(((num / den) * 100).toFixed(2));
}

export function safeDiv(num: number, den: number): number | null {
  if (!Number.isFinite(den) || den <= 0) return null;
  return Number((num / den).toFixed(2));
}

export async function computeAndSaveEmployeePerformance(params: {
  tenantId: string;
  roleKey: string;
  periodLabel: string;
  tasksReceived: number;
  tasksEligible: number;
  tasksCompleted: number;
  tasksAccepted: number;
  tasksRejected: number;
  tasksReturnedForRework: number;
  tasksBlocked: number;
  tasksEvaluated: number;
  confirmedErrors: number;
  attributableCostCentimos: number;
  humanBaselineMinutes: number;
  humanActualMinutes: number;
  provenBenefitCentimos?: number | null;
  estimatedBenefitCentimos?: number | null;
  activeWorkloadCount?: number;
}) {
  const pool = getPool();
  const completionRatePct = safeDivPct(params.tasksCompleted, params.tasksEligible);
  const errorRatePct = safeDivPct(params.confirmedErrors, params.tasksEvaluated);
  const reworkRatePct = safeDivPct(params.tasksReturnedForRework, params.tasksCompleted);
  const costPerAcceptedTaskCentimos = safeDiv(params.attributableCostCentimos, params.tasksAccepted);
  const timeSavedMinutes = Math.round(params.humanBaselineMinutes - params.humanActualMinutes);

  const hasProven = params.provenBenefitCentimos !== undefined && params.provenBenefitCentimos !== null;
  const benefitUsed = hasProven ? Number(params.provenBenefitCentimos) : Number(params.estimatedBenefitCentimos || 0);
  const benefitClassification = hasProven ? 'PROVEN' : (benefitUsed > 0 ? 'ESTIMATED' : 'NO_DATA');
  const roiPct = params.attributableCostCentimos > 0 && benefitClassification !== 'NO_DATA'
    ? Number((((benefitUsed - params.attributableCostCentimos) / params.attributableCostCentimos) * 100).toFixed(2))
    : null;

  const metrics = {
    tasksReceived: params.tasksReceived,
    tasksCompleted: params.tasksCompleted,
    tasksAccepted: params.tasksAccepted,
    tasksRejected: params.tasksRejected,
    tasksBlocked: params.tasksBlocked,
    completionRatePct,
    errorRatePct,
    reworkRatePct,
    costPerAcceptedTaskCentimos,
    timeSavedMinutes,
    roiPct,
    benefitClassification,
    activeWorkloadCount: params.activeWorkloadCount ?? 0,
    attributableCostCentimos: params.attributableCostCentimos
  };
  const formulas = {
    completionRate: 'Tarefas concluídas / tarefas elegíveis × 100',
    errorRate: 'Trabalhos com erros confirmados / trabalhos avaliados × 100',
    reworkRate: 'Trabalhos devolvidos para correcção / trabalhos entregues × 100',
    costPerAcceptedTask: 'Custos atribuíveis / quantidade de trabalhos aceites',
    timeSaved: 'Tempo humano de referência - tempo humano despendido',
    roi: '(Benefício económico - custo total) / custo total × 100 (null quando denominador = 0)'
  };

  const id = `perf_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO employee_performance_snapshots_rel (id, tenant_id, role_key, period_label, metrics_json, formulas_json, benefit_classification)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7) RETURNING *`,
    [id, params.tenantId, params.roleKey, params.periodLabel, JSON.stringify(metrics), JSON.stringify(formulas), benefitClassification]
  );
  return { snapshot: r.rows[0], metrics, formulas };
}

export async function listPerformanceSnapshots(tenantId: string, roleKey?: string) {
  const pool = getPool();
  const where = roleKey ? 'tenant_id = $1 AND role_key = $2' : 'tenant_id = $1';
  const vals = roleKey ? [tenantId, roleKey] : [tenantId];
  return (await pool.query(`SELECT * FROM employee_performance_snapshots_rel WHERE ${where} ORDER BY created_at DESC LIMIT 100`, vals)).rows;
}

export async function createImprovementPlan(params: {
  tenantId: string;
  roleKey: string;
  gaps: string[];
  actions: string[];
  linkedTrainingProgramId?: string | null;
  actorId: string;
}) {
  const pool = getPool();
  const id = `imp_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO employee_improvement_plans_rel (id, tenant_id, role_key, gaps_json, actions_json, linked_training_program_id, status, created_by)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,'OPEN',$7) RETURNING *`,
    [id, params.tenantId, params.roleKey, JSON.stringify(params.gaps || []), JSON.stringify(params.actions || []), params.linkedTrainingProgramId || null, params.actorId]
  );
  return r.rows[0];
}

export async function listImprovementPlans(tenantId: string, roleKey?: string) {
  const pool = getPool();
  const where = roleKey ? 'tenant_id = $1 AND role_key = $2' : 'tenant_id = $1';
  const vals = roleKey ? [tenantId, roleKey] : [tenantId];
  return (await pool.query(`SELECT * FROM employee_improvement_plans_rel WHERE ${where} ORDER BY updated_at DESC LIMIT 100`, vals)).rows;
}
