import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { RolePackRegistry, runCatalogIntegrityGate } from '@ai-employee/rolepack';
import { createOperationalApproval, verifyOperationalApproval } from '../services/operationalApprovalBridge.js';
import { parseFinancialOrderFromInstruction } from '../services/financialOrderParser.js';
import { formatOperationalStatusMessagePt, mapToOperationalTaskStatus } from '@ai-employee/shared';
import { isSensitiveOperation } from '@ai-employee/policies';
import { parseAmountToCentimos, formatCentimosKz } from '@ai-employee/approvals';
import { ModelGateway } from '@ai-employee/runtime';
import { EvaluationRunner } from '@ai-employee/evaluation-sdk';
import { ConnectorRegistry } from '@ai-employee/tool-sdk';
import { DatabaseDriver } from '@ai-employee/shared';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { checkEmergencyBlock } from './securityControlRoutes.js';
import {
  buildEmployeeExecutionContext,
  computeKnowledgeValidityStatus,
  getDepartmentSop,
  hasSpecializedSop,
  TaskAttachmentInput
} from '../services/employeeContextBuilder.js';
import { parseUploadedDocumentWithOcr, ParsedDocumentResult } from '../services/documentParserService.js';
import { CompanyBrandingConfig, exportTaskDocument } from '../services/documentExportService.js';
import {
  COMPLEX_DOCUMENT_TEMPLATES,
  executeComplexDocumentPipeline,
  getComplexDocumentProgress,
  startComplexDocumentAsyncJob
} from '../services/complexDocumentService.js';
import {
  deliverTaskResult,
  getDeliveryChannelsStatus,
  DeliveryChannel,
  DeliveryTarget
} from '../services/taskDeliveryService.js';
import { buildCatalogAuditSummary, getRolePlaybook } from '../services/rolePlaybookService.js';
import { dispatchDeterministicRuntimeTask } from '../services/deterministicRuntimeDispatcher.js';
import { retrieveRelevantMemories } from '../services/memoryService.js';
import { getActiveApprovedRulesForContext } from '../services/learningService.js';
import { searchTrainingPassages } from '../services/trainingCenterService.js';
import {
  evaluatePreTaskLimitations,
  getCommunicationProfile,
  recordCitations,
  CitationStatementType
} from '../services/intelligenceControlService.js';

export interface DocumentOutlineSection {
  index: number;
  level: number;
  title: string;
  anchorId: string;
}

