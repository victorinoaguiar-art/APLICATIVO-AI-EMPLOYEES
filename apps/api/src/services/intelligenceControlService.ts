import { randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { getStructuredProfile, PROFILE_SCHEMA_VERSION } from '@ai-employee/rolepack';
import { evaluateTaskInformationIntake } from './informationIntakeEngine.js';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE');
  return pool;
}

// === M04: Periodic Evaluation Schedules ===
export async function createEvaluationSchedule(params: {
  tenantId: string;
  roleKey: string;
  competencyFocus?: string;
  scenarioIds?: string[];
  cadence: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ON_CHANGE';
  actorId: string;
}) {
  const pool = getPool();
  const id = `esched_${randomUUID().slice(0, 12)}`;
  const days = params.cadence === 'WEEKLY' ? 7 : (params.cadence === 'MONTHLY' ? 30 : 90);
  const nextRun = new Date(Date.now() + days * 86_400_000).toISOString();
  const res = await pool.query(
    `INSERT INTO evaluation_schedules_rel (id, tenant_id, role_key, competency_focus, scenario_ids_json, cadence, next_run_at, status, created_by)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,'ACTIVE',$8) RETURNING *`,
    [id, params.tenantId, params.roleKey, params.competencyFocus || null, JSON.stringify(params.scenarioIds || []), params.cadence, nextRun, params.actorId]
  );
  return res.rows[0];
}

export async function listEvaluationSchedules(tenantId: string, roleKey?: string) {
  const pool = getPool();
  const where = roleKey ? 'tenant_id = $1 AND role_key = $2' : 'tenant_id = $1';
  const vals = roleKey ? [tenantId, roleKey] : [tenantId];
  return (await pool.query(`SELECT * FROM evaluation_schedules_rel WHERE ${where} ORDER BY next_run_at ASC`, vals)).rows;
}

// === M05: Progressive Enterprise Specializations (NEVER elevates permissions!) ===
export async function createProgressiveSpecialization(params: {
  tenantId: string;
  baseRoleKey: string;
  label: string;
  sector?: string;
  activity?: string;
  country?: string;
  companyType?: string;
  complexityLevel?: 'BASICA' | 'MEDIA' | 'ALTA' | 'CRITICA';
  proceduresFocus?: string[];
  knowledgeArea?: string;
  evidenceRefs?: string[];
  actorId: string;
}) {
  const base = getStructuredProfile(params.baseRoleKey);
  if (!base) throw new Error(`ROLE_NOT_FOUND: ${params.baseRoleKey}`);
  const pool = getPool();
  const verRes = await pool.query(
    `SELECT COALESCE(MAX(specialization_version), 0)::int AS maxv FROM progressive_specializations_rel WHERE tenant_id = $1 AND base_role_key = $2`,
    [params.tenantId, params.baseRoleKey]
  );
  const nextVer = Number(verRes.rows[0]?.maxv || 0) + 1;
  const id = `pspec_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO progressive_specializations_rel
      (id, tenant_id, base_role_key, base_profile_version, specialization_version, label, sector, activity, country, company_type, complexity_level, procedures_focus_json, knowledge_area, evidence_refs_json, permissions_elevated, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,FALSE,'ACTIVE',$15) RETURNING *`,
    [
      id, params.tenantId, params.baseRoleKey, PROFILE_SCHEMA_VERSION, nextVer,
      params.label.trim(), params.sector || null, params.activity || null, params.country || 'AO',
      params.companyType || null, params.complexityLevel || 'MEDIA',
      JSON.stringify(params.proceduresFocus || []), params.knowledgeArea || null,
      JSON.stringify(params.evidenceRefs || []), params.actorId
    ]
  );
  return { specialization: res.rows[0], permissionsElevated: false };
}

export async function listProgressiveSpecializations(tenantId: string, baseRoleKey?: string) {
  const pool = getPool();
  const where = baseRoleKey ? 'tenant_id = $1 AND base_role_key = $2' : 'tenant_id = $1';
  const vals = baseRoleKey ? [tenantId, baseRoleKey] : [tenantId];
  return (await pool.query(`SELECT * FROM progressive_specializations_rel WHERE ${where} ORDER BY updated_at DESC`, vals)).rows;
}

