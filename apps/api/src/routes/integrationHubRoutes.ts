import { Router } from 'express';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  ensureAndListConnectors,
  storeEncryptedConnectorCredential,
  revokeConnectorCredential,
  toggleConnectorOperation,
  runConnectorSyncJob,
  upsertVersionedExternalResource,
  listConflicts,
  resolveConflict,
  stageErpProposal,
  approveErpProposalStaging,
  listErpProposals,
  upsertErpEntityMapping,
  importBankStatement,
  prepareBankPaymentOrder,
  transitionBankPaymentOrder,
  listBankData
} from '../services/integrationHubService.js';

function getActor(req: unknown): string {
  return (req as { auth?: { user_id?: string } }).auth?.user_id || 'authenticated_user';
}

function isApproverOrAdmin(roles: string[]): boolean {
  const up = roles.map(r => String(r).toUpperCase());
  return up.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'APPROVER', 'SUPERVISOR', 'MANAGER', 'PLATFORM_ADMIN', 'TREASURY'].includes(r));
}

function errStatus(err: unknown): number {
  const sc = (err as { statusCode?: number })?.statusCode;
  return typeof sc === 'number' ? sc : 500;
}

export function createIntegrationHubRouter(): Router {
  const router = Router();

  router.get('/api/v1/integrations/connectors', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const connectors = await ensureAndListConnectors(tenantId);
      return res.json({ count: connectors.length, connectors });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'CONNECTORS_LIST_ERROR' });
    }
  });

  router.post('/api/v1/integrations/connectors/:connectorKey/credentials', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode gerir credenciais.' });
    }
    try {
      const result = await storeEncryptedConnectorCredential({
        tenantId,
        connectorKey: req.params.connectorKey,
        authType: String(req.body?.authType || 'OAUTH2'),
        secretValue: String(req.body?.secretValue || ''),
        scopes: Array.isArray(req.body?.scopes) ? req.body.scopes : [],
        actor: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'VAULT_ERROR' });
    }
  });

  router.delete('/api/v1/integrations/connectors/:connectorKey/credentials', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode revogar credenciais.' });
    }
    try {
      return res.json(await revokeConnectorCredential({ tenantId, connectorKey: req.params.connectorKey, actor: getActor(req) }));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'VAULT_REVOKE_ERROR' });
    }
  });

  router.post('/api/v1/integrations/connectors/:connectorKey/toggle', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode activar/desactivar operações.' });
    }
    try {
      const updated = await toggleConnectorOperation({
        tenantId,
        connectorKey: req.params.connectorKey,
        operation: String(req.body?.operation || ''),
        enabled: Boolean(req.body?.enabled),
        actor: getActor(req)
      });
      return res.json(updated);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'TOGGLE_ERROR' });
    }
  });

  router.post('/api/v1/integrations/connectors/:connectorKey/sync', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await runConnectorSyncJob({
        tenantId,
        connectorKey: req.params.connectorKey,
        syncMode: req.body?.syncMode || 'INCREMENTAL',
        idempotencyKey: String(req.body?.idempotencyKey || `sync_${req.params.connectorKey}_${Date.now()}`),
        items: Array.isArray(req.body?.items) ? req.body.items : [],
        actor: getActor(req)
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'SYNC_ERROR' });
    }
  });

  // Optimistic version conflict protection (M49 / M50)
  router.post('/api/v1/integrations/connectors/:connectorKey/resources', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await upsertVersionedExternalResource({
        tenantId,
        connectorKey: req.params.connectorKey,
        externalResourceId: String(req.body?.externalResourceId || ''),
        resourceName: String(req.body?.resourceName || 'Documento'),
        humanVersion: Number(req.body?.humanVersion ?? 1),
        agentBaseVersion: Number(req.body?.agentBaseVersion ?? 1),
        humanSnapshot: req.body?.humanSnapshot || {},
        agentProposed: req.body?.agentProposed || {}
      });
      return res.json(result);
    } catch (err) {
      const conflict = (err as { conflict?: unknown })?.conflict;
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONFLICT_ERROR', ...(conflict ? { conflict } : {}) });
    }
  });

  router.get('/api/v1/integrations/conflicts', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const conflicts = await listConflicts(tenantId);
      return res.json({ count: conflicts.length, conflicts });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'CONFLICT_LIST_ERROR' });
    }
  });

  router.post('/api/v1/integrations/conflicts/:conflictId/resolve', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode resolver conflitos.' });
    }
    try {
      const resolved = await resolveConflict({
        tenantId,
        conflictId: req.params.conflictId,
        resolution: req.body?.resolution || 'RESOLVED_KEEP_HUMAN',
        actor: getActor(req)
      });
      return res.json(resolved);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CONFLICT_RESOLVE_ERROR' });
    }
  });

  // ERP common model & staging (M51 / M52 / M53)
  router.get('/api/v1/integrations/erp/proposals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const proposals = await listErpProposals(tenantId, req.query.erpKey ? String(req.query.erpKey) : undefined);
      return res.json({ count: proposals.length, proposals });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'ERP_PROPOSALS_ERROR' });
    }
  });

  router.post('/api/v1/integrations/erp/proposals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await stageErpProposal({
        tenantId,
        erpKey: String(req.body?.erpKey || 'primavera_v10'),
        proposalType: String(req.body?.proposalType || 'ACCOUNTING_ENTRY_PROPOSAL'),
        sourceFormat: req.body?.sourceFormat || 'CSV',
        fiscalYear: req.body?.fiscalYear,
        periodLabel: req.body?.periodLabel,
        isClosedPeriod: Boolean(req.body?.isClosedPeriod),
        directProprietaryTableWrite: Boolean(req.body?.directProprietaryTableWrite),
        emitOfficialFiscalDocument: Boolean(req.body?.emitOfficialFiscalDocument),
        payload: req.body?.payload || {},
        actor: getActor(req)
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'ERP_STAGE_ERROR' });
    }
  });

  router.post('/api/v1/integrations/erp/proposals/:id/approve', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode aprovar propostas ERP.' });
    }
    try {
      const approved = await approveErpProposalStaging({
        tenantId,
        proposalId: req.params.id,
        actor: getActor(req),
        approvalId: req.body?.approvalId
      });
      return res.json(approved);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'ERP_APPROVE_ERROR' });
    }
  });

  router.post('/api/v1/integrations/erp/mappings', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode alterar mapeamentos ERP.' });
    }
    try {
      const mapping = await upsertErpEntityMapping({
        tenantId,
        erpKey: String(req.body?.erpKey || 'primavera_v10'),
        entityType: String(req.body?.entityType || 'ACCOUNT_PLAN'),
        externalId: String(req.body?.externalId || ''),
        internalId: String(req.body?.internalId || ''),
        accountCode: req.body?.accountCode,
        fiscalYear: req.body?.fiscalYear,
        metadata: req.body?.metadata || {}
      });
      return res.status(201).json(mapping);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'ERP_MAPPING_ERROR' });
    }
  });

  // M54 — Banking & Payments (TEST_FINANCIAL_ADAPTER)
  router.get('/api/v1/integrations/banking', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const data = await listBankData(tenantId);
      return res.json(data);
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'BANK_LIST_ERROR' });
    }
  });

  router.post('/api/v1/integrations/banking/statements/import', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await importBankStatement({
        tenantId,
        bankCode: String(req.body?.bankCode || 'BAI'),
        accountLabel: String(req.body?.accountLabel || 'Conta AOA Principal'),
        sourceFormat: req.body?.sourceFormat || 'CSV',
        fileName: String(req.body?.fileName || 'extracto.csv'),
        rawContent: String(req.body?.rawContent || ''),
        documentRefs: Array.isArray(req.body?.documentRefs) ? req.body.documentRefs : [],
        actor: getActor(req)
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'BANK_IMPORT_ERROR' });
    }
  });

  router.post('/api/v1/integrations/banking/orders', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await prepareBankPaymentOrder({
        tenantId,
        beneficiaryName: String(req.body?.beneficiaryName || ''),
        beneficiaryIban: String(req.body?.beneficiaryIban || ''),
        amountCentimos: Number(req.body?.amountCentimos || 0),
        purpose: String(req.body?.purpose || ''),
        documentRef: req.body?.documentRef,
        idempotencyKey: req.body?.idempotencyKey,
        personalBankPassword: req.body?.personalBankPassword,
        actor: getActor(req)
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'BANK_ORDER_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/integrations/banking/orders/:id/transition', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER/TREASURY pode aprovar, executar ou reconciliar ordens.' });
    }
    try {
      const order = await transitionBankPaymentOrder({
        tenantId,
        orderId: req.params.id,
        action: req.body?.action,
        actor: getActor(req),
        note: req.body?.note
      });
      return res.json(order);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'BANK_ORDER_TRANSITION_ERROR' });
    }
  });

  return router;
}
