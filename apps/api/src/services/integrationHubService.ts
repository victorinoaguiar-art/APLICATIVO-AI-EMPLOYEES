import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { getSecurityControlServices } from '../routes/securityControlRoutes.js';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: O Integration Hub requer PostgreSQL.');
  return pool;
}

export type IntegrationClassification =
  | 'NAO_IMPLEMENTADA'
  | 'INTERFACE_PREPARADA'
  | 'ADAPTADOR_IMPLEMENTADO'
  | 'SIMULADA'
  | 'CONFIGURADA'
  | 'TESTADA_LOCALMENTE'
  | 'VALIDADA_EM_SANDBOX_OFICIAL'
  | 'VALIDADA_EM_HOMOLOGACAO'
  | 'VALIDADA_OPERACIONALMENTE'
  | 'BLOQUEADA_POR_DEPENDENCIA_EXTERNA';

export interface ConnectorCatalogTemplate {
  connectorKey: string;
  name: string;
  provider: string;
  version: string;
  authMethod: 'OAUTH2' | 'API_KEY' | 'REST_TOKEN' | 'FILE_IMPORT_EXPORT' | 'WEBHOOK' | 'SDK_LICENSED' | 'LOCAL_AGENT' | 'NONE';
  defaultClassification: IntegrationClassification;
  permissions: string[];
  supportedOperations: string[];
  recoveryProcedure: string;
  externalDependencyNote: string;
}

