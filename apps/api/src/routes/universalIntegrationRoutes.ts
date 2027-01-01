import { Router } from 'express';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { PRIMAVERA_MULTIVERSION_FAMILIES } from '../services/universalIntegrationCatalog.js';
import {
  listCatalogWithInstallations,
  installOrUpdateUniversalConnector,
  testUniversalConnectorConnection,
  setUniversalConnectorState,
  seedAndListContaAiAccounts,
  createContaAiAccount,
  createContaAiEntryProposal,
  approveAndPostContaAiEntry,
  getContaAiFinancialReports,
  listContaAiEntries,
  discoverPrimaveraEnvironment,
  registerLocalAgent,
  dispatchLocalAgentJob,
  setLocalAgentStatus,
  listLocalAgents
} from '../services/universalIntegrationService.js';

import {
  listVersionedConnectorContracts,
  executeConnectorContractOperation,
  reconcileConnectorBidirectional,
  type BidirectionalRecordInput,
  type FaultSimulationMode
} from '../services/connectorContractExecutor.js';

function getActor(req: unknown): string {
  return (req as { auth?: { user_id?: string } }).auth?.user_id || 'authenticated_user';
}

function isApproverOrAdmin(roles: string[]): boolean {
  const up = roles.map(r => String(r).toUpperCase());
  return up.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'APPROVER', 'SUPERVISOR', 'MANAGER', 'PLATFORM_ADMIN'].includes(r));
}

function errStatus(err: unknown): number {
  const sc = (err as { statusCode?: number })?.statusCode;
  return typeof sc === 'number' ? sc : 500;
}

