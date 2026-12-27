import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import {
  buildAll500StructuredProfiles,
  getStructuredProfile,
  getPriority15Profiles,
  getProfileDifferentiation,
  analyzeIntraDepartmentOverlaps,
  DEPARTMENT_SPECS_44,
  PROFESSIONAL_KNOWLEDGE_CATALOG,
  PRIORITY_15_ROLE_KEYS,
  PROFILE_SCHEMA_VERSION,
  MATURITY_ENGINE_VERSION,
  validateProfessionalProfile
} from '@ai-employee/rolepack';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { getSecurityControlServices } from './securityControlRoutes.js';
import { evaluateTaskInformationIntake } from '../services/informationIntakeEngine.js';
import {
  runAccountingBatchEngine,
  runBankReconciliationEngine,
  runCollectionsAgingEngine,
  runInventoryStockEngine,
  runFinancialAnalysisEngine,
  runProcurementComparisonEngine,
  runPayrollContributionEngine,
  runPayrollBatchEngine,
  runCommercialMarginEngine,
  runProjectEvmEngine,
  runAuditSampleEngine
} from '../services/deterministicProfessionEngines.js';

interface DbMaturityRow {
  role_key: string;
  maturity_level: string;
  previous_maturity_level: string | null;
  differentiation_class: string;
  criteria_met_json: unknown;
  criteria_unmet_json: unknown;
  functional_scope_proven: string | null;
  scenarios_prepared: number;
  scenarios_unique_executed: number;
  scenarios_attempts_total: number;
  scenarios_approved: number;
  scenarios_failed: number;
  scenarios_partial: number;
  scenarios_blocked: number;
  scenarios_pending: number;
  structural_score: string | number | null;
  deterministic_score: string | number | null;
  functional_score: string | number | null;
  real_ai_score: string | number | null;
  human_score: string | number | null;
  final_classification: string;
  needs_revalidation: boolean;
  next_requirement: string;
  evidence_ref: string | null;
  commit_sha: string;
  evaluated_at: string;
}

async function loadMaturityStateMap(): Promise<Map<string, DbMaturityRow>> {
  const map = new Map<string, DbMaturityRow>();
  const { available, pool } = getSecurityControlServices();
  if (!available || !pool) return map;
  try {
    const r = await pool.query(`SELECT * FROM professional_maturity_state_global`);
    for (const row of r.rows as DbMaturityRow[]) {
      map.set(String(row.role_key), row);
    }
  } catch {
    // Table may not be migrated yet in legacy environments
  }
  return map;
}