export const CONNECTOR_CATALOG_TEMPLATES: ConnectorCatalogTemplate[] = [
  {
    connectorKey: 'm365_graph',
    name: 'Microsoft 365 (Graph API)',
    provider: 'Microsoft',
    version: '1.0.0',
    authMethod: 'OAUTH2',
    defaultClassification: 'ADAPTADOR_IMPLEMENTADO',
    permissions: ['Files.ReadWrite.Selected', 'Mail.ReadWrite', 'Calendars.ReadWrite', 'Contacts.Read', 'Sites.Selected'],
    supportedOperations: [
      'outlook.draft_email', 'outlook.list_messages', 'onedrive.read_doc', 'onedrive.create_doc',
      'onedrive.update_doc_versioned', 'onedrive.organize_folder', 'excel.read_workbook',
      'teams.prepare_meeting', 'calendar.list_events', 'calendar.prepare_event', 'contacts.list', 'sharepoint.import'
    ],
    recoveryProcedure: 'Re-sincronização incremental por deltaLink e reconciliação de versões antes de escrita.',
    externalDependencyNote: 'Requer registo de aplicação Entra ID e consentimento OAuth 2.0 do tenant Microsoft 365.'
  },
  {
    connectorKey: 'google_workspace',
    name: 'Google Workspace (OAuth 2.0)',
    provider: 'Google',
    version: '1.0.0',
    authMethod: 'OAUTH2',
    defaultClassification: 'ADAPTADOR_IMPLEMENTADO',
    permissions: ['gmail.compose', 'drive.file', 'documents', 'spreadsheets', 'calendar.events', 'presentations'],
    supportedOperations: [
      'gmail.search', 'gmail.prepare_reply', 'drive.import', 'drive.create_doc', 'drive.update_versioned',
      'drive.organize_folder', 'docs.create_report', 'sheets.import', 'sheets.export',
      'calendar.manage_event', 'slides.prepare_deck', 'forms.read_responses'
    ],
    recoveryProcedure: 'Controlo optimista ETag/human_version: bloqueia escrita silenciosa se o utilizador editou entretanto (409).',
    externalDependencyNote: 'Requer projecto Google Cloud verificado e credenciais OAuth 2.0 por empresa.'
  },
  {
    connectorKey: 'primavera_v10',
    name: 'Primavera ERP (V10 e ficheiros)',
    provider: 'Cegid Primavera',
    version: '1.0.0',
    authMethod: 'FILE_IMPORT_EXPORT',
    defaultClassification: 'ADAPTADOR_IMPLEMENTADO',
    permissions: ['erp.read_entities', 'erp.import_saft_xml', 'erp.import_csv_excel', 'erp.stage_proposals'],
    supportedOperations: [
      'company.sync', 'fiscal_year.sync', 'account_plan.map', 'customers.sync', 'suppliers.sync',
      'items.sync', 'documents.import_saft', 'journals.preview', 'entries.stage_proposal',
      'current_accounts.reconcile', 'stocks.sync', 'treasury.sync', 'taxes.preview', 'hr.import'
    ],
    recoveryProcedure: 'Staging com hash de deduplicação; nunca escreve directamente em tabelas internas proprietárias.',
    externalDependencyNote: 'Requer licença WebAPI/SDK oficial ou agente local autorizado para ligação directa online.'
  },
  {
    connectorKey: 'marvine_fiscal',
    name: 'Marvine Suite Fiscal',
    provider: 'Marvine Angola',
    version: '1.0.0',
    authMethod: 'REST_TOKEN',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['fiscal.read_originals', 'fiscal.propose_entries', 'fiscal.reconcile_bank', 'fiscal.prepare_agt'],
    supportedOperations: [
      'companies.read', 'users.verify', 'documents.read_originals', 'accounting.propose_entries',
      'approvals.request', 'bank.reconcile', 'statements.read', 'trial_balance.read',
      'balance_sheet.read', 'pnl.read', 'cash_flow.read', 'payroll.preview', 'agt.prepare_filings'
    ],
    recoveryProcedure: 'Preserva autoridade contabilística da origem; bloqueia períodos encerrados (409) e nunca publica automaticamente.',
    externalDependencyNote: 'Aguarda documentação/API oficial e autorização de integração entre plataformas.'
  },
  {
    connectorKey: 'kwanzacontrol_erp',
    name: 'KwanzaControl ERP',
    provider: 'KwanzaControl',
    version: '1.0.0',
    authMethod: 'REST_TOKEN',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['kc.read_sales', 'kc.read_purchases', 'kc.read_stocks', 'kc.read_treasury', 'kc.propose_drafts'],
    supportedOperations: [
      'sales.read', 'purchases.read', 'customers.sync', 'suppliers.sync', 'items.sync',
      'warehouses.read', 'stocks.analyze', 'treasury.read', 'collections.propose',
      'current_accounts.reconcile', 'budgets.read', 'reports.read', 'kpis.read'
    ],
    recoveryProcedure: 'Idempotência por chave externa; emissão fiscal definitiva bloqueada fora do ERP certificado (403).',
    externalDependencyNote: 'Aguarda endpoints oficiais versionados e credenciais de sandbox autorizadas.'
  },
  {
    connectorKey: 'angola_banking_payments',
    name: 'Bancos & Meios de Pagamento (Angola)',
    provider: 'Multi-Banco / Adaptador Testes',
    version: '1.0.0',
    authMethod: 'FILE_IMPORT_EXPORT',
    defaultClassification: 'ADAPTADOR_IMPLEMENTADO',
    permissions: ['bank.import_statements', 'bank.reconcile', 'payments.prepare_order_test'],
    supportedOperations: [
      'statements.import_csv', 'statements.import_ofx', 'statements.import_excel',
      'movements.classify', 'movements.reconcile', 'payments.prepare_order',
      'payments.execute_test_adapter', 'payments.reconcile_status'
    ],
    recoveryProcedure: 'Registo idempotente + estado UNCERTAIN_NEEDS_RECONCILIATION recuperável após reinício sem duplicar execução.',
    externalDependencyNote: 'Sem APIs bancárias públicas assumidas; liquidação real desactivada (adaptador de testes).'
  },
  {
    connectorKey: 'fincore_360',
    name: 'FinCore 360',
    provider: 'Ecossistema Parceiro',
    version: '0.1.0',
    authMethod: 'REST_TOKEN',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['read_only_prepared'],
    supportedOperations: ['contract.read_manifest', 'export.structured_json'],
    recoveryProcedure: 'Contrato isolado por tenant; sem escrita externa até validação oficial.',
    externalDependencyNote: 'Aguarda contrato OpenAPI oficial do FinCore 360.'
  },
  {
    connectorKey: 'finanprime',
    name: 'FinanPrime',
    provider: 'Ecossistema Parceiro',
    version: '0.1.0',
    authMethod: 'REST_TOKEN',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['read_only_prepared'],
    supportedOperations: ['contract.read_manifest', 'export.structured_json'],
    recoveryProcedure: 'Contrato isolado por tenant.',
    externalDependencyNote: 'Aguarda contrato OpenAPI oficial do FinanPrime.'
  },
  {
    connectorKey: 'bella360',
    name: 'Bella360',
    provider: 'Ecossistema Parceiro',
    version: '0.1.0',
    authMethod: 'REST_TOKEN',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['read_only_prepared'],
    supportedOperations: ['contract.read_manifest', 'export.structured_json'],
    recoveryProcedure: 'Contrato isolado por tenant.',
    externalDependencyNote: 'Aguarda contrato OpenAPI oficial do Bella360.'
  },
  {
    connectorKey: 'mercadopro_360',
    name: 'MercadoPro 360',
    provider: 'Ecossistema Parceiro',
    version: '0.1.0',
    authMethod: 'REST_TOKEN',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['read_only_prepared'],
    supportedOperations: ['contract.read_manifest', 'export.structured_json'],
    recoveryProcedure: 'Contrato isolado por tenant.',
    externalDependencyNote: 'Aguarda contrato OpenAPI oficial do MercadoPro 360.'
  },
  {
    connectorKey: 'socialflow',
    name: 'SocialFlow',
    provider: 'Ecossistema Parceiro',
    version: '0.1.0',
    authMethod: 'OAUTH2',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['read_only_prepared'],
    supportedOperations: ['contract.read_manifest', 'drafts.export'],
    recoveryProcedure: 'Contrato isolado por tenant.',
    externalDependencyNote: 'Aguarda contrato OpenAPI oficial do SocialFlow.'
  },
  {
    connectorKey: 'pharmaprime',
    name: 'PharmaPrime',
    provider: 'Ecossistema Parceiro',
    version: '0.1.0',
    authMethod: 'REST_TOKEN',
    defaultClassification: 'INTERFACE_PREPARADA',
    permissions: ['read_only_prepared'],
    supportedOperations: ['contract.read_manifest', 'export.structured_json'],
    recoveryProcedure: 'Contrato isolado por tenant.',
    externalDependencyNote: 'Aguarda contrato OpenAPI oficial do PharmaPrime.'
  }
];

function getVaultEncryptionKey(): Buffer {
  const secret = process.env.INTEGRATION_VAULT_KEY || process.env.JWT_SECRET || process.env.AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('VAULT_SECRET_MISSING: INTEGRATION_VAULT_KEY obrigatória em produção.');
    }
    return createHash('sha256').update('ae04-local-test-vault-key-non-production').digest();
  }
  return createHash('sha256').update(secret).digest();
}

function encryptSecret(plaintext: string): { ciphertextB64: string; ivB64: string; authTagB64: string; fingerprint: string } {
  const key = getVaultEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const fingerprint = createHash('sha256').update(plaintext).digest('hex').slice(0, 12);
  return {
    ciphertextB64: encrypted.toString('base64'),
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    fingerprint
  };
}

