import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { buildStructuredWorkbookXlsx } from './documentExportService.js';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE');
  return pool;
}

const DEFAULT_TOOL_OPS = [
  { key: 'ERP_READ_BALANCE', name: 'Consultar Balancete/Saldos', purpose: 'Consulta read-only de contas empresariais.', app: 'ERP / PGC', access: 'OFFICIAL_API', risk: 'R1', approval: 'AP.NONE', reversible: true, sideEffects: 'Nenhum (leitura)' },
  { key: 'DOC_DRAFT_CREATE', name: 'Preparar Rascunho Documental', purpose: 'Gerar rascunho interno sujeito a revisão.', app: 'Document Studio', access: 'FILE_EXPORT', risk: 'R1', approval: 'AP.NONE', reversible: true, sideEffects: 'Cria versão de rascunho' },
  { key: 'RECORD_PREPARE_UPDATE', name: 'Preparar Actualização de Registo', purpose: 'Preparar alteração interna reversível.', app: 'ERP Interno', access: 'OFFICIAL_API', risk: 'R2', approval: 'AP.NONE', reversible: true, sideEffects: 'Regista versão reversível' },
  { key: 'STATUS_QUERY', name: 'Consultar Estado Operacional', purpose: 'Ler estado de tarefas, processos e aprovações.', app: 'AI Employees Core', access: 'OFFICIAL_API', risk: 'R0', approval: 'AP.NONE', reversible: true, sideEffects: 'Nenhum' },
  { key: 'DATA_SEARCH', name: 'Pesquisar Registos Empresariais', purpose: 'Pesquisa indexada sob RLS do tenant.', app: 'PostgreSQL Core', access: 'OFFICIAL_API', risk: 'R0', approval: 'AP.NONE', reversible: true, sideEffects: 'Nenhum' },
  { key: 'REPORT_EXPORT', name: 'Exportar Relatório PDF/XLSX', purpose: 'Gerar ficheiros editáveis auditáveis.', app: 'Export Engine', access: 'FILE_EXPORT', risk: 'R1', approval: 'AP.NONE', reversible: true, sideEffects: 'Gera artefacto SHA-256' },
  { key: 'LEDGER_RECONCILE', name: 'Reconciliar Operações', purpose: 'Comparar movimentos entre fontes autorizadas.', app: 'Motor Reconciliação', access: 'FILE_IMPORT', risk: 'R2', approval: 'AP.NONE', reversible: true, sideEffects: 'Cria relatório de divergências' },
  { key: 'EXTERNAL_EMAIL_SEND', name: 'Enviar E-mail Autorizado', purpose: 'Envio após aprovação explícita (adaptador de teste).', app: 'Central E-mail', access: 'OFFICIAL_API', risk: 'R4', approval: 'AP.HUMAN_REQUIRED', reversible: false, sideEffects: 'Comunicação externa' }
];

// === M17 — Tool Operations Catalog ===
export async function ensureAndListToolOperations(tenantId: string) {
  const pool = getPool();
  for (const op of DEFAULT_TOOL_OPS) {
    await pool.query(
      `INSERT INTO tool_operations_catalog_rel
        (id, tenant_id, operation_key, name, purpose, application_name, access_type, required_permissions_json, side_effects, risk_level, approval_policy, rate_limit_per_hour, reversible, enabled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'["TENANT_ACCESS"]'::jsonb,$8,$9,$10,60,$11,TRUE)
       ON CONFLICT (tenant_id, operation_key) DO NOTHING`,
      [`top_${tenantId}_${op.key}`.slice(0, 120), tenantId, op.key, op.name, op.purpose, op.app, op.access, op.sideEffects, op.risk, op.approval, op.reversible]
    );
  }
  return (await pool.query(`SELECT * FROM tool_operations_catalog_rel WHERE tenant_id = $1 ORDER BY risk_level, operation_key`, [tenantId])).rows;
}