export function extractDocumentOutline(markdown: string): {
  sections: DocumentOutlineSection[];
  wordCount: number;
  charCount: number;
  estimatedPages: number;
} {
  const text = String(markdown || '');
  const lines = text.split(/\r?\n/);
  const sections: DocumentOutlineSection[] = [];
  for (const rawLine of lines) {
    const match = rawLine.trim().match(/^(#{1,3})\s+(.+?)\s*#*$/);
    if (!match) continue;
    const level = match[1].length;
    const title = match[2].replace(/\*\*/g, '').trim();
    if (!title) continue;
    const index = sections.length + 1;
    sections.push({
      index,
      level,
      title,
      anchorId: `sec-${index}`
    });
  }
  const plain = text.replace(/[#*_`>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const wordCount = plain ? plain.split(' ').filter(Boolean).length : 0;
  const charCount = text.length;
  const estimatedPages = Math.max(1, Math.ceil(wordCount / 360));
  return { sections, wordCount, charCount, estimatedPages };
}

export async function loadTenantBrandingForExport(
  db: DatabaseDriver,
  effectiveTenant: string
): Promise<CompanyBrandingConfig> {
  const brandingRow = await db.findById('company_branding', `branding_${effectiveTenant}`);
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
  const companies = await db.findWhere(
    'companies',
    d => !d.tenantId || d.tenantId === effectiveTenant
  );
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
    footerText: 'Documento emitido digitalmente pela Plataforma de Funcionários de IA'
  };
}

export function createEmployeeRouter(): Router {
  const router = Router();
  const registry = RolePackRegistry.getInstance();

  router.get('/api/v1/catalog/integrity', (_req, res) => {
    res.json(runCatalogIntegrityGate());
  });

  // Auditoria estruturada do catálogo 500/500 & Playbooks por cargo (antes de :roleKey)
  router.get('/api/v1/employees/audit/catalog', (_req, res) => {
    return res.json(buildCatalogAuditSummary(registry.list({})));
  });

  router.get('/api/v1/employees/:roleKey/playbook', (req, res) => {
    const role = registry.get(req.params.roleKey);
    if (!role) {
      return res.status(404).json({ error: `RolePack '${req.params.roleKey}' not found`, code: 'ROLEPACK_NOT_FOUND' });
    }
    return res.json(getRolePlaybook(role));
  });

  router.get('/api/v1/rolepacks', (req, res) => {
    const { department, lifecycle, capability, tool } = req.query;
    const roles = registry.list({
      department: department as string,
      lifecycle: lifecycle as string,
      capability: capability as string,
      tool: tool as string
    });
    res.json({
      count: roles.length,
      departments: registry.departments(),
      rolePacks: roles
    });
  });

  router.get('/api/v1/rolepacks/:key', (req, res) => {
    const role = registry.get(req.params.key);
    if (!role) {
      return res.status(404).json({ error: `RolePack ${req.params.key} not found` });
    }
    res.json(role);
  });

  // Alias amigável com pesquisa por nome, role_key, departamento e risco
  router.get('/api/v1/employees', (req, res) => {
    const { department, search, risk } = req.query;
    let roles = registry.list({
      department: department as string
    });
    if (risk && typeof risk === 'string') {
      roles = roles.filter(r => r.risk.level === risk);
    }
    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      roles = roles.filter(
        r =>
          r.role_key.toLowerCase().includes(q) ||
          r.display_name.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q)
      );
    }
    res.json({
      count: roles.length,
      departments: registry.departments(),
      employees: roles
    });
  });

  router.get('/api/v1/employees/:roleKey', (req, res) => {
    const role = registry.get(req.params.roleKey);
    if (!role) {
      return res.status(404).json({ error: `Employee '${req.params.roleKey}' not found` });
    }
    res.json(role);
  });

  // Avaliação técnica real de prontidão (6 eixos dinâmicos — substitui score fixo 95.0)
  router.get('/api/v1/employees/:roleKey/evaluation', async (req, res) => {
    const role = registry.get(req.params.roleKey);
    if (!role) {
      return res.status(404).json({ error: `Employee '${req.params.roleKey}' not found` });
    }
    const modelKeys = ModelGateway.getInstance().getApiKeysConfig();
    const liveLlmConfigured =
      modelKeys.gemini.configured || modelKeys.openai.configured || modelKeys.anthropic.configured;
    const env = process.env.NODE_ENV === 'production' ? 'production' : 'development';
    const sop = getDepartmentSop(role.department);
    const resolvedTools = ConnectorRegistry.getInstance().resolveRoleTools(role.tools?.required || [], env);
    const callerTenant = getAuthenticatedTenantId(req);
    const knowledgeDocs = await DatabaseDriver.getInstance().findWhere(
      'knowledge_sources',
      d => !d.tenantId || d.tenantId === callerTenant || String(d.scope || '').toLowerCase() === 'global'
    );
    const evaluation = await EvaluationRunner.evaluateRolePack(role, {
      hasSpecializedSop: hasSpecializedSop(role.department),
      liveLlmConfigured,
      knowledgeSourcesCount: knowledgeDocs.length,
      environment: env
    });
    res.json({
      roleKey: role.role_key,
      displayName: role.display_name,
      department: role.department,
      riskLevel: role.risk.level,
      approvalPolicy: role.approval_policy,
      evaluation,
      sop,
      resolvedTools,
      knowledgeSourcesCount: knowledgeDocs.length
    });
  });

  // Biblioteca de Conhecimento persistida em PostgreSQL (usada pelo RAG no execute)
  router.get('/api/v1/knowledge/sources', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const todayIso = new Date().toISOString().slice(0, 10);
    const rows = await db.findWhere(
      'knowledge_sources',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant || String(d.scope || '').toLowerCase() === 'global'
    );
    const sources = rows
      .map(r => {
        const d = r.data || {};
        const { base64Data: _omitB64, ...rest } = d;
        return {
          ...rest,
          id: String(d.id || r.id),
          version: d.version ? String(d.version) : '1.0',
          jurisdiction: d.jurisdiction ? String(d.jurisdiction) : 'Angola',
          validityStatus: computeKnowledgeValidityStatus(d, todayIso)
        } as Record<string, any>;
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.json({
      count: sources.length,
      sources
    });
  });

  router.post('/api/v1/knowledge/sources', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const {
      title,
      category,
      scope,
      content,
      version,
      effectiveDate,
      expiresAt,
      jurisdiction,
      sourceRef,
      fileName,
      mimeType,
      base64Data
    } = req.body || {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'title is required' });
    }

    const userNotes = typeof content === 'string' ? content.trim() : '';
    let parsedFile: ParsedDocumentResult | null = null;
    if (typeof base64Data === 'string' && base64Data.trim()) {
      try {
        parsedFile = await parseUploadedDocumentWithOcr({
          name: typeof fileName === 'string' && fileName.trim() ? fileName.trim() : `${title.trim()}.pdf`,
          mimeType: typeof mimeType === 'string' ? mimeType : undefined,
          base64Data
        });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || 'Ficheiro inválido para a Biblioteca de Conhecimento.' });
      }
    }

    const cleanContent = parsedFile
      ? [userNotes, parsedFile.extractedText].filter(Boolean).join('\n\n')
      : (userNotes || title.trim());

    const hash = parsedFile
      ? parsedFile.sha256
      : `sha256:${createHash('sha256').update(cleanContent, 'utf8').digest('hex')}`;
    const todayIso = new Date().toISOString().slice(0, 10);
    const cleanEffective = typeof effectiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate.trim())
      ? effectiveDate.trim()
      : todayIso;
    const cleanExpires = typeof expiresAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expiresAt.trim())
      ? expiresAt.trim()
      : null;

    const id = `KNO-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4)}`;
    const dbRecord: Record<string, any> = {
      id,
      tenantId,
      title: title.trim().slice(0, 180),
      category: typeof category === 'string' && category.trim() ? category.trim() : 'Legislação Fiscal',
      scope: typeof scope === 'string' && scope.trim() ? scope.trim() : 'Global',
      content: cleanContent,
      version: typeof version === 'string' && version.trim() ? version.trim().slice(0, 24) : '1.0',
      effectiveDate: cleanEffective,
      expiresAt: cleanExpires,
      jurisdiction: typeof jurisdiction === 'string' && jurisdiction.trim() ? jurisdiction.trim().slice(0, 60) : 'Angola',
      sourceRef: typeof sourceRef === 'string' && sourceRef.trim() ? sourceRef.trim().slice(0, 140) : null,
      ...(parsedFile
        ? {
            fileName: parsedFile.name,
            fileKind: parsedFile.kind,
            fileSizeBytes: parsedFile.sizeBytes,
            fileSummary: parsedFile.summary,
            mimeType: parsedFile.mimeType,
            supportsInlineGemini: parsedFile.supportsInlineGemini,
            ...(parsedFile.kind === 'PDF' && parsedFile.sizeBytes <= 4 * 1024 * 1024 && parsedFile.base64Data
              ? { base64Data: parsedFile.base64Data }
              : {})
          }
        : {}),
      status: 'Publicada',
      hash,
      createdBy: auth?.user_id || 'operator',
      createdAt: new Date().toISOString()
    };
    dbRecord.validityStatus = computeKnowledgeValidityStatus(dbRecord, todayIso);

    const db = DatabaseDriver.getInstance();
    await db.insert('knowledge_sources', id, dbRecord);
    await db.insert('audit_events', `audit_kno_${id}`, {
      tenantId,
      resourceId: id,
      fileKind: parsedFile?.kind || 'TEXT',
      version: dbRecord.version,
      effectiveDate: cleanEffective,
      expiresAt: cleanExpires,
      actor: auth?.user_id || 'operator',
      eventType: 'KNOWLEDGE_SOURCE_ADDED',
      hash,
      timestamp: dbRecord.createdAt
    });
    const { base64Data: _omitB64, ...publicRecord } = dbRecord;
    res.status(201).json(publicRecord);
  });

  router.put('/api/v1/knowledge/sources/:id/status', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req);
    const { status } = req.body || {};
    if (!status || !['Publicada', 'Revogada', 'Em Revisão'].includes(String(status))) {
      return res.status(400).json({ error: 'status must be Publicada, Revogada, or Em Revisão' });
    }
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('knowledge_sources', req.params.id);
    if (!stored) {
      return res.status(404).json({ error: `Fonte '${req.params.id}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant && String(stored.data.scope || '').toLowerCase() !== 'global') {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    const updatedAt = new Date().toISOString();
    const updated = await db.update('knowledge_sources', req.params.id, {
      status: String(status),
      updatedAt
    });
    const nextData = updated?.data || { ...stored.data, status: String(status), updatedAt };
    const { base64Data: _omitB64, ...publicData } = nextData;
    publicData.validityStatus = computeKnowledgeValidityStatus(nextData);
    await db.insert('audit_events', `audit_kno_st_${req.params.id}_${Date.now()}`, {
      tenantId: stored.data.tenantId || callerTenant,
      resourceId: req.params.id,
      decision: String(status),
      actor: auth?.user_id || 'operator',
      eventType: 'KNOWLEDGE_SOURCE_STATUS_CHANGED',
      timestamp: updatedAt
    });
    return res.json(publicData);
  });

  // Upload persistente de documentos externos (PDF, Excel .xlsx/.xls, Word .docx, CSV, TXT, Imagens até 10 MB)
  router.post('/api/v1/documents/upload', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const { name, mimeType, base64Data, content } = req.body || {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'name is required' });
    }

    try {
      const parsed = await parseUploadedDocumentWithOcr({
        name: name.trim(),
        mimeType: typeof mimeType === 'string' ? mimeType : undefined,
        base64Data: typeof base64Data === 'string' ? base64Data : undefined,
        content: typeof content === 'string' ? content : undefined
      });

      const documentId = `doc_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const createdAt = new Date().toISOString();
      const dbRecord: Record<string, any> = {
        documentId,
        tenantId,
        uploadedBy: auth?.user_id || 'operator',
        name: parsed.name,
        mimeType: parsed.mimeType,
        kind: parsed.kind,
        sizeBytes: parsed.sizeBytes,
        sha256: parsed.sha256,
        summary: parsed.summary,
        extractedText: parsed.extractedText,
        ...(parsed.sheetCount !== undefined ? { sheetCount: parsed.sheetCount } : {}),
        ...(parsed.rowCount !== undefined ? { rowCount: parsed.rowCount } : {}),
        ...(parsed.numericTotals !== undefined ? { numericTotals: parsed.numericTotals } : {}),
        supportsInlineGemini: parsed.supportsInlineGemini,
        ...(parsed.supportsInlineGemini && parsed.base64Data ? { base64Data: parsed.base64Data } : {}),
        createdAt
      };

      const db = DatabaseDriver.getInstance();
      await db.insert('uploaded_documents', documentId, dbRecord);
      await db.insert('audit_events', `audit_doc_${documentId}`, {
        tenantId,
        documentId,
        name: parsed.name,
        kind: parsed.kind,
        sizeBytes: parsed.sizeBytes,
        sha256: parsed.sha256,
        actor: auth?.user_id || 'operator',
        eventType: 'DOCUMENT_UPLOADED',
        timestamp: createdAt
      });

      const { base64Data: _omitBase64, extractedText: _omitText, ...publicMeta } = dbRecord;
      return res.status(201).json(publicMeta);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Falha ao processar documento.' });
    }
  });

  router.get('/api/v1/documents', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'uploaded_documents',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const documents = rows
      .map(r => {
        const d = r.data || {};
        const { base64Data: _omitBase64, extractedText: _omitText, ...meta } = d;
        return { ...meta, documentId: d.documentId || r.id } as Record<string, any>;
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return res.json({ count: documents.length, documents });
  });

  // Modelos estruturados de Documento Complexo Multi-Secção
  router.get('/api/v1/documents/templates', (_req, res) => {
    return res.json({
      count: COMPLEX_DOCUMENT_TEMPLATES.length,
      templates: COMPLEX_DOCUMENT_TEMPLATES
    });
  });

  // Progresso em directo capítulo a capítulo do Modo Documento Complexo
  router.get('/api/v1/complex-documents/progress/:progressId', (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const state = getComplexDocumentProgress(req.params.progressId);
    if (!state) {
      return res.status(404).json({ error: 'Progresso não encontrado.' });
    }
    if (callerTenant && state.tenantId && state.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    return res.json(state);
  });

  router.get('/api/v1/delivery/channels', (_req, res) => {
    res.json(getDeliveryChannelsStatus());
  });

  router.post('/api/v1/tasks/:taskId/deliver', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('tasks', req.params.taskId);

    if (!stored) {
      return res.status(404).json({ error: `Tarefa '${req.params.taskId}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const { channels, email, whatsapp, subject, attachFormat } = req.body || {};
    const validChannels: DeliveryChannel[] = Array.isArray(channels)
      ? Array.from(new Set(channels.filter((c: unknown): c is DeliveryChannel => c === 'IN_APP' || c === 'EMAIL' || c === 'WHATSAPP')))
      : [];

    if (validChannels.length === 0) {
      return res.status(400).json({ error: 'channels must be a non-empty array containing IN_APP, EMAIL, or WHATSAPP' });
    }

    const validAttachFormat =
      attachFormat === 'pdf' || attachFormat === 'docx' || attachFormat === 'xlsx' || attachFormat === 'none'
        ? attachFormat
        : undefined;

    const target: DeliveryTarget = {
      channels: validChannels,
      ...(typeof email === 'string' ? { email } : {}),
      ...(typeof whatsapp === 'string' ? { whatsapp } : {}),
      ...(typeof subject === 'string' ? { subject } : {}),
      ...(validAttachFormat ? { attachFormat: validAttachFormat } : {})
    };

    const deliveries = await deliverTaskResult(
      { ...stored.data, id: String(stored.data.id || stored.id) },
      target,
      auth?.user_id || 'operator'
    );
    res.json({
      taskId: req.params.taskId,
      deliveries,
      channelsStatus: getDeliveryChannelsStatus()
    });
  });

  router.get('/api/v1/tasks/:taskId/export', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('tasks', req.params.taskId);

    if (!stored) {
      return res.status(404).json({ error: `Tarefa '${req.params.taskId}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const effectiveTenant = String(stored.data.tenantId || callerTenant);
    const rawFormat = String(req.query.format || stored.data.preferredOutputFormat || 'pdf');
    const inline =
      req.query.inline === '1' ||
      req.query.inline === 'true' ||
      req.query.disposition === 'inline';

    const branding = await loadTenantBrandingForExport(db, effectiveTenant);

    const ctxMeta = (stored.data.contextMetadata && typeof stored.data.contextMetadata === 'object')
      ? stored.data.contextMetadata as Record<string, any>
      : {};
    const knowledgeList = Array.isArray(ctxMeta.knowledgeSourcesUsed)
      ? ctxMeta.knowledgeSourcesUsed.map((k: any) => (typeof k === 'string' ? k : String(k?.title || ''))).filter(Boolean)
      : [];

    const exported = exportTaskDocument(
      {
        id: String(stored.data.id || stored.id),
        title: stored.data.title ? String(stored.data.title) : undefined,
        roleKey: stored.data.roleKey ? String(stored.data.roleKey) : undefined,
        displayName: stored.data.displayName ? String(stored.data.displayName) : undefined,
        customName: typeof stored.data.customName === 'string' ? stored.data.customName : null,
        department: stored.data.department ? String(stored.data.department) : undefined,
        output: String(stored.data.output || ''),
        completedAt: stored.data.completedAt ? String(stored.data.completedAt) : undefined,
        preferredOutputFormat: stored.data.preferredOutputFormat ? String(stored.data.preferredOutputFormat) : undefined,
        traceability: {
          executionMode: String(ctxMeta.executionMode || (stored.data.provider === 'GOOGLE_GEMINI' ? 'LIVE_AI_VERIFIED' : 'PLATFORM_EXECUTION')),
          deterministicEngine: typeof ctxMeta.deterministicEngine === 'string' ? ctxMeta.deterministicEngine : null,
          modelProvider: stored.data.provider ? String(stored.data.provider) : null,
          modelName: stored.data.model ? String(stored.data.model) : null,
          knowledgeSources: knowledgeList,
          verificationNote: typeof ctxMeta.verificationNote === 'string'
            ? ctxMeta.verificationNote
            : 'Documento auditado com integridade SHA-256 e supervisão humana configurável (HITL).'
        }
      },
      rawFormat,
      branding
    );

    await db.insert('audit_events', `audit_exp_${req.params.taskId}_${Date.now()}`, {
      tenantId: effectiveTenant,
      taskId: req.params.taskId,
      format: exported.format,
      fileName: exported.fileName,
      sizeBytes: exported.sizeBytes,
      fileSha256: exported.sha256,
      inline,
      actor: auth?.user_id || 'operator',
      eventType: 'TASK_EXPORTED',
      timestamp: new Date().toISOString()
    });

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${exported.fileName}"`);
    res.setHeader('X-Export-Sha256', exported.sha256);
    res.setHeader('X-Export-Format', exported.format);
    return res.send(exported.buffer);
  });

  // Visualização integral de documento (dados + branding + índice + histórico de versões)
  router.get('/api/v1/tasks/:taskId/preview', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('tasks', req.params.taskId);

    if (!stored) {
      return res.status(404).json({ error: `Tarefa '${req.params.taskId}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const effectiveTenant = String(stored.data.tenantId || callerTenant || 'tenant_local_demo');
    const output = String(stored.data.output || '');
    const branding = await loadTenantBrandingForExport(db, effectiveTenant);
    const outline = extractDocumentOutline(output);
    const contentSha256 = `sha256:${createHash('sha256').update(output, 'utf8').digest('hex')}`;
    const taskId = String(stored.data.id || stored.id);

    // Cadeia de revisões pertencente ao mesmo tenant e mesma raiz
    const tenantTasks = await db.findWhere(
      'tasks',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const taskById = new Map<string, Record<string, any>>();
    for (const row of tenantTasks) {
      const data = { ...row.data, id: String(row.data.id || row.id) };
      taskById.set(data.id, data);
    }

    const resolveRootId = (startId: string): string => {
      let curId = startId;
      const visited = new Set<string>();
      while (curId && !visited.has(curId)) {
        visited.add(curId);
        const cur = taskById.get(curId);
        if (!cur) break;
        if (typeof cur.rootTaskId === 'string' && cur.rootTaskId.trim()) return cur.rootTaskId.trim();
        if (typeof cur.revisionOfTaskId === 'string' && cur.revisionOfTaskId.trim() && taskById.has(cur.revisionOfTaskId.trim())) {
          curId = cur.revisionOfTaskId.trim();
          continue;
        }
        break;
      }
      return curId;
    };

    const rootTaskId =
      (typeof stored.data.rootTaskId === 'string' && stored.data.rootTaskId.trim()) ||
      resolveRootId(taskId);

    const chain = Array.from(taskById.values())
      .filter(t => t.id === rootTaskId || t.rootTaskId === rootTaskId || resolveRootId(t.id) === rootTaskId)
      .sort((a, b) => {
        const va = Number(a.versionNumber || 0);
        const vb = Number(b.versionNumber || 0);
        if (va && vb && va !== vb) return va - vb;
        return String(a.completedAt || a.createdAt || '').localeCompare(String(b.completedAt || b.createdAt || ''));
      });

    const revisions = chain.map((t, idx) => ({
      taskId: t.id,
      versionNumber: Number(t.versionNumber) > 0 ? Number(t.versionNumber) : idx + 1,
      title: String(t.title || t.displayName || t.id),
      completedAt: t.completedAt ? String(t.completedAt) : undefined,
      revisionNote: typeof t.revisionNote === 'string' ? t.revisionNote : null,
      isCurrent: t.id === taskId
    }));

    const currentRevision = revisions.find(r => r.taskId === taskId);
    const versionNumber = currentRevision?.versionNumber || Number(stored.data.versionNumber || 1);

    const feedbackRows = await db.findWhere(
      'task_feedback',
      d => d.taskId === taskId && (!callerTenant || !d.tenantId || d.tenantId === callerTenant)
    );
    const feedback = feedbackRows
      .map(r => r.data as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    return res.json({
      taskId,
      rootTaskId,
      versionNumber,
      revisionOfTaskId: typeof stored.data.revisionOfTaskId === 'string' ? stored.data.revisionOfTaskId : null,
      title: String(stored.data.title || stored.data.displayName || taskId),
      roleKey: stored.data.roleKey ? String(stored.data.roleKey) : 'general_employee',
      displayName: stored.data.displayName ? String(stored.data.displayName) : 'Funcionário de IA',
      customName: typeof stored.data.customName === 'string' ? stored.data.customName : null,
      department: stored.data.department ? String(stored.data.department) : 'Geral',
      output,
      completedAt: stored.data.completedAt ? String(stored.data.completedAt) : undefined,
      status: String(stored.data.status || 'COMPLETED'),
      preferredOutputFormat: stored.data.preferredOutputFormat ? String(stored.data.preferredOutputFormat) : 'PDF',
      wordCount: outline.wordCount,
      charCount: outline.charCount,
      estimatedPages: outline.estimatedPages,
      sections: outline.sections,
      contentSha256,
      branding,
      revisions,
      feedback
    });
  });

  // Revisão directa de documento a partir do visualizador (gera nova versão v2, v3... com enforcement HITL)
  router.post('/api/v1/tasks/:taskId/revise', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('tasks', req.params.taskId);

    if (!stored) {
      return res.status(404).json({ error: `Tarefa '${req.params.taskId}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const { revisionInstruction, sectionTitle, approvalId, enableWebSearch } = req.body || {};
    if (!revisionInstruction || typeof revisionInstruction !== 'string' || !revisionInstruction.trim()) {
      return res.status(400).json({ error: 'revisionInstruction é obrigatório.', code: 'MISSING_REVISION_INSTRUCTION' });
    }

    const original = stored.data;
    const effectiveTenant = String(original.tenantId || callerTenant || 'tenant_local_demo');
    const originalRoleKey = String(original.roleKey || '');
    const role = registry.get(originalRoleKey);
    if (!role) {
      return res.status(404).json({ error: `RolePack '${originalRoleKey}' não encontrado.`, code: 'ROLEPACK_NOT_FOUND' });
    }

    const cleanInstruction = revisionInstruction.trim();
    const cleanSection = typeof sectionTitle === 'string' && sectionTitle.trim() ? sectionTitle.trim() : null;
    const newTaskId = `emp_task_${Date.now()}_${randomUUID().slice(0, 8)}`;

    if (role.approval_policy === 'AP.HUMAN_REQUIRED') {
      let approved = false;
      if (approvalId && typeof approvalId === 'string') {
        const check = await verifyOperationalApproval({
          approvalId,
          tenantId: effectiveTenant,
          roleKey: role.role_key
        });
        approved = check.approved;
      }

      if (!approved) {
        const apprRes = await createOperationalApproval({
          tenantId: effectiveTenant,
          taskId: newTaskId,
          employeeId: String(role.id),
          roleKey: role.role_key,
          department: role.department,
          requestedBy: auth?.user_id || 'operator',
          operationType: 'revise_document',
          toolKey: role.tools.required[0] || 'T.RUNTIME.LLM',
          requestedAction: `Revisão de ${role.display_name} (${role.risk.level})`,
          title: `Revisão: ${original.title || role.display_name}`,
          instruction: cleanInstruction,
          revisionOfTaskId: req.params.taskId,
          riskLevel: role.risk.level,
          autonomyLevel: role.autonomy.default,
          policyKey: role.approval_policy,
          payload: { revisionOfTaskId: req.params.taskId, revisionInstruction: cleanInstruction, sectionTitle: cleanSection },
          reason: `Revisão de documento de cargo ${role.risk.level} requer aprovação humana`
        });
        const pendingApprovalId = apprRes.approvalId || `appr_${Date.now()}_${randomUUID().slice(0, 8)}`;

        return res.status(202).json({
          status: 'PENDING_HUMAN_APPROVAL',
          operationalStatus: 'AGUARDA_APROVACAO',
          approvalId: pendingApprovalId,
          taskId: newTaskId,
          revisionOfTaskId: req.params.taskId,
          roleKey: role.role_key,
          riskLevel: role.risk.level,
          approvalPolicy: role.approval_policy,
          message: formatOperationalStatusMessagePt('AGUARDA_APROVACAO')
        });
      }
    }

    const existingOutput = String(original.output || '');
    const truncatedOriginal = existingOutput.length > 45000
      ? `${existingOutput.slice(0, 45000)}\n\n[... conteúdo truncado por segurança para caber no contexto ...]`
      : existingOutput;

    const fullRevisionPrompt = [
      `Foi solicitada uma ALTERAÇÃO ao documento "${String(original.title || original.id)}" (referência ${req.params.taskId}).`,
      cleanSection ? `Secção/Capítulo alvo da alteração: "${cleanSection}".` : 'Âmbito: Documento inteiro.',
      `Alteração solicitada pelo utilizador:\n${cleanInstruction}`,
      'Regras obrigatórias:',
      '- Devolve o DOCUMENTO INTEGRAL actualizado e pronto para impressão, mantendo toda a estrutura em Markdown (títulos #, tabelas, listas e conclusões).',
      '- Preserva integralmente as partes que não precisam de alteração.',
      '- Aplica rigorosamente todas as correcções solicitadas em Português claro e profissional.',
      '',
      '=== DOCUMENTO ACTUAL ===',
      truncatedOriginal
    ].join('\n');

    try {
      const execCtx = await buildEmployeeExecutionContext(role, effectiveTenant, fullRevisionPrompt, {
        excludeTaskId: newTaskId
      });
      const effectiveDisplayName = execCtx.customName
        ? `${execCtx.customName} (${role.display_name})`
        : role.display_name;

      const llmResponse = await ModelGateway.getInstance().generate({
        taskId: newTaskId,
        roleKey: role.role_key,
        employeeName: effectiveDisplayName,
        systemPrompt: execCtx.systemPrompt,
        userInstruction: fullRevisionPrompt,
        mediaParts: execCtx.mediaParts,
        enableWebSearch: Boolean(enableWebSearch)
      });

      const rootTaskId =
        (typeof original.rootTaskId === 'string' && original.rootTaskId.trim()) || req.params.taskId;
      const existingChain = await db.findWhere(
        'tasks',
        d =>
          (!callerTenant || !d.tenantId || d.tenantId === callerTenant) &&
          (d.id === rootTaskId || d.rootTaskId === rootTaskId || d.revisionOfTaskId === rootTaskId || d.revisionOfTaskId === req.params.taskId)
      );
      let maxVer = Math.max(1, Number(original.versionNumber || 1));
      for (const item of existingChain) {
        const v = Number(item.data.versionNumber || 0);
        if (v > maxVer) maxVer = v;
      }
      const versionNumber = maxVer + 1;
      const completedAt = new Date().toISOString();
      const baseTitle = String(original.title || role.display_name).replace(/\s*\(v\d+\)\s*$/i, '').trim();
      const revisedTitle = `${baseTitle} (v${versionNumber})`;

      const contextMetadata = {
        customName: execCtx.customName,
        profileVersion: execCtx.profileVersion,
        maturityLevel: execCtx.maturityLevel,
        intakeStatus: execCtx.intakeAssessment.status,
        sopTitle: execCtx.sopTitle,
        regulatoryFramework: execCtx.regulatoryFramework,
        companyName: execCtx.companyName,
        webSearchUsed: Boolean(llmResponse.webSearchUsed),
        ...(llmResponse.webSearchFallbackReason ? { webSearchFallbackReason: llmResponse.webSearchFallbackReason } : {}),
        groundingSources: llmResponse.groundingSources || [],
        knowledgeSourcesUsed: execCtx.knowledgeSourcesUsed.map(k => ({
          id: k.id,
          title: k.title,
          category: k.category
        })),
        historyMessagesUsed: execCtx.historyMessagesUsed,
        attachmentsUsed: execCtx.attachmentsUsed,
        isRevision: true,
        revisionOfTaskId: req.params.taskId,
        versionNumber
      };

      const taskRecord = {
        id: newTaskId,
        tenantId: effectiveTenant,
        roleKey: role.role_key,
        displayName: role.display_name,
        customName: execCtx.customName,
        department: role.department,
        title: revisedTitle,
        instruction: cleanInstruction,
        revisionOfTaskId: req.params.taskId,
        rootTaskId,
        versionNumber,
        revisionNote: cleanInstruction,
        sectionTitle: cleanSection,
        output: llmResponse.output,
        status: 'COMPLETED',
        preferredOutputFormat: String(original.preferredOutputFormat || 'PDF'),
        contextMetadata,
        createdAt: completedAt,
        completedAt,
        executedBy: auth?.user_id || 'operator'
      };
      await db.insert('tasks', newTaskId, taskRecord);

      await db.insert('chat_messages', `msg_in_${newTaskId}`, {
        id: `msg_in_${newTaskId}`,
        tenantId: effectiveTenant,
        roleKey: role.role_key,
        sender: 'user',
        author: auth?.user_id || 'operator',
        text: `[Revisão v${versionNumber} de ${req.params.taskId}${cleanSection ? ` · ${cleanSection}` : ''}] ${cleanInstruction}`,
        taskId: newTaskId,
        createdAt: new Date(Date.now() - 10).toISOString()
      });

      await db.insert('chat_messages', `msg_out_${newTaskId}`, {
        id: `msg_out_${newTaskId}`,
        tenantId: effectiveTenant,
        roleKey: role.role_key,
        sender: 'ai',
        author: effectiveDisplayName,
        text: llmResponse.output,
        taskId: newTaskId,
        contextMetadata,
        createdAt: completedAt
      });

      const fbId = `fb_${Date.now()}_${randomUUID().slice(0, 6)}`;
      await db.insert('task_feedback', fbId, {
        id: fbId,
        taskId: req.params.taskId,
        tenantId: effectiveTenant,
        roleKey: role.role_key,
        rating: 'REVISION_REQUESTED',
        comment: `${cleanSection ? `[${cleanSection}] ` : ''}${cleanInstruction} (gerada v${versionNumber}: ${newTaskId})`,
        actor: auth?.user_id || 'operator',
        createdAt: completedAt
      });

      await db.insert('audit_events', `audit_rev_${newTaskId}`, {
        tenantId: effectiveTenant,
        taskId: newTaskId,
        revisionOfTaskId: req.params.taskId,
        rootTaskId,
        versionNumber,
        roleKey: role.role_key,
        sectionTitle: cleanSection,
        actor: auth?.user_id || 'operator',
        eventType: 'TASK_DOCUMENT_REVISED',
        timestamp: completedAt
      });

      return res.status(201).json({
        status: 'REVISED',
        taskId: newTaskId,
        revisionOfTaskId: req.params.taskId,
        rootTaskId,
        versionNumber,
        title: revisedTitle,
        output: llmResponse.output,
        completedAt,
        contextMetadata
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Erro ao gerar revisão do documento.',
        code: 'DOCUMENT_REVISION_FAILED'
      });
    }
  });

  router.get('/api/v1/tasks/:taskId/deliveries', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('tasks', req.params.taskId);

    if (!stored) {
      return res.status(404).json({ error: `Tarefa '${req.params.taskId}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const rows = await db.findWhere(
      'task_deliveries',
      d => d.taskId === req.params.taskId && (!callerTenant || !d.tenantId || d.tenantId === callerTenant)
    );
    const deliveries = rows
      .map(r => r.data as Record<string, any>)
      .sort((a, b) => String(b.deliveredAt || '').localeCompare(String(a.deliveredAt || '')));
    res.json({
      taskId: req.params.taskId,
      count: deliveries.length,
      deliveries
    });
  });

  router.post('/api/v1/tasks/:taskId/feedback', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('tasks', req.params.taskId);

    if (!stored) {
      return res.status(404).json({ error: `Tarefa '${req.params.taskId}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const { rating, comment } = req.body || {};
    if (rating !== 'APPROVED' && rating !== 'REVISION_REQUESTED') {
      return res.status(400).json({ error: 'rating must be APPROVED or REVISION_REQUESTED' });
    }

    const createdAt = new Date().toISOString();
    const id = `fb_${Date.now()}_${randomUUID().slice(0, 6)}`;
    const record = {
      id,
      taskId: req.params.taskId,
      tenantId: stored.data.tenantId || callerTenant || 'tenant_local_demo',
      roleKey: stored.data.roleKey || null,
      rating,
      comment: typeof comment === 'string' && comment.trim() ? comment.trim() : null,
      actor: auth?.user_id || 'operator',
      createdAt
    };

    await db.insert('task_feedback', id, record);
    await db.insert('audit_events', `audit_fb_${id}`, {
      tenantId: record.tenantId,
      taskId: record.taskId,
      feedbackId: id,
      roleKey: record.roleKey,
      rating: record.rating,
      actor: record.actor,
      eventType: 'TASK_FEEDBACK_RECORDED',
      timestamp: createdAt
    });

    res.status(201).json(record);
  });

  router.get('/api/v1/tasks/:taskId/feedback', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('tasks', req.params.taskId);

    if (!stored) {
      return res.status(404).json({ error: `Tarefa '${req.params.taskId}' não encontrada.` });
    }
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const rows = await db.findWhere(
      'task_feedback',
      d => d.taskId === req.params.taskId && (!callerTenant || !d.tenantId || d.tenantId === callerTenant)
    );
    const feedback = rows
      .map(r => r.data as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.json({
      taskId: req.params.taskId,
      count: feedback.length,
      feedback
    });
  });

  router.get('/api/v1/tasks', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const tasks = await db.findWhere('tasks', d => !callerTenant || !d.tenantId || d.tenantId === callerTenant);
    res.json({
      count: tasks.length,
      tasks: tasks.map(t => t.data)
    });
  });

  router.get('/api/v1/chat/messages', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const roleKey = req.query.roleKey as string | undefined;
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'chat_messages',
      d => (!callerTenant || !d.tenantId || d.tenantId === callerTenant) && (!roleKey || d.roleKey === roleKey)
    );
    const sorted = rows
      .map(m => m.data)
      .sort((a, b) => {
        const ta = Date.parse(String(a?.createdAt || '')) || 0;
        const tb = Date.parse(String(b?.createdAt || '')) || 0;
        if (ta !== tb) return ta - tb;
        const sa = a?.sender === 'user' ? 0 : 1;
        const sb = b?.sender === 'user' ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return String(a?.id || '').localeCompare(String(b?.id || ''));
      });
    res.json({
      count: sorted.length,
      messages: sorted
    });
  });

  // Executa qualquer um dos 500 RolePacks com enforcement HITL para AP.HUMAN_REQUIRED
  router.post('/api/v1/employees/:roleKey/execute', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id;
    const role = registry.get(req.params.roleKey);

    if (!role) {
      return res.status(404).json({ error: `RolePack '${req.params.roleKey}' not found`, code: 'ROLEPACK_NOT_FOUND' });
    }

    const {
      title,
      instruction,
      approvalId,
      delivery,
      attachments,
      documentIds,
      revisionOfTaskId,
      outputFormat,
      enableWebSearch,
      amount,
      amountCentimos,
      currency,
      beneficiary,
      operationType,
      correlationId: reqCorrelationId,
      conversationId,
      requiredApprovals,
      approvalMode
    } = req.body || {};
    if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
      return res.status(400).json({ error: 'instruction is required', code: 'MISSING_INSTRUCTION' });
    }
    const correlationId = (typeof reqCorrelationId === 'string' && reqCorrelationId.trim()) || (req as any).correlationId || `corr_${randomUUID()}`;
    let parsedCentimos: bigint | null =
      amountCentimos !== undefined && amountCentimos !== null && amountCentimos !== ''
        ? BigInt(String(amountCentimos).replace(/[^\d]/g, '') || '0')
        : amount !== undefined && amount !== null && Number(amount) > 0
          ? parseAmountToCentimos(amount)
          : null;
    let effectiveCurrency = typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'AOA';
    let effectiveOpType = typeof operationType === 'string' && operationType.trim() ? operationType.trim() : 'execute';
    let effectiveBeneficiary: string | undefined = typeof beneficiary === 'string' && beneficiary.trim() ? beneficiary.trim() : undefined;
    let effectiveDocumentRef: string | undefined =
      typeof (req.body as any)?.documentId === 'string' && (req.body as any).documentId.trim()
        ? (req.body as any).documentId.trim()
        : undefined;
    let extractedFinancialIntent = false;

    // AE-01.2.1: Deterministic PT-PT natural-language financial order extraction from chat message
    const nlParsed =
      parsedCentimos === null
        ? parseFinancialOrderFromInstruction(instruction.trim(), role.role_key, auth?.roles || [])
        : null;

    if (nlParsed?.status === 'OUT_OF_SCOPE') {
      const dbOut = DatabaseDriver.getInstance();
      const outTaskId = `emp_task_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const msgText = nlParsed.reasonPt || 'Operação fora das competências ou permissões autorizadas.';
      await dbOut.insert('chat_messages', `msg_in_${outTaskId}`, {
        id: `msg_in_${outTaskId}`, tenantId, roleKey: role.role_key, sender: 'user',
        author: auth?.user_id || 'operator', text: instruction.trim(), taskId: outTaskId, createdAt: new Date().toISOString()
      });
      await dbOut.insert('chat_messages', `msg_out_${outTaskId}`, {
        id: `msg_out_${outTaskId}`, tenantId, roleKey: role.role_key, sender: 'ai',
        author: role.display_name, text: msgText, taskId: outTaskId, correlationId, operationalStatus: 'REJEITADA', createdAt: new Date().toISOString()
      });
      await dbOut.insert('audit_events', `audit_oos_${outTaskId}`, {
        tenantId, taskId: outTaskId, roleKey: role.role_key, actor: auth?.user_id, eventType: 'OUT_OF_SCOPE_BLOCKED',
        reason: msgText, correlationId, timestamp: new Date().toISOString()
      });
      const poolOos = dbOut.getPgPool();
      if (poolOos) {
        await poolOos.query(
          `INSERT INTO policy_decisions_audit (decision_id, tenant_id, user_id, role_key, department, operation, risk_level, autonomy_level, currency, policy_applied, policy_version, outcome, allowed, reason, task_id, correlation_id)
           VALUES ($1,$2,$3,$4,$5,'payment_order',$6,$7,'AOA','POL_OUT_OF_SCOPE_OR_ROLE','2.1.0-ae01.2.1','DENY',FALSE,$8,$9,$10)`,
          [`pdec_${randomUUID()}`, tenantId, auth?.user_id || 'unknown', role.role_key, role.department, role.risk.level, role.autonomy.default, msgText, outTaskId, correlationId]
        ).catch(() => {});
      }
      return res.status(403).json({ status: 'FORBIDDEN', operationalStatus: 'REJEITADA', code: 'OUT_OF_SCOPE_OR_FORBIDDEN', taskId: outTaskId, correlationId, error: msgText });
    }

    if (nlParsed && (nlParsed.status === 'INSUFFICIENT_INFO' || nlParsed.status === 'CONTRADICTORY_INFO')) {
      const dbInfo = DatabaseDriver.getInstance();
      const infoTaskId = `emp_task_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const nowIso = new Date().toISOString();
      const msgText = nlParsed.reasonPt || 'Informação insuficiente ou contraditória. Confirme os dados antes de prosseguir.';
      await dbInfo.insert('chat_messages', `msg_in_${infoTaskId}`, {
        id: `msg_in_${infoTaskId}`, tenantId, roleKey: role.role_key, sender: 'user',
        author: auth?.user_id || 'operator', text: instruction.trim(), taskId: infoTaskId, createdAt: nowIso
      });
      await dbInfo.insert('tasks', infoTaskId, {
        id: infoTaskId, tenantId, correlationId, roleKey: role.role_key, displayName: role.display_name,
        department: role.department, riskLevel: role.risk.level, title: title || role.display_name,
        instruction: instruction.trim(), status: 'AWAITING_INFORMATION', operationalStatus: 'AGUARDA_INFORMACAO',
        statusMessagePt: msgText, createdAt: nowIso
      });
      await dbInfo.insert('chat_messages', `msg_out_${infoTaskId}`, {
        id: `msg_out_${infoTaskId}`, tenantId, roleKey: role.role_key, sender: 'ai',
        author: role.display_name, text: msgText, taskId: infoTaskId, correlationId,
        operationalStatus: 'AGUARDA_INFORMACAO', createdAt: nowIso
      });
      return res.status(200).json({
        status: 'AWAITING_INFORMATION',
        operationalStatus: 'AGUARDA_INFORMACAO',
        code: nlParsed.status,
        taskId: infoTaskId,
        correlationId,
        message: msgText
      });
    }

    if (nlParsed?.status === 'VALID' && nlParsed.amountCentimos !== null) {
      parsedCentimos = nlParsed.amountCentimos;
      effectiveCurrency = nlParsed.currency;
      effectiveBeneficiary = nlParsed.beneficiary || effectiveBeneficiary;
      effectiveDocumentRef = nlParsed.documentRef || effectiveDocumentRef;
      effectiveOpType = 'payment_order';
      extractedFinancialIntent = true;
    }

    const requiresHitlForTask =
      role.approval_policy === 'AP.HUMAN_REQUIRED' ||
      (parsedCentimos !== null && parsedCentimos > 0n) ||
      isSensitiveOperation(effectiveOpType);

    const validAttachments: TaskAttachmentInput[] = Array.isArray(attachments)
      ? attachments
          .filter(
            (a: unknown): a is TaskAttachmentInput =>
              Boolean(
                a &&
                typeof a === 'object' &&
                typeof (a as any).name === 'string' &&
                (typeof (a as any).content === 'string' || typeof (a as any).base64Data === 'string')
              )
          )
          .slice(0, 5)
          .map(a => ({
            name: a.name,
            ...(typeof a.content === 'string' ? { content: a.content } : {}),
            ...(typeof a.base64Data === 'string' ? { base64Data: a.base64Data } : {}),
            ...(typeof a.mimeType === 'string' ? { mimeType: a.mimeType } : {})
          }))
      : [];

    let requestedDocumentIds: string[] = Array.isArray(documentIds)
      ? Array.from(new Set(documentIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0))).slice(0, 5)
      : [];

    const db = DatabaseDriver.getInstance();
    const taskId = `emp_task_${Date.now()}_${randomUUID().slice(0, 8)}`;

    // Preserve documentIds across HITL approval gates if omitted on post-approval call
    let storedApprovalDocIds: string[] = [];
    if (approvalId && typeof approvalId === 'string') {
      const preApproval = await db.findById('approvals', approvalId);
      if (preApproval && Array.isArray(preApproval.data?.requestedDocumentIds)) {
        storedApprovalDocIds = preApproval.data.requestedDocumentIds.filter((id: unknown): id is string => typeof id === 'string');
      }
    }
    if (requestedDocumentIds.length === 0 && storedApprovalDocIds.length > 0) {
      requestedDocumentIds = storedApprovalDocIds;
    }

    const resolvedDocuments: Array<ParsedDocumentResult & { documentId?: string }> = [];
    for (const docId of requestedDocumentIds) {
      const storedDoc = await db.findById('uploaded_documents', docId);
      if (!storedDoc) {
        return res.status(404).json({ error: `Documento '${docId}' não encontrado.`, code: 'DOCUMENT_NOT_FOUND' });
      }
      if (tenantId && storedDoc.data.tenantId && storedDoc.data.tenantId !== tenantId) {
        return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
      }
      const d = storedDoc.data;
      resolvedDocuments.push({
        documentId: String(d.documentId || storedDoc.id),
        kind: d.kind,
        name: String(d.name),
        mimeType: String(d.mimeType),
        sizeBytes: Number(d.sizeBytes || 0),
        sha256: String(d.sha256 || ''),
        extractedText: String(d.extractedText || ''),
        summary: String(d.summary || ''),
        ...(d.sheetCount !== undefined ? { sheetCount: Number(d.sheetCount) } : {}),
        ...(d.rowCount !== undefined ? { rowCount: Number(d.rowCount) } : {}),
        ...(d.numericTotals !== undefined ? { numericTotals: d.numericTotals } : {}),
        supportsInlineGemini: Boolean(d.supportsInlineGemini),
        ...(typeof d.base64Data === 'string' ? { base64Data: d.base64Data } : {})
      });
    }

    await db.insert('chat_messages', `msg_in_${taskId}`, {
      id: `msg_in_${taskId}`,
      tenantId,
      roleKey: role.role_key,
      sender: 'user',
      author: auth?.user_id || 'operator',
      text: instruction.trim(),
      taskId,
      createdAt: new Date().toISOString()
    });

    // AE-01.1 Emergency Suspension Enforcement before execution
    const emerg = await checkEmergencyBlock({
      tenantId,
      roleKey: role.role_key,
      department: role.department,
      toolKey: role.tools?.required?.[0],
      operationType: 'employee_execute'
    });
    if (emerg.blocked) {
      return res.status(423).json({
        error: `SUSPENDED (${emerg.scope}): ${emerg.reason || 'Execução suspensa por medida de emergência.'}`,
        code: 'SUSPENDED',
        suspensionId: emerg.suspensionId
      });
    }

    if (requiresHitlForTask) {
      let approved = false;
      if (approvalId && typeof approvalId === 'string') {
        const check = await verifyOperationalApproval({
          approvalId,
          tenantId,
          roleKey: role.role_key
        });
        approved = check.approved;
      }

      if (!approved) {
        let apprRes;
        try {
          apprRes = await createOperationalApproval({
            tenantId,
            taskId,
            correlationId,
            conversationId: typeof conversationId === 'string' ? conversationId : role.role_key,
            employeeId: String(role.id),
            roleKey: role.role_key,
            department: role.department,
            requestedBy: auth?.user_id || 'operator',
            operationType: effectiveOpType,
            toolKey: role.tools.required[0] || 'T.RUNTIME.LLM',
            requestedAction:
              extractedFinancialIntent && effectiveBeneficiary && parsedCentimos !== null
                ? `Ordem de pagamento — ${effectiveBeneficiary} (${formatCentimosKz(parsedCentimos)})`
                : (title || `Execução de ${role.display_name} (${role.risk.level})`),
            title:
              extractedFinancialIntent && effectiveDocumentRef
                ? `Ordem de pagamento · ${effectiveDocumentRef}`
                : (title || role.display_name),
            instruction: instruction.trim(),
            beneficiary: effectiveBeneficiary,
            documentId: effectiveDocumentRef,
            purpose: extractedFinancialIntent ? instruction.trim() : undefined,
            amountCentimos: parsedCentimos,
            currency: effectiveCurrency,
            requestedDelivery: delivery || null,
            requestedDocumentIds,
            riskLevel: role.risk.level,
            autonomyLevel: role.autonomy.default,
            policyKey: parsedCentimos !== null && role.approval_policy === 'AP.NONE' ? 'AP.HUMAN_REQUIRED' : role.approval_policy,
            approvalMode: approvalMode || 'SIMPLE',
            requiredApprovals: Number(requiredApprovals) || 1,
            payload: {
              instruction: instruction.trim(),
              ...(effectiveBeneficiary ? { beneficiary: effectiveBeneficiary } : {}),
              ...(effectiveDocumentRef ? { documentId: effectiveDocumentRef } : {}),
              ...(parsedCentimos !== null ? { amountCentimos: parsedCentimos.toString(), currency: effectiveCurrency } : {}),
              ...(extractedFinancialIntent ? { autoExecuteOnApproval: true } : {})
            },
            reason:
              parsedCentimos !== null && parsedCentimos > 0n
                ? `Operação financeira (${formatCentimosKz(parsedCentimos)}${effectiveBeneficiary ? ` · Beneficiário: ${effectiveBeneficiary}` : ''}${effectiveDocumentRef ? ` · Ref.: ${effectiveDocumentRef}` : ''}) sujeita a aprovação humana e reserva de limite.`
                : `Política ${role.approval_policy} exige revisão humana`
          });
        } catch (err: any) {
          return res.status(503).json({
            status: 'PERSISTENCE_UNAVAILABLE',
            code: 'OPERATIONAL_PERSISTENCE_REQUIRED',
            error: err?.message || 'Persistência PostgreSQL indisponível.'
          });
        }

        if (!apprRes.ok && apprRes.limitExceeded) {
          await db.insert('tasks', taskId, {
            id: taskId,
            tenantId,
            correlationId,
            roleKey: role.role_key,
            displayName: role.display_name,
            department: role.department,
            riskLevel: role.risk.level,
            approvalPolicy: role.approval_policy,
            title: title || role.display_name,
            instruction: instruction.trim(),
            status: 'BLOCKED',
            operationalStatus: 'REJEITADA',
            amountCentimos: parsedCentimos !== null ? parsedCentimos.toString() : null,
            currency: effectiveCurrency,
            beneficiary: typeof beneficiary === 'string' ? beneficiary : null,
            statusMessagePt: 'O limite financeiro disponível é insuficiente.',
            createdAt: new Date().toISOString()
          });
          await db.insert('chat_messages', `msg_out_${taskId}`, {
            id: `msg_out_${taskId}`,
            tenantId,
            roleKey: role.role_key,
            sender: 'ai',
            author: role.display_name,
            text: `O limite financeiro disponível é insuficiente. ${apprRes.limitReason || ''}`.trim(),
            taskId,
            correlationId,
            operationalStatus: 'REJEITADA',
            createdAt: new Date().toISOString()
          });
          return res.status(409).json({
            status: 'LIMIT_EXCEEDED',
            operationalStatus: 'REJEITADA',
            code: 'LIMIT_EXCEEDED',
            taskId,
            correlationId,
            error: apprRes.limitReason || 'O limite financeiro disponível é insuficiente.',
            message: 'O limite financeiro disponível é insuficiente.'
          });
        }

        const pendingApprovalId = apprRes.approvalId!;
        const pendingMsgPt = formatOperationalStatusMessagePt('AGUARDA_APROVACAO');
        await db.insert('tasks', taskId, {
          id: taskId,
          tenantId,
          correlationId,
          roleKey: role.role_key,
          displayName: role.display_name,
          department: role.department,
          riskLevel: role.risk.level,
          approvalPolicy: role.approval_policy,
          approvalId: pendingApprovalId,
          reservationId: apprRes.reservationId || null,
          amountCentimos: parsedCentimos !== null ? parsedCentimos.toString() : null,
          amountFormatted: parsedCentimos !== null ? formatCentimosKz(parsedCentimos) : null,
          currency: effectiveCurrency,
          beneficiary: effectiveBeneficiary || null,
          documentId: effectiveDocumentRef || null,
          title:
            extractedFinancialIntent && effectiveDocumentRef
              ? `Ordem de pagamento · ${effectiveDocumentRef}`
              : (title || role.display_name),
          instruction: instruction.trim(),
          status: 'PENDING_HUMAN_APPROVAL',
          operationalStatus: 'AGUARDA_APROVACAO',
          statusMessagePt: pendingMsgPt,
          requestedBy: auth?.user_id || 'operator',
          createdAt: new Date().toISOString()
        });
        const detailSummaryParts: string[] = [`Aprovação: ${pendingApprovalId}`];
        if (effectiveBeneficiary) detailSummaryParts.push(`Beneficiário: ${effectiveBeneficiary}`);
        if (effectiveDocumentRef) detailSummaryParts.push(`Ref.: ${effectiveDocumentRef}`);
        if (parsedCentimos !== null) detailSummaryParts.push(`Valor reservado: ${formatCentimosKz(parsedCentimos)}`);
        const chatPendingText = `${pendingMsgPt} (${detailSummaryParts.join(' · ')})`;
        await db.insert('chat_messages', `msg_out_${taskId}`, {
          id: `msg_out_${taskId}`,
          tenantId,
          roleKey: role.role_key,
          sender: 'ai',
          author: role.display_name,
          text: chatPendingText,
          taskId,
          approvalId: pendingApprovalId,
          correlationId,
          operationalStatus: 'AGUARDA_APROVACAO',
          createdAt: new Date().toISOString()
        });

        // Mirror task & chat message into normalized PostgreSQL tables when active
        const pgPoolMirror = db.getPgPool();
        if (pgPoolMirror) {
          const convId = typeof conversationId === 'string' && conversationId.trim() ? conversationId.trim() : `conv_${tenantId}_${role.role_key}`;
          await pgPoolMirror.query(
            `INSERT INTO conversations (id, tenant_id, role_key, created_by, title, status)
             VALUES ($1,$2,$3,$4,$5,'ACTIVE') ON CONFLICT (id) DO NOTHING`,
            [convId, tenantId, role.role_key, auth?.user_id || 'operator', role.display_name]
          ).catch(() => {});
          await pgPoolMirror.query(
            `INSERT INTO tasks_rel (id, tenant_id, conversation_id, role_key, title, instruction, status, risk_level, approval_id, correlation_id, amount_centimos, currency, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,'AGUARDA_APROVACAO',$7,$8,$9,$10,$11,$12)
             ON CONFLICT (id) DO NOTHING`,
            [taskId, tenantId, convId, role.role_key, extractedFinancialIntent && effectiveDocumentRef ? `Ordem de pagamento · ${effectiveDocumentRef}` : (title || role.display_name), instruction.trim(), role.risk.level, pendingApprovalId, correlationId, parsedCentimos !== null ? parsedCentimos.toString() : null, effectiveCurrency, auth?.user_id || 'operator']
          ).catch(() => {});
          await pgPoolMirror.query(
            `INSERT INTO chat_messages_rel (id, tenant_id, conversation_id, role_key, sender, author, body, task_id)
             VALUES ($1,$2,$3,$4,'user',$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
            [`msg_in_${taskId}`, tenantId, convId, role.role_key, auth?.user_id || 'operator', instruction.trim(), taskId]
          ).catch(() => {});
          await pgPoolMirror.query(
            `INSERT INTO chat_messages_rel (id, tenant_id, conversation_id, role_key, sender, author, body, task_id)
             VALUES ($1,$2,$3,$4,'ai',$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
            [`msg_out_${taskId}`, tenantId, convId, role.role_key, role.display_name, chatPendingText, taskId]
          ).catch(() => {});
        }

        return res.status(202).json({
          status: 'PENDING_HUMAN_APPROVAL',
          operationalStatus: 'AGUARDA_APROVACAO',
          approvalId: pendingApprovalId,
          reservationId: apprRes.reservationId || null,
          correlationId,
          taskId,
          roleKey: role.role_key,
          beneficiary: effectiveBeneficiary || null,
          documentId: effectiveDocumentRef || null,
          amountCentimos: parsedCentimos !== null ? parsedCentimos.toString() : null,
          amountFormatted: parsedCentimos !== null ? formatCentimosKz(parsedCentimos) : null,
          currency: effectiveCurrency,
          riskLevel: role.risk.level,
          approvalPolicy: role.approval_policy,
          persistent: apprRes.persistent,
          message: chatPendingText
        });
      }
    }

    try {
      const execCtx = await buildEmployeeExecutionContext(role, tenantId, instruction.trim(), {
        attachments: validAttachments,
        documents: resolvedDocuments,
        excludeTaskId: taskId
      });
      const effectiveDisplayName = execCtx.customName
        ? `${execCtx.customName} (${role.display_name})`
        : role.display_name;

      // AE-02: Enriquecimento contextual multiempresa (M01 Memória, M02 Aprendizagem, M03 Formação, M06 Limitações, M08 Comunicação)
      let memoriesUsed: Array<{ id: string; title: string; category: string; version: number; score: number }> = [];
      let learningRulesApplied: Array<{ id: string; scope: string; content: string; version: number }> = [];
      let trainingPassagesUsed: Array<{ materialId: string; title: string; chapter: string; version: number; score: number }> = [];
      let communicationStyle: Record<string, unknown> | null = null;
      let memoryRetrievalMode: string | null = null;
      let extraPromptSections: string[] = [];
      const preTaskCheck = evaluatePreTaskLimitations({
        roleKey: role.role_key,
        instruction: instruction.trim(),
        structuredData: (req.body as Record<string, unknown>)?.structuredData as Record<string, unknown> | null | undefined,
        availableTools: execCtx.resolvedTools.filter(t => t.registered && t.gateAllowed).map(t => t.toolId),
        companyConfig: execCtx.companyName ? { name: execCtx.companyName } : null
      });
      if (DatabaseDriver.getInstance().getPgPool()) {
        try {
          const [memRes, lrnRes, trnRes, commRes] = await Promise.all([
            retrieveRelevantMemories({
              tenantId,
              query: instruction.trim(),
              roleKey: role.role_key,
              department: role.department,
              taskId,
              maxItems: 5,
              logUsage: true
            }),
            getActiveApprovedRulesForContext(tenantId, role.role_key, role.department),
            searchTrainingPassages(tenantId, instruction.trim(), 4),
            getCommunicationProfile(tenantId, role.role_key)
          ]);
          memoryRetrievalMode = memRes.retrievalMode;
          memoriesUsed = memRes.items.map(m => ({
            id: m.id,
            title: m.title,
            category: m.category,
            version: m.version,
            score: m.relevanceScore
          }));
          learningRulesApplied = (lrnRes || []).map((r: Record<string, unknown>) => ({
            id: String(r.id),
            scope: String(r.application_scope || 'COMPANY'),
            content: String(r.corrected_content || ''),
            version: Number(r.version || 1)
          }));
          trainingPassagesUsed = trnRes.map(t => ({
            materialId: t.materialId,
            title: t.title,
            chapter: t.chapter,
            version: t.version,
            score: t.score
          }));
          communicationStyle = commRes as Record<string, unknown>;
          if (memoriesUsed.length > 0) {
            extraPromptSections.push(
              `[MEMÓRIA EMPRESARIAL RELEVANTE (M01 - ${memoryRetrievalMode})]\n` +
                memRes.items.map(m => `- (${m.category} v${m.version}) ${m.title}: ${m.content.slice(0, 300)}`).join('\n')
            );
          }
          if (learningRulesApplied.length > 0) {
            extraPromptSections.push(
              `[REGRAS DE APRENDIZAGEM APROVADAS (M02)]\n` +
                learningRulesApplied.map(r => `- (${r.scope} v${r.version}) ${r.content.slice(0, 280)}`).join('\n')
            );
          }
          if (trainingPassagesUsed.length > 0) {
            extraPromptSections.push(
              `[PASSAGENS DE FORMAÇÃO AUTORIZADA (M03 - RAG DOCUMENTAL)]\n` +
                trnRes.map(t => `- (${t.title} / ${t.chapter} v${t.version}) ${t.excerpt.slice(0, 280)}`).join('\n')
            );
          }
          if (communicationStyle) {
            extraPromptSections.push(
              `[ESTILO DE COMUNICAÇÃO (M08 - NÃO ALTERA FACTOS, CÁLCULOS NEM SEGURANÇA)]\n` +
                `Estilo=${String(communicationStyle.style || 'EXECUTIVO')}, Formalidade=${String(communicationStyle.formality || 'FORMAL')}, Extensão=${String(communicationStyle.response_length || 'EQUILIBRADA')}, Variante=${String(communicationStyle.variant || 'pt-PT')}`
            );
          }
        } catch {
          // Não bloqueia execuções legadas caso migração 008 não esteja aplicada neste ambiente isolado
        }
      }
      const effectiveSystemPrompt = extraPromptSections.length
        ? `${execCtx.systemPrompt}\n\n${extraPromptSections.join('\n\n')}`
        : execCtx.systemPrompt;

      const detDispatch =
        process.env.TEST_DETERMINISTIC_LLM === 'true' && process.env.NODE_ENV !== 'production'
          ? dispatchDeterministicRuntimeTask({
              roleKey: role.role_key,
              displayName: effectiveDisplayName,
              instruction: instruction.trim(),
              correlationId,
              historyMessagesUsed: execCtx.historyMessagesUsed,
              structuredData: (req.body as Record<string, unknown>)?.structuredData,
              documentsText: [
                ...resolvedDocuments.map(d => d.extractedText || ''),
                ...validAttachments.map(a => a.content || '')
              ],
              companyName: execCtx.companyName || undefined
            })
          : null;
      const llmResponse = detDispatch
        ? detDispatch
        : await ModelGateway.getInstance().generate({
            taskId,
            roleKey: role.role_key,
            employeeName: effectiveDisplayName,
            systemPrompt: effectiveSystemPrompt,
            userInstruction: instruction.trim(),
            mediaParts: execCtx.mediaParts,
            enableWebSearch: Boolean(enableWebSearch)
          });

      // AE-02 M07: Persistir citações verificáveis das fontes usadas
      let citationsRecorded = 0;
      if (DatabaseDriver.getInstance().getPgPool()) {
        try {
          const toRecord: Array<{
            statementType: CitationStatementType;
            claimText: string;
            sourceKind: string;
            sourceId?: string | null;
            sourceTitle: string;
            locationRef?: string | null;
            verificationStatus: 'CONFIRMED' | 'NEEDS_HUMAN_REVIEW' | 'PENDING_SOURCE';
          }> = [];
          for (const m of memoriesUsed.slice(0, 3)) {
            toRecord.push({
              statementType: 'FACTO_DOCUMENTAL',
              claimText: `Memória consultada: ${m.title}`,
              sourceKind: 'MEMORY_ENTRY',
              sourceId: m.id,
              sourceTitle: m.title,
              locationRef: `v${m.version} (${m.category})`,
              verificationStatus: 'CONFIRMED'
            });
          }
          for (const r of learningRulesApplied.slice(0, 3)) {
            toRecord.push({
              statementType: 'RECOMENDACAO',
              claimText: `Regra aprovada considerada: ${r.content.slice(0, 180)}`,
              sourceKind: 'LEARNING_RULE',
              sourceId: r.id,
              sourceTitle: `Aprendizagem ${r.scope}`,
              locationRef: `v${r.version}`,
              verificationStatus: 'CONFIRMED'
            });
          }
          for (const t of trainingPassagesUsed.slice(0, 3)) {
            toRecord.push({
              statementType: 'FACTO_DOCUMENTAL',
              claimText: `Excerto citado do manual ${t.title}`,
              sourceKind: 'TRAINING_MATERIAL',
              sourceId: t.materialId,
              sourceTitle: t.title,
              locationRef: `${t.chapter} v${t.version}`,
              verificationStatus: 'CONFIRMED'
            });
          }
          if (detDispatch?.metrics) {
            toRecord.push({
              statementType: 'CALCULO',
              claimText: 'Cálculo determinístico verificado em execução local.',
              sourceKind: 'DETERMINISTIC_ENGINE',
              sourceId: role.role_key,
              sourceTitle: detDispatch.modelUsed || 'Motor Determinístico',
              locationRef: `correlationId=${correlationId}`,
              verificationStatus: 'CONFIRMED'
            });
          }
          if (preTaskCheck.missingMandatoryInfo.length > 0) {
            toRecord.push({
              statementType: 'INFORMACAO_PENDENTE',
              claimText: `Campos obrigatórios ausentes: ${preTaskCheck.missingMandatoryInfo.slice(0, 5).join(', ')}`,
              sourceKind: 'PRE_TASK_CHECK',
              sourceId: taskId,
              sourceTitle: 'Verificação Pré-Tarefa (M06)',
              locationRef: preTaskCheck.intakeStatus,
              verificationStatus: 'PENDING_SOURCE'
            });
          }
          if (toRecord.length > 0) {
            const savedCits = await recordCitations({ tenantId, taskId, roleKey: role.role_key, citations: toRecord });
            citationsRecorded = savedCits.length;
          }
        } catch {
          // Não bloqueia se tabela M07 não estiver presente
        }
      }

      const contextMetadata = {
        customName: execCtx.customName,
        profileVersion: execCtx.profileVersion,
        maturityLevel: execCtx.maturityLevel,
        intakeStatus: detDispatch ? detDispatch.intakeStatus : execCtx.intakeAssessment.status,
        realAiUsed: detDispatch ? false : true,
        ...(detDispatch ? { deterministicMetrics: detDispatch.metrics } : {}),
        sopTitle: execCtx.sopTitle,
        regulatoryFramework: execCtx.regulatoryFramework,
        companyName: execCtx.companyName,
        webSearchUsed: Boolean(llmResponse.webSearchUsed),
        ...(llmResponse.webSearchFallbackReason ? { webSearchFallbackReason: llmResponse.webSearchFallbackReason } : {}),
        groundingSources: llmResponse.groundingSources || [],
        knowledgeSourcesUsed: execCtx.knowledgeSourcesUsed.map(k => ({
          id: k.id,
          title: k.title,
          category: k.category,
          version: k.version,
          effectiveDate: k.effectiveDate,
          jurisdiction: k.jurisdiction,
          fileKind: k.fileKind,
          sha256: k.sha256,
          score: k.score
        })),
        memoriesUsed,
        ...(memoryRetrievalMode ? { memoryRetrievalMode } : {}),
        learningRulesApplied,
        trainingPassagesUsed,
        ...(communicationStyle ? { communicationStyle } : {}),
        citationsRecorded,
        preTaskLimitations: {
          intakeStatus: preTaskCheck.intakeStatus,
          missingMandatoryInfo: preTaskCheck.missingMandatoryInfo,
          unavailableTools: preTaskCheck.unavailableTools,
          requiresHumanApproval: preTaskCheck.requiresHumanApproval
        },
        resolvedTools: execCtx.resolvedTools,
        historyMessagesUsed: execCtx.historyMessagesUsed,
        attachmentsUsed: execCtx.attachmentsUsed,
        systemPromptChars: effectiveSystemPrompt.length
      };

      const completedTask = {
        id: taskId,
        tenantId,
        correlationId,
        roleKey: role.role_key,
        profileVersion: execCtx.profileVersion,
        displayName: effectiveDisplayName,
        customName: execCtx.customName,
        department: role.department,
        riskLevel: role.risk.level,
        approvalPolicy: role.approval_policy,
        approvalId: approvalId || null,
        revisionOfTaskId: typeof revisionOfTaskId === 'string' && revisionOfTaskId.trim() ? revisionOfTaskId.trim() : null,
        title: title || effectiveDisplayName,
        instruction: instruction.trim(),
        status: 'COMPLETED',
        operationalStatus: mapToOperationalTaskStatus('COMPLETED'),
        statusMessagePt: formatOperationalStatusMessagePt('CONCLUIDA'),
        preferredOutputFormat: typeof outputFormat === 'string' && outputFormat.trim() ? outputFormat.trim().toUpperCase() : 'PDF',
        provider: llmResponse.provider,
        modelUsed: llmResponse.modelUsed,
        output: llmResponse.output,
        contextMetadata,
        executedBy: auth?.user_id,
        completedAt: new Date().toISOString()
      };

      await db.insert('tasks', taskId, completedTask);

      const requestedChannels = new Set<DeliveryChannel>(['IN_APP']);
      if (delivery && typeof delivery === 'object') {
        if (Array.isArray(delivery.channels)) {
          for (const ch of delivery.channels) {
            if (ch === 'IN_APP' || ch === 'EMAIL' || ch === 'WHATSAPP') {
              requestedChannels.add(ch);
            }
          }
        }
        if (typeof delivery.email === 'string' && delivery.email.trim()) {
          requestedChannels.add('EMAIL');
        }
        if (typeof delivery.whatsapp === 'string' && delivery.whatsapp.trim()) {
          requestedChannels.add('WHATSAPP');
        }
      }
      const effectiveDelivery: DeliveryTarget = {
        channels: Array.from(requestedChannels),
        ...(typeof delivery?.email === 'string' ? { email: delivery.email } : {}),
        ...(typeof delivery?.whatsapp === 'string' ? { whatsapp: delivery.whatsapp } : {}),
        ...(typeof delivery?.subject === 'string' ? { subject: delivery.subject } : {})
      };
      const deliveries = await deliverTaskResult(completedTask, effectiveDelivery, auth?.user_id || 'operator');

      await db.insert('chat_messages', `msg_out_${taskId}`, {
        id: `msg_out_${taskId}`,
        tenantId,
        roleKey: role.role_key,
        sender: 'ai',
        author: effectiveDisplayName,
        text: llmResponse.output,
        taskId,
        provider: llmResponse.provider,
        createdAt: new Date().toISOString()
      });
      await db.insert('audit_events', `audit_${taskId}`, {
        tenantId,
        taskId,
        roleKey: role.role_key,
        actor: auth?.user_id,
        riskLevel: role.risk.level,
        approvalId: approvalId || null,
        provider: llmResponse.provider,
        sopTitle: execCtx.sopTitle,
        knowledgeCount: execCtx.knowledgeSourcesUsed.length,
        eventType: 'EMPLOYEE_EXECUTION_COMPLETED',
        timestamp: new Date().toISOString()
      });

      return res.json({
        status: 'COMPLETED',
        operationalStatus: 'CONCLUIDA',
        correlationId,
        taskId,
        employee: {
          id: role.id,
          role_key: role.role_key,
          display_name: role.display_name,
          customName: execCtx.customName,
          department: role.department,
          risk: role.risk.level,
          approval_policy: role.approval_policy
        },
        execution: llmResponse,
        contextMetadata,
        deliveries,
        persistence: db.getStatus().driver
      });
    } catch (err: any) {
      return res.status(503).json({
        status: 'EXECUTION_BLOCKED',
        taskId,
        roleKey: role.role_key,
        error: err.message
      });
    }
  });

  // Execução multi-capítulo (Documento Complexo com Índice, coerência entre secções e exportação multipágina)
  router.post('/api/v1/employees/:roleKey/complex-document', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req);
    const {
      title,
      instruction,
      templateKey,
      sections,
      maxSections,
      outputFormat,
      approvalId,
      progressId,
      asyncMode,
      depthMode,
      documentIds,
      attachments,
      delivery,
      enableWebSearch
    } = req.body || {};

    const pipelineParams = {
      roleKey: req.params.roleKey,
      tenantId,
      userId: auth?.user_id || 'operator',
      title: typeof title === 'string' ? title : undefined,
      instruction: typeof instruction === 'string' ? instruction : '',
      templateKey: typeof templateKey === 'string' ? templateKey : undefined,
      sections: Array.isArray(sections) ? sections : undefined,
      maxSections: typeof maxSections === 'number' ? maxSections : undefined,
      outputFormat: typeof outputFormat === 'string' ? outputFormat : undefined,
      approvalId: typeof approvalId === 'string' ? approvalId : undefined,
      progressId: typeof progressId === 'string' ? progressId : undefined,
      asyncMode: Boolean(asyncMode),
      depthMode: depthMode === 'LONG_FORM' || depthMode === 'STANDARD' ? depthMode : undefined,
      documentIds: Array.isArray(documentIds) ? documentIds : undefined,
      attachments: Array.isArray(attachments) ? attachments : undefined,
      delivery: delivery && typeof delivery === 'object' ? delivery : undefined,
      enableWebSearch: Boolean(enableWebSearch)
    } as const;

    const shouldRunAsync =
      Boolean(asyncMode) ||
      (Array.isArray(sections) && sections.length > 6) ||
      (typeof maxSections === 'number' && maxSections > 6);

    const result = shouldRunAsync
      ? await startComplexDocumentAsyncJob(pipelineParams)
      : await executeComplexDocumentPipeline(pipelineParams);

    return res.status(result.httpStatus).json({
      ...result.body,
      persistence: DatabaseDriver.getInstance().getStatus().driver
    });
  });

  return router;
}