export async function ensureAndListConnectors(tenantId: string) {
  const pool = getPool();
  for (const tpl of CONNECTOR_CATALOG_TEMPLATES) {
    const id = `conn_${createHash('sha256').update(`${tenantId}|${tpl.connectorKey}`).digest('hex').slice(0, 12)}`;
    const toggles: Record<string, boolean> = {};
    for (const op of tpl.supportedOperations) toggles[op] = true;
    await pool.query(
      `INSERT INTO integration_connectors_rel
        (id, tenant_id, connector_key, name, provider, version, environment, auth_method, classification,
         permissions_json, supported_operations_json, operations_toggle_json, status, recovery_procedure, error_handling_note)
       VALUES ($1,$2,$3,$4,$5,$6,'TEST',$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,'PENDING_CREDENTIALS',$12,$13)
       ON CONFLICT (tenant_id, connector_key) DO NOTHING`,
      [
        id, tenantId, tpl.connectorKey, tpl.name, tpl.provider, tpl.version,
        tpl.authMethod, tpl.defaultClassification, JSON.stringify(tpl.permissions),
        JSON.stringify(tpl.supportedOperations), JSON.stringify(toggles),
        tpl.recoveryProcedure, tpl.externalDependencyNote
      ]
    );
  }
  const rows = await pool.query(
    `SELECT c.*, (v.id IS NOT NULL AND v.status = 'ACTIVE') AS has_encrypted_credential, v.secret_fingerprint, v.key_version
     FROM integration_connectors_rel c
     LEFT JOIN integration_credentials_vault_rel v
       ON v.tenant_id = c.tenant_id AND v.connector_key = c.connector_key
     WHERE c.tenant_id = $1
     ORDER BY c.connector_key ASC`,
    [tenantId]
  );
  return rows.rows;
}

export async function storeEncryptedConnectorCredential(params: {
  tenantId: string;
  connectorKey: string;
  authType: string;
  secretValue: string;
  scopes?: string[];
  actor: string;
}) {
  if (!params.secretValue || params.secretValue.trim().length < 6) {
    throw Object.assign(new Error('VALIDATION_ERROR: Segredo inválido ou demasiado curto.'), { statusCode: 400 });
  }
  const lowKey = params.connectorKey.toLowerCase();
  const lowAuth = params.authType.toLowerCase();
  if (lowAuth.includes('personal_bank') || lowAuth.includes('password_plain') || (lowKey.includes('bank') && lowAuth.includes('password'))) {
    throw Object.assign(new Error('SECURITY_POLICY: Armazenamento de credenciais bancárias pessoais ou passwords em texto simples é proibido.'), { statusCode: 400 });
  }
  const pool = getPool();
  const enc = encryptSecret(params.secretValue);
  const id = `vault_${createHash('sha256').update(`${params.tenantId}|${params.connectorKey}`).digest('hex').slice(0, 12)}`;
  await pool.query(
    `INSERT INTO integration_credentials_vault_rel
      (id, tenant_id, connector_key, auth_type, ciphertext_b64, iv_b64, auth_tag_b64, key_version, secret_fingerprint, scopes_json, plaintext_stored, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'v1',$8,$9::jsonb,FALSE,'ACTIVE',$10)
     ON CONFLICT (tenant_id, connector_key) DO UPDATE SET
       auth_type = EXCLUDED.auth_type,
       ciphertext_b64 = EXCLUDED.ciphertext_b64,
       iv_b64 = EXCLUDED.iv_b64,
       auth_tag_b64 = EXCLUDED.auth_tag_b64,
       secret_fingerprint = EXCLUDED.secret_fingerprint,
       scopes_json = EXCLUDED.scopes_json,
       status = 'ACTIVE',
       updated_at = NOW()`,
    [id, params.tenantId, params.connectorKey, params.authType, enc.ciphertextB64, enc.ivB64, enc.authTagB64, enc.fingerprint, JSON.stringify(params.scopes || []), params.actor]
  );
  await pool.query(
    `UPDATE integration_connectors_rel SET status = 'ACTIVE', updated_at = NOW() WHERE tenant_id = $1 AND connector_key = $2`,
    [params.tenantId, params.connectorKey]
  );
  return {
    id,
    connectorKey: params.connectorKey,
    authType: params.authType,
    secretFingerprint: enc.fingerprint,
    keyVersion: 'v1',
    plaintextStored: false,
    status: 'ACTIVE'
  };
}

export async function revokeConnectorCredential(params: { tenantId: string; connectorKey: string; actor: string }) {
  const pool = getPool();
  const upd = await pool.query(
    `UPDATE integration_credentials_vault_rel SET status = 'REVOKED', ciphertext_b64 = '', iv_b64 = '', auth_tag_b64 = '', updated_at = NOW()
     WHERE tenant_id = $1 AND connector_key = $2 RETURNING id, connector_key, status`,
    [params.tenantId, params.connectorKey]
  );
  await pool.query(
    `UPDATE integration_connectors_rel SET status = 'PENDING_CREDENTIALS', updated_at = NOW() WHERE tenant_id = $1 AND connector_key = $2`,
    [params.tenantId, params.connectorKey]
  );
  return { revoked: true, by: params.actor, connectorKey: params.connectorKey, vaultUpdated: upd.rows.length > 0 };
}

