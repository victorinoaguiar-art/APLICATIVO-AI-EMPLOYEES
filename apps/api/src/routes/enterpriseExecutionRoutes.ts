import { Router } from 'express';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  createWorkProcess,
  executeOrResumeWorkProcess,
  listWorkProcesses,
  cancelWorkProcess,
  createSimulationSandbox,
  listSimulationSandboxes,
  resetSimulationSandbox,
  executeControlledReversal,
  listOperationReversals
} from '../services/enterpriseExecutionEngineService.js';
import {
  ensureAndListToolOperations,
  executeToolOperation,
  ingestSmartEmail,
  listSmartEmails,
  approveAndSendEmailTest,
  upsertWhatsAppMessage,
  listWhatsAppThreads,
  createOrImportWorkbook,
  listWorkbooks,
  EXCEL_TEMPLATES_11,
  ingestDocumentBatch,
  listEnterpriseDocuments,
  createOrPreviewForm,
  submitFormTest,
  listForms,
  createPortalMonitor,
  listPortalMonitors
} from '../services/enterpriseChannelsAndAppsService.js';
import { DatabaseDriver } from '@ai-employee/shared';

function getActor(req: unknown): string {
  return (req as { auth?: { user_id?: string } }).auth?.user_id || 'authenticated_user';
}

function isApproverOrAdmin(roles: string[]): boolean {
  const up = roles.map(r => String(r).toUpperCase());
  return up.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'APPROVER', 'MANAGER', 'PLATFORM_ADMIN'].includes(r));
}

