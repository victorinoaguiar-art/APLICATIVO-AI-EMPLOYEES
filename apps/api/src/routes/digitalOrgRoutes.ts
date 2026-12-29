import { Router } from 'express';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { listOrgNodes, createOrgNode, updateOrgNode, exportOrgChart } from '../services/orgChartService.js';
import {
  createDelegation,
  listDelegations,
  createDigitalTeam,
  listDigitalTeams,
  createAndRunAgentMeeting,
  listAgentMeetings,
  executeIndependentReview,
  executeInvoiceToArchive9StepWorkflow,
  listIndependentReviews,
  detectAndRecordConflict,
  listConflicts,
  resolveConflictByHuman,
  executeSafeSubstitution,
  listTaskSubstitutions,
  orchestrateGeneralDirectorWorkflow
} from '../services/digitalOrganizationService.js';

function getActor(req: unknown): string {
  const r = req as { auth?: { user_id?: string } };
  return r.auth?.user_id || 'authenticated_user';
}

function isApproverOrAdmin(roles: string[]): boolean {
  const up = roles.map(r => String(r).toUpperCase());
  return up.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'APPROVER', 'MANAGER', 'PLATFORM_ADMIN'].includes(r));
}

export function createDigitalOrgRouter(): Router {
  const router = Router();

  // === M09 — Organograma Interactivo ===
  router.get('/api/v1/org-chart', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const nodes = await listOrgNodes(tenantId, req.query.q ? String(req.query.q) : undefined);
      return res.json({ count: nodes.length, nodes });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'ORG_LIST_ERROR' });
    }
  });

  router.post('/api/v1/org-chart/nodes', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem alterar o organograma empresarial.' });
    }
    try {
      const node = await createOrgNode({
        tenantId,
        id: req.body?.id,
        parentNodeId: req.body?.parentNodeId || null,
        nodeType: req.body?.nodeType || 'DEPARTMENT',
        name: String(req.body?.name || ''),
        title: req.body?.title || null,
        roleKey: req.body?.roleKey || null,
        userId: req.body?.userId || null,
        department: req.body?.department || null,
        responsibleNodeId: req.body?.responsibleNodeId || null,
        substituteNodeId: req.body?.substituteNodeId || null,
        relationType: req.body?.relationType || 'HIERARCHICAL',
        workloadCapacity: req.body?.workloadCapacity,
        metadata: req.body?.metadata || {},
        actorId: getActor(req)
      });
      return res.status(201).json({ saved: true, node });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'ORG_CREATE_ERROR' });
    }
  });

  router.put('/api/v1/org-chart/nodes/:id', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem actualizar o organograma empresarial.' });
    }
    try {
      const node = await updateOrgNode({
        tenantId,
        nodeId: req.params.id,
        parentNodeId: req.body?.parentNodeId,
        name: req.body?.name,
        title: req.body?.title,
        responsibleNodeId: req.body?.responsibleNodeId,
        substituteNodeId: req.body?.substituteNodeId,
        workloadCurrent: req.body?.workloadCurrent,
        status: req.body?.status
      });
      return res.json({ updated: true, node });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ORG_UPDATE_ERROR';
      return res.status(msg.includes('CYCLE') ? 409 : 400).json({ error: msg });
    }
  });

  router.get('/api/v1/org-chart/export', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const fmt = String(req.query.format || 'json').toLowerCase() === 'csv' ? 'csv' : 'json';
      return res.json(await exportOrgChart(tenantId, fmt));
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'ORG_EXPORT_ERROR' });
    }
  });

  // === M10 — Orquestração do Director-Geral Digital ===
  router.post('/api/v1/digital-org/director/orchestrate', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await orchestrateGeneralDirectorWorkflow({
        tenantId,
        objective: String(req.body?.objective || 'Análise integrada económica, financeira, contabilística, fiscal e administrativa.'),
        dossiers: Array.isArray(req.body?.dossiers) ? req.body.dossiers : [],
        actorId: getActor(req),
        correlationId: req.body?.correlationId
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'DIRECTOR_ORCH_ERROR' });
    }
  });

  // === M11 — Delegação Automática e Manual ===
  router.get('/api/v1/digital-org/delegations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const items = await listDelegations(tenantId, req.query.correlationId ? String(req.query.correlationId) : undefined);
      return res.json({ count: items.length, delegations: items });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'DELEG_LIST_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/delegations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createDelegation({
        tenantId,
        correlationId: String(req.body?.correlationId || `corr_${Date.now()}`),
        parentDelegationId: req.body?.parentDelegationId || null,
        fromRoleKey: String(req.body?.fromRoleKey || 'decision_support_employee'),
        toRoleKey: req.body?.toRoleKey || null,
        mode: req.body?.mode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC',
        taskTitle: String(req.body?.taskTitle || 'Tarefa delegada'),
        taskInstruction: String(req.body?.taskInstruction || ''),
        candidateRoles: Array.isArray(req.body?.candidateRoles) ? req.body.candidateRoles : undefined,
        requiredCompetency: req.body?.requiredCompetency,
        parentMaxAutonomyRank: req.body?.parentMaxAutonomyRank,
        budgetLimitCentimos: req.body?.budgetLimitCentimos,
        maxDepth: req.body?.maxDepth,
        maxDelegationsPerCorrelation: req.body?.maxDelegationsPerCorrelation,
        contextSummary: req.body?.contextSummary
      });
      return res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'DELEG_CREATE_ERROR';
      return res.status(/LOOP|DEPTH|LIMIT|SUSPENDED/.test(msg) ? 409 : 400).json({ error: msg });
    }
  });

  // === M12 — Equipas Multidisciplinares ===
  router.get('/api/v1/digital-org/teams', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const teams = await listDigitalTeams(tenantId);
      return res.json({ count: teams.length, teams });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'TEAM_LIST_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/teams', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const team = await createDigitalTeam({
        tenantId,
        name: String(req.body?.name || ''),
        teamType: req.body?.teamType === 'PERMANENT' ? 'PERMANENT' : 'TEMPORARY',
        objective: String(req.body?.objective || ''),
        coordinatorRoleKey: req.body?.coordinatorRoleKey,
        participants: Array.isArray(req.body?.participants) ? req.body.participants : [],
        competencies: Array.isArray(req.body?.competencies) ? req.body.competencies : [],
        executionMode: req.body?.executionMode || 'PARALLEL',
        budgetCentimos: req.body?.budgetCentimos,
        deadlineAt: req.body?.deadlineAt || null,
        authorizedDocuments: Array.isArray(req.body?.authorizedDocuments) ? req.body.authorizedDocuments : [],
        actorId: getActor(req)
      });
      return res.status(201).json({ saved: true, team });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'TEAM_CREATE_ERROR' });
    }
  });

  // === M13 — Reuniões entre Funcionários ===
  router.get('/api/v1/digital-org/meetings', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const meetings = await listAgentMeetings(tenantId);
      return res.json({ count: meetings.length, meetings });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'MEETING_LIST_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/meetings', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createAndRunAgentMeeting({
        tenantId,
        topic: String(req.body?.topic || 'Reunião Técnica Digital'),
        agenda: Array.isArray(req.body?.agenda) ? req.body.agenda : ['Ponto único'],
        participants: Array.isArray(req.body?.participants) ? req.body.participants : ['accounting_assistant', 'internal_audit'],
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : [],
        contextData: req.body?.contextData || null,
        maxRounds: req.body?.maxRounds,
        budgetCentimos: req.body?.budgetCentimos,
        actorId: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'MEETING_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/workflows/invoice-to-archive', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await executeInvoiceToArchive9StepWorkflow({
        tenantId,
        invoiceRef: String(req.body?.invoiceRef || 'FT-2026-001'),
        amountCentimos: Number(req.body?.amountCentimos || 0),
        supplierName: String(req.body?.supplierName || 'Fornecedor Exemplo'),
        actorId: getActor(req),
        humanApproverId: req.body?.humanApproverId ? String(req.body.humanApproverId) : undefined
      });
      return res.status(201).json(result);
    } catch (err) {
      const sc = (err as { statusCode?: number })?.statusCode || 400;
      return res.status(sc).json({ error: err instanceof Error ? err.message : 'WORKFLOW_ERROR' });
    }
  });

  // === M14 — Revisão Independente ===
  router.get('/api/v1/digital-org/reviews', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const reviews = await listIndependentReviews(tenantId);
      return res.json({ count: reviews.length, reviews });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'REV_LIST_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/reviews', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const review = await executeIndependentReview({
        tenantId,
        correlationId: req.body?.correlationId || null,
        taskId: req.body?.taskId || null,
        preparerRoleKey: String(req.body?.preparerRoleKey || ''),
        reviewerRoleKey: String(req.body?.reviewerRoleKey || ''),
        preparerUserId: req.body?.preparerUserId ? String(req.body.preparerUserId) : null,
        reviewerUserId: req.body?.reviewerUserId ? String(req.body.reviewerUserId) : null,
        riskLevel: req.body?.riskLevel,
        cycleNumber: req.body?.cycleNumber,
        maxCycles: req.body?.maxCycles,
        workSummary: String(req.body?.workSummary || ''),
        metrics: req.body?.metrics,
        hasMissingSources: Boolean(req.body?.hasMissingSources),
        hasCalculationError: Boolean(req.body?.hasCalculationError),
        hasOmissions: Boolean(req.body?.hasOmissions)
      });
      return res.status(201).json({ saved: true, review });
    } catch (err) {
      const sc = (err as { statusCode?: number })?.statusCode || 409;
      return res.status(sc).json({ error: err instanceof Error ? err.message : 'REV_CREATE_ERROR' });
    }
  });

  // === M15 — Gestão de Conflitos ===
  router.get('/api/v1/digital-org/conflicts', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const conflicts = await listConflicts(tenantId);
      return res.json({ count: conflicts.length, conflicts });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'CONFLICT_LIST_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/conflicts', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await detectAndRecordConflict({
        tenantId,
        correlationId: req.body?.correlationId || null,
        subject: String(req.body?.subject || 'Divergência técnica'),
        positions: Array.isArray(req.body?.positions) ? req.body.positions : []
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'CONFLICT_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/conflicts/:id/resolve', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER ou ADMIN podem resolver divergências técnicas.' });
    }
    try {
      const conflict = await resolveConflictByHuman({
        tenantId,
        conflictId: req.params.id,
        note: String(req.body?.note || ''),
        actorId: getActor(req)
      });
      return res.json({ resolved: true, conflict });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'CONFLICT_RESOLVE_ERROR' });
    }
  });

  // === M16 — Substituição Automática Segura ===
  router.get('/api/v1/digital-org/substitutions', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const substitutions = await listTaskSubstitutions(tenantId);
      return res.json({ count: substitutions.length, substitutions });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'SUB_LIST_ERROR' });
    }
  });

  router.post('/api/v1/digital-org/substitutions', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await executeSafeSubstitution({
        tenantId,
        taskId: String(req.body?.taskId || ''),
        originalRoleKey: String(req.body?.originalRoleKey || ''),
        substituteRoleKey: String(req.body?.substituteRoleKey || ''),
        triggerReason: req.body?.triggerReason || 'UNAVAILABLE',
        preservedContext: req.body?.preservedContext || {},
        costCarriedCentimos: req.body?.costCarriedCentimos,
        approvalsPreserved: Array.isArray(req.body?.approvalsPreserved) ? req.body.approvalsPreserved : [],
        idempotencyKey: req.body?.idempotencyKey
      });
      return res.status(result.suspensionBypassBlocked ? 409 : 201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'SUB_CREATE_ERROR' });
    }
  });

  return router;
}