export async function toggleConnectorOperation(params: {
  tenantId: string;
  connectorKey: string;
  operation: string;
  enabled: boolean;
  actor: string;
}) {
  const pool = getPool();
  await ensureAndListConnectors(params.tenantId);
  const res = await pool.query(
    `SELECT * FROM integration_connectors_rel WHERE tenant_id = $1 AND connector_key = $2`,
    [params.tenantId, params.connectorKey]
  );
  if (res.rows.length === 0) {
    throw Object.assign(new Error('CONNECTOR_NOT_FOUND'), { statusCode: 404 });
  }
  const toggles = { ...(res.rows[0].operations_toggle_json || {}) } as Record<string, boolean>;
  toggles[params.operation] = params.enabled;
  const hist = [...(res.rows[0].history_json || []), { event: 'OPERATION_TOGGLE', operation: params.operation, enabled: params.enabled, by: params.actor, at: new Date().toISOString() }];
  const upd = await pool.query(
    `UPDATE integration_connectors_rel SET operations_toggle_json = $1::jsonb, history_json = $2::jsonb, updated_at = NOW()
     WHERE tenant_id = $3 AND connector_key = $4 RETURNING *`,
    [JSON.stringify(toggles), JSON.stringify(hist), params.tenantId, params.connectorKey]
  );
  return upd.rows[0];
}

export async function runConnectorSyncJob(params: {
  tenantId: string;
  connectorKey: string;
  syncMode: 'INCREMENTAL' | 'FULL_CONTROLLED' | 'WEBHOOK' | 'IMPORT' | 'EXPORT' | 'RECONCILIATION';
  idempotencyKey: string;
  items?: Array<Record<string, unknown>>;
  actor: string;
}) {
  const pool = getPool();
  const existing = await pool.query(
    `SELECT * FROM integration_sync_jobs_rel WHERE tenant_id = $1 AND idempotency_key = $2`,
    [params.tenantId, params.idempotencyKey]
  );
  if (existing.rows.length > 0) return { job: existing.rows[0], duplicatePrevented: true };

  const id = `sync_${randomUUID().slice(0, 12)}`;
  const count = Array.isArray(params.items) ? params.items.length : 0;
  const ins = await pool.query(
    `INSERT INTO integration_sync_jobs_rel
      (id, tenant_id, connector_key, sync_mode, idempotency_key, items_processed, reconciled_count, conflict_count, status, summary_json, triggered_by)
     VALUES ($1,$2,$3,$4,$5,$6,$6,0,'COMPLETED',$7::jsonb,$8) RETURNING *`,
    [id, params.tenantId, params.connectorKey, params.syncMode, params.idempotencyKey, count, JSON.stringify({ mode: 'TEST_ADAPTER_NO_EXTERNAL_MUTATION', itemsCount: count }), params.actor]
  );
  await pool.query(
    `UPDATE integration_connectors_rel SET last_sync_at = NOW(), classification = 'TESTADA_LOCALMENTE', updated_at = NOW()
     WHERE tenant_id = $1 AND connector_key = $2 AND classification IN ('ADAPTADOR_IMPLEMENTADO','INTERFACE_PREPARADA','SIMULADA')`,
    [params.tenantId, params.connectorKey]
  );
  return { job: ins.rows[0], duplicatePrevented: false };
}

export async function upsertVersionedExternalResource(params: {
  tenantId: string;
  connectorKey: string;
  externalResourceId: string;
  resourceName: string;
  humanVersion: number;
  agentBaseVersion: number;
  humanSnapshot?: Record<string, unknown>;
  agentProposed: Record<string, unknown>;
}) {
  const pool = getPool();
  if (params.humanVersion > params.agentBaseVersion) {
    const conflictId = `conf_${randomUUID().slice(0, 12)}`;
    const etag = createHash('sha256').update(`${params.externalResourceId}|v${params.humanVersion}`).digest('hex').slice(0, 16);
    const ins = await pool.query(
      `INSERT INTO integration_conflict_versions_rel
        (id, tenant_id, connector_key, external_resource_id, resource_name, external_etag, human_version, agent_base_version, human_snapshot_json, agent_proposed_json, conflict_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,'OPEN') RETURNING *`,
      [conflictId, params.tenantId, params.connectorKey, params.externalResourceId, params.resourceName, etag, params.humanVersion, params.agentBaseVersion, JSON.stringify(params.humanSnapshot || {}), JSON.stringify(params.agentProposed)]
    );
    throw Object.assign(new Error('VERSION_CONFLICT_HUMAN_NEWER: Modificação humana posterior detectada; gravação automática bloqueada.'), {
      statusCode: 409,
      conflict: ins.rows[0]
    });
  }
  return {
    accepted: true,
    connectorKey: params.connectorKey,
    externalResourceId: params.externalResourceId,
    newVersion: params.humanVersion + 1,
    mode: 'TEST_ADAPTER'
  };
}

export async function listConflicts(tenantId: string) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT * FROM integration_conflict_versions_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [tenantId]
  );
  return res.rows;
}

export async function resolveConflict(params: {
  tenantId: string;
  conflictId: string;
  resolution: 'RESOLVED_KEEP_HUMAN' | 'RESOLVED_MERGE' | 'RESOLVED_APPLY_AGENT';
  actor: string;
}) {
  const pool = getPool();
  const res = await pool.query(
    `UPDATE integration_conflict_versions_rel SET conflict_status = $1, resolved_by = $2, updated_at = NOW()
     WHERE tenant_id = $3 AND id = $4 RETURNING *`,
    [params.resolution, params.actor, params.tenantId, params.conflictId]
  );
  if (res.rows.length === 0) throw Object.assign(new Error('CONFLICT_NOT_FOUND'), { statusCode: 404 });
  return res.rows[0];
}