export function createEnterpriseExecutionRouter(): Router {
  const router = Router();

  // Global search across AE-03 & AE-02 entities (§23)
  router.get('/api/v1/enterprise/search', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const q = String(req.query.q || '').trim();
    const like = `%${q}%`;
    const pool = DatabaseDriver.getInstance().getPgPool();
    if (!pool) return res.status(503).json({ error: 'POSTGRES_UNAVAILABLE' });
    try {
      const [procs, docs, emails, anoms] = await Promise.all([
        pool.query(`SELECT id, objective AS label, status, 'PROCESS' AS kind FROM work_processes_rel WHERE tenant_id = $1 AND ($2 = '' OR objective ILIKE $3 OR id ILIKE $3) LIMIT 10`, [tenantId, q, like]),
        pool.query(`SELECT id, filename AS label, status, 'DOCUMENT' AS kind FROM enterprise_documents_v2_rel WHERE tenant_id = $1 AND ($2 = '' OR filename ILIKE $3 OR doc_number ILIKE $3) LIMIT 10`, [tenantId, q, like]),
        pool.query(`SELECT id, subject AS label, category AS status, 'EMAIL' AS kind FROM smart_emails_rel WHERE tenant_id = $1 AND ($2 = '' OR subject ILIKE $3 OR sender ILIKE $3) LIMIT 10`, [tenantId, q, like]),
        pool.query(`SELECT id, reason AS label, investigation_status AS status, 'ANOMALY' AS kind FROM anomaly_alerts_rel WHERE tenant_id = $1 AND ($2 = '' OR reason ILIKE $3) LIMIT 10`, [tenantId, q, like])
      ]);
      const results = [...procs.rows, ...docs.rows, ...emails.rows, ...anoms.rows];
      return res.json({ query: q, count: results.length, results });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'SEARCH_ERROR' });
    }
  });

  // === §3 / M24 — Central Work Process Engine ===
  router.get('/api/v1/enterprise/processes', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const processes = await listWorkProcesses(tenantId, req.query.status ? String(req.query.status) : undefined);
      return res.json({ count: processes.length, processes });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'PROCESS_LIST_ERROR' });
    }
  });

  router.post('/api/v1/enterprise/processes', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createWorkProcess({
        tenantId,
        userId: getActor(req),
        roleKey: String(req.body?.roleKey || 'accounting_assistant'),
        department: req.body?.department,
        objective: String(req.body?.objective || ''),
        executionMode: req.body?.executionMode,
        environmentMode: req.body?.environmentMode,
        riskLevel: req.body?.riskLevel,
        idempotencyKey: req.body?.idempotencyKey,
        inputData: req.body?.inputData,
        documentIds: req.body?.documentIds,
        procedureRef: req.body?.procedureRef,
        tools: req.body?.tools,
        estimatedCostCentimos: req.body?.estimatedCostCentimos,
        deadlineAt: req.body?.deadlineAt,
        steps: Array.isArray(req.body?.steps) ? req.body.steps : []
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'PROCESS_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/enterprise/processes/:id/execute', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await executeOrResumeWorkProcess({
        tenantId,
        processId: req.params.id,
        actorId: getActor(req),
        approvalGranted: Boolean(req.body?.approvalGranted) && isApproverOrAdmin(getAuthenticatedRoles(req)),
        approvalId: req.body?.approvalId || null,
        stopAfterStepIndex: req.body?.stopAfterStepIndex ?? null
      });
      return res.json(result);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'PROCESS_EXEC_ERROR' });
    }
  });

  router.post('/api/v1/enterprise/processes/:id/cancel', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER/ADMIN podem cancelar processos.' });
    try {
      return res.json({ cancelled: true, process: await cancelWorkProcess(tenantId, req.params.id, getActor(req), String(req.body?.reason || 'Cancelado')) });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'PROCESS_CANCEL_ERROR' });
    }
  });

  // === M17 — Tool Operations ===
  router.get('/api/v1/enterprise/tools', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const operations = await ensureAndListToolOperations(tenantId);
      return res.json({ count: operations.length, operations });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'TOOLS_ERROR' });
    }
  });

  router.post('/api/v1/enterprise/tools/execute', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await executeToolOperation({
        tenantId,
        operationKey: String(req.body?.operationKey || ''),
        roleKey: String(req.body?.roleKey || 'accounting_assistant'),
        processId: req.body?.processId || null,
        input: req.body?.input || {},
        approvalGranted: Boolean(req.body?.approvalGranted) && isApproverOrAdmin(getAuthenticatedRoles(req)),
        actorId: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'TOOL_EXEC_ERROR';
      return res.status(msg.includes('UNREGISTERED') ? 403 : 400).json({ error: msg });
    }
  });

  // === M18 — Smart Email ===
  router.get('/api/v1/enterprise/emails', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const emails = await listSmartEmails(tenantId, req.query.category ? String(req.query.category) : undefined);
      return res.json({ count: emails.length, emails });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'EMAIL_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/emails/ingest', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.status(201).json(await ingestSmartEmail({ tenantId, ...req.body }));
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'EMAIL_INGEST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/emails/:id/send-test', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER/ADMIN aprovam envio.' });
    try {
      return res.json(await approveAndSendEmailTest(tenantId, req.params.id, req.body?.approved !== false));
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'EMAIL_SEND_ERROR' });
    }
  });

  // === M19 — WhatsApp Business (Official Adapter) ===
  router.get('/api/v1/enterprise/whatsapp', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const threads = await listWhatsAppThreads(tenantId);
      return res.json({ count: threads.length, adapterMode: process.env.WHATSAPP_CLOUD_TOKEN ? 'CONFIGURED_NOT_LIVE' : 'TEST_ADAPTER', threads });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'WHATSAPP_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/whatsapp/message', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.status(201).json(await upsertWhatsAppMessage({ tenantId, ...req.body }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WHATSAPP_ERROR';
      return res.status(msg.includes('OPTED_OUT') ? 409 : 400).json({ error: msg });
    }
  });

  // === M20 — Advanced Excel ===
  router.get('/api/v1/enterprise/excel', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json({ templates: EXCEL_TEMPLATES_11, workbooks: await listWorkbooks(tenantId) });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'EXCEL_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/excel', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.status(201).json(await createOrImportWorkbook({ tenantId, ...req.body, actorId: getActor(req) }));
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'EXCEL_ERROR' });
    }
  });

  // === M21 — Batch Documents ===
  router.get('/api/v1/enterprise/documents', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const documents = await listEnterpriseDocuments(tenantId, req.query.folder ? String(req.query.folder) : undefined);
      return res.json({ count: documents.length, documents });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'DOC_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/documents/batch', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.status(201).json(await ingestDocumentBatch({ tenantId, ...req.body, actorId: getActor(req) }));
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'DOC_BATCH_ERROR' });
    }
  });

  // === M22 — Configurable Forms ===
  router.get('/api/v1/enterprise/forms', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const forms = await listForms(tenantId);
      return res.json({ count: forms.length, forms });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'FORM_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/forms', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.status(201).json(await createOrPreviewForm({ tenantId, ...req.body, actorId: getActor(req) }));
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'FORM_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/forms/:id/submit', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER/ADMIN submetem formulários.' });
    try {
      return res.json(await submitFormTest(tenantId, req.params.id, getActor(req)));
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'FORM_SUBMIT_ERROR' });
    }
  });

  // === M23 — Portal Monitors ===
  router.get('/api/v1/enterprise/portals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json({ portals: await listPortalMonitors(tenantId) });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'PORTAL_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/portals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER/ADMIN configuram portais.' });
    try {
      return res.status(201).json({ portal: await createPortalMonitor({ tenantId, ...req.body, actorId: getActor(req) }) });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'PORTAL_ERROR' });
    }
  });

  // === M46 — Simulation Sandboxes ===
  router.get('/api/v1/enterprise/sandboxes', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json({ sandboxes: await listSimulationSandboxes(tenantId) });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'SANDBOX_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/sandboxes', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.status(201).json({ sandbox: await createSimulationSandbox({ tenantId, ...req.body, actorId: getActor(req) }) });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'SANDBOX_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/sandboxes/:id/reset', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN' });
    try {
      return res.json({ sandbox: await resetSimulationSandbox(tenantId, req.params.id, req.body?.syntheticData) });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'SANDBOX_RESET_ERROR' });
    }
  });

  // === M47 — Controlled Reversals & Accounting Storno ===
  router.get('/api/v1/enterprise/reversals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json({ reversals: await listOperationReversals(tenantId) });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'REVERSAL_LIST_ERROR' });
    }
  });
  router.post('/api/v1/enterprise/reversals', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER/ADMIN executam reversões ou estornos.' });
    try {
      return res.status(201).json(await executeControlledReversal({ tenantId, ...req.body, actorId: getActor(req) }));
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'REVERSAL_ERROR' });
    }
  });

  return router;
}