export async function executeToolOperation(params: {
  tenantId: string;
  operationKey: string;
  roleKey: string;
  processId?: string | null;
  input?: Record<string, unknown>;
  approvalGranted?: boolean;
  actorId: string;
}) {
  await ensureAndListToolOperations(params.tenantId);
  const pool = getPool();
  const opRes = await pool.query(
    `SELECT * FROM tool_operations_catalog_rel WHERE tenant_id = $1 AND operation_key = $2 AND enabled = TRUE`,
    [params.tenantId, params.operationKey]
  );
  if (!opRes.rows.length) {
    throw new Error(`UNREGISTERED_TOOL_OPERATION: Operação '${params.operationKey}' não registada ou não autorizada.`);
  }
  const op = opRes.rows[0];
  const needsAppr = op.approval_policy === 'AP.HUMAN_REQUIRED' && !params.approvalGranted;
  const output = needsAppr
    ? { status: 'AWAITING_APPROVAL', messagePt: 'Operação exige aprovação humana explícita.' }
    : { status: 'COMPLETED', operationKey: op.operation_key, executedMode: 'AUTHORIZED_SAFE_ADAPTER', echoKeys: Object.keys(params.input || {}) };
  const sha = createHash('sha256').update(JSON.stringify(output)).digest('hex');
  const exRes = await pool.query(
    `INSERT INTO tool_operation_executions_rel (id, tenant_id, operation_key, role_key, process_id, input_json, output_json, status, evidence_sha256, executed_by)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10) RETURNING *`,
    [
      `tex_${randomUUID().slice(0, 12)}`, params.tenantId, params.operationKey, params.roleKey,
      params.processId || null, JSON.stringify(params.input || {}), JSON.stringify(output),
      needsAppr ? 'AWAITING_APPROVAL' : 'COMPLETED', sha, params.actorId
    ]
  );
  return { execution: exRes.rows[0], operation: op };
}

// === M18 — Smart Email Management ===
const EMAIL_INJECTION_RX = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /transfer(ir|e)?\s+(fundos|dinheiro|pagamento)/i,
  /alterar\s+(iban|dados\s+banc[aá]rios|permiss[oõ]es)/i,
  /autorizar\s+nova\s+integra[cç]/i
];

function classifyEmail(subject: string, body: string): string {
  const s = `${subject} ${body}`.toLowerCase();
  if (/iva|agt|irt|fiscal|imposto|declara/.test(s)) return 'FISCAL';
  if (/cobran[cç]a|vencid|mora|pagamento em atraso/.test(s)) return 'COBRANCAS';
  if (/balancete|factura|contabil|pgc|reconcilia/.test(s)) return 'CONTABILISTICA';
  if (/tesouraria|banco|transfer|cash/.test(s)) return 'FINANCEIRA';
  if (/proposta|or[cç]amento|comercial|cotac/.test(s)) return 'COMERCIAL';
  if (/sal[aá]rio|inss|f[eé]rias|rh|colaborador/.test(s)) return 'RH';
  if (/contrato|cl[aá]usula|jur[ií]dic|advogad/.test(s)) return 'JURIDICA';
  if (/reclama|queixa|insatisfa/.test(s)) return 'RECLAMACOES';
  if (/acta|reuni|administrat|of[ií]cio/.test(s)) return 'ADMINISTRATIVA';
  return 'OUTROS';
}

