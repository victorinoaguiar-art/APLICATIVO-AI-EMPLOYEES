import { Router } from 'express';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  createMemoryEntry,
  listMemoryEntries,
  retrieveRelevantMemories,
  updateMemoryEntry,
  setMemoryStatus,
  getMemoryHistoryAndUsage,
  exportTenantMemories
} from '../services/memoryService.js';
import {
  createLearningProposal,
  listLearningProposals,
  reviewLearningProposal,
  revertLearningProposal,
  recordLearningOutcome
} from '../services/learningService.js';
import {
  uploadTrainingMaterial,
  listTrainingMaterials,
  searchTrainingPassages,
  createTrainingProgram,
  completeTrainingProgramEvaluation,
  listTrainingPrograms
} from '../services/trainingCenterService.js';
import {
  createEvaluationSchedule,
  listEvaluationSchedules,
  createProgressiveSpecialization,
  listProgressiveSpecializations,
  evaluatePreTaskLimitations,
  recordCitations,
  listCitationsForTask,
  upsertCommunicationProfile,
  getCommunicationProfile
} from '../services/intelligenceControlService.js';

function getActor(req: unknown): string {
  const r = req as { auth?: { user_id?: string } };
  return r.auth?.user_id || 'authenticated_user';
}

function isApproverOrAdmin(roles: string[]): boolean {
  const up = roles.map(r => String(r).toUpperCase());
  if (!up.length) return false;
  return up.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'APPROVER', 'MANAGER', 'PLATFORM_ADMIN'].includes(r));
}