// === M51 / M52 / M53 — Modelo Comum ERP & Propostas ===
export async function stageErpProposal(params: {
  tenantId: string;
  erpKey: string;
  proposalType: string;
  sourceFormat: 'OFFICIAL_API' | 'SDK' | 'EXCEL' | 'CSV' | 'XML_SAFT' | 'MANUAL';
  fiscalYear?: string;
  periodLabel?: string;
  isClosedPeriod?: boolean;
  directProprietaryTableWrite?: boolean;
  emitOfficialFiscalDocument?: boolean;
  payload: Record<string, unknown>;
  actor: string;
}) {
  if (params.directProprietaryTableWrite) {
    throw Object.assign(new Error('PROPRIETARY_DB_WRITE_FORBIDDEN: Escrita directa em tabelas internas proprietárias do ERP não é permitida.'), { statusCode: 403 });
  }
  if (params.emitOfficialFiscalDocument) {
    throw Object.assign(new Error('CERTIFIED_ERP_REQUIRED: Emissão de documentos fiscais definitivos é proibida fora do ERP certificado.'), { statusCode: 403 });
  }
  if (params.isClosedPeriod) {
    throw Object.assign(new Error('CLOSED_PERIOD_LOCKED: Período contabilístico/fiscal encerrado não pode ser alterado.'), { statusCode: 409 });
  }
  const pool = getPool();
  const dedupHash = createHash('sha256').update(`${params.erpKey}|${params.proposalType}|${params.periodLabel || ''}|${JSON.stringify(params.payload)}`).digest('hex');
  const dup = await pool.query(
    `SELECT * FROM erp_staging_proposals_rel WHERE tenant_id = $1 AND erp_key = $2 AND dedup_hash = $3`,
    [params.tenantId, params.erpKey, dedupHash]
  );
  if (dup.rows.length > 0) return { proposal: dup.rows[0], duplicatePrevented: true };

  const id = `erpp_${randomUUID().slice(0, 12)}`;
  const ins = await pool.query(
    `INSERT INTO erp_staging_proposals_rel
      (id, tenant_id, erp_key, proposal_type, source_format, fiscal_year, period_label, is_closed_period, dedup_hash, payload_json, status, issued_official_fiscal_doc, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE,$8,$9::jsonb,'PREVIEWED',FALSE,$10) RETURNING *`,
    [id, params.tenantId, params.erpKey, params.proposalType, params.sourceFormat, params.fiscalYear || '2026', params.periodLabel || '2026-12', dedupHash, JSON.stringify(params.payload), params.actor]
  );
  return { proposal: ins.rows[0], duplicatePrevented: false };
}

export async function approveErpProposalStaging(params: {
  tenantId: string;
  proposalId: string;
  actor: string;
  approvalId?: string;
}) {
  const pool = getPool();
  const res = await pool.query(
    `UPDATE erp_staging_proposals_rel SET status = 'APPROVED_STAGING', reviewed_by = $1, approval_id = $2, updated_at = NOW()
     WHERE tenant_id = $3 AND id = $4 AND is_closed_period = FALSE RETURNING *`,
    [params.actor, params.approvalId || null, params.tenantId, params.proposalId]
  );
  if (res.rows.length === 0) throw Object.assign(new Error('ERP_PROPOSAL_NOT_FOUND_OR_LOCKED'), { statusCode: 404 });
  return res.rows[0];
}