export function createUniversalIntegrationRouter(): Router {
  const router = Router();

  // === Centro Universal de Integrações ===
  router.get('/api/v1/universal-integrations/catalog', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const data = await listCatalogWithInstallations(tenantId, {
        q: req.query.q ? String(req.query.q) : undefined,
        vendor: req.query.vendor ? String(req.query.vendor) : undefined,
        category: req.query.category ? String(req.query.category) : undefined,
        priority: req.query.priority ? String(req.query.priority) : undefined,
        version: req.query.version ? String(req.query.version) : undefined,
        validationLevel: req.query.validationLevel ? String(req.query.validationLevel) : undefined
      });
      return res.json(data);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CATALOG_ERROR' });
    }
  });

  router.post('/api/v1/universal-integrations/:productKey/install', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode instalar conectores.' });
    }
    try {
      const result = await installOrUpdateUniversalConnector({
        tenantId,
        productKey: req.params.productKey,
        selectedVersion: req.body?.selectedVersion,
        environment: req.body?.environment,
        config: req.body?.config,
        mapping: req.body?.mapping
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'INSTALL_ERROR' });
    }
  });

  router.post('/api/v1/universal-integrations/:productKey/test', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json(await testUniversalConnectorConnection(tenantId, req.params.productKey));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'TEST_CONN_ERROR' });
    }
  });

  router.post('/api/v1/universal-integrations/:productKey/state', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode alterar o estado do conector.' });
    }
    const action = String(req.body?.action || '').toUpperCase();
    if (!['SUSPEND', 'RESUME', 'DISABLE', 'REVOKE'].includes(action)) {
      return res.status(400).json({ error: 'INVALID_ACTION' });
    }
    try {
      return res.json(await setUniversalConnectorState(tenantId, req.params.productKey, action as 'SUSPEND' | 'RESUME' | 'DISABLE' | 'REVOKE'));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'STATE_ERROR' });
    }
  });

  // === ContaAI (Integração Prioritária P0) ===
  router.get('/api/v1/contaai/accounts', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const accounts = await seedAndListContaAiAccounts(tenantId);
      return res.json({ count: accounts.length, accounts });
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONTAAI_ACCOUNTS_ERROR' });
    }
  });

  router.post('/api/v1/contaai/accounts', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode gerir contas ContaAI.' });
    }
    try {
      const account = await createContaAiAccount({
        tenantId,
        accountCode: String(req.body?.accountCode || ''),
        accountName: String(req.body?.accountName || ''),
        accountClass: String(req.body?.accountClass || 'CUSTOS'),
        parentCode: req.body?.parentCode || null
      });
      return res.status(201).json(account);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONTAAI_ACC_CREATE_ERROR' });
    }
  });

  router.get('/api/v1/contaai/entries', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const entries = await listContaAiEntries(tenantId);
      return res.json({ count: entries.length, entries });
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONTAAI_ENTRIES_ERROR' });
    }
  });

  router.post('/api/v1/contaai/entries', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createContaAiEntryProposal({
        tenantId,
        sourceDocRef: String(req.body?.sourceDocRef || ''),
        journalCode: String(req.body?.journalCode || 'DIARIO_GERAL'),
        periodLabel: String(req.body?.periodLabel || '2026-12'),
        description: String(req.body?.description || ''),
        lines: Array.isArray(req.body?.lines) ? req.body.lines : [],
        preparedBy: getActor(req),
        approvalId: req.body?.approvalId || null
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONTAAI_ENTRY_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/contaai/entries/:id/approve', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER/ADMIN pode aprovar lançamentos ContaAI.' });
    }
    try {
      const result = await approveAndPostContaAiEntry({
        tenantId,
        entryId: req.params.id,
        approverUserId: getActor(req),
        approvalId: req.body?.approvalId || null
      });
      return res.json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONTAAI_APPROVE_ERROR' });
    }
  });

  router.get('/api/v1/contaai/reports', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const period = req.query.period ? String(req.query.period) : undefined;
      return res.json(await getContaAiFinancialReports(tenantId, period));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONTAAI_REPORTS_ERROR' });
    }
  });

  // === Primavera Multiversão & Cegid ===
  router.get('/api/v1/primavera/families', async (_req, res) => {
    return res.json({ count: PRIMAVERA_MULTIVERSION_FAMILIES.length, families: PRIMAVERA_MULTIVERSION_FAMILIES });
  });

  router.post('/api/v1/primavera/discover', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json(discoverPrimaveraEnvironment({
        version: String(req.body?.version || 'V10'),
        edition: req.body?.edition,
        hasSdk: Boolean(req.body?.hasSdk),
        hasWebApi: Boolean(req.body?.hasWebApi),
        hasLocalAgent: Boolean(req.body?.hasLocalAgent),
        directProprietaryTableWrite: Boolean(req.body?.directProprietaryTableWrite)
      }));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'PRIMAVERA_DISCOVER_ERROR' });
    }
  });

  // === Agente Local Seguro ===
  router.get('/api/v1/local-agents', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const agents = await listLocalAgents(tenantId);
      return res.json({ count: agents.length, agents });
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'AGENTS_LIST_ERROR' });
    }
  });

  router.post('/api/v1/local-agents', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode registar agentes locais.' });
    }
    try {
      const result = await registerLocalAgent({
        tenantId,
        agentName: String(req.body?.agentName || 'Agente Local'),
        hostLabel: String(req.body?.hostLabel || 'SRV-LOCAL'),
        targetProductKey: String(req.body?.targetProductKey || 'cegid_primavera_v10'),
        targetVersion: String(req.body?.targetVersion || 'V10'),
        allowedOperations: Array.isArray(req.body?.allowedOperations) ? req.body.allowedOperations : [],
        actor: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'AGENT_REGISTER_ERROR' });
    }
  });

  router.post('/api/v1/local-agents/:id/jobs', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await dispatchLocalAgentJob({
        tenantId,
        agentId: req.params.id,
        operation: String(req.body?.operation || ''),
        payload: req.body?.payload || {},
        idempotencyKey: String(req.body?.idempotencyKey || `job_${Date.now()}`),
        actor: getActor(req)
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'AGENT_JOB_ERROR' });
    }
  });

  router.post('/api/v1/local-agents/:id/status', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode suspender/revogar agentes.' });
    }
    const status = String(req.body?.status || '').toUpperCase();
    if (!['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status)) {
      return res.status(400).json({ error: 'INVALID_STATUS' });
    }
    try {
      return res.json(await setLocalAgentStatus(tenantId, req.params.id, status as 'ACTIVE' | 'SUSPENDED' | 'REVOKED'));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'AGENT_STATUS_ERROR' });
    }
  });

  // === AE-C04: Contratos Versionados & Executor Resiliente de Conectores ===
  router.get('/api/v1/universal-integrations/contracts', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    return res.json(listVersionedConnectorContracts());
  });

  router.post('/api/v1/universal-integrations/:productKey/execute', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const outcome = await executeConnectorContractOperation({
        tenantId,
        productKey: req.params.productKey,
        operation: String(req.body?.operation || ''),
        approvalId: String(req.body?.approvalId || ''),
        idempotencyKey: req.body?.idempotencyKey ? String(req.body.idempotencyKey) : undefined,
        requestedScopes: Array.isArray(req.body?.requestedScopes) ? req.body.requestedScopes : undefined,
        payload: req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {},
        faultMode: req.body?.faultMode ? (String(req.body.faultMode).toUpperCase() as FaultSimulationMode) : undefined,
        actorId: getActor(req)
      });
      return res.status(outcome.statusCode).json(outcome.body);
    } catch (err) {
      const typedErr = err as {
        execution?: unknown;
        code?: string;
        excessiveScopes?: string[];
        minimalScopes?: string[];
      };
      return res.status(errStatus(err)).json({
        error: err instanceof Error ? err.message : 'CONTRACT_EXECUTION_ERROR',
        ...(typedErr?.code ? { code: typedErr.code } : {}),
        ...(typedErr?.excessiveScopes ? { excessiveScopes: typedErr.excessiveScopes } : {}),
        ...(typedErr?.minimalScopes ? { minimalScopes: typedErr.minimalScopes } : {}),
        ...(typedErr?.execution ? { execution: typedErr.execution } : {})
      });
    }
  });

  // === AE-C05 §2.2: Reconciliação Bidireccional por Contrato (Local vs Remoto Sintético) ===
  router.post('/api/v1/universal-integrations/:productKey/reconcile-bidirectional', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const outcome = await reconcileConnectorBidirectional({
        tenantId,
        productKey: req.params.productKey,
        localRecords: req.body?.localRecords as BidirectionalRecordInput[],
        remoteSnapshot: req.body?.remoteSnapshot as BidirectionalRecordInput[],
        idempotencyKey: req.body?.idempotencyKey ? String(req.body.idempotencyKey) : undefined,
        approvalId: req.body?.approvalId ? String(req.body.approvalId) : undefined,
        actorId: getActor(req)
      });
      return res.status(outcome.statusCode).json(outcome.body);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      return res.status(errStatus(err)).json({
        error: err instanceof Error ? err.message : 'BIDIRECTIONAL_RECONCILIATION_ERROR',
        ...(code ? { code } : {})
      });
    }
  });

  return router;
}
