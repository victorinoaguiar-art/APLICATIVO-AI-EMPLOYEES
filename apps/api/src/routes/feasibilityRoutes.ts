import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { exportTaskDocument } from '../services/documentExportService.js';
import { executeComplexDocumentPipeline } from '../services/complexDocumentService.js';
import { extractDocumentOutline, loadTenantBrandingForExport } from './employeeRoutes.js';
import {
  buildFeasibilityAiPromptContext,
  buildFeasibilityMarkdown,
  buildFeasibilityXlsxBuffer,
  computeFeasibilityStudy,
  FeasibilityStudyComputation
} from '../services/feasibilityStudyService.js';

export function createFeasibilityRouter(): Router {
  const router = Router();

  router.post('/api/v1/feasibility/calculate', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const computed = computeFeasibilityStudy(req.body || {});
      const studyId = `evef_${Date.now()}_${randomUUID().slice(0, 6)}`;
      const createdAt = new Date().toISOString();
      const record = {
        studyId,
        tenantId,
        createdBy: auth?.user_id || 'operator',
        createdAt,
        ...computed
      };

      const db = DatabaseDriver.getInstance();
      await db.insert('feasibility_studies', studyId, record);
      await db.insert('audit_events', `audit_evef_${studyId}`, {
        tenantId,
        resourceId: studyId,
        projectName: computed.projectName,
        npv: computed.indicators.npv,
        irr: computed.indicators.irr,
        verdict: computed.indicators.verdict,
        calculationSha256: computed.calculationSha256,
        actor: auth?.user_id || 'operator',
        eventType: 'FEASIBILITY_STUDY_CALCULATED',
        timestamp: createdAt
      });

      return res.status(201).json(record);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Dados inválidos para Estudo de Viabilidade.' });
    }
  });

  router.get('/api/v1/feasibility', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'feasibility_studies',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const studies = rows
      .map(r => ({ ...r.data, studyId: String(r.data.studyId || r.id) }) as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return res.json({ count: studies.length, studies });
  });

  router.get('/api/v1/feasibility/:studyId', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('feasibility_studies', req.params.studyId);
    if (!stored) return res.status(404).json({ error: `Estudo '${req.params.studyId}' não encontrado.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    return res.json({ ...stored.data, studyId: String(stored.data.studyId || stored.id) });
  });

  router.get('/api/v1/feasibility/:studyId/preview', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('feasibility_studies', req.params.studyId);
    if (!stored) return res.status(404).json({ error: `Estudo '${req.params.studyId}' não encontrado.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const effectiveTenant = String(stored.data.tenantId || callerTenant || 'tenant_local_demo');
    const branding = await loadTenantBrandingForExport(db, effectiveTenant);
    const c = stored.data as FeasibilityStudyComputation;
    const studyId = String(stored.data.studyId || stored.id);
    const output = buildFeasibilityMarkdown(studyId, c);
    const outline = extractDocumentOutline(output);
    const contentSha256 = `sha256:${createHash('sha256').update(output, 'utf8').digest('hex')}`;

    return res.json({
      studyId,
      title: `Estudo de Viabilidade (EVEF) — ${c.projectName}`,
      roleKey: 'financial_modeling',
      displayName: 'Motor Determinístico EVEF (Viabilidade)',
      department: 'Finance',
      output,
      completedAt: c.computedAt,
      wordCount: outline.wordCount,
      charCount: outline.charCount,
      estimatedPages: outline.estimatedPages,
      sections: outline.sections,
      contentSha256,
      branding
    });
  });

  router.get('/api/v1/feasibility/:studyId/export', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('feasibility_studies', req.params.studyId);
    if (!stored) return res.status(404).json({ error: `Estudo '${req.params.studyId}' não encontrado.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const effectiveTenant = String(stored.data.tenantId || callerTenant);
    const branding = await loadTenantBrandingForExport(db, effectiveTenant);
    const c = stored.data as FeasibilityStudyComputation;
    const studyId = String(stored.data.studyId || stored.id);
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const inline = req.query.inline === '1' || req.query.inline === 'true' || req.query.disposition === 'inline';

    const exported =
      format === 'xlsx'
        ? { ...buildFeasibilityXlsxBuffer(studyId, c, branding), format: 'xlsx' }
        : exportTaskDocument(
            {
              id: studyId,
              title: `Estudo de Viabilidade (EVEF) — ${c.projectName}`,
              roleKey: 'financial_modeling',
              displayName: 'Motor Determinístico EVEF (Viabilidade)',
              department: 'Finance',
              output: buildFeasibilityMarkdown(studyId, c),
              completedAt: c.computedAt
            },
            format,
            branding
          );

    await db.insert('audit_events', `audit_evef_exp_${studyId}_${Date.now()}`, {
      tenantId: effectiveTenant,
      resourceId: studyId,
      format: exported.format,
      fileName: exported.fileName,
      fileSha256: exported.sha256,
      actor: auth?.user_id || 'operator',
      eventType: 'FEASIBILITY_STUDY_EXPORTED',
      timestamp: new Date().toISOString()
    });

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${exported.fileName}"`);
    res.setHeader('X-Export-Sha256', exported.sha256);
    return res.send(exported.buffer);
  });

  router.post('/api/v1/feasibility/:studyId/generate-report', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('feasibility_studies', req.params.studyId);
    if (!stored) return res.status(404).json({ error: `Estudo '${req.params.studyId}' não encontrado.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const c = stored.data as FeasibilityStudyComputation;
    const studyId = String(stored.data.studyId || stored.id);
    const instruction = buildFeasibilityAiPromptContext(studyId, c);

    const pipelineRes = await executeComplexDocumentPipeline({
      roleKey: String(req.body?.roleKey || 'ceo_assistant'),
      tenantId: String(stored.data.tenantId || callerTenant),
      userId: String(auth?.user_id || 'operator'),
      title: `Estudo de Viabilidade Completo — ${c.projectName}`,
      instruction,
      templateKey: 'ESTUDO_VIABILIDADE',
      maxSections: 5,
      outputFormat: 'PDF',
      enableWebSearch: Boolean(req.body?.enableWebSearch)
    });

    return res.status(pipelineRes.httpStatus).json(pipelineRes.body);
  });

  return router;
}