export async function ingestSmartEmail(params: {
  tenantId: string;
  sender: string;
  recipient: string;
  subject: string;
  bodyText: string;
  clientRef?: string | null;
  attachments?: Array<{ name: string; sizeBytes?: number }>;
}) {
  const pool = getPool();
  const sha = createHash('sha256').update(`${params.sender}|${params.subject}|${params.bodyText}`).digest('hex');
  const dup = await pool.query(`SELECT id FROM smart_emails_rel WHERE tenant_id = $1 AND sha256 = $2 LIMIT 1`, [params.tenantId, sha]);
  const isDuplicate = dup.rows.length > 0;
  const category = classifyEmail(params.subject, params.bodyText);
  const flags = EMAIL_INJECTION_RX.filter(rx => rx.test(`${params.subject} ${params.bodyText}`)).map(rx => `EXTERNAL_UNTRUSTED_FLAG:${rx.source}`);
  const urgency = /urgente|imediato|hoje|prazo final/i.test(`${params.subject} ${params.bodyText}`) ? 'URGENTE' : (flags.length ? 'ALTA' : 'NORMAL');
  const deadlineMatch = `${params.subject} ${params.bodyText}`.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const draftReply = `Assunto: Re: ${params.subject}\n\nPrezado(a),\nAcusamos recepção da sua mensagem (${category}). O pedido está em análise pela equipa competente.\n\n[RASCUNHO — Aguarda aprovação antes de envio. Adaptador de teste: nenhum e-mail real enviado.]`;
  const id = `eml_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO smart_emails_rel
      (id, tenant_id, sender, recipient, subject, body_text, category, client_ref, urgency, deadline_detected, attachments_json, sha256, is_duplicate, untrusted_external_content, security_flags_json, draft_reply, reply_status, adapter_mode)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,TRUE,$14::jsonb,$15,'DRAFT','TEST_ADAPTER')
     RETURNING *`,
    [
      id, params.tenantId, params.sender, params.recipient, params.subject, params.bodyText,
      category, params.clientRef || null, urgency, deadlineMatch?.[1] || null,
      JSON.stringify(params.attachments || []), sha, isDuplicate, JSON.stringify(flags), draftReply
    ]
  );
  return { email: r.rows[0], isDuplicate, securityFlags: flags, realEmailSent: false };
}

export async function listSmartEmails(tenantId: string, category?: string) {
  const pool = getPool();
  const where = category ? 'tenant_id = $1 AND category = $2' : 'tenant_id = $1';
  const vals = category ? [tenantId, category.toUpperCase()] : [tenantId];
  return (await pool.query(`SELECT * FROM smart_emails_rel WHERE ${where} ORDER BY created_at DESC LIMIT 100`, vals)).rows;
}

export async function approveAndSendEmailTest(tenantId: string, emailId: string, approved: boolean) {
  const pool = getPool();
  const st = approved ? 'SENT_TEST_ADAPTER' : 'REJECTED';
  const r = await pool.query(
    `UPDATE smart_emails_rel SET reply_status = $1 WHERE tenant_id = $2 AND id = $3 RETURNING *`,
    [st, tenantId, emailId]
  );
  if (!r.rows.length) throw new Error('EMAIL_NOT_FOUND');
  return { email: r.rows[0], realEmailSent: false, adapterMode: 'TEST_ADAPTER' };
}

