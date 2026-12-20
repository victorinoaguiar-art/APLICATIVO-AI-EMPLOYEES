import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { CompanyBrandingConfig, exportTaskDocument } from '../services/documentExportService.js';
import {
  buildEngineeringBoqMarkdown,
  buildEngineeringBoqXlsxBuffer,
  computeEngineeringBoq,
  EngineeringBoqComputation
} from '../services/engineeringBoqService.js';
import { parseCadBimFile } from '../services/cadBimParserService.js';
import { computeEngineeringCpu, DEFAULT_ANGOLA_CPUS } from '../services/engineeringCpuService.js';
import {
  buildScheduleMarkdown,
  buildScheduleXlsxBuffer,
  computeEngineeringSchedule,
  EngineeringScheduleComputation
} from '../services/engineeringScheduleService.js';
import { extractDocumentOutline } from './employeeRoutes.js';

async function loadTenantBranding(db: DatabaseDriver, tenantId: string): Promise<CompanyBrandingConfig> {
  const brandingRow = await db.findById('company_branding', `branding_${tenantId}`);
  if (brandingRow?.data) {
    return {
      companyName: String(brandingRow.data.companyName || 'Empresa Activa'),
      nif: brandingRow.data.nif ? String(brandingRow.data.nif) : undefined,
      address: brandingRow.data.address ? String(brandingRow.data.address) : undefined,
      city: brandingRow.data.city ? String(brandingRow.data.city) : undefined,
      country: brandingRow.data.country ? String(brandingRow.data.country) : undefined,
      phone: brandingRow.data.phone ? String(brandingRow.data.phone) : undefined,
      email: brandingRow.data.email ? String(brandingRow.data.email) : undefined,
      website: brandingRow.data.website ? String(brandingRow.data.website) : undefined,
      primaryColor: String(brandingRow.data.primaryColor || '#1e3a8a'),
      footerText: brandingRow.data.footerText ? String(brandingRow.data.footerText) : undefined,
      logoBase64: typeof brandingRow.data.logoBase64 === 'string' ? brandingRow.data.logoBase64 : null,
      logoMimeType: typeof brandingRow.data.logoMimeType === 'string' ? brandingRow.data.logoMimeType : null
    };
  }
  const companies = await db.findWhere('companies', d => !d.tenantId || d.tenantId === tenantId);
  const active = companies[0]?.data || {};
  return {
    companyName:
      active.identification?.tradeName ||
      active.identification?.legalName ||
      'Empresa Activa',
    nif: active.identification?.nif || undefined,
    address: active.location?.address || undefined,
    city: active.location?.city || 'Luanda',
    country: active.location?.country || 'Angola',
    phone: active.contacts?.phone || undefined,
    email: active.contacts?.email || undefined,
    website: active.contacts?.website || undefined,
    primaryColor: '#1e3a8a',
    footerText: 'Documento técnico emitido pela Plataforma de Funcionários de IA'
  };
}

