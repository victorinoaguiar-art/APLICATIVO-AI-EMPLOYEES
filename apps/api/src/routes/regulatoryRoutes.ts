import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { ConnectorRegistry } from '@ai-employee/tool-sdk';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { exportTaskDocument } from '../services/documentExportService.js';
import { extractDocumentOutline, loadTenantBrandingForExport } from './employeeRoutes.js';
import {
  checkPublicSource,
  indexManualPublicBulletin,
  OFFICIAL_PUBLIC_SOURCES,
  PublicSourceKey
} from '../services/publicSourcesMonitorService.js';
import {
  buildFiscalValidationMarkdown,
  buildFiscalValidationXlsxBuffer,
  computeFiscalValidation,
  FiscalValidationComputation
} from '../services/fiscalValidationService.js';

export function createRegulatoryRouter(): Router {
  const router = Router();

  // Monitor de Fontes Públicas Oficiais (AGT, INSS, DR, BNA, SNCP) + Conectores Oficiais
  router.get('/api/v1/regulatory/sources', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'regulatory_monitors',
      d => !d.tenantId || d.tenantId === callerTenant
    );
    const byKey = new Map<string, Record<string, any>>();
    for (const r of rows) {
      const k = String(r.data.sourceKey || '');
      const prev = byKey.get(k);
      if (!prev || String(r.data.checkedAt || '') > String(prev.checkedAt || '')) {
        byKey.set(k, r.data);
      }
    }

    const alerts = rows
      .map(r => r.data)
      .filter(d => d.changed)
      .sort((a, b) => String(b.checkedAt || '').localeCompare(String(a.checkedAt || '')))
      .slice(0, 10);

    const sources = OFFICIAL_PUBLIC_SOURCES.map(spec => ({
      ...spec,
      lastCheck: byKey.get(spec.key) || null
    }));

    const reg = ConnectorRegistry.getInstance();
    const officialConnectors = ['T.GOV.AGT.OFFICIAL_API', 'T.GOV.INSS.OFFICIAL_API']
      .map(id => reg.getConnector(id))
      .filter(Boolean);

    return res.json({
      count: sources.length,
      sources,
      alerts,
      officialConnectors
    });
  });

  router.post('/api/v1/regulatory/sources/sync', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const userId = String(auth?.user_id || 'operator');
    const body = req.body || {};
    const requestedKey = body.sourceKey ? String(body.sourceKey).toUpperCase() as PublicSourceKey : null;
    const indexIntoKnowledge = body.indexIntoKnowledge !== false;
    const timeoutMs = typeof body.timeoutMs === 'number' ? body.timeoutMs : 5500;
    const overrideUrl = typeof body.overrideUrl === 'string' && body.overrideUrl.trim() ? body.overrideUrl.trim() : undefined;

    try {
      const keys: PublicSourceKey[] = requestedKey
        ? [requestedKey]
        : OFFICIAL_PUBLIC_SOURCES.map(s => s.key);

      const results = [];
      for (const k of keys) {
        const out = await checkPublicSource(k, {
          tenantId,
          userId,
          timeoutMs,
          overrideUrl: requestedKey ? overrideUrl : undefined,
          indexIntoKnowledge
        });
        results.push(out);
      }

      return res.json({
        syncedAt: new Date().toISOString(),
        count: results.length,
        changedCount: results.filter(r => r.changed).length,
        unreachableCount: results.filter(r => r.status === 'BLOCKED_OR_UNREACHABLE').length,
        results
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Erro ao sincronizar fontes públicas.' });
    }
  });

  router.post('/api/v1/regulatory/bulletins', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const userId = String(auth?.user_id || 'operator');
    try {
      const created = await indexManualPublicBulletin({
        tenantId,
        userId,
        sourceKey: String(req.body?.sourceKey || 'AGT').toUpperCase() as PublicSourceKey,
        title: String(req.body?.title || ''),
        content: String(req.body?.content || ''),
        sourceRef: req.body?.sourceRef ? String(req.body.sourceRef) : undefined,
        effectiveDate: req.body?.effectiveDate ? String(req.body.effectiveDate) : undefined,
        version: req.body?.version ? String(req.body.version) : undefined
      });
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Falha ao indexar comunicado público.' });
    }
  });

  // Validador Determinístico AGT & INSS (INSS 3%+8%, IRT progressivo, SAF-T AO / IVA 14%)
  router.post('/api/v1/fiscal/validate', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const computed = computeFiscalValidation(req.body || {});
      const validationId = `fval_${Date.now()}_${randomUUID().slice(0, 6)}`;
      const createdAt = new Date().toISOString();
      const record = {
        validationId,
        tenantId,
        createdBy: auth?.user_id || 'operator',
        createdAt,
        ...computed
      };

      const db = DatabaseDriver.getInstance();
      await db.insert('fiscal_validations', validationId, record);
      await db.insert('audit_events', `audit_fval_${validationId}`, {
        tenantId,
        resourceId: validationId,
        validationType: computed.validationType,
        period: computed.period,
        status: computed.status,
        issuesCount: computed.issues.length,
        validationSha256: computed.validationSha256,
        actor: auth?.user_id || 'operator',
        eventType: 'FISCAL_VALIDATION_EXECUTED',
        timestamp: createdAt
      });

      return res.status(201).json(record);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Dados inválidos para validação fiscal.' });
    }
  });

  router.get('/api/v1/fiscal/validations', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'fiscal_validations',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const validations = rows
      .map(r => ({ ...r.data, validationId: String(r.data.validationId || r.id) }) as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return res.json({ count: validations.length, validations });
  });

  router.get('/api/v1/fiscal/validations/:id', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('fiscal_validations', req.params.id);
    if (!stored) return res.status(404).json({ error: `Validação '${req.params.id}' não encontrada.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    return res.json({ ...stored.data, validationId: String(stored.data.validationId || stored.id) });
  });

  router.get('/api/v1/fiscal/validations/:id/preview', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('fiscal_validations', req.params.id);
    if (!stored) return res.status(404).json({ error: `Validação '${req.params.id}' não encontrada.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    const effectiveTenant = String(stored.data.tenantId || callerTenant || 'tenant_local_demo');
    const branding = await loadTenantBrandingForExport(db, effectiveTenant);
    const c = stored.data as FiscalValidationComputation;
    const validationId = String(stored.data.validationId || stored.id);
    const output = buildFiscalValidationMarkdown(validationId, c);
    const outline = extractDocumentOutline(output);
    const contentSha256 = `sha256:${createHash('sha256').update(output, 'utf8').digest('hex')}`;

    return res.json({
      validationId,
      title: `Dossier Fiscal ${c.validationType} (${c.period}) — ${c.companyName}`,
      roleKey: c.validationType === 'INSS_PAYROLL' ? 'payroll_tax' : 'vat',
      displayName: 'Validador Determinístico AGT & INSS',
      department: 'Tax & Compliance',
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

  router.get('/api/v1/fiscal/validations/:id/export', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('fiscal_validations', req.params.id);
    if (!stored) return res.status(404).json({ error: `Validação '${req.params.id}' não encontrada.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    const effectiveTenant = String(stored.data.tenantId || callerTenant);
    const branding = await loadTenantBrandingForExport(db, effectiveTenant);
    const c = stored.data as FiscalValidationComputation;
    const validationId = String(stored.data.validationId || stored.id);
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const inline = req.query.inline === '1' || req.query.inline === 'true' || req.query.disposition === 'inline';

    const exported =
      format === 'xlsx'
        ? { ...buildFiscalValidationXlsxBuffer(validationId, c, branding), format: 'xlsx' }
        : exportTaskDocument(
            {
              id: validationId,
              title: `Dossier Fiscal ${c.validationType} (${c.period}) — ${c.companyName}`,
              roleKey: 'vat',
              displayName: 'Validador Determinístico AGT & INSS',
              department: 'Tax & Compliance',
              output: buildFiscalValidationMarkdown(validationId, c),
              completedAt: c.computedAt
            },
            format,
            branding
          );

    await db.insert('audit_events', `audit_fval_exp_${validationId}_${Date.now()}`, {
      tenantId: effectiveTenant,
      resourceId: validationId,
      format: exported.format,
      fileName: exported.fileName,
      fileSha256: exported.sha256,
      actor: auth?.user_id || 'operator',
      eventType: 'FISCAL_VALIDATION_EXPORTED',
      timestamp: new Date().toISOString()
    });

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${exported.fileName}"`);
    res.setHeader('X-Export-Sha256', exported.sha256);
    res.setHeader('X-Export-Format', exported.format);
    return res.send(exported.buffer);
  });

  return router;
}