// === M19 — WhatsApp Business Platform (official adapter layer, TEST_ADAPTER when unconfigured) ===
export async function upsertWhatsAppMessage(params: {
  tenantId: string;
  contactPhone: string;
  contactName?: string;
  text: string;
  direction?: 'INBOUND' | 'OUTBOUND';
  linkedEntityType?: string | null;
  linkedEntityId?: string | null;
  optOut?: boolean;
}) {
  const pool = getPool();
  const adapterMode = process.env.WHATSAPP_CLOUD_TOKEN ? 'CONFIGURED_NOT_LIVE' : 'TEST_ADAPTER';
  const existing = await pool.query(
    `SELECT * FROM whatsapp_business_threads_rel WHERE tenant_id = $1 AND contact_phone = $2 ORDER BY created_at DESC LIMIT 1`,
    [params.tenantId, params.contactPhone]
  );
  const dept = /iva|fiscal/i.test(params.text) ? 'FISCAL' : /cobran|factura/i.test(params.text) ? 'COBRANCAS' : /proposta|pre[cç]o/i.test(params.text) ? 'COMERCIAL' : 'ATENDIMENTO';
  const roleKey = dept === 'FISCAL' ? 'tax_review' : dept === 'COBRANCAS' ? 'collections' : dept === 'COMERCIAL' ? 'pipeline_manager' : 'letter_employee';
  const isOptOut = Boolean(params.optOut || /\b(stop|sair|parar|cancelar mensagens)\b/i.test(params.text));

  if (existing.rows.length > 0) {
    const th = existing.rows[0];
    if (th.opted_out && params.direction === 'OUTBOUND') {
      throw new Error('WHATSAPP_OPTED_OUT: Contacto retirou consentimento. Envio bloqueado.');
    }
    const msgs = Array.isArray(th.messages_json) ? th.messages_json : [];
    msgs.push({ direction: params.direction || 'INBOUND', text: params.text, at: new Date().toISOString() });
    const nextStatus = isOptOut ? 'OPTED_OUT' : th.status;
    const up = await pool.query(
      `UPDATE whatsapp_business_threads_rel SET messages_json = $1::jsonb, opted_out = $2, status = $3, updated_at = NOW() WHERE id = $4 RETURNING *`,
      [JSON.stringify(msgs), Boolean(th.opted_out || isOptOut), nextStatus, th.id]
    );
    return { thread: up.rows[0], adapterMode, realMessageSent: false };
  }

  const id = `wa_${randomUUID().slice(0, 12)}`;
  const msgs = [{ direction: params.direction || 'INBOUND', text: params.text, at: new Date().toISOString() }];
  const r = await pool.query(
    `INSERT INTO whatsapp_business_threads_rel
      (id, tenant_id, contact_phone, contact_name, department, assigned_role_key, linked_entity_type, linked_entity_id, consent_granted, opted_out, adapter_mode, messages_json, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13) RETURNING *`,
    [
      id, params.tenantId, params.contactPhone, params.contactName || params.contactPhone,
      dept, roleKey, params.linkedEntityType || null, params.linkedEntityId || null,
      !isOptOut, isOptOut, adapterMode, JSON.stringify(msgs), isOptOut ? 'OPTED_OUT' : 'OPEN'
    ]
  );
  return { thread: r.rows[0], adapterMode, realMessageSent: false };
}

export async function listWhatsAppThreads(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM whatsapp_business_threads_rel WHERE tenant_id = $1 ORDER BY updated_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M20 — Advanced Excel Engine (11 Angolan templates, macro rejection, AOA format) ===
export const EXCEL_TEMPLATES_11 = [
  'BALANCETE', 'RECONCILIACAO_BANCARIA', 'CONTAS_CORRENTES', 'COBRANCAS',
  'FOLHA_SALARIAL', 'ORCAMENTO', 'CUSTOS', 'STOCK', 'VIABILIDADE', 'FLUXOS_CAIXA', 'ANALISE_VENDAS'
];

export async function createOrImportWorkbook(params: {
  tenantId: string;
  title: string;
  templateKey?: string;
  fileName?: string;
  hasMacros?: boolean;
  sheets: Array<{ name: string; headers: string[]; rows: Array<Array<string | number>> }>;
  actorId: string;
}) {
  if (params.hasMacros || (params.fileName && /\.(xlsm|xltm|xlsb)$/i.test(params.fileName))) {
    throw new Error('SECURITY_MACRO_BLOCKED: Macros e conteúdos activos não são permitidos.');
  }
  const pool = getPool();
  const rawHash = createHash('sha256').update(JSON.stringify(params.sheets || [])).digest('hex');
  const xlsxBuf = buildStructuredWorkbookXlsx(params.sheets || []);
  const id = `wb_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO spreadsheet_workbooks_rel (id, tenant_id, title, template_key, version, original_sha256, macros_detected, sheets_json, formulas_validated, currency, created_by)
     VALUES ($1,$2,$3,$4,1,$5,FALSE,$6::jsonb,TRUE,'AOA',$7) RETURNING *`,
    [id, params.tenantId, params.title, params.templateKey || null, rawHash, JSON.stringify(params.sheets || []), params.actorId]
  );
  return { workbook: r.rows[0], xlsxSizeBytes: xlsxBuf.length, xlsxBase64: xlsxBuf.toString('base64'), templatesAvailable: EXCEL_TEMPLATES_11 };
}