export function createIntelligenceRouter(): Router {
  const router = Router();

  // === M01 — Memória Permanente ===
  router.get('/api/v1/memory', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const items = await listMemoryEntries({
        tenantId,
        scopeType: req.query.scopeType ? String(req.query.scopeType) : undefined,
        scopeId: req.query.scopeId ? String(req.query.scopeId) : undefined,
        category: req.query.category ? String(req.query.category) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 50
      });
      return res.json({ count: items.length, items });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'MEMORY_ERROR' });
    }
  });

  router.post('/api/v1/memory', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const entry = await createMemoryEntry({
        tenantId,
        scopeType: req.body?.scopeType || 'COMPANY',
        scopeId: req.body?.scopeId || tenantId,
        category: req.body?.category || 'BUSINESS_RULES',
        title: String(req.body?.title || ''),
        content: String(req.body?.content || ''),
        tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
        sourceRef: req.body?.sourceRef || null,
        evidenceRefs: Array.isArray(req.body?.evidenceRefs) ? req.body.evidenceRefs : [],
        retentionPolicy: req.body?.retentionPolicy,
        effectiveFrom: req.body?.effectiveFrom || null,
        expiresAt: req.body?.expiresAt || null,
        actorId: getActor(req)
      });
      return res.status(201).json({ saved: true, entry });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'MEMORY_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/memory/retrieve', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await retrieveRelevantMemories({
        tenantId,
        query: String(req.body?.query || ''),
        roleKey: req.body?.roleKey,
        department: req.body?.department,
        clientId: req.body?.clientId,
        projectId: req.body?.projectId,
        conversationId: req.body?.conversationId,
        taskId: req.body?.taskId,
        maxItems: req.body?.maxItems,
        logUsage: Boolean(req.body?.logUsage)
      });
      return res.json(result);
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'MEMORY_RETRIEVE_ERROR' });
    }
  });

  router.get('/api/v1/memory/export', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json(await exportTenantMemories(tenantId, getActor(req)));
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'MEMORY_EXPORT_ERROR' });
    }
  });

  router.get('/api/v1/memory/:id/history', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json(await getMemoryHistoryAndUsage(tenantId, req.params.id));
    } catch (err) {
      return res.status(404).json({ error: err instanceof Error ? err.message : 'MEMORY_HISTORY_ERROR' });
    }
  });

  router.put('/api/v1/memory/:id', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem rectificar memórias empresariais.' });
    }
    try {
      const updated = await updateMemoryEntry({
        tenantId,
        memoryId: req.params.id,
        title: req.body?.title,
        content: req.body?.content,
        reason: String(req.body?.reason || 'Rectificação autorizada'),
        action: req.body?.action === 'UPDATED' ? 'UPDATED' : 'RECTIFIED',
        actorId: getActor(req)
      });
      return res.json({ updated: true, entry: updated });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'MEMORY_UPDATE_ERROR' });
    }
  });

  router.post('/api/v1/memory/:id/status', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem revogar/eliminar/reactivar memórias.' });
    }
    const status = String(req.body?.status || '').toUpperCase();
    if (!['REVOKED', 'DELETED', 'ACTIVE'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido (REVOKED, DELETED, ACTIVE).' });
    }
    try {
      const entry = await setMemoryStatus({
        tenantId,
        memoryId: req.params.id,
        status: status as 'REVOKED' | 'DELETED' | 'ACTIVE',
        reason: String(req.body?.reason || status),
        actorId: getActor(req)
      });
      return res.json({ updated: true, entry });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'MEMORY_STATUS_ERROR' });
    }
  });

  // === M02 — Aprendizagem por Correcções ===
  router.get('/api/v1/learning/proposals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const proposals = await listLearningProposals(tenantId, {
        roleKey: req.query.roleKey ? String(req.query.roleKey) : undefined,
        status: req.query.status ? String(req.query.status) : undefined
      });
      return res.json({ count: proposals.length, proposals });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'LEARNING_LIST_ERROR' });
    }
  });

  router.post('/api/v1/learning/proposals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createLearningProposal({
        tenantId,
        roleKey: String(req.body?.roleKey || 'accounting_assistant'),
        taskId: req.body?.taskId || null,
        conversationId: req.body?.conversationId || null,
        applicationScope: req.body?.applicationScope || 'EMPLOYEE',
        scopeRef: req.body?.scopeRef || null,
        originalOutputExcerpt: String(req.body?.originalOutputExcerpt || ''),
        correctedContent: String(req.body?.correctedContent || ''),
        rationale: String(req.body?.rationale || ''),
        domainConditions: req.body?.domainConditions || {},
        effectiveFrom: req.body?.effectiveFrom || null,
        expiresAt: req.body?.expiresAt || null,
        actorId: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'LEARNING_CREATE_ERROR';
      return res.status(msg.startsWith('SECURITY_POLICY_VIOLATION') ? 403 : 400).json({ error: msg });
    }
  });

  router.post('/api/v1/learning/proposals/:id/review', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem aprovar/rejeitar regras de aprendizagem.' });
    }
    try {
      const result = await reviewLearningProposal({
        tenantId,
        proposalId: req.params.id,
        decision: String(req.body?.decision || '').toUpperCase() === 'REJECTED' ? 'REJECTED' : 'APPROVED',
        actorId: getActor(req),
        allowSupersedeConflicts: Boolean(req.body?.allowSupersedeConflicts)
      });
      return res.json(result);
    } catch (err) {
      return res.status(409).json({ error: err instanceof Error ? err.message : 'LEARNING_REVIEW_ERROR' });
    }
  });

  router.post('/api/v1/learning/proposals/:id/revert', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem reverter aprendizagem.' });
    }
    try {
      const proposal = await revertLearningProposal({
        tenantId,
        proposalId: req.params.id,
        reason: String(req.body?.reason || 'Reversão solicitada'),
        actorId: getActor(req)
      });
      return res.json({ reverted: true, proposal });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'LEARNING_REVERT_ERROR' });
    }
  });

  router.post('/api/v1/learning/proposals/:id/outcome', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const updated = await recordLearningOutcome({
        tenantId,
        proposalId: req.params.id,
        positive: Boolean(req.body?.positive)
      });
      return res.json({ recorded: true, proposal: updated });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'LEARNING_OUTCOME_ERROR' });
    }
  });

  // === M03 — Centro de Formação ===
  router.get('/api/v1/training/materials', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const materials = await listTrainingMaterials(tenantId, req.query.status ? String(req.query.status) : undefined);
      return res.json({ count: materials.length, materials });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'TRAINING_LIST_ERROR' });
    }
  });

  router.post('/api/v1/training/materials', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await uploadTrainingMaterial({
        tenantId,
        title: String(req.body?.title || ''),
        materialType: String(req.body?.materialType || 'TXT'),
        fileName: req.body?.fileName,
        mimeType: req.body?.mimeType,
        sizeBytes: req.body?.sizeBytes,
        contentText: String(req.body?.contentText || ''),
        sourceLabel: req.body?.sourceLabel,
        permissions: req.body?.permissions,
        effectiveDate: req.body?.effectiveDate || null,
        expiresAt: req.body?.expiresAt || null,
        actorId: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'TRAINING_UPLOAD_ERROR' });
    }
  });

  router.get('/api/v1/training/search', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const passages = await searchTrainingPassages(tenantId, String(req.query.q || ''), Number(req.query.limit || 5));
      return res.json({ count: passages.length, mechanism: 'KNOWLEDGE_RETRIEVAL_RAG', passages });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'TRAINING_SEARCH_ERROR' });
    }
  });

  router.get('/api/v1/training/programs', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const programs = await listTrainingPrograms(tenantId, req.query.roleKey ? String(req.query.roleKey) : undefined);
      return res.json({ count: programs.length, programs });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'TRAINING_PROG_ERROR' });
    }
  });

  router.post('/api/v1/training/programs', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createTrainingProgram({
        tenantId,
        roleKey: String(req.body?.roleKey || 'accounting_assistant'),
        title: String(req.body?.title || ''),
        objectives: Array.isArray(req.body?.objectives) ? req.body.objectives : [],
        materialIds: Array.isArray(req.body?.materialIds) ? req.body.materialIds : [],
        expectedCompetencies: Array.isArray(req.body?.expectedCompetencies) ? req.body.expectedCompetencies : [],
        exercises: Array.isArray(req.body?.exercises) ? req.body.exercises : [],
        initialScore: req.body?.initialScore ?? null,
        actorId: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'TRAINING_PROG_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/training/programs/:id/complete', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const program = await completeTrainingProgramEvaluation({
        tenantId,
        programId: req.params.id,
        finalScore: Number(req.body?.finalScore ?? 0),
        needsReview: Boolean(req.body?.needsReview),
        actorId: getActor(req)
      });
      return res.json({ completed: true, program });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'TRAINING_PROG_COMPLETE_ERROR' });
    }
  });

  // === M04 — Avaliações Periódicas ===
  router.get('/api/v1/intelligence/evaluation-schedules', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const schedules = await listEvaluationSchedules(tenantId, req.query.roleKey ? String(req.query.roleKey) : undefined);
      return res.json({ count: schedules.length, schedules });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'EVAL_SCHED_ERROR' });
    }
  });

  router.post('/api/v1/intelligence/evaluation-schedules', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const schedule = await createEvaluationSchedule({
        tenantId,
        roleKey: String(req.body?.roleKey || 'accounting_assistant'),
        competencyFocus: req.body?.competencyFocus,
        scenarioIds: Array.isArray(req.body?.scenarioIds) ? req.body.scenarioIds : [],
        cadence: req.body?.cadence || 'MONTHLY',
        actorId: getActor(req)
      });
      return res.status(201).json({ saved: true, schedule });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'EVAL_SCHED_CREATE_ERROR' });
    }
  });

  // === M05 — Especializações Progressivas ===
  router.get('/api/v1/intelligence/specializations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const specializations = await listProgressiveSpecializations(tenantId, req.query.roleKey ? String(req.query.roleKey) : undefined);
      return res.json({ count: specializations.length, specializations });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'SPEC_LIST_ERROR' });
    }
  });

  router.post('/api/v1/intelligence/specializations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createProgressiveSpecialization({
        tenantId,
        baseRoleKey: String(req.body?.baseRoleKey || ''),
        label: String(req.body?.label || ''),
        sector: req.body?.sector,
        activity: req.body?.activity,
        country: req.body?.country || 'AO',
        companyType: req.body?.companyType,
        complexityLevel: req.body?.complexityLevel || 'MEDIA',
        proceduresFocus: Array.isArray(req.body?.proceduresFocus) ? req.body.proceduresFocus : [],
        knowledgeArea: req.body?.knowledgeArea,
        evidenceRefs: Array.isArray(req.body?.evidenceRefs) ? req.body.evidenceRefs : [],
        actorId: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'SPEC_CREATE_ERROR' });
    }
  });

  // === M06 — Avaliação Prévia de Limitações ===
  router.post('/api/v1/intelligence/limitations/check', (req, res) => {
    return res.json(evaluatePreTaskLimitations({
      roleKey: String(req.body?.roleKey || 'accounting_assistant'),
      instruction: String(req.body?.instruction || ''),
      structuredData: req.body?.structuredData || null,
      availableTools: Array.isArray(req.body?.availableTools) ? req.body.availableTools : undefined,
      companyConfig: req.body?.companyConfig || null
    }));
  });

  // === M07 — Fundamentação e Citações ===
  router.get('/api/v1/intelligence/citations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const citations = await listCitationsForTask(
        tenantId,
        req.query.taskId ? String(req.query.taskId) : undefined,
        req.query.roleKey ? String(req.query.roleKey) : undefined
      );
      return res.json({ count: citations.length, citations });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'CIT_LIST_ERROR' });
    }
  });

  router.post('/api/v1/intelligence/citations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const saved = await recordCitations({
        tenantId,
        taskId: req.body?.taskId || null,
        roleKey: String(req.body?.roleKey || 'accounting_assistant'),
        citations: Array.isArray(req.body?.citations) ? req.body.citations : []
      });
      return res.status(201).json({ count: saved.length, citations: saved });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'CIT_SAVE_ERROR' });
    }
  });

  // === M08 — Personalidade e Comunicação ===
  router.get('/api/v1/intelligence/communication/:roleKey', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json({ profile: await getCommunicationProfile(tenantId, req.params.roleKey) });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'COMM_GET_ERROR' });
    }
  });

  router.put('/api/v1/intelligence/communication/:roleKey', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await upsertCommunicationProfile({
        tenantId,
        roleKey: req.params.roleKey,
        style: req.body?.style,
        language: req.body?.language,
        variant: req.body?.variant,
        formality: req.body?.formality,
        responseLength: req.body?.responseLength,
        detailLevel: req.body?.detailLevel,
        documentPreferences: req.body?.documentPreferences,
        formOfAddress: req.body?.formOfAddress,
        notificationFrequency: req.body?.notificationFrequency,
        initiativeLevel: req.body?.initiativeLevel,
        actorId: getActor(req)
      });
      return res.json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'COMM_UPSERT_ERROR' });
    }
  });

  return router;
}