// === M06: Pre-task Limitations & Routing Evaluation ===
export function evaluatePreTaskLimitations(params: {
  roleKey: string;
  instruction: string;
  structuredData?: Record<string, unknown> | null;
  availableTools?: string[];
  companyConfig?: { name?: string; nif?: string; currency?: string; fiscalRegime?: string } | null;
}) {
  const profile = getStructuredProfile(params.roleKey);
  const intake = evaluateTaskInformationIntake({
    roleKey: params.roleKey,
    instruction: params.instruction,
    structuredData: params.structuredData || null,
    companyConfig: params.companyConfig || null
  });
  const availSet = new Set(params.availableTools || ['T.DOCS.GENERATOR']);
  const requiredTools = profile?.competencies.requiredTools || ['T.DOCS.GENERATOR'];
  const unavailableTools = requiredTools.filter(t => !availSet.has(t));
  const requiresApproval = profile?.internalControl.approvalPolicy === 'AP.HUMAN_REQUIRED';
  const suggestedHandoffs = profile?.processing.collaborationRoles?.slice(0, 3) || [];

  return {
    roleKey: params.roleKey,
    intakeStatus: intake.status,
    availableInfo: intake.classifiedInputs.filter(i => i.state === 'DISPONIVEL').map(i => i.field),
    missingMandatoryInfo: intake.missingMandatory,
    groupedQuestionsPt: intake.groupedQuestionsPt,
    contradictoryFields: intake.contradictoryFields,
    availableTools: requiredTools.filter(t => availSet.has(t)),
    unavailableTools,
    jurisdiction: profile?.inputs.jurisdiction || 'Angola (AO)',
    requiresHumanApproval: requiresApproval,
    executablePartialTasks: intake.executablePartialTasks,
    suggestedHandoffs,
    limitationsPt: profile?.competencies.knownLimitations || []
  };
}

// === M07: Citations & Source Traceability ===
export type CitationStatementType =
  | 'FACTO_DOCUMENTAL'
  | 'CALCULO'
  | 'ESTIMATIVA'
  | 'PRESSUPOSTO'
  | 'RECOMENDACAO'
  | 'INFORMACAO_PENDENTE';