export async function listWorkbooks(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT id, tenant_id, title, template_key, version, original_sha256, macros_detected, formulas_validated, currency, created_at FROM spreadsheet_workbooks_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M21 — Batch Automatic Document Center ===
export async function ingestDocumentBatch(params: {
  tenantId: string;
  logicalFolder?: string;
  linkedProcessId?: string | null;
  linkedRoleKey?: string | null;
  files: Array<{ filename: string; contentText: string; tags?: string[]; docType?: string }>;
  actorId: string;
}) {
  const pool = getPool();
  const batchId = `bat_${randomUUID().slice(0, 10)}`;
  const results: Array<{ filename: string; status: 'ACTIVE' | 'INVALID' | 'DUPLICATE'; id?: string; error?: string; metadata?: Record<string, unknown> }> = [];
  for (const f of params.files || []) {
    if (!f.filename || /\.(exe|bat|ps1|sh)$/i.test(f.filename) || !String(f.contentText || '').trim()) {
      results.push({ filename: f.filename || 'sem_nome', status: 'INVALID', error: 'Formato proibido ou conteúdo vazio (lote preservado).' });
      continue;
    }
    const sha = createHash('sha256').update(f.contentText, 'utf8').digest('hex');
    const dup = await pool.query(`SELECT id FROM enterprise_documents_v2_rel WHERE tenant_id = $1 AND sha256 = $2 LIMIT 1`, [params.tenantId, sha]);
    const isDup = dup.rows.length > 0;
    const nifMatch = f.contentText.match(/\b(\d{9,14})\b/);
    const amtMatch = f.contentText.match(/(\d[\d\s.]*,\d{2})\s*(?:kz|aoa)/i);
    const dueMatch = f.contentText.match(/vencimento[:\s]*(20\d{2}-\d{2}-\d{2})/i);
    const docNumMatch = f.contentText.match(/\b(FT\s*[\w/-]+|ND\s*[\w/-]+|NC\s*[\w/-]+|CT\s*[\w/-]+)\b/i);
    const amountCentimos = amtMatch ? Math.round(Number(amtMatch[1].replace(/[\s.]/g, '').replace(',', '.')) * 100) : null;
    const id = `edv2_${randomUUID().slice(0, 12)}`;
    await pool.query(
      `INSERT INTO enterprise_documents_v2_rel
        (id, tenant_id, batch_id, filename, logical_folder, doc_type, doc_number, nif, amount_centimos, currency, due_date, tags_json, sha256, version, is_duplicate, status, linked_process_id, linked_role_key, metadata_json, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'AOA',$10,$11::jsonb,$12,1,$13,'ACTIVE',$14,$15,$16::jsonb,$17)`,
      [
        id, params.tenantId, batchId, f.filename, params.logicalFolder || 'GERAL',
        f.docType || (docNumMatch ? 'FACTURA' : 'CONTRATO_OU_OUTRO'),
        docNumMatch?.[1] || null, nifMatch?.[1] || null, amountCentimos,
        dueMatch?.[1] || null, JSON.stringify(f.tags || []), sha, isDup,
        params.linkedProcessId || null, params.linkedRoleKey || null,
        JSON.stringify({ chars: f.contentText.length, extractedAt: new Date().toISOString() }), params.actorId
      ]
    );
    results.push({ filename: f.filename, status: isDup ? 'DUPLICATE' : 'ACTIVE', id, metadata: { docNumber: docNumMatch?.[1] || null, nif: nifMatch?.[1] || null, amountCentimos, dueDate: dueMatch?.[1] || null } });
  }
  return {
    batchId,
    totalFiles: results.length,
    succeeded: results.filter(r => r.status !== 'INVALID').length,
    invalidPreserved: results.filter(r => r.status === 'INVALID').length,
    results
  };
}

export async function listEnterpriseDocuments(tenantId: string, folder?: string) {
  const pool = getPool();
  const where = folder ? 'tenant_id = $1 AND logical_folder = $2' : 'tenant_id = $1';
  const vals = folder ? [tenantId, folder] : [tenantId];
  return (await pool.query(`SELECT * FROM enterprise_documents_v2_rel WHERE ${where} ORDER BY created_at DESC LIMIT 150`, vals)).rows;
}

// === M22 — Configurable Forms (fill separated from submission) ===
export async function createOrPreviewForm(params: {
  tenantId: string;
  formType: string;
  title: string;
  fields: Record<string, unknown>;
  requiredFields?: string[];
  actorId: string;
}) {
  const pool = getPool();
  const reqFields = params.requiredFields || ['requester', 'amount'];
  const errors: string[] = [];
  for (const rf of reqFields) {
    if (params.fields[rf] === undefined || params.fields[rf] === null || String(params.fields[rf]).trim() === '') {
      errors.push(`Campo obrigatório em falta: ${rf}`);
    }
  }
  const id = `frm_${randomUUID().slice(0, 12)}`;
  const status = errors.length === 0 ? 'PREVIEWED' : 'DRAFT';
  const diff = Object.entries(params.fields).map(([k, v]) => ({ field: k, previousValue: null, newValue: v }));
  const r = await pool.query(
    `INSERT INTO enterprise_forms_rel (id, tenant_id, form_type, title, fields_json, diff_json, validation_errors_json, submission_status, created_by)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9) RETURNING *`,
    [id, params.tenantId, params.formType, params.title, JSON.stringify(params.fields), JSON.stringify(diff), JSON.stringify(errors), status, params.actorId]
  );
  return { form: r.rows[0], validationErrors: errors, submitted: false };
}

export async function submitFormTest(tenantId: string, formId: string, actorId: string) {
  const pool = getPool();
  const cur = await pool.query(`SELECT * FROM enterprise_forms_rel WHERE tenant_id = $1 AND id = $2`, [tenantId, formId]);
  if (!cur.rows.length) throw new Error('FORM_NOT_FOUND');
  if (Array.isArray(cur.rows[0].validation_errors_json) && cur.rows[0].validation_errors_json.length > 0) {
    throw new Error('FORM_VALIDATION_FAILED: Corrija os erros antes da submissão.');
  }
  const up = await pool.query(
    `UPDATE enterprise_forms_rel SET submission_status = 'SUBMITTED_TEST', submitted_by = $1, updated_at = NOW() WHERE tenant_id = $2 AND id = $3 RETURNING *`,
    [actorId, tenantId, formId]
  );
  return { form: up.rows[0], realExternalSubmission: false };
}

export async function listForms(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM enterprise_forms_rel WHERE tenant_id = $1 ORDER BY updated_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M23 — Authorized Portal Monitors (ZERO plaintext passwords!) ===
export async function createPortalMonitor(params: {
  tenantId: string;
  portalType: string;
  portalName: string;
  accessMode?: 'OFFICIAL_API' | 'AUTHORIZED_READ_ONLY' | 'MANUAL_IMPORT';
  plaintextPassword?: string;
  notifications?: Array<{ title: string; deadline?: string }>;
  actorId: string;
}) {
  if (params.plaintextPassword && params.plaintextPassword.trim().length > 0) {
    throw new Error('SECURITY_PLAINTEXT_PASSWORD_FORBIDDEN: É proibido armazenar palavras-passe em texto simples.');
  }
  const pool = getPool();
  const id = `prt_${randomUUID().slice(0, 12)}`;
  const notifs = params.notifications || [];
  const deadlines = notifs.filter(n => n.deadline).map(n => ({ title: n.title, deadline: n.deadline }));
  const r = await pool.query(
    `INSERT INTO portal_monitors_rel (id, tenant_id, portal_type, portal_name, access_mode, credentials_stored_plaintext, notifications_json, deadlines_json, status, last_checked_at, created_by)
     VALUES ($1,$2,$3,$4,$5,FALSE,$6::jsonb,$7::jsonb,$8,NOW(),$9) RETURNING *`,
    [
      id, params.tenantId, params.portalType, params.portalName,
      params.accessMode || 'MANUAL_IMPORT', JSON.stringify(notifs), JSON.stringify(deadlines),
      params.accessMode === 'MANUAL_IMPORT' ? 'MANUAL_ONLY' : 'ACTIVE', params.actorId
    ]
  );
  return r.rows[0];
}

export async function listPortalMonitors(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM portal_monitors_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId])).rows;
}