export async function listErpProposals(tenantId: string, erpKey?: string) {
  const pool = getPool();
  const res = erpKey
    ? await pool.query(`SELECT * FROM erp_staging_proposals_rel WHERE tenant_id = $1 AND erp_key = $2 ORDER BY created_at DESC LIMIT 100`, [tenantId, erpKey])
    : await pool.query(`SELECT * FROM erp_staging_proposals_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId]);
  return res.rows;
}

export async function upsertErpEntityMapping(params: {
  tenantId: string;
  erpKey: string;
  entityType: string;
  externalId: string;
  internalId: string;
  accountCode?: string;
  fiscalYear?: string;
  metadata?: Record<string, unknown>;
}) {
  const pool = getPool();
  const id = `erpm_${createHash('sha256').update(`${params.tenantId}|${params.erpKey}|${params.entityType}|${params.externalId}`).digest('hex').slice(0, 12)}`;
  const hash = createHash('sha256').update(JSON.stringify(params.metadata || {})).digest('hex');
  const ins = await pool.query(
    `INSERT INTO erp_entity_mappings_rel
      (id, tenant_id, erp_key, entity_type, external_id, internal_id, account_code, fiscal_year, is_closed_period, auto_posted_official_ledger, payload_hash, metadata_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE,FALSE,$9,$10::jsonb)
     ON CONFLICT (tenant_id, erp_key, entity_type, external_id) DO UPDATE SET
       internal_id = EXCLUDED.internal_id, account_code = EXCLUDED.account_code, payload_hash = EXCLUDED.payload_hash, metadata_json = EXCLUDED.metadata_json, updated_at = NOW()
     RETURNING *`,
    [id, params.tenantId, params.erpKey, params.entityType, params.externalId, params.internalId, params.accountCode || null, params.fiscalYear || '2026', hash, JSON.stringify(params.metadata || {})]
  );
  return ins.rows[0];
}

// === M54 — Bancos & Meios de Pagamento (CSV/OFX + Ordens em Adaptador de Testes) ===
function classifyMovement(desc: string): string {
  const d = desc.toLowerCase();
  if (d.includes('salario') || d.includes('salário') || d.includes('folha') || d.includes('inss')) return 'SALARIOS_ENCA';
  if (d.includes('agt') || d.includes('iva') || d.includes('irt') || d.includes('imposto')) return 'FISCAL_AGT';
  if (d.includes('energia') || d.includes('ende') || d.includes('epal') || d.includes('agua')) return 'UTILIDADES';
  if (d.includes('factura') || d.includes('fatura') || d.includes('cliente') || d.includes('recebimento')) return 'RECEBIMENTO_CLIENTE';
  if (d.includes('fornecedor') || d.includes('pagamento')) return 'FORNECEDOR';
  return 'OUTROS';
}

export async function importBankStatement(params: {
  tenantId: string;
  bankCode: string;
  accountLabel: string;
  sourceFormat: 'CSV' | 'EXCEL' | 'OFX' | 'MT940' | 'CAMT.053' | 'MANUAL';
  fileName: string;
  rawContent: string;
  documentRefs?: string[];
  actor: string;
}) {
  const pool = getPool();
  const sha = createHash('sha256').update(`${params.tenantId}|${params.bankCode}|${params.rawContent}`).digest('hex');
  const existing = await pool.query(
    `SELECT * FROM bank_statement_imports_rel WHERE tenant_id = $1 AND file_sha256 = $2`,
    [params.tenantId, sha]
  );
  if (existing.rows.length > 0) {
    const movs = await pool.query(`SELECT * FROM bank_statement_movements_rel WHERE import_id = $1 ORDER BY movement_date ASC`, [existing.rows[0].id]);
    return { statement: existing.rows[0], movements: movs.rows, duplicatePrevented: true };
  }

  const parsed: Array<{ date: string; description: string; amountCentimos: number; direction: 'CREDIT' | 'DEBIT'; ref: string }> = [];
  if (params.sourceFormat === 'OFX') {
    const blocks = params.rawContent.split('<STMTTRN>').slice(1);
    for (const blk of blocks) {
      const dt = (blk.match(/<DTPOSTED>(\d{8})/) || [])[1] || '20261201';
      const amtRaw = (blk.match(/<TRNAMT>(-?[\d.,]+)/) || [])[1] || '0';
      const memo = ((blk.match(/<MEMO>([^\r\n<]+)/) || [])[1] || 'Movimento OFX').trim();
      const fit = ((blk.match(/<FITID>([^\r\n<]+)/) || [])[1] || randomUUID().slice(0, 8)).trim();
      const val = Math.round(Number(amtRaw.replace(',', '.')) * 100);
      parsed.push({
        date: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`,
        description: memo,
        amountCentimos: Math.abs(val),
        direction: val >= 0 ? 'CREDIT' : 'DEBIT',
        ref: fit
      });
    }
  } else if (params.sourceFormat === 'MT940') {
    const lines = params.rawContent.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l.startsWith(':61:')) continue;
      // SWIFT MT940 :61:YYMMDD[MMDD](C|D)amount[Nxxxref]
      const m = l.match(/^:61:(\d{2})(\d{2})(\d{2})(?:\d{4})?(RC|RD|C|D)([\d,]+)([A-Z0-9]*)/);
      if (!m) continue;
      const year = `20${m[1]}`;
      const date = `${year}-${m[2]}-${m[3]}`;
      const isCredit = m[4] === 'C' || m[4] === 'RD';
      const amtCent = Math.round(Number(m[5].replace(',', '.')) * 100);
      const nextLine = (lines[i + 1] || '').trim();
      const memo = nextLine.startsWith(':86:') ? nextLine.slice(4).trim() : (m[6] || 'Movimento MT940');
      const ref = (memo.match(/\b(FT[-\s]?\w+|REF[-\s]?\w+)\b/i) || [])[1] || m[6] || `MT940-${i}`;
      parsed.push({
        date,
        description: memo,
        amountCentimos: Math.abs(amtCent),
        direction: isCredit ? 'CREDIT' : 'DEBIT',
        ref
      });
    }
  } else if (params.sourceFormat === 'CAMT.053') {
    // ISO 20022 CAMT.053 <Ntry> parser
    const entries = params.rawContent.split(/<Ntry\b[^>]*>/i).slice(1);
    entries.forEach((ent, idx) => {
      const amtStr = (ent.match(/<Amt[^>]*>([\d.,]+)<\/Amt>/i) || [])[1] || '0';
      const dir = ((ent.match(/<CdtDbtInd>([A-Z]+)<\/CdtDbtInd>/i) || [])[1] || 'CRDT').toUpperCase();
      const dt = (ent.match(/<BookgDt>\s*<Dt>(\d{4}-\d{2}-\d{2})<\/Dt>/i) || [])[1] || (ent.match(/<Dt>(\d{4}-\d{2}-\d{2})<\/Dt>/i) || [])[1] || '2026-12-01';
      const ustrd = ((ent.match(/<Ustrd>([^<]+)<\/Ustrd>/i) || [])[1] || `Movimento CAMT.053 #${idx + 1}`).trim();
      const ref = ((ent.match(/<EndToEndId>([^<]+)<\/EndToEndId>/i) || [])[1] || `CAMT-${idx + 1}`).trim();
      const amtCent = Math.round(Number(amtStr.replace(',', '.')) * 100);
      parsed.push({
        date: dt,
        description: ustrd,
        amountCentimos: Math.abs(amtCent),
        direction: dir === 'DBIT' ? 'DEBIT' : 'CREDIT',
        ref
      });
    });
  } else {
    const lines = params.rawContent.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      if (i === 0 && lines[i].toLowerCase().includes('data')) continue;
      const parts = lines[i].split(/[;,]/).map(p => p.trim());
      if (parts.length < 3) continue;
      const val = Math.round(Number(parts[2].replace(/\s/g, '').replace(',', '.')) * 100);
      if (Number.isNaN(val)) continue;
      parsed.push({
        date: parts[0],
        description: parts[1],
        amountCentimos: Math.abs(val),
        direction: val >= 0 ? 'CREDIT' : 'DEBIT',
        ref: parts[3] || `CSV-${i}`
      });
    }
  }

  let totalCredits = 0;
  let totalDebits = 0;
  let reconciled = 0;
  const impId = `bstmt_${randomUUID().slice(0, 12)}`;
  const docRefs = params.documentRefs || [];

  const stmtRes = await pool.query(
    `INSERT INTO bank_statement_imports_rel
      (id, tenant_id, bank_code, account_label, source_format, file_name, file_sha256, total_movements, reconciled_count, total_credits_centimos, total_debits_centimos, currency, imported_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,0,0,0,0,'AOA',$8) RETURNING *`,
    [impId, params.tenantId, params.bankCode, params.accountLabel, params.sourceFormat, params.fileName, sha, params.actor]
  );

  const insertedMovs = [];
  for (const m of parsed) {
    if (m.direction === 'CREDIT') totalCredits += m.amountCentimos;
    else totalDebits += m.amountCentimos;
    const matchedDoc = docRefs.find(d => m.description.includes(d) || m.ref.includes(d)) || null;
    if (matchedDoc) reconciled++;
    const movRes = await pool.query(
      `INSERT INTO bank_statement_movements_rel
        (id, tenant_id, import_id, movement_date, description, amount_centimos, direction, category, external_ref, matched_document_ref, reconcile_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        `bmov_${randomUUID().slice(0, 12)}`, params.tenantId, impId, m.date, m.description,
        String(m.amountCentimos), m.direction, classifyMovement(m.description), m.ref,
        matchedDoc, matchedDoc ? 'MATCHED' : 'UNMATCHED'
      ]
    );
    insertedMovs.push(movRes.rows[0]);
  }

  const updStmt = await pool.query(
    `UPDATE bank_statement_imports_rel
     SET total_movements = $1, reconciled_count = $2, total_credits_centimos = $3, total_debits_centimos = $4
     WHERE id = $5 RETURNING *`,
    [parsed.length, reconciled, String(totalCredits), String(totalDebits), impId]
  );
  return { statement: updStmt.rows[0] || stmtRes.rows[0], movements: insertedMovs, duplicatePrevented: false };
}

function maskIban(iban: string): string {
  const clean = iban.replace(/\s+/g, '');
  if (clean.length <= 8) return `****${clean.slice(-4)}`;
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`;
}

export async function prepareBankPaymentOrder(params: {
  tenantId: string;
  beneficiaryName: string;
  beneficiaryIban: string;
  amountCentimos: number;
  purpose: string;
  documentRef?: string;
  idempotencyKey?: string;
  personalBankPassword?: string;
  actor: string;
}) {
  if (params.personalBankPassword) {
    throw Object.assign(new Error('SECURITY_POLICY: Credenciais bancárias pessoais nunca são aceites nem armazenadas.'), { statusCode: 400 });
  }
  if (!Number.isFinite(params.amountCentimos) || params.amountCentimos <= 0) {
    throw Object.assign(new Error('VALIDATION_ERROR: Montante deve ser positivo em cêntimos AOA.'), { statusCode: 400 });
  }
  const pool = getPool();
  const idem = params.idempotencyKey || `pay_${createHash('sha256').update(`${params.tenantId}|${params.beneficiaryName}|${params.amountCentimos}|${params.purpose}`).digest('hex').slice(0, 18)}`;
  const existing = await pool.query(
    `SELECT * FROM bank_payment_orders_rel WHERE tenant_id = $1 AND idempotency_key = $2`,
    [params.tenantId, idem]
  );
  if (existing.rows.length > 0) return { order: existing.rows[0], duplicatePrevented: true };

  // Create persistent approval request (integrates with AE-01.1 PersistentApprovalService!)
  let approvalId: string | null = null;
  const sec = getSecurityControlServices();
  if (sec.approvals) {
    const appr = await sec.approvals.createRequest({
      tenantId: params.tenantId,
      roleKey: 'treasury_specialist',
      requestedBy: params.actor,
      operationType: 'BANK_PAYMENT_ORDER_TEST',
      requestedAction: `Ordem de pagamento (TEST_ADAPTER) para ${params.beneficiaryName}`,
      beneficiary: params.beneficiaryName,
      amountCentimos: BigInt(Math.round(params.amountCentimos)),
      currency: 'AOA',
      riskLevel: 'R4',
      policyKey: 'AP.HUMAN_REQUIRED',
      reason: params.purpose,
      idempotencyKey: `appr_${idem}`
    });
    approvalId = appr.record.id;
  }

  const id = `bpay_${randomUUID().slice(0, 12)}`;
  const hist = [{ event: 'PREPARED', by: params.actor, at: new Date().toISOString(), approvalId }];
  const ins = await pool.query(
    `INSERT INTO bank_payment_orders_rel
      (id, tenant_id, beneficiary_name, beneficiary_iban_masked, amount_centimos, currency, purpose, document_ref, idempotency_key,
       adapter_mode, approval_id, status, executed_real_payment, personal_bank_creds_stored, worker_pid, history_json, created_by)
     VALUES ($1,$2,$3,$4,$5,'AOA',$6,$7,$8,'TEST_FINANCIAL_ADAPTER',$9,'AGUARDA_APROVACAO',FALSE,FALSE,$10,$11::jsonb,$12) RETURNING *`,
    [
      id, params.tenantId, params.beneficiaryName, maskIban(params.beneficiaryIban),
      String(Math.round(params.amountCentimos)), params.purpose, params.documentRef || null,
      idem, approvalId, process.pid, JSON.stringify(hist), params.actor
    ]
  );
  return { order: ins.rows[0], duplicatePrevented: false };
}

export async function transitionBankPaymentOrder(params: {
  tenantId: string;
  orderId: string;
  action: 'APPROVE_AND_RESERVE' | 'EXECUTE_TEST' | 'SIMULATE_UNCERTAIN' | 'RECONCILE' | 'REJECT' | 'CANCEL';
  actor: string;
  note?: string;
}) {
  const pool = getPool();
  const res = await pool.query(`SELECT * FROM bank_payment_orders_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.orderId]);
  if (res.rows.length === 0) throw Object.assign(new Error('PAYMENT_ORDER_NOT_FOUND'), { statusCode: 404 });
  const order = res.rows[0];
  const hist = [...(order.history_json || [])];

  if (params.action === 'APPROVE_AND_RESERVE') {
    if (!['AGUARDA_APROVACAO', 'PREPARED'].includes(order.status)) {
      throw Object.assign(new Error(`INVALID_STATE: Não é possível aprovar ordem em estado ${order.status}.`), { statusCode: 409 });
    }
    const sec = getSecurityControlServices();
    let reservationId: string | null = order.reservation_id;
    if (sec.limits && !reservationId) {
      const rsv = await sec.limits.reserveLimitAtomic({
        tenantId: params.tenantId,
        approvalId: order.approval_id || undefined,
        roleKey: 'treasury_specialist',
        operationType: 'BANK_PAYMENT_ORDER_TEST',
        amountCentimos: BigInt(order.amount_centimos),
        currency: 'AOA',
        idempotencyKey: `rsv_${order.id}`,
        userId: params.actor,
        beneficiary: order.beneficiary_name
      });
      if (!rsv.reserved && rsv.limitExceeded) {
        throw Object.assign(new Error(`LIMIT_EXCEEDED: ${rsv.limitExceeded.reason}`), { statusCode: 409 });
      }
      reservationId = String(rsv.reservations[0]?.id || `rsv_${order.id}`);
    } else if (!reservationId) {
      reservationId = `rsv_test_${order.id}`;
    }
    hist.push({ event: 'APPROVED_AND_RESERVED', by: params.actor, at: new Date().toISOString(), reservationId, note: params.note });
    const upd = await pool.query(
      `UPDATE bank_payment_orders_rel SET status = 'RESERVADA', reservation_id = $1, history_json = $2::jsonb, updated_at = NOW() WHERE id = $3 RETURNING *`,
      [reservationId, JSON.stringify(hist), order.id]
    );
    return upd.rows[0];
  }

  if (params.action === 'EXECUTE_TEST') {
    if (order.status === 'EXECUTED_TEST' || order.status === 'RECONCILED') {
      return { ...order, duplicateExecutionPrevented: true };
    }
    if (order.status !== 'RESERVADA') {
      throw Object.assign(new Error('APPROVAL_AND_RESERVATION_REQUIRED: Ordem exige aprovação e reserva antes da execução.'), { statusCode: 409 });
    }
    const txRef = `TEST-TX-${order.id.slice(-8).toUpperCase()}`;
    hist.push({ event: 'EXECUTED_TEST', by: params.actor, at: new Date().toISOString(), txRef, pid: process.pid });
    const upd = await pool.query(
      `UPDATE bank_payment_orders_rel SET status = 'EXECUTED_TEST', external_tx_ref = $1, worker_pid = $2, history_json = $3::jsonb, updated_at = NOW() WHERE id = $4 RETURNING *`,
      [txRef, process.pid, JSON.stringify(hist), order.id]
    );
    return upd.rows[0];
  }

  if (params.action === 'SIMULATE_UNCERTAIN') {
    hist.push({ event: 'UNCERTAIN_TIMEOUT', by: params.actor, at: new Date().toISOString(), pid: process.pid, note: params.note || 'Timeout de rede bancária em teste' });
    const upd = await pool.query(
      `UPDATE bank_payment_orders_rel SET status = 'UNCERTAIN_NEEDS_RECONCILIATION', worker_pid = $1, history_json = $2::jsonb, updated_at = NOW() WHERE id = $3 RETURNING *`,
      [process.pid, JSON.stringify(hist), order.id]
    );
    return upd.rows[0];
  }

  if (params.action === 'RECONCILE') {
    if (!['EXECUTED_TEST', 'UNCERTAIN_NEEDS_RECONCILIATION'].includes(order.status)) {
      throw Object.assign(new Error(`INVALID_STATE: Não é possível reconciliar ordem em ${order.status}.`), { statusCode: 409 });
    }
    const txRef = order.external_tx_ref || `RECON-TX-${order.id.slice(-8).toUpperCase()}`;
    hist.push({ event: 'RECONCILED', by: params.actor, at: new Date().toISOString(), pid: process.pid, txRef, note: params.note });
    const upd = await pool.query(
      `UPDATE bank_payment_orders_rel SET status = 'RECONCILED', external_tx_ref = $1, worker_pid = $2, history_json = $3::jsonb, updated_at = NOW() WHERE id = $4 RETURNING *`,
      [txRef, process.pid, JSON.stringify(hist), order.id]
    );
    return upd.rows[0];
  }

  if (params.action === 'REJECT') {
    hist.push({ event: 'REJECTED', by: params.actor, at: new Date().toISOString(), note: params.note });
    const upd = await pool.query(
      `UPDATE bank_payment_orders_rel SET status = 'REJECTED', history_json = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [JSON.stringify(hist), order.id]
    );
    return upd.rows[0];
  }

  // CANCEL
  hist.push({ event: 'CANCELLED', by: params.actor, at: new Date().toISOString(), note: params.note });
  const upd = await pool.query(
    `UPDATE bank_payment_orders_rel SET status = 'CANCELLED', history_json = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [JSON.stringify(hist), order.id]
  );
  return upd.rows[0];
}

export async function listBankData(tenantId: string) {
  const pool = getPool();
  const [stmts, orders] = await Promise.all([
    pool.query(`SELECT * FROM bank_statement_imports_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId]),
    pool.query(`SELECT * FROM bank_payment_orders_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId])
  ]);
  return { statements: stmts.rows, paymentOrders: orders.rows };
}