export function createProfessionalCompetencyRouter(): Router {
  const router = Router();

  // A. Visão Geral (unified from PostgreSQL official maturity state!)
  router.get('/api/v1/competencies/overview', async (req, res) => {
    const profiles = buildAll500StructuredProfiles();
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();
    const dbMat = await loadMaturityStateMap();

    const byMaturity: Record<string, number> = { EP0: 0, EP1: 0, EP2: 0, EP3: 0, EP4: 0, EP5: 0 };
    let validCount = 0;
    let incompleteCount = 0;
    let totalProcedures = 0;
    let withDeterministicEngine = 0;
    let withLimitations = 0;
    let evaluatedProfessionally = 0;
    let notEvaluated = 0;
    let totalScenariosPrepared = 0;
    let totalScenariosExecuted = 0;
    let totalScenariosApproved = 0;
    let totalScenariosFailed = 0;
    let totalScenariosAttempts = 0;

    for (const p of profiles) {
      const mRow = dbMat.get(p.identity.roleKey);
      const effectiveLevel = mRow ? String(mRow.maturity_level) : p.maturityLevel;
      byMaturity[effectiveLevel] = (byMaturity[effectiveLevel] || 0) + 1;
      if (validateProfessionalProfile(p).valid) validCount++;
      else incompleteCount++;
      totalProcedures += p.processing.procedures.length;
      if (p.hasDeterministicEngine) withDeterministicEngine++;
      if (p.competencies.knownLimitations.length > 0) withLimitations++;
      if (mRow) {
        totalScenariosPrepared += Number(mRow.scenarios_prepared || 0);
        totalScenariosExecuted += Number(mRow.scenarios_unique_executed || 0);
        totalScenariosApproved += Number(mRow.scenarios_approved || 0);
        totalScenariosFailed += Number(mRow.scenarios_failed || 0);
        totalScenariosAttempts += Number(mRow.scenarios_attempts_total || 0);
        if (mRow.human_score !== null && mRow.human_score !== undefined) evaluatedProfessionally++;
        else notEvaluated++;
      } else {
        totalScenariosPrepared += 7;
        notEvaluated++;
      }
    }

    let dbEvaluationsCount = 0;
    let tenantCustomizationsCount = 0;
    let trainingNeedsOpen = 0;
    if (available && pool && tenantId) {
      try {
        const [evR, cuR, trR] = await Promise.all([
          pool.query(`SELECT COUNT(*)::int AS cnt FROM professional_evaluations_rel WHERE tenant_id = $1`, [tenantId]),
          pool.query(`SELECT COUNT(*)::int AS cnt FROM tenant_profile_customizations WHERE tenant_id = $1 AND active = true`, [tenantId]),
          pool.query(`SELECT COUNT(*)::int AS cnt FROM professional_training_needs_rel WHERE tenant_id = $1 AND status = 'ABERTA'`, [tenantId])
        ]);
        dbEvaluationsCount = Number(evR.rows[0]?.cnt || 0);
        tenantCustomizationsCount = Number(cuR.rows[0]?.cnt || 0);
        trainingNeedsOpen = Number(trR.rows[0]?.cnt || 0);
      } catch {
        // Non-fatal
      }
    }

    const overlaps = analyzeIntraDepartmentOverlaps(profiles);
    const passRateEvaluatedOnlyPct =
      totalScenariosExecuted > 0
        ? Number(((totalScenariosApproved / totalScenariosExecuted) * 100).toFixed(2))
        : null;

    return res.json({
      profileSchemaVersion: PROFILE_SCHEMA_VERSION,
      maturityEngineVersion: MATURITY_ENGINE_VERSION,
      maturitySource: dbMat.size > 0 ? 'POSTGRESQL_OFFICIAL' : 'ENGINE_BASELINE_IN_MEMORY',
      totalProfiles: profiles.length,
      totalDepartments: Object.keys(DEPARTMENT_SPECS_44).length,
      completeProfiles: validCount,
      specializedProfiles: byMaturity.EP2 + byMaturity.EP3 + byMaturity.EP4 + byMaturity.EP5,
      genericProfiles: byMaturity.EP1,
      functionalProfiles: byMaturity.EP3,
      validatedProfiles: byMaturity.EP4,
      operationalProfiles: byMaturity.EP5,
      incompleteProfiles: byMaturity.EP0,
      priority15Count: PRIORITY_15_ROLE_KEYS.length,
      totalProcedures,
      withDeterministicEngine,
      withLimitations,
      evaluatedProfessionally,
      notEvaluated,
      dbEvaluationsCount,
      tenantCustomizationsCount,
      trainingNeedsOpen: trainingNeedsOpen || profiles.filter(p => p.evaluation.trainingNeeds.length > 0).length,
      byMaturity,
      scenarios: {
        prepared: totalScenariosPrepared,
        uniqueExecuted: totalScenariosExecuted,
        attemptsTotal: totalScenariosAttempts,
        approved: totalScenariosApproved,
        failed: totalScenariosFailed,
        pending: Math.max(0, totalScenariosPrepared - totalScenariosExecuted),
        passRateEvaluatedOnlyPct
      },
      overlapPairsDetected: overlaps.length,
      knowledgeRulesCount: PROFESSIONAL_KNOWLEDGE_CATALOG.length,
      realAiEvaluatedCount: 0,
      humanCertifiedCount: 0,
      statusNoticePt:
        'A maturidade (EP0–EP5) resulta exclusivamente de critérios objectivos e execuções persistidas. A taxa de aprovação considera apenas cenários efectivamente avaliados.'
    });
  });

  // B. Catálogo Profissional (pesquisa, TODOS os filtros §27 e paginação real)
  router.get('/api/v1/competencies/catalog', async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const department = String(req.query.department || '').trim().toLowerCase();
    const competency = String(req.query.competency || '').trim().toLowerCase();
    const sector = String(req.query.sector || '').trim().toLowerCase();
    const specialty = String(req.query.specialty || '').trim().toLowerCase();
    const workType = String(req.query.workType || '').trim().toLowerCase();
    const docFilter = String(req.query.document || '').trim().toLowerCase();
    const toolFilter = String(req.query.tool || '').trim().toLowerCase();
    const maturityLevel = String(req.query.maturityLevel || '').trim().toUpperCase();
    const evaluationState = String(req.query.evaluationState || '').trim().toUpperCase();
    const executionType = String(req.query.executionType || '').trim().toUpperCase();
    const toolDependency = String(req.query.toolDependency || '').trim().toUpperCase();
    const requiresHumanReview = String(req.query.requiresHumanReview || '').trim().toLowerCase();
    const hasCriticalFailure = String(req.query.hasCriticalFailure || '').trim().toLowerCase();
    const priorityOnly = String(req.query.priorityOnly || '') === 'true';
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.max(1, Math.min(500, Number(req.query.pageSize || req.query.limit || 25)));

    const dbMat = await loadMaturityStateMap();
    let list = buildAll500StructuredProfiles().map(p => {
      const mRow = dbMat.get(p.identity.roleKey);
      const diff = getProfileDifferentiation(p.identity.roleKey);
      const effectiveMaturity = mRow ? String(mRow.maturity_level) : p.maturityLevel;
      const failedCount = mRow ? Number(mRow.scenarios_failed || 0) : 0;
      const uniqueExec = mRow ? Number(mRow.scenarios_unique_executed || 0) : 0;
      const humanScore = mRow && mRow.human_score !== null ? Number(mRow.human_score) : null;
      const evalStatus = failedCount > 0 ? 'REPROVADO_CRITICO' : (humanScore !== null ? 'VALIDADO_HUMANO' : (uniqueExec > 0 ? 'AVALIADO_PARCIAL' : 'NAO_AVALIADO'));
      const missingTools = p.competencies.requiredTools.filter(t => t !== 'T.DOCS.GENERATOR');
      return {
        profile: p,
        mRow: mRow || null,
        diff: diff || null,
        effectiveMaturity,
        evalStatus,
        missingToolsCount: missingTools.length
      };
    });

    if (priorityOnly) list = list.filter(x => x.profile.isPriority15);
    if (maturityLevel) list = list.filter(x => x.effectiveMaturity === maturityLevel);
    if (evaluationState) list = list.filter(x => x.evalStatus === evaluationState);
    if (executionType === 'DETERMINISTICA') list = list.filter(x => x.profile.hasDeterministicEngine);
    else if (executionType === 'EXECUTADO') list = list.filter(x => (x.mRow ? Number(x.mRow.scenarios_unique_executed || 0) : 0) > 0);
    else if (executionType === 'NAO_EXECUTADO') list = list.filter(x => (x.mRow ? Number(x.mRow.scenarios_unique_executed || 0) : 0) === 0);
    if (toolDependency === 'EXTERNA') list = list.filter(x => x.missingToolsCount > 0);
    else if (toolDependency === 'INTERNA') list = list.filter(x => x.missingToolsCount === 0);
    if (requiresHumanReview === 'true') list = list.filter(x => x.profile.internalControl.approvalPolicy === 'AP.HUMAN_REQUIRED');
    if (hasCriticalFailure === 'true') list = list.filter(x => x.evalStatus === 'REPROVADO_CRITICO');
    if (department) list = list.filter(x => x.profile.identity.department.toLowerCase() === department || x.profile.identity.departmentPt.toLowerCase().includes(department));
    if (q) {
      list = list.filter(x =>
        x.profile.identity.namePt.toLowerCase().includes(q) ||
        x.profile.identity.originalName.toLowerCase().includes(q) ||
        x.profile.identity.roleKey.toLowerCase().includes(q) ||
        x.profile.identity.specialty.toLowerCase().includes(q) ||
        x.profile.identity.departmentPt.toLowerCase().includes(q)
      );
    }
    if (competency) {
      list = list.filter(x =>
        [...x.profile.competencies.core, ...x.profile.competencies.complementary, ...x.profile.competencies.requiredKnowledge]
          .some(c => c.toLowerCase().includes(competency))
      );
    }
    if (sector) list = list.filter(x => x.profile.identity.applicableSectors.some(s => s.toLowerCase().includes(sector)));
    if (specialty) list = list.filter(x => x.profile.identity.specialty.toLowerCase().includes(specialty));
    if (workType) list = list.filter(x => x.profile.processing.procedures.some(pr => pr.name.toLowerCase().includes(workType)));
    if (docFilter) list = list.filter(x => x.profile.outputs.documentsProduced.some(d => d.toLowerCase().includes(docFilter)));
    if (toolFilter) list = list.filter(x => x.profile.competencies.requiredTools.some(t => t.toLowerCase().includes(toolFilter)));

    const totalMatched = list.length;
    const totalPages = Math.max(1, Math.ceil(totalMatched / pageSize));
    const offset = (page - 1) * pageSize;

    return res.json({
      totalMatched,
      page,
      pageSize,
      totalPages,
      maturitySource: dbMat.size > 0 ? 'POSTGRESQL_OFFICIAL' : 'ENGINE_BASELINE_IN_MEMORY',
      departments: Object.values(DEPARTMENT_SPECS_44).map(d => ({ key: d.department, labelPt: d.departmentPt })).sort((a, b) => a.labelPt.localeCompare(b.labelPt)),
      profiles: list.slice(offset, offset + pageSize).map(({ profile: p, mRow, diff, effectiveMaturity, evalStatus }) => ({
        id: p.identity.id,
        roleKey: p.identity.roleKey,
        namePt: p.identity.namePt,
        department: p.identity.department,
        departmentPt: p.identity.departmentPt,
        specialty: p.identity.specialty,
        maturityLevel: effectiveMaturity,
        previousMaturityLevel: mRow?.previous_maturity_level ?? null,
        differentiationClass: mRow?.differentiation_class || diff?.classification || 'PERFIL_GENERICO',
        profileVersion: p.profileVersion,
        isPriority15: p.isPriority15,
        priorityOrder: p.priorityOrder,
        proceduresCount: p.processing.procedures.length,
        scenariosPrepared: mRow ? Number(mRow.scenarios_prepared) : 7,
        scenariosUniqueExecuted: mRow ? Number(mRow.scenarios_unique_executed) : 0,
        scenariosAttemptsTotal: mRow ? Number(mRow.scenarios_attempts_total) : 0,
        scenariosApproved: mRow ? Number(mRow.scenarios_approved) : 0,
        scenariosFailed: mRow ? Number(mRow.scenarios_failed) : 0,
        scenariosPending: mRow ? Number(mRow.scenarios_pending) : 7,
        hasDeterministicEngine: p.hasDeterministicEngine,
        deterministicEngineKey: p.deterministicEngineKey,
        approvalPolicy: p.internalControl.approvalPolicy,
        riskLevel: p.internalControl.riskLevel,
        autonomyMax: p.internalControl.autonomyMax,
        evaluationState: evalStatus,
        latestScore0To100: mRow && mRow.human_score !== null ? Number(mRow.human_score) : null,
        latestClassification: mRow ? String(mRow.final_classification) : 'NAO_AVALIADO',
        nextRequirement: mRow ? String(mRow.next_requirement) : p.nextIntervention,
        effectiveExecutionCapacity: p.internalControl.effectiveExecutionCapacity,
        documentsProduced: p.outputs.documentsProduced.slice(0, 3),
        coreCompetencies: p.competencies.core.slice(0, 3)
      }))
    });
  });

  // C. Ficha do Funcionário (+ estado oficial PostgreSQL + evidências + histórico + personalização RLS)
  router.get('/api/v1/competencies/profiles/:roleKey', async (req, res) => {
    const profile = getStructuredProfile(req.params.roleKey);
    if (!profile) {
      return res.status(404).json({ error: `Perfil profissional '${req.params.roleKey}' não encontrado.` });
    }
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();
    const diff = getProfileDifferentiation(profile.identity.roleKey) || null;

    let maturityState: DbMaturityRow | null = null;
    let tenantCustomization: Record<string, unknown> | null = null;
    let dbEvaluations: Array<Record<string, unknown>> = [];
    let maturityHistory: Array<Record<string, unknown>> = [];
    let trainingNeeds: Array<Record<string, unknown>> = [];
    let versions: Array<Record<string, unknown>> = [
      {
        version: profile.profileVersion,
        status: 'ACTIVE',
        changeSummary: 'Perfil estruturado versionado (AE-01.3.1 — motor real de maturidade)',
        changedBy: 'AE-01.3.1',
        createdAt: new Date().toISOString()
      }
    ];

    if (available && pool) {
      try {
        const mRes = await pool.query(`SELECT * FROM professional_maturity_state_global WHERE role_key = $1`, [profile.identity.roleKey]);
        maturityState = (mRes.rows[0] as DbMaturityRow) || null;
      } catch {}
      try {
        const vRes = await pool.query(
          `SELECT version, status, change_summary, changed_by, evidence_ref, created_at FROM professional_profile_versions WHERE role_key = $1 ORDER BY created_at DESC LIMIT 10`,
          [profile.identity.roleKey]
        );
        if (vRes.rows.length > 0) versions = vRes.rows;
      } catch {}
      if (tenantId) {
        try {
          const [cRes, eRes, tRes, hRes] = await Promise.all([
            pool.query(
              `SELECT id, tenant_id, role_key, base_version, custom_instructions, sector_override, custom_limits_note, version, updated_by, updated_at
               FROM tenant_profile_customizations WHERE tenant_id = $1 AND role_key = $2 AND active = true LIMIT 1`,
              [tenantId, profile.identity.roleKey]
            ),
            pool.query(
              `SELECT id, evaluation_layer, score_0_100, classification, critical_veto, veto_reasons_json, evidence_ref, evaluated_by, evaluated_at, profile_version
               FROM professional_evaluations_rel WHERE tenant_id = $1 AND role_key = $2 ORDER BY evaluated_at DESC LIMIT 20`,
              [tenantId, profile.identity.roleKey]
            ),
            pool.query(
              `SELECT id, gap_type, description, priority, recommendation, status, created_at
               FROM professional_training_needs_rel WHERE tenant_id = $1 AND role_key = $2 ORDER BY created_at DESC LIMIT 20`,
              [tenantId, profile.identity.roleKey]
            ),
            pool.query(
              `SELECT id, scope, previous_level, new_level, reason, evidence_ref, commit_sha, changed_by, changed_at
               FROM professional_maturity_history WHERE role_key = $1 AND (scope = 'GLOBAL_CATALOG' OR tenant_id = $2) ORDER BY changed_at DESC LIMIT 20`,
              [profile.identity.roleKey, tenantId]
            )
          ]);
          tenantCustomization = cRes.rows[0] || null;
          dbEvaluations = eRes.rows;
          trainingNeeds = tRes.rows;
          maturityHistory = hRes.rows;
        } catch {}
      }
    }

    const effectiveProfile = maturityState
      ? {
          ...profile,
          maturityLevel: maturityState.maturity_level,
          initialMaturityLevel: maturityState.previous_maturity_level || profile.initialMaturityLevel,
          nextIntervention: maturityState.next_requirement
        }
      : profile;

    return res.json({
      profile: effectiveProfile,
      maturityState,
      differentiation: diff,
      maturityHistory,
      tenantCustomization,
      evaluations: dbEvaluations,
      trainingNeeds,
      versions,
      knowledgeRules: PROFESSIONAL_KNOWLEDGE_CATALOG.filter(k => profile.competencies.knowledgeRuleIds.includes(k.id))
    });
  });

  // Evidências & histórico detalhado de execuções por funcionário (§27)
  router.get('/api/v1/competencies/profiles/:roleKey/evidence', async (req, res) => {
    const profile = getStructuredProfile(req.params.roleKey);
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) {
      return res.json({ roleKey: profile.identity.roleKey, globalRuns: [], tenantRuns: [], maturityHistory: [], evidenceRefs: [] });
    }
    const [gRuns, tRuns, hist, evRefs] = await Promise.all([
      pool.query(`SELECT run_id, scenario_id, execution_type, final_status, score_0_100, evidence_ref, commit_sha, attempt_number, finished_at FROM professional_scenario_runs_global WHERE role_key = $1 ORDER BY finished_at DESC LIMIT 100`, [profile.identity.roleKey]).catch(() => ({ rows: [] })),
      tenantId ? pool.query(`SELECT run_id, scenario_id, execution_type, final_status, score_0_100, evidence_ref, commit_sha, attempt_number, finished_at FROM professional_scenario_runs_tenant WHERE tenant_id = $1 AND role_key = $2 ORDER BY finished_at DESC LIMIT 100`, [tenantId, profile.identity.roleKey]).catch(() => ({ rows: [] })) : Promise.resolve({ rows: [] }),
      tenantId ? pool.query(`SELECT id, scope, previous_level, new_level, reason, evidence_ref, commit_sha, changed_by, changed_at FROM professional_maturity_history WHERE role_key = $1 AND (scope = 'GLOBAL_CATALOG' OR tenant_id = $2) ORDER BY changed_at DESC LIMIT 30`, [profile.identity.roleKey, tenantId]).catch(() => ({ rows: [] })) : Promise.resolve({ rows: [] }),
      tenantId ? pool.query(`SELECT id, evidence_type, storage_ref, sha256, metadata_json, created_at FROM professional_evaluation_evidence_rel WHERE tenant_id = $1 AND role_key = $2 ORDER BY created_at DESC LIMIT 50`, [tenantId, profile.identity.roleKey]).catch(() => ({ rows: [] })) : Promise.resolve({ rows: [] })
    ]);
    return res.json({
      roleKey: profile.identity.roleKey,
      globalRuns: gRuns.rows,
      tenantRuns: tRuns.rows,
      maturityHistory: hist.rows,
      evidenceRefs: evRefs.rows
    });
  });

  // Registo persistente de avaliação privada da empresa (isolada via RLS — §8, §28)
  router.post('/api/v1/competencies/profiles/:roleKey/evaluations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT: tenant_id obrigatório.' });
    const profile = getStructuredProfile(req.params.roleKey);
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) return res.status(503).json({ error: 'POSTGRES_UNAVAILABLE' });

    const auth = (req as unknown as { auth?: { user_id?: string } }).auth;
    const id = `eval_${randomUUID().slice(0, 12)}`;
    const layer = String(req.body?.evaluationLayer || 'L3_FUNCIONAL');
    const score = req.body?.score0To100 !== undefined && req.body?.score0To100 !== null ? Number(req.body.score0To100) : null;
    const classification = String(req.body?.classification || 'NAO_AVALIADO');
    const evidenceRef = req.body?.evidenceRef ? String(req.body.evidenceRef) : null;

    try {
      await pool.query(
        `INSERT INTO professional_evaluations_rel (id, tenant_id, role_key, profile_version, evaluation_layer, score_0_100, classification, evidence_ref, evaluated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, tenantId, profile.identity.roleKey, profile.profileVersion, layer, score, classification, evidenceRef, auth?.user_id || 'operator']
      );
      await pool.query(
        `INSERT INTO professional_maturity_history (id, scope, tenant_id, role_key, profile_version, previous_level, new_level, reason, evidence_ref, commit_sha, changed_by)
         VALUES ($1,'TENANT_PRIVATE',$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [`mhist_${randomUUID().slice(0, 12)}`, tenantId, profile.identity.roleKey, profile.profileVersion, profile.maturityLevel, profile.maturityLevel, `Avaliação privada (${layer}): ${classification}`, evidenceRef, process.env.IMPLEMENTATION_COMMIT || 'runtime', auth?.user_id || 'operator']
      );
      return res.status(201).json({ saved: true, id, tenantId, roleKey: profile.identity.roleKey, scope: 'TENANT_PRIVATE_RLS' });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao persistir avaliação privada.' });
    }
  });

  // Pesquisa paginada sobre os 3 500 cenários executados (§27)
  router.get('/api/v1/competencies/scenarios', async (req, res) => {
    const roleKey = String(req.query.roleKey || '').trim();
    const status = String(req.query.status || '').trim().toUpperCase();
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.max(1, Math.min(200, Number(req.query.pageSize || 50)));
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) return res.json({ total: 0, page, pageSize, scenarios: [] });

    const where: string[] = [];
    const params: unknown[] = [];
    if (roleKey) { params.push(roleKey); where.push(`role_key = $${params.length}`); }
    if (status) { params.push(status); where.push(`final_status = $${params.length}`); }
    const wSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt, rows] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cnt FROM professional_scenario_runs_global ${wSql}`, params).catch(() => ({ rows: [{ cnt: 0 }] })),
      pool.query(
        `SELECT run_id, scenario_id, role_key, execution_type, final_status, score_0_100, attempt_number, commit_sha, evidence_ref, finished_at
         FROM professional_scenario_runs_global ${wSql} ORDER BY scenario_id ASC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, (page - 1) * pageSize]
      ).catch(() => ({ rows: [] }))
    ]);
    return res.json({ total: Number(cnt.rows[0]?.cnt || 0), page, pageSize, scenarios: rows.rows });
  });

  // Personalização isolada por empresa
  router.put('/api/v1/competencies/profiles/:roleKey/customize', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT: tenant_id obrigatório.' });
    const profile = getStructuredProfile(req.params.roleKey);
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) return res.status(503).json({ error: 'POSTGRES_UNAVAILABLE' });

    const customInstructions = typeof req.body?.customInstructions === 'string' ? req.body.customInstructions.trim().slice(0, 4000) : '';
    const sectorOverride = typeof req.body?.sectorOverride === 'string' ? req.body.sectorOverride.trim().slice(0, 200) : null;
    const customLimitsNote = typeof req.body?.customLimitsNote === 'string' ? req.body.customLimitsNote.trim().slice(0, 500) : null;

    const auth = (req as unknown as { auth?: { user_id?: string; roles?: string[] } }).auth;
    const roles = (auth?.roles || []).map(r => String(r).toUpperCase());
    if (roles.length > 0 && !roles.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'MANAGER', 'PLATFORM_ADMIN'].includes(r))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas gestores ou administradores podem personalizar perfis da empresa.' });
    }
    const actor = auth?.user_id || 'authenticated_user';
    const id = `tpc_${tenantId}_${profile.identity.roleKey}`.slice(0, 120);
    const upRes = await pool.query(
      `INSERT INTO tenant_profile_customizations
         (id, tenant_id, role_key, base_version, custom_instructions, sector_override, custom_limits_note, updated_by, version, active, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, TRUE, NOW())
       ON CONFLICT (tenant_id, role_key) DO UPDATE SET
         custom_instructions = EXCLUDED.custom_instructions,
         sector_override = EXCLUDED.sector_override,
         custom_limits_note = EXCLUDED.custom_limits_note,
         updated_by = EXCLUDED.updated_by,
         version = tenant_profile_customizations.version + 1,
         active = TRUE,
         updated_at = NOW()
       RETURNING id, tenant_id, role_key, base_version, custom_instructions, sector_override, custom_limits_note, version, updated_by, updated_at`,
      [id, tenantId, profile.identity.roleKey, profile.profileVersion, customInstructions, sectorOverride, customLimitsNote, actor]
    );
    return res.json({ saved: true, scope: 'TENANT_ISOLATED_RLS', securityEscalationAllowed: false, customization: upRes.rows[0] });
  });

  // D. Procedimentos
  router.get('/api/v1/competencies/procedures', (req, res) => {
    const roleKey = String(req.query.roleKey || '').trim();
    const status = String(req.query.status || '').trim().toUpperCase();
    const limit = Math.max(1, Math.min(500, Number(req.query.limit || 200)));
    const profiles = roleKey
      ? [getStructuredProfile(roleKey)].filter((x): x is NonNullable<typeof x> => Boolean(x))
      : buildAll500StructuredProfiles();
    const procs = [];
    const byStatus: Record<string, number> = {};
    for (const p of profiles) {
      for (const pr of p.processing.procedures) {
        byStatus[pr.status] = (byStatus[pr.status] || 0) + 1;
        if (!status || pr.status === status) procs.push({ ...pr, departmentPt: p.identity.departmentPt, employeeNamePt: p.identity.namePt });
      }
    }
    return res.json({ totalProcedures: procs.length, byStatus, procedures: procs.slice(0, limit) });
  });

  // E. Avaliações (unified with DB maturity state)
  router.get('/api/v1/competencies/evaluations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();
    const dbMat = await loadMaturityStateMap();
    let rows: Array<Record<string, unknown>> = [];
    if (available && pool && tenantId) {
      try {
        const r = await pool.query(
          `SELECT id, role_key, profile_version, scenario_id, evaluation_layer, score_0_100, classification, critical_veto, veto_reasons_json, evidence_ref, evaluated_by, evaluated_at
           FROM professional_evaluations_rel WHERE tenant_id = $1 ORDER BY evaluated_at DESC LIMIT 100`,
          [tenantId]
        );
        rows = r.rows;
      } catch {}
    }
    const p15 = getPriority15Profiles();
    return res.json({
      evaluations: rows,
      priority15Summary: p15.map(p => {
        const m = dbMat.get(p.identity.roleKey);
        return {
          roleKey: p.identity.roleKey,
          labelPt: p.priorityLabelPt,
          maturityLevel: m ? String(m.maturity_level) : p.maturityLevel,
          scenariosUniqueExecuted: m ? Number(m.scenarios_unique_executed) : 0,
          scenariosApproved: m ? Number(m.scenarios_approved) : 0,
          latestScore0To100: m && m.human_score !== null ? Number(m.human_score) : null,
          latestClassification: m ? String(m.final_classification) : 'NAO_AVALIADO',
          layerStatus: p.evaluation.layerStatus
        };
      }),
      notePt: 'Sem avaliações L4 (IA real) ou L5 (revisão humana) registadas: todos os perfis mantêm classificação NAO_AVALIADO na avaliação profissional final.'
    });
  });

  // F. Comparação até 4 profissionais (unified with DB maturity state)
  router.get('/api/v1/competencies/compare', async (req, res) => {
    const raw = String(req.query.roles || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 4);
    const dbMat = await loadMaturityStateMap();
    const compared = raw
      .map(rk => getStructuredProfile(rk))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map(p => {
        const m = dbMat.get(p.identity.roleKey);
        return {
          roleKey: p.identity.roleKey,
          id: p.identity.id,
          namePt: p.identity.namePt,
          departmentPt: p.identity.departmentPt,
          specialty: p.identity.specialty,
          maturityLevel: m ? String(m.maturity_level) : p.maturityLevel,
          differentiationClass: m?.differentiation_class || getProfileDifferentiation(p.identity.roleKey)?.classification || 'PERFIL_GENERICO',
          profileVersion: p.profileVersion,
          coreCompetencies: p.competencies.core,
          proceduresCount: p.processing.procedures.length,
          proceduresSample: p.processing.procedures.slice(0, 5).map(pr => pr.name),
          scenariosUniqueExecuted: m ? Number(m.scenarios_unique_executed) : 0,
          scenariosApproved: m ? Number(m.scenarios_approved) : 0,
          documentsProduced: p.outputs.documentsProduced,
          requiredTools: p.competencies.requiredTools,
          availableTools: p.competencies.availableTools,
          knownLimitations: p.competencies.knownLimitations,
          approvalPolicy: p.internalControl.approvalPolicy,
          autonomyMax: p.internalControl.autonomyMax,
          riskLevel: p.internalControl.riskLevel,
          latestScore0To100: m && m.human_score !== null ? Number(m.human_score) : null,
          latestClassification: m ? String(m.final_classification) : 'NAO_AVALIADO'
        };
      });
    return res.json({ count: compared.length, maxAllowed: 4, compared });
  });

  // G. Necessidades de Formação
  router.get('/api/v1/competencies/training-needs', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();
    let dbNeeds: Array<Record<string, unknown>> = [];
    if (available && pool && tenantId) {
      try {
        const r = await pool.query(
          `SELECT id, role_key, gap_type, description, priority, recommendation, status, created_at
           FROM professional_training_needs_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`,
          [tenantId]
        );
        dbNeeds = r.rows;
      } catch {}
    }
    const catalogGaps = getPriority15Profiles().map(p => ({
      id: `gap_${p.identity.roleKey}`,
      role_key: p.identity.roleKey,
      labelPt: p.priorityLabelPt,
      gap_type: 'VALIDACAO_IA_REAL_E_HUMANA',
      description: p.pendingRequirements.join(' | '),
      priority: 'ALTA',
      recommendation: p.nextIntervention,
      status: 'ABERTA'
    }));
    return res.json({ count: dbNeeds.length + catalogGaps.length, trainingNeeds: [...dbNeeds, ...catalogGaps] });
  });

  // H. Qualidade Documental
  router.get('/api/v1/competencies/documents-quality', (_req, res) => {
    const p15 = getPriority15Profiles();
    return res.json({
      supportedFormats: ['PDF', 'DOCX', 'XLSX', 'TXT'],
      criteria: [
        'Cabeçalho coerente e identificação da empresa',
        'Versão do documento e estado de aprovação explícitos',
        'Formatação monetária angolana (1 000,00 Kz)',
        'Excel com valores numéricos reais, fórmulas vivas, autoFilter e larguras adequadas',
        'Preservação integral de acentos portugueses (UTF-8)'
      ],
      matrixByPriority15: p15.map(p => ({
        roleKey: p.identity.roleKey,
        labelPt: p.priorityLabelPt,
        produced: p.outputs.documentsProduced,
        analyzed: p.outputs.documentsAnalyzed,
        requiringHumanSignature: p.outputs.documentsRequiringHumanSignature
      }))
    });
  });

  router.post('/api/v1/competencies/intake/check', (req, res) => {
    const roleKey = String(req.body?.roleKey || '');
    if (!roleKey || !getStructuredProfile(roleKey)) return res.status(400).json({ error: 'roleKey válido obrigatório.' });
    return res.json(evaluateTaskInformationIntake({
      roleKey,
      procedureId: req.body?.procedureId || null,
      instruction: String(req.body?.instruction || ''),
      structuredData: req.body?.structuredData || null,
      attachments: req.body?.attachments || null,
      conversationHistory: req.body?.conversationHistory || null,
      companyConfig: req.body?.companyConfig || null
    }));
  });

  router.post('/api/v1/competencies/deterministic/evaluate', (req, res) => {
    const engine = String(req.body?.engine || '').toUpperCase();
    const payload = req.body?.payload || {};
    try {
      let result: unknown;
      if (engine === 'ACCOUNTING_BATCH') result = runAccountingBatchEngine(payload.documents || [], payload.options);
      else if (engine === 'BANK_RECONCILIATION') result = runBankReconciliationEngine(payload);
      else if (engine === 'COLLECTIONS_AGING') result = runCollectionsAgingEngine(payload);
      else if (engine === 'INVENTORY_STOCK') result = runInventoryStockEngine(payload);
      else if (engine === 'FINANCIAL_ANALYSIS') result = runFinancialAnalysisEngine(payload);
      else if (engine === 'PROCUREMENT_COMPARISON') result = runProcurementComparisonEngine(payload.quotes || []);
      else if (engine === 'PAYROLL_INSS') result = runPayrollContributionEngine(payload);
      else if (engine === 'PAYROLL_BATCH') result = runPayrollBatchEngine(payload);
      else if (engine === 'COMMERCIAL_MARGIN') result = runCommercialMarginEngine(payload);
      else if (engine === 'PROJECT_EVM') result = runProjectEvmEngine(payload);
      else if (engine === 'AUDIT_SAMPLE') result = runAuditSampleEngine(payload);
      else return res.status(400).json({ error: `Motor determinístico não suportado: ${engine}` });
      return res.json({ id: `det_${randomUUID().slice(0, 10)}`, engine, executionMode: 'DETERMINISTICO', result });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Erro no cálculo determinístico.' });
    }
  });

  return router;
}