export async function recordCitations(params: {
  tenantId: string;
  taskId?: string | null;
  roleKey: string;
  citations: Array<{
    statementType: CitationStatementType;
    claimText: string;
    sourceKind: string;
    sourceId?: string | null;
    sourceTitle: string;
    locationRef?: string | null;
    formulaOrRule?: string | null;
    effectiveDate?: string | null;
    verificationStatus?: 'CONFIRMED' | 'NEEDS_HUMAN_REVIEW' | 'PENDING_SOURCE';
  }>;
}) {
  const pool = getPool();
  const saved = [];
  for (const c of params.citations) {
    const id = `cit_${randomUUID().slice(0, 12)}`;
    const r = await pool.query(
      `INSERT INTO result_citations_rel
        (id, tenant_id, task_id, role_key, statement_type, claim_text, source_kind, source_id, source_title, location_ref, formula_or_rule, effective_date, verification_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [
        id, params.tenantId, params.taskId || null, params.roleKey,
        c.statementType, c.claimText, c.sourceKind, c.sourceId || null,
        c.sourceTitle, c.locationRef || null, c.formulaOrRule || null,
        c.effectiveDate || null, c.verificationStatus || 'CONFIRMED'
      ]
    );
    saved.push(r.rows[0]);
  }
  return saved;
}

export async function listCitationsForTask(tenantId: string, taskId?: string, roleKey?: string) {
  const pool = getPool();
  const where = ['tenant_id = $1'];
  const vals: unknown[] = [tenantId];
  if (taskId) { vals.push(taskId); where.push(`task_id = $${vals.length}`); }
  if (roleKey) { vals.push(roleKey); where.push(`role_key = $${vals.length}`); }
  return (await pool.query(`SELECT * FROM result_citations_rel WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 200`, vals)).rows;
}

// === M08: Personality & Communication Profiles (NEVER mutates facts/math/security!) ===
export async function upsertCommunicationProfile(params: {
  tenantId: string;
  roleKey: string;
  style?: 'FORMAL' | 'EXECUTIVO' | 'TECNICO' | 'DIDACTICO' | 'SIMPLIFICADO' | 'COMERCIAL' | 'CONSULTIVO';
  language?: string;
  variant?: string;
  formality?: 'INFORMAL' | 'NEUTRO' | 'FORMAL' | 'PROTOCOLAR';
  responseLength?: 'CONCISA' | 'EQUILIBRADA' | 'DETALHADA';
  detailLevel?: 'ALTO_NIVEL' | 'MEDIO' | 'TECNICO_COMPLETO';
  documentPreferences?: Record<string, unknown>;
  formOfAddress?: string;
  notificationFrequency?: 'MINIMA' | 'NORMAL' | 'PROACTIVA';
  initiativeLevel?: 'REACTIVA' | 'SUPERVISIONADA' | 'SUGESTIVA';
  actorId: string;
}) {
  const pool = getPool();
  const id = `comm_${params.tenantId}_${params.roleKey}`.slice(0, 120);
  const res = await pool.query(
    `INSERT INTO communication_profiles_rel
      (id, tenant_id, role_key, style, language, variant, formality, response_length, detail_level, document_preferences_json, form_of_address, notification_frequency, initiative_level, updated_by, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,NOW())
     ON CONFLICT (tenant_id, role_key) DO UPDATE SET
       style = EXCLUDED.style,
       language = EXCLUDED.language,
       variant = EXCLUDED.variant,
       formality = EXCLUDED.formality,
       response_length = EXCLUDED.response_length,
       detail_level = EXCLUDED.detail_level,
       document_preferences_json = EXCLUDED.document_preferences_json,
       form_of_address = EXCLUDED.form_of_address,
       notification_frequency = EXCLUDED.notification_frequency,
       initiative_level = EXCLUDED.initiative_level,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING *`,
    [
      id, params.tenantId, params.roleKey,
      params.style || 'EXECUTIVO', params.language || 'pt', params.variant || 'pt-PT',
      params.formality || 'FORMAL', params.responseLength || 'EQUILIBRADA',
      params.detailLevel || 'MEDIO', JSON.stringify(params.documentPreferences || { defaultFormat: 'PDF' }),
      params.formOfAddress || 'Prezado(a) / Dr.(a)', params.notificationFrequency || 'NORMAL',
      params.initiativeLevel || 'SUPERVISIONADA', params.actorId
    ]
  );
  return {
    profile: res.rows[0],
    invariantsGuaranteed: {
      altersMath: false,
      altersFacts: false,
      altersLegislation: false,
      altersSecurityPolicies: false,
      altersPermissions: false
    }
  };
}

export async function getCommunicationProfile(tenantId: string, roleKey: string) {
  const pool = getPool();
  const r = await pool.query(`SELECT * FROM communication_profiles_rel WHERE tenant_id = $1 AND role_key = $2 LIMIT 1`, [tenantId, roleKey]);
  return r.rows[0] || {
    role_key: roleKey,
    style: 'EXECUTIVO',
    language: 'pt',
    variant: 'pt-PT',
    formality: 'FORMAL',
    response_length: 'EQUILIBRADA',
    detail_level: 'MEDIO',
    form_of_address: 'Prezado(a)',
    notification_frequency: 'NORMAL',
    initiative_level: 'SUPERVISIONADA'
  };
}

export function verifyCommunicationPreservesFacts(baseOutput: string, styledOutput: string): boolean {
  const numsA = Array.from(baseOutput.matchAll(/\d[\d\s.,]*\d|\d/g)).map(m => m[0].trim()).sort().join('|');
  const numsB = Array.from(styledOutput.matchAll(/\d[\d\s.,]*\d|\d/g)).map(m => m[0].trim()).sort().join('|');
  return numsA === numsB;
}
