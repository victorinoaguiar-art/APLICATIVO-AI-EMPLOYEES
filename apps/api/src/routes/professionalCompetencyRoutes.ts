import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import {
  buildAll500StructuredProfiles,
  getStructuredProfile,
  getPriority15Profiles,
  analyzeIntraDepartmentOverlaps,
  DEPARTMENT_SPECS_44,
  PROFESSIONAL_KNOWLEDGE_CATALOG,
  PRIORITY_15_ROLE_KEYS,
  PROFILE_SCHEMA_VERSION,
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
  runCommercialMarginEngine,
  runProjectEvmEngine,
  runAuditSampleEngine
} from '../services/deterministicProfessionEngines.js';

export function createProfessionalCompetencyRouter(): Router {
  const router = Router();

  // A. Visão Geral
  router.get('/api/v1/competencies/overview', async (req, res) => {
    const profiles = buildAll500StructuredProfiles();
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();

    const byMaturity: Record<string, number> = { EP0: 0, EP1: 0, EP2: 0, EP3: 0, EP4: 0, EP5: 0 };
    let validCount = 0;
    let incompleteCount = 0;
    let totalProcedures = 0;
    let withDeterministicEngine = 0;
    let withLimitations = 0;
    let evaluatedProfessionally = 0;
    let notEvaluated = 0;

    for (const p of profiles) {
      byMaturity[p.maturityLevel] = (byMaturity[p.maturityLevel] || 0) + 1;
      if (validateProfessionalProfile(p).valid) validCount++;
      else incompleteCount++;
      totalProcedures += p.processing.procedures.length;
      if (p.hasDeterministicEngine) withDeterministicEngine++;
      if (p.competencies.knownLimitations.length > 0) withLimitations++;
      if (p.evaluation.latestScore0To100 !== null) evaluatedProfessionally++;
      else notEvaluated++;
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

    return res.json({
      profileSchemaVersion: PROFILE_SCHEMA_VERSION,
      totalProfiles: profiles.length,
      totalDepartments: Object.keys(DEPARTMENT_SPECS_44).length,
      specializedProfiles: validCount,
      incompleteProfiles: incompleteCount,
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
      overlapPairsDetected: overlaps.length,
      knowledgeRulesCount: PROFESSIONAL_KNOWLEDGE_CATALOG.length,
      realAiEvaluatedCount: 0,
      humanCertifiedCount: 0,
      statusNoticePt:
        'Perfis disponíveis e especializados (EP2) não equivalem a certificação profissional (EP4/EP5), que permanece pendente de avaliação com IA real autorizada e revisão humana.'
    });
  });

  // B. Catálogo Profissional (pesquisa & filtros completos)
  router.get('/api/v1/competencies/catalog', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const department = String(req.query.department || '').trim().toLowerCase();
    const competency = String(req.query.competency || '').trim().toLowerCase();
    const sector = String(req.query.sector || '').trim().toLowerCase();
    const specialty = String(req.query.specialty || '').trim().toLowerCase();
    const workType = String(req.query.workType || '').trim().toLowerCase();
    const docFilter = String(req.query.document || '').trim().toLowerCase();
    const toolFilter = String(req.query.tool || '').trim().toLowerCase();
    const maturityLevel = String(req.query.maturityLevel || '').trim().toUpperCase();
    const priorityOnly = String(req.query.priorityOnly || '') === 'true';
    const limit = Math.max(1, Math.min(500, Number(req.query.limit || 200)));

    let list = buildAll500StructuredProfiles();

    if (priorityOnly) list = list.filter(p => p.isPriority15);
    if (maturityLevel) list = list.filter(p => p.maturityLevel === maturityLevel);
    if (department) list = list.filter(p => p.identity.department.toLowerCase() === department || p.identity.departmentPt.toLowerCase().includes(department));
    if (q) {
      list = list.filter(p =>
        p.identity.namePt.toLowerCase().includes(q) ||
        p.identity.originalName.toLowerCase().includes(q) ||
        p.identity.roleKey.toLowerCase().includes(q) ||
        p.identity.specialty.toLowerCase().includes(q) ||
        p.identity.departmentPt.toLowerCase().includes(q)
      );
    }
    if (competency) {
      list = list.filter(p =>
        [...p.competencies.core, ...p.competencies.complementary, ...p.competencies.requiredKnowledge]
          .some(c => c.toLowerCase().includes(competency))
      );
    }
    if (sector) {
      list = list.filter(p => p.identity.applicableSectors.some(s => s.toLowerCase().includes(sector)));
    }
    if (specialty) {
      list = list.filter(p => p.identity.specialty.toLowerCase().includes(specialty));
    }
    if (workType) {
      list = list.filter(p => p.processing.procedures.some(pr => pr.name.toLowerCase().includes(workType)));
    }
    if (docFilter) {
      list = list.filter(p => p.outputs.documentsProduced.some(d => d.toLowerCase().includes(docFilter)));
    }
    if (toolFilter) {
      list = list.filter(p => p.competencies.requiredTools.some(t => t.toLowerCase().includes(toolFilter)));
    }

    return res.json({
      totalMatched: list.length,
      departments: Object.values(DEPARTMENT_SPECS_44).map(d => ({ key: d.department, labelPt: d.departmentPt })).sort((a, b) => a.labelPt.localeCompare(b.labelPt)),
      profiles: list.slice(0, limit).map(p => ({
        id: p.identity.id,
        roleKey: p.identity.roleKey,
        namePt: p.identity.namePt,
        department: p.identity.department,
        departmentPt: p.identity.departmentPt,
        specialty: p.identity.specialty,
        maturityLevel: p.maturityLevel,
        profileVersion: p.profileVersion,
        isPriority15: p.isPriority15,
        priorityOrder: p.priorityOrder,
        proceduresCount: p.processing.procedures.length,
        hasDeterministicEngine: p.hasDeterministicEngine,
        deterministicEngineKey: p.deterministicEngineKey,
        approvalPolicy: p.internalControl.approvalPolicy,
        riskLevel: p.internalControl.riskLevel,
        autonomyMax: p.internalControl.autonomyMax,
        latestScore0To100: p.evaluation.latestScore0To100,
        latestClassification: p.evaluation.latestClassification,
        effectiveExecutionCapacity: p.internalControl.effectiveExecutionCapacity,
        documentsProduced: p.outputs.documentsProduced.slice(0, 3),
        coreCompetencies: p.competencies.core.slice(0, 3)
      }))
    });
  });

  // C. Ficha do Funcionário (+ personalização isolada da empresa + avaliações + versões)
  router.get('/api/v1/competencies/profiles/:roleKey', async (req, res) => {
    const profile = getStructuredProfile(req.params.roleKey);
    if (!profile) {
      return res.status(404).json({ error: `Perfil profissional '${req.params.roleKey}' não encontrado.` });
    }
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();

    let tenantCustomization: Record<string, unknown> | null = null;
    let dbEvaluations: Array<Record<string, unknown>> = [];
    let trainingNeeds: Array<Record<string, unknown>> = [];
    let versions: Array<Record<string, unknown>> = [
      {
        version: profile.profileVersion,
        status: 'ACTIVE',
        changeSummary: 'Perfil estruturado AE-01.3 (secções A–H e procedimentos especializados)',
        changedBy: 'AE-01.3',
        createdAt: '2026-12-26T00:00:00Z'
      }
    ];

    if (available && pool && tenantId) {
      try {
        const [cRes, eRes, tRes, vRes] = await Promise.all([
          pool.query(
            `SELECT id, tenant_id, role_key, base_version, custom_instructions, sector_override, custom_limits_note, version, updated_by, updated_at
             FROM tenant_profile_customizations
             WHERE tenant_id = $1 AND role_key = $2 AND active = true LIMIT 1`,
            [tenantId, profile.identity.roleKey]
          ),
          pool.query(
            `SELECT id, evaluation_layer, score_0_100, classification, critical_veto, veto_reasons_json, evidence_ref, evaluated_by, evaluated_at, profile_version
             FROM professional_evaluations_rel
             WHERE tenant_id = $1 AND role_key = $2
             ORDER BY evaluated_at DESC LIMIT 20`,
            [tenantId, profile.identity.roleKey]
          ),
          pool.query(
            `SELECT id, gap_type, description, priority, recommendation, status, created_at
             FROM professional_training_needs_rel
             WHERE tenant_id = $1 AND role_key = $2
             ORDER BY created_at DESC LIMIT 20`,
            [tenantId, profile.identity.roleKey]
          ),
          pool.query(
            `SELECT version, status, change_summary, changed_by, evidence_ref, created_at
             FROM professional_profile_versions
             WHERE role_key = $1
             ORDER BY created_at DESC LIMIT 10`,
            [profile.identity.roleKey]
          )
        ]);
        tenantCustomization = cRes.rows[0] || null;
        dbEvaluations = eRes.rows;
        trainingNeeds = tRes.rows;
        if (vRes.rows.length > 0) versions = vRes.rows;
      } catch {
        // Non-fatal
      }
    }

    return res.json({
      profile,
      tenantCustomization,
      evaluations: dbEvaluations,
      trainingNeeds,
      versions,
      knowledgeRules: PROFESSIONAL_KNOWLEDGE_CATALOG.filter(k => profile.competencies.knowledgeRuleIds.includes(k.id))
    });
  });

  // Personalização isolada por empresa (NUNCA altera o catálogo global de outras empresas!)
  router.put('/api/v1/competencies/profiles/:roleKey/customize', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT: tenant_id obrigatório.' });
    }
    const profile = getStructuredProfile(req.params.roleKey);
    if (!profile) {
      return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    }
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) {
      return res.status(503).json({ error: 'POSTGRES_UNAVAILABLE' });
    }

    const customInstructions = typeof req.body?.customInstructions === 'string'
      ? req.body.customInstructions.trim().slice(0, 4000)
      : '';
    const sectorOverride = typeof req.body?.sectorOverride === 'string'
      ? req.body.sectorOverride.trim().slice(0, 200)
      : null;
    const customLimitsNote = typeof req.body?.customLimitsNote === 'string'
      ? req.body.customLimitsNote.trim().slice(0, 500)
      : null;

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

    return res.json({
      saved: true,
      scope: 'TENANT_ISOLATED_RLS',
      securityEscalationAllowed: false,
      customization: upRes.rows[0]
    });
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
        if (!status || pr.status === status) {
          procs.push({ ...pr, departmentPt: p.identity.departmentPt, employeeNamePt: p.identity.namePt });
        }
      }
    }

    return res.json({
      totalProcedures: procs.length,
      byStatus,
      procedures: procs.slice(0, limit)
    });
  });

  // E. Avaliações
  router.get('/api/v1/competencies/evaluations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    const { available, pool } = getSecurityControlServices();
    let rows: Array<Record<string, unknown>> = [];
    if (available && pool && tenantId) {
      try {
        const r = await pool.query(
          `SELECT id, role_key, profile_version, scenario_id, evaluation_layer, score_0_100, classification, critical_veto, veto_reasons_json, evidence_ref, evaluated_by, evaluated_at
           FROM professional_evaluations_rel
           WHERE tenant_id = $1
           ORDER BY evaluated_at DESC LIMIT 100`,
          [tenantId]
        );
        rows = r.rows;
      } catch {
        rows = [];
      }
    }
    const p15 = getPriority15Profiles();
    return res.json({
      evaluations: rows,
      priority15Summary: p15.map(p => ({
        roleKey: p.identity.roleKey,
        labelPt: p.priorityLabelPt,
        maturityLevel: p.maturityLevel,
        latestScore0To100: p.evaluation.latestScore0To100,
        latestClassification: p.evaluation.latestClassification,
        layerStatus: p.evaluation.layerStatus
      })),
      notePt: 'Sem avaliações L4 (IA real) ou L5 (revisão humana) registadas: todos os perfis mantêm classificação NAO_AVALIADO na avaliação profissional final.'
    });
  });

  // F. Comparação até 4 profissionais
  router.get('/api/v1/competencies/compare', (req, res) => {
    const raw = String(req.query.roles || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 4);
    const compared = raw
      .map(rk => getStructuredProfile(rk))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map(p => ({
        roleKey: p.identity.roleKey,
        id: p.identity.id,
        namePt: p.identity.namePt,
        departmentPt: p.identity.departmentPt,
        specialty: p.identity.specialty,
        maturityLevel: p.maturityLevel,
        profileVersion: p.profileVersion,
        coreCompetencies: p.competencies.core,
        proceduresCount: p.processing.procedures.length,
        proceduresSample: p.processing.procedures.slice(0, 5).map(pr => pr.name),
        documentsProduced: p.outputs.documentsProduced,
        requiredTools: p.competencies.requiredTools,
        availableTools: p.competencies.availableTools,
        knownLimitations: p.competencies.knownLimitations,
        approvalPolicy: p.internalControl.approvalPolicy,
        autonomyMax: p.internalControl.autonomyMax,
        riskLevel: p.internalControl.riskLevel,
        latestScore0To100: p.evaluation.latestScore0To100,
        latestClassification: p.evaluation.latestClassification
      }));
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
           FROM professional_training_needs_rel
           WHERE tenant_id = $1
           ORDER BY created_at DESC LIMIT 100`,
          [tenantId]
        );
        dbNeeds = r.rows;
      } catch {
        dbNeeds = [];
      }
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
    return res.json({
      count: dbNeeds.length + catalogGaps.length,
      trainingNeeds: [...dbNeeds, ...catalogGaps]
    });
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

  // Motor de recolha inteligente (API)
  router.post('/api/v1/competencies/intake/check', (req, res) => {
    const roleKey = String(req.body?.roleKey || '');
    if (!roleKey || !getStructuredProfile(roleKey)) {
      return res.status(400).json({ error: 'roleKey válido obrigatório.' });
    }
    const assessment = evaluateTaskInformationIntake({
      roleKey,
      procedureId: req.body?.procedureId || null,
      instruction: String(req.body?.instruction || ''),
      structuredData: req.body?.structuredData || null,
      attachments: req.body?.attachments || null,
      conversationHistory: req.body?.conversationHistory || null,
      companyConfig: req.body?.companyConfig || null
    });
    return res.json(assessment);
  });

  // Execução de motores determinísticos prioritários (sem IA paga)
  router.post('/api/v1/competencies/deterministic/evaluate', (req, res) => {
    const engine = String(req.body?.engine || '').toUpperCase();
    const payload = req.body?.payload || {};
    try {
      let result: unknown;
      if (engine === 'ACCOUNTING_BATCH') result = runAccountingBatchEngine(payload.documents || []);
      else if (engine === 'BANK_RECONCILIATION') result = runBankReconciliationEngine(payload);
      else if (engine === 'COLLECTIONS_AGING') result = runCollectionsAgingEngine(payload);
      else if (engine === 'INVENTORY_STOCK') result = runInventoryStockEngine(payload);
      else if (engine === 'FINANCIAL_ANALYSIS') result = runFinancialAnalysisEngine(payload);
      else if (engine === 'PROCUREMENT_COMPARISON') result = runProcurementComparisonEngine(payload.quotes || []);
      else if (engine === 'PAYROLL_INSS') result = runPayrollContributionEngine(payload);
      else if (engine === 'COMMERCIAL_MARGIN') result = runCommercialMarginEngine(payload);
      else if (engine === 'PROJECT_EVM') result = runProjectEvmEngine(payload);
      else if (engine === 'AUDIT_SAMPLE') result = runAuditSampleEngine(payload);
      else {
        return res.status(400).json({ error: `Motor determinístico não suportado: ${engine}` });
      }
      return res.json({ id: `det_${randomUUID().slice(0, 10)}`, engine, executionMode: 'DETERMINISTICO', result });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Erro no cálculo determinístico.' });
    }
  });

  return router;
}
