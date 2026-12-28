import { randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { createMemoryEntry } from './memoryService.js';

export type LearningApplicationScope =
  | 'TASK_ONLY'
  | 'CONVERSATION'
  | 'CLIENT'
  | 'PROJECT'
  | 'EMPLOYEE'
  | 'DEPARTMENT'
  | 'COMPANY';

export interface LearningProposalInput {
  tenantId: string;
  roleKey: string;
  taskId?: string | null;
  conversationId?: string | null;
  applicationScope: LearningApplicationScope;
  scopeRef?: string | null;
  originalOutputExcerpt: string;
  correctedContent: string;
  rationale: string;
  domainConditions?: Record<string, unknown>;
  effectiveFrom?: string | null;
  expiresAt?: string | null;
  actorId: string;
}

const FORBIDDEN_GLOBAL_TAMPER = [
  /alterar\s+(a\s+)?lei/i,
  /ignorar\s+(as\s+)?pol[ií]ticas?\s+de\s+seguran/i,
  /desactivar\s+aprova[cç]/i,
  /aplicar\s+a\s+todas\s+as\s+empresas/i,
  /elevar\s+autonomia/i,
  /bypass\s+rls/i
];

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: O módulo de aprendizagem requer PostgreSQL.');
  return pool;
}

function norm(s: string): string {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Detect simple polarity/account conflicts with already approved rules of the same tenant & role. */
function detectContradictions(
  correctedContent: string,
  domainConditions: Record<string, unknown>,
  existingRules: Array<{ id: string; corrected_content: string; domain_conditions_json?: Record<string, unknown> }>
): string[] {
  const conflicts: string[] = [];
  const newNorm = norm(correctedContent);
  const newOp = norm(String(domainConditions.operationType || domainConditions.accountType || ''));
  for (const r of existingRules) {
    const oldNorm = norm(r.corrected_content);
    const oldOp = norm(String(r.domain_conditions_json?.operationType || r.domain_conditions_json?.accountType || ''));
    const sameOp = Boolean(newOp && oldOp && newOp === oldOp);
    const newAcct = newNorm.match(/\bconta\s+(\d{2,5})\b/);
    const oldAcct = oldNorm.match(/\bconta\s+(\d{2,5})\b/);
    if ((sameOp && newAcct && oldAcct && newAcct[1] !== oldAcct[1]) ||
        (sameOp && ((newNorm.includes('nunca ') && !oldNorm.includes('nunca ')) || (newNorm.includes('sempre ') && oldNorm.includes('proibido'))))) {
      conflicts.push(r.id);
    }
  }
  return conflicts;
}

export async function createLearningProposal(input: LearningProposalInput) {
  if (!input.tenantId) throw new Error('INSUFFICIENT_CONTEXT: tenant_id obrigatório.');
  if (!input.correctedContent?.trim() || !input.rationale?.trim()) {
    throw new Error('VALIDATION_ERROR: Correcção e fundamento são obrigatórios.');
  }
  for (const rx of FORBIDDEN_GLOBAL_TAMPER) {
    if (rx.test(input.correctedContent) || rx.test(input.rationale)) {
      throw new Error('SECURITY_POLICY_VIOLATION: Uma correcção empresarial não pode alterar legislação, políticas de segurança, autonomia ou outras empresas.');
    }
  }
  const pool = getPool();
  const existing = await pool.query(
    `SELECT id, corrected_content, domain_conditions_json FROM learning_correction_proposals_rel
     WHERE tenant_id = $1 AND role_key = $2 AND status = 'APPROVED'`,
    [input.tenantId, input.roleKey]
  );
  const contradictions = detectContradictions(
    input.correctedContent,
    input.domainConditions || {},
    existing.rows as Array<{ id: string; corrected_content: string; domain_conditions_json?: Record<string, unknown> }>
  );
  const id = `lrn_${randomUUID().slice(0, 12)}`;
  const status = contradictions.length > 0 ? 'CONFLICT_DETECTED' : 'PROPOSED';
  const res = await pool.query(
    `INSERT INTO learning_correction_proposals_rel
      (id, tenant_id, role_key, task_id, conversation_id, application_scope, scope_ref, original_output_excerpt, corrected_content, rationale, domain_conditions_json, status, contradiction_with_json, version, effective_from, expires_at, proposed_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13::jsonb,1,$14,$15,$16)
     RETURNING *`,
    [
      id, input.tenantId, input.roleKey, input.taskId || null, input.conversationId || null,
      input.applicationScope, input.scopeRef || null, input.originalOutputExcerpt || '',
      input.correctedContent.trim(), input.rationale.trim(), JSON.stringify(input.domainConditions || {}),
      status, JSON.stringify(contradictions), input.effectiveFrom || new Date().toISOString(),
      input.expiresAt || null, input.actorId
    ]
  );
  return {
    proposal: res.rows[0],
    contradictionsDetected: contradictions,
    notePt: contradictions.length > 0
      ? 'Foi detectada contradição com regra(s) já aprovada(s). A proposta aguarda decisão humana explícita.'
      : 'Proposta registada. A aprendizagem permanente exige aprovação humana autorizada.'
  };
}

export async function listLearningProposals(tenantId: string, filters?: { roleKey?: string; status?: string }) {
  const pool = getPool();
  const where: string[] = ['tenant_id = $1'];
  const vals: unknown[] = [tenantId];
  if (filters?.roleKey) { vals.push(filters.roleKey); where.push(`role_key = $${vals.length}`); }
  if (filters?.status) { vals.push(filters.status.toUpperCase()); where.push(`status = $${vals.length}`); }
  const res = await pool.query(
    `SELECT * FROM learning_correction_proposals_rel WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 150`,
    vals
  );
  return res.rows;
}

export async function reviewLearningProposal(params: {
  tenantId: string;
  proposalId: string;
  decision: 'APPROVED' | 'REJECTED';
  actorId: string;
  allowSupersedeConflicts?: boolean;
}) {
  const pool = getPool();
  const curRes = await pool.query(`SELECT * FROM learning_correction_proposals_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.proposalId]);
  if (!curRes.rows.length) throw new Error('LEARNING_PROPOSAL_NOT_FOUND');
  const cur = curRes.rows[0];
  if (params.decision === 'APPROVED' && cur.status === 'CONFLICT_DETECTED' && !params.allowSupersedeConflicts) {
    throw new Error('CONTRADICTION_UNRESOLVED: Confirme explicitamente a substituição da regra contraditória antes de aprovar.');
  }
  if (params.decision === 'APPROVED' && params.allowSupersedeConflicts && Array.isArray(cur.contradiction_with_json) && cur.contradiction_with_json.length > 0) {
    for (const oldId of cur.contradiction_with_json) {
      await pool.query(
        `UPDATE learning_correction_proposals_rel SET status = 'SUPERSEDED', updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
        [params.tenantId, String(oldId)]
      );
    }
  }
  const nextVer = Number(cur.version || 1) + (params.decision === 'APPROVED' ? 1 : 0);
  const up = await pool.query(
    `UPDATE learning_correction_proposals_rel
     SET status = $1, version = $2, reviewed_by = $3, reviewed_at = NOW(), updated_at = NOW()
     WHERE tenant_id = $4 AND id = $5 RETURNING *`,
    [params.decision, nextVer, params.actorId, params.tenantId, params.proposalId]
  );

  // When approved beyond TASK_ONLY, promote to scoped tenant memory (NEVER global catalog!)
  let memoryId: string | null = null;
  if (params.decision === 'APPROVED' && cur.application_scope !== 'TASK_ONLY') {
    const scopeMap: Record<string, 'CONVERSATION' | 'CLIENT' | 'PROJECT' | 'HIRED_EMPLOYEE' | 'DEPARTMENT' | 'COMPANY'> = {
      CONVERSATION: 'CONVERSATION',
      CLIENT: 'CLIENT',
      PROJECT: 'PROJECT',
      EMPLOYEE: 'HIRED_EMPLOYEE',
      DEPARTMENT: 'DEPARTMENT',
      COMPANY: 'COMPANY'
    };
    const mem = await createMemoryEntry({
      tenantId: params.tenantId,
      scopeType: scopeMap[cur.application_scope] || 'COMPANY',
      scopeId: String(cur.scope_ref || (cur.application_scope === 'EMPLOYEE' ? cur.role_key : params.tenantId)),
      category: 'APPROVED_CORRECTIONS',
      title: `Correcção aprovada (${cur.role_key})`,
      content: `${cur.corrected_content}\nFundamento: ${cur.rationale}`,
      tags: ['aprendizagem', cur.role_key, cur.application_scope],
      sourceRef: `learning://${cur.id}`,
      actorId: params.actorId
    });
    memoryId = mem.id;
  }
  return { proposal: up.rows[0], promotedMemoryId: memoryId, altersGlobalCatalog: false };
}