export function createEngineeringRouter(): Router {
  const router = Router();

  // Cálculo determinístico de Mapa de Quantidades (BOQ), Auto de Medição e Curva S
  router.post('/api/v1/engineering/boq/calculate', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const computed = computeEngineeringBoq(req.body || {});
      const boqId = `boq_${Date.now()}_${randomUUID().slice(0, 6)}`;
      const createdAt = new Date().toISOString();
      const record = {
        boqId,
        tenantId,
        createdBy: auth?.user_id || 'operator',
        createdAt,
        ...computed
      };

      const db = DatabaseDriver.getInstance();
      await db.insert('engineering_boqs', boqId, record);
      await db.insert('audit_events', `audit_boq_${boqId}`, {
        tenantId,
        resourceId: boqId,
        projectName: computed.projectName,
        contractRef: computed.contractRef,
        measurementNumber: computed.measurementNumber,
        totalContract: computed.totals.totalContract,
        totalCurrent: computed.totals.totalCurrent,
        overrunItemsCount: computed.totals.overrunItemsCount,
        calculationSha256: computed.calculationSha256,
        actor: auth?.user_id || 'operator',
        eventType: 'ENGINEERING_BOQ_CALCULATED',
        timestamp: createdAt
      });

      return res.status(201).json(record);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Dados inválidos para cálculo de BOQ.' });
    }
  });

  router.get('/api/v1/engineering/boq', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'engineering_boqs',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const boqs = rows
      .map(r => ({ ...r.data, boqId: String(r.data.boqId || r.id) }) as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return res.json({ count: boqs.length, boqs });
  });

  router.get('/api/v1/engineering/boq/:boqId', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('engineering_boqs', req.params.boqId);
    if (!stored) {
      return res.status(404).json({ error: `BOQ '${req.params.boqId}' não encontrado.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    return res.json({ ...stored.data, boqId: String(stored.data.boqId || stored.id) });
  });

  router.get('/api/v1/engineering/boq/:boqId/preview', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('engineering_boqs', req.params.boqId);
    if (!stored) {
      return res.status(404).json({ error: `BOQ '${req.params.boqId}' não encontrado.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const effectiveTenant = String(stored.data.tenantId || callerTenant || 'tenant_local_demo');
    const branding = await loadTenantBranding(db, effectiveTenant);
    const computed = stored.data as EngineeringBoqComputation;
    const boqId = String(stored.data.boqId || stored.id);
    const output = buildEngineeringBoqMarkdown(boqId, computed);
    const outline = extractDocumentOutline(output);
    const contentSha256 = `sha256:${createHash('sha256').update(output, 'utf8').digest('hex')}`;

    return res.json({
      boqId,
      title: `Auto de Medição n.º ${computed.measurementNumber} — ${computed.projectName}`,
      roleKey: 'quantity_surveying',
      displayName: 'Motor Determinístico de Engenharia & BOQ',
      department: 'Construction',
      output,
      completedAt: computed.computedAt,
      wordCount: outline.wordCount,
      charCount: outline.charCount,
      estimatedPages: outline.estimatedPages,
      sections: outline.sections,
      contentSha256,
      branding
    });
  });

  router.get('/api/v1/engineering/boq/:boqId/export', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('engineering_boqs', req.params.boqId);
    if (!stored) {
      return res.status(404).json({ error: `BOQ '${req.params.boqId}' não encontrado.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const effectiveTenant = String(stored.data.tenantId || callerTenant);
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const inline =
      req.query.inline === '1' ||
      req.query.inline === 'true' ||
      req.query.disposition === 'inline';
    const branding = await loadTenantBranding(db, effectiveTenant);
    const computed = stored.data as EngineeringBoqComputation;
    const boqId = String(stored.data.boqId || stored.id);

    let exported: { buffer: Buffer; fileName: string; mimeType: string; sha256: string; sizeBytes: number; format: string };
    if (format === 'xlsx') {
      const xlsxRes = buildEngineeringBoqXlsxBuffer(boqId, computed, branding);
      exported = { ...xlsxRes, format: 'xlsx' };
    } else {
      const md = buildEngineeringBoqMarkdown(boqId, computed);
      const docRes = exportTaskDocument(
        {
          id: boqId,
          title: `Auto de Medição n.º ${computed.measurementNumber} — ${computed.projectName}`,
          roleKey: 'quantity_surveyor',
          displayName: 'Motor Determinístico de Engenharia & BOQ',
          department: 'Construction',
          output: md,
          completedAt: computed.computedAt
        },
        format,
        branding
      );
      exported = docRes;
    }

    await db.insert('audit_events', `audit_boq_exp_${boqId}_${Date.now()}`, {
      tenantId: effectiveTenant,
      resourceId: boqId,
      format: exported.format,
      fileName: exported.fileName,
      sizeBytes: exported.sizeBytes,
      fileSha256: exported.sha256,
      actor: auth?.user_id || 'operator',
      eventType: 'ENGINEERING_BOQ_EXPORTED',
      timestamp: new Date().toISOString()
    });

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${exported.fileName}"`);
    res.setHeader('X-Export-Sha256', exported.sha256);
    res.setHeader('X-Export-Format', exported.format);
    return res.send(exported.buffer);
  });

  // ===== Nível 2a: Parser de Plantas AutoCAD (.dxf) e BIM (.ifc) =====
  router.post('/api/v1/engineering/cad-bim/parse', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const { fileName, content, base64Data } = req.body || {};
      const text = typeof content === 'string' && content.trim()
        ? content
        : typeof base64Data === 'string' && base64Data.trim()
          ? Buffer.from(base64Data, 'base64').toString('utf8')
          : '';
      const parsed = parseCadBimFile(String(fileName || 'planta.dxf'), text);

      const db = DatabaseDriver.getInstance();
      await db.insert('audit_events', `audit_cad_${Date.now()}_${randomUUID().slice(0, 5)}`, {
        tenantId,
        fileName: parsed.fileName,
        format: parsed.format,
        elementsCount: parsed.elementsCount,
        totalAreaM2: parsed.totalAreaM2,
        fileSha256: parsed.fileSha256,
        actor: auth?.user_id || 'operator',
        eventType: 'ENGINEERING_CAD_BIM_PARSED',
        timestamp: parsed.parsedAt
      });

      return res.json(parsed);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Erro ao interpretar ficheiro DXF/IFC.' });
    }
  });

  // ===== Nível 2b: Composição de Preços Unitários (CPU / BDI) =====
  router.get('/api/v1/engineering/cpu', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'engineering_cpus',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const customCpus = rows
      .map(r => ({ ...r.data, cpuId: String(r.data.cpuId || r.id), isDefault: false }) as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const defaults = DEFAULT_ANGOLA_CPUS.map(def => ({
      cpuId: `default_${def.code.toLowerCase()}`,
      isDefault: true,
      ...computeEngineeringCpu(def)
    }));

    return res.json({ count: customCpus.length + defaults.length, customCount: customCpus.length, cpus: [...customCpus, ...defaults] });
  });

  router.post('/api/v1/engineering/cpu', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const computed = computeEngineeringCpu(req.body || {});
      const cpuId = `cpu_${Date.now()}_${randomUUID().slice(0, 6)}`;
      const createdAt = new Date().toISOString();
      const record = {
        cpuId,
        tenantId,
        createdBy: auth?.user_id || 'operator',
        createdAt,
        isDefault: false,
        ...computed
      };
      const db = DatabaseDriver.getInstance();
      await db.insert('engineering_cpus', cpuId, record);
      await db.insert('audit_events', `audit_cpu_${cpuId}`, {
        tenantId,
        resourceId: cpuId,
        code: computed.code,
        finalUnitPrice: computed.finalUnitPrice,
        calculationSha256: computed.calculationSha256,
        actor: auth?.user_id || 'operator',
        eventType: 'ENGINEERING_CPU_SAVED',
        timestamp: createdAt
      });
      return res.status(201).json(record);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Dados inválidos para CPU/BDI.' });
    }
  });

  router.delete('/api/v1/engineering/cpu/:cpuId', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('engineering_cpus', req.params.cpuId);
    if (!stored) return res.status(404).json({ error: `CPU '${req.params.cpuId}' não encontrada.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    await db.delete('engineering_cpus', req.params.cpuId);
    return res.json({ deleted: true, cpuId: req.params.cpuId });
  });

  // ===== Nível 2c: Cronograma Físico-Financeiro (Gantt + Curva S + SVG Vectorial) =====
  router.post('/api/v1/engineering/schedule/calculate', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const computed = computeEngineeringSchedule(req.body || {});
      const scheduleId = `sch_${Date.now()}_${randomUUID().slice(0, 6)}`;
      const createdAt = new Date().toISOString();
      const record = {
        scheduleId,
        tenantId,
        createdBy: auth?.user_id || 'operator',
        createdAt,
        ...computed
      };
      const db = DatabaseDriver.getInstance();
      await db.insert('engineering_schedules', scheduleId, record);
      await db.insert('audit_events', `audit_sch_${scheduleId}`, {
        tenantId,
        resourceId: scheduleId,
        projectName: computed.projectName,
        totalMonths: computed.totalMonths,
        totalPlanned: computed.totalPlanned,
        overallProgressPct: computed.overallProgressPct,
        actor: auth?.user_id || 'operator',
        eventType: 'ENGINEERING_SCHEDULE_CALCULATED',
        timestamp: createdAt
      });
      return res.status(201).json(record);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Dados inválidos para cronograma.' });
    }
  });

  router.get('/api/v1/engineering/schedule', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'engineering_schedules',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const schedules = rows
      .map(r => ({ ...r.data, scheduleId: String(r.data.scheduleId || r.id) }) as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return res.json({ count: schedules.length, schedules });
  });

  router.get('/api/v1/engineering/schedule/:scheduleId/preview', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('engineering_schedules', req.params.scheduleId);
    if (!stored) return res.status(404).json({ error: `Cronograma '${req.params.scheduleId}' não encontrado.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    const effectiveTenant = String(stored.data.tenantId || callerTenant || 'tenant_local_demo');
    const branding = await loadTenantBranding(db, effectiveTenant);
    const c = stored.data as EngineeringScheduleComputation;
    const scheduleId = String(stored.data.scheduleId || stored.id);
    const output = buildScheduleMarkdown(scheduleId, c);
    const outline = extractDocumentOutline(output);
    const contentSha256 = `sha256:${createHash('sha256').update(output, 'utf8').digest('hex')}`;
    return res.json({
      scheduleId,
      title: `Cronograma Físico-Financeiro — ${c.projectName}`,
      roleKey: 'project_planner',
      displayName: 'Motor de Cronograma Gantt & Curva S',
      department: 'Projects',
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

  router.get('/api/v1/engineering/schedule/:scheduleId/export', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('engineering_schedules', req.params.scheduleId);
    if (!stored) return res.status(404).json({ error: `Cronograma '${req.params.scheduleId}' não encontrado.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    const c = stored.data as EngineeringScheduleComputation;
    const scheduleId = String(stored.data.scheduleId || stored.id);
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const inline = req.query.inline === '1' || req.query.inline === 'true' || req.query.disposition === 'inline';

    if (format === 'svg_gantt' || format === 'svg_curves') {
      const svg = format === 'svg_gantt' ? c.ganttSvg : c.curveSSvg;
      const buf = Buffer.from(String(svg || ''), 'utf8');
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${format}_${scheduleId}.svg"`);
      return res.send(buf);
    }

    const effectiveTenant = String(stored.data.tenantId || callerTenant);
    const branding = await loadTenantBranding(db, effectiveTenant);
    const exported = format === 'xlsx'
      ? { ...buildScheduleXlsxBuffer(scheduleId, c, branding), format: 'xlsx' }
      : exportTaskDocument(
          {
            id: scheduleId,
            title: `Cronograma Físico-Financeiro — ${c.projectName}`,
            roleKey: 'project_planner',
            displayName: 'Motor de Cronograma Gantt & Curva S',
            department: 'Projects',
            output: buildScheduleMarkdown(scheduleId, c),
            completedAt: c.computedAt
          },
          format,
          branding
        );

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${exported.fileName}"`);
    res.setHeader('X-Export-Sha256', exported.sha256);
    return res.send(exported.buffer);
  });

  return router;
}