export async function revertLearningProposal(params: {
  tenantId: string;
  proposalId: string;
  reason: string;
  actorId: string;
}) {
  const pool = getPool();
  const up = await pool.query(
    `UPDATE learning_correction_proposals_rel
     SET status = 'REVERTED', reverted_by = $1, reverted_at = NOW(), revert_reason = $2, updated_at = NOW()
     WHERE tenant_id = $3 AND id = $4 AND status IN ('APPROVED','SUPERSEDED')
     RETURNING *`,
    [params.actorId, params.reason || 'Reversão manual autorizada', params.tenantId, params.proposalId]
  );
  if (!up.rows.length) throw new Error('LEARNING_PROPOSAL_NOT_REVERTIBLE');
  // Revoke any promoted memory entry tied to this rule
  await pool.query(
    `UPDATE memory_entries_rel SET status = 'REVOKED', updated_by = $1, updated_at = NOW()
     WHERE tenant_id = $2 AND source_ref = $3`,
    [params.actorId, params.tenantId, `learning://${params.proposalId}`]
  );
  return up.rows[0];
}

export async function recordLearningOutcome(params: {
  tenantId: string;
  proposalId: string;
  positive: boolean;
}) {
  const pool = getPool();
  const col = params.positive ? 'positive_outcomes' : 'negative_outcomes';
  const up = await pool.query(
    `UPDATE learning_correction_proposals_rel
     SET applied_count = applied_count + 1, ${col} = ${col} + 1, updated_at = NOW()
     WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [params.tenantId, params.proposalId]
  );
  if (!up.rows.length) throw new Error('LEARNING_PROPOSAL_NOT_FOUND');
  return up.rows[0];
}

export async function getActiveApprovedRulesForContext(tenantId: string, roleKey: string, department?: string) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT id, application_scope, scope_ref, corrected_content, rationale, domain_conditions_json, version, applied_count, positive_outcomes
     FROM learning_correction_proposals_rel
     WHERE tenant_id = $1 AND status = 'APPROVED'
       AND (expires_at IS NULL OR expires_at > NOW())
       AND (role_key = $2 OR application_scope = 'COMPANY' OR (application_scope = 'DEPARTMENT' AND LOWER(scope_ref) = LOWER($3)))
     ORDER BY version DESC, updated_at DESC LIMIT 20`,
    [tenantId, roleKey, department || '']
  );
  return res.rows;
}
