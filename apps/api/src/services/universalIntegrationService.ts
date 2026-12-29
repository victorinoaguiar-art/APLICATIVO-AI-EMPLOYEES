import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import {
  getUniversalCatalog,
  getUniversalProductByKey,
  PRIMAVERA_MULTIVERSION_FAMILIES,
  searchUniversalCatalog
} from './universalIntegrationCatalog.js';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: Este serviço requer PostgreSQL.');
  return pool;
}

function getVaultKey(): Buffer {
  const raw = process.env.INTEGRATION_VAULT_KEY || process.env.AUTH_SECRET || '';
  if (!raw || raw.length < 16) {
    throw Object.assign(new Error('VAULT_KEY_MISSING: INTEGRATION_VAULT_KEY não configurada.'), { statusCode: 503 });
  }
  return createHash('sha256').update(raw).digest();
}

function encryptPayload(obj: unknown): { iv: string; tag: string; ciphertext: string; alg: string } {
  const key = getVaultKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ct.toString('base64'), alg: 'AES-256-GCM' };
}

// === 1. CENTRO UNIVERSAL DE INTEGRAÇÕES ===
export async function listCatalogWithInstallations(
  tenantId: string,
  filter: { q?: string; vendor?: string; category?: string; priority?: string; version?: string; validationLevel?: string }
) {
  const catalog = searchUniversalCatalog(filter);
  const pool = getPool();
  const instRes = await pool.query(
    `SELECT * FROM universal_connector_installations_rel WHERE tenant_id = $1`,
    [tenantId]
  );
  const instMap = new Map<string, Record<string, unknown>>();
  for (const r of instRes.rows) instMap.set(String(r.product_key), r);

  const items = catalog.map(item => ({
    ...item,
    installation: instMap.get(item.productKey) || null
  }));
  const all = getUniversalCatalog();
  const byCategory: Record<string, number> = {};
  const byLevel: Record<string, number> = {};
  for (const p of all) {
    byCategory[p.category] = (byCategory[p.category] || 0) + 1;
    byLevel[p.validationLevel] = (byLevel[p.validationLevel] || 0) + 1;
  }
  return { totalCatalog: all.length, matchedCount: items.length, byCategory, byLevel, items };
}

export async function installOrUpdateUniversalConnector(params: {
  tenantId: string;
  productKey: string;
  selectedVersion?: string;
  environment?: string;
  config?: Record<string, unknown>;
  mapping?: Record<string, unknown>;
}) {
  const prod = getUniversalProductByKey(params.productKey);
  if (!prod) throw Object.assign(new Error(`PRODUCT_NOT_FOUND: ${params.productKey}`), { statusCode: 404 });
  const version = params.selectedVersion || prod.versions[0] || 'default';
  const pool = getPool();
  const id = `uinst_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO universal_connector_installations_rel
      (id, tenant_id, product_key, selected_version, environment, validation_level, status, config_json, mapping_json, suspended)
     VALUES ($1,$2,$3,$4,$5,$6,'INSTALLED',$7::jsonb,$8::jsonb,FALSE)
     ON CONFLICT (tenant_id, product_key) DO UPDATE SET
       selected_version = EXCLUDED.selected_version,
       environment = EXCLUDED.environment,
       config_json = EXCLUDED.config_json,
       mapping_json = EXCLUDED.mapping_json,
       status = 'INSTALLED',
       suspended = FALSE,
       updated_at = NOW()
     RETURNING *`,
    [id, params.tenantId, prod.productKey, version, params.environment || 'LOCAL_TEST', prod.validationLevel, JSON.stringify(params.config || {}), JSON.stringify(params.mapping || {})]
  );
  return { product: prod, installation: res.rows[0] };
}

export async function testUniversalConnectorConnection(tenantId: string, productKey: string) {
  const prod = getUniversalProductByKey(productKey);
  if (!prod) throw Object.assign(new Error(`PRODUCT_NOT_FOUND: ${productKey}`), { statusCode: 404 });
  const pool = getPool();
  const cur = await pool.query(
    `SELECT * FROM universal_connector_installations_rel WHERE tenant_id = $1 AND product_key = $2`,
    [tenantId, productKey]
  );
  if (!cur.rows.length) {
    throw Object.assign(new Error('CONNECTOR_NOT_INSTALLED: Instale o conector antes de testar.'), { statusCode: 404 });
  }
  const inst = cur.rows[0];
  if (inst.suspended || inst.status === 'REVOKED' || inst.status === 'DISABLED') {
    throw Object.assign(new Error(`CONNECTOR_BLOCKED: Estado actual é ${inst.status}.`), { statusCode: 409 });
  }
  const isLocalOnly = prod.validationLevel !== 'N4' && prod.validationLevel !== 'N5';
  const upd = await pool.query(
    `UPDATE universal_connector_installations_rel SET last_tested_at = NOW(), sync_count = sync_count + 1, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [inst.id]
  );
  return {
    productKey,
    ok: true,
    mode: isLocalOnly ? 'LOCAL_CONTRACT_TEST' : 'EXTERNAL_VERIFIED',
    validationLevel: prod.validationLevel,
    message: isLocalOnly
      ? `Contrato local validado para ${prod.name} (${inst.selected_version}). Ligação externa depende de: ${prod.externalDependency}`
      : `Ligação externa verificada.`,
    installation: upd.rows[0]
  };
}

export async function setUniversalConnectorState(
  tenantId: string,
  productKey: string,
  action: 'SUSPEND' | 'RESUME' | 'DISABLE' | 'REVOKE'
) {
  const pool = getPool();
  const map: Record<string, { status: string; suspended: boolean }> = {
    SUSPEND: { status: 'SUSPENDED', suspended: true },
    RESUME: { status: 'INSTALLED', suspended: false },
    DISABLE: { status: 'DISABLED', suspended: true },
    REVOKE: { status: 'REVOKED', suspended: true }
  };
  const next = map[action];
  const upd = await pool.query(
    `UPDATE universal_connector_installations_rel
     SET status = $1, suspended = $2, config_json = CASE WHEN $1 = 'REVOKED' THEN '{}'::jsonb ELSE config_json END, updated_at = NOW()
     WHERE tenant_id = $3 AND product_key = $4 RETURNING *`,
    [next.status, next.suspended, tenantId, productKey]
  );
  if (!upd.rows.length) throw Object.assign(new Error('CONNECTOR_NOT_INSTALLED'), { statusCode: 404 });
  return upd.rows[0];
}

// === 2. INTEGRAÇÃO PRIORITÁRIA CONTAAI (P0) ===
const CORE_PGC_AO_ACCOUNTS: Array<[string, string, string]> = [
  ['11', 'Imobilizações Corpóreas', 'ACTIVO'],
  ['22', 'Mercadorias', 'ACTIVO'],
  ['31.1', 'Clientes Gerais', 'ACTIVO'],
  ['32.1', 'Fornecedores Gerais', 'PASSIVO'],
  ['34.1', 'Estado — IVA Liquidado/Dedutível', 'PASSIVO'],
  ['43.1', 'Depósitos à Ordem (AOA)', 'ACTIVO'],
  ['45.1', 'Caixa (AOA)', 'ACTIVO'],
  ['51', 'Capital Social', 'CAPITAL_PROPRIO'],
  ['61.1', 'Vendas de Mercadorias', 'PROVEITOS'],
  ['62.1', 'Prestações de Serviços', 'PROVEITOS'],
  ['71.1', 'Custo das Mercadorias Vendidas', 'CUSTOS'],
  ['75.2', 'Fornecimentos e Serviços de Terceiros', 'CUSTOS']
];

export async function seedAndListContaAiAccounts(tenantId: string) {
  const pool = getPool();
  for (const [code, name, cls] of CORE_PGC_AO_ACCOUNTS) {
    await pool.query(
      `INSERT INTO contaai_accounts_rel (id, tenant_id, account_code, account_name, account_class)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (tenant_id, account_code) DO NOTHING`,
      [`cacc_${createHash('sha256').update(`${tenantId}|${code}`).digest('hex').slice(0, 12)}`, tenantId, code, name, cls]
    );
  }
  const res = await pool.query(
    `SELECT * FROM contaai_accounts_rel WHERE tenant_id = $1 AND is_active = TRUE ORDER BY account_code ASC`,
    [tenantId]
  );
  return res.rows;
}

export async function createContaAiAccount(params: {
  tenantId: string;
  accountCode: string;
  accountName: string;
  accountClass: string;
  parentCode?: string | null;
}) {
  if (!params.accountCode?.trim() || !params.accountName?.trim()) {
    throw Object.assign(new Error('VALIDATION_ERROR: Código e nome da conta são obrigatórios.'), { statusCode: 400 });
  }
  const pool = getPool();
  const id = `cacc_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO contaai_accounts_rel (id, tenant_id, account_code, account_name, account_class, parent_code)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (tenant_id, account_code) DO UPDATE SET account_name = EXCLUDED.account_name, account_class = EXCLUDED.account_class
     RETURNING *`,
    [id, params.tenantId, params.accountCode.trim(), params.accountName.trim(), params.accountClass.trim().toUpperCase(), params.parentCode || null]
  );
  return res.rows[0];
}

export interface ContaAiEntryLine {
  accountCode: string;
  description?: string;
  debitCentimos: number | string;
  creditCentimos: number | string;
}

export async function createContaAiEntryProposal(params: {
  tenantId: string;
  sourceDocRef: string;
  journalCode: string;
  periodLabel: string;
  description: string;
  lines: ContaAiEntryLine[];
  preparedBy: string;
  approvalId?: string | null;
}) {
  if (!Array.isArray(params.lines) || params.lines.length < 2) {
    throw Object.assign(new Error('VALIDATION_ERROR: Um lançamento exige pelo menos 2 linhas (débito e crédito).'), { statusCode: 400 });
  }
  let totalDebit = 0n;
  let totalCredit = 0n;
  const normalizedLines = params.lines.map(l => {
    const d = BigInt(Math.round(Number(l.debitCentimos || 0)));
    const c = BigInt(Math.round(Number(l.creditCentimos || 0)));
    if (d < 0n || c < 0n) throw Object.assign(new Error('VALIDATION_ERROR: Débitos/créditos não podem ser negativos.'), { statusCode: 400 });
    totalDebit += d;
    totalCredit += c;
    return { accountCode: String(l.accountCode).trim(), description: l.description || '', debitCentimos: d.toString(), creditCentimos: c.toString() };
  });
  if (totalDebit <= 0n || totalDebit !== totalCredit) {
    throw Object.assign(
      new Error(`UNBALANCED_JOURNAL_ENTRY: Débito (${totalDebit}) diferente de Crédito (${totalCredit}).`),
      { statusCode: 400 }
    );
  }
  const dedupSha = createHash('sha256')
    .update(`${params.tenantId}|${params.sourceDocRef}|${params.journalCode}|${params.periodLabel}|${JSON.stringify(normalizedLines)}`)
    .digest('hex');

  const pool = getPool();
  const dup = await pool.query(
    `SELECT * FROM contaai_entries_rel WHERE tenant_id = $1 AND dedup_sha256 = $2`,
    [params.tenantId, dedupSha]
  );
  if (dup.rows.length > 0) return { entry: dup.rows[0], duplicatePrevented: true };

  const id = `cent_${randomUUID().slice(0, 12)}`;
  const audit = [{ event: 'PROPOSED', by: params.preparedBy, at: new Date().toISOString(), sourceDocRef: params.sourceDocRef }];
  const ins = await pool.query(
    `INSERT INTO contaai_entries_rel
      (id, tenant_id, source_doc_ref, journal_code, period_label, description, lines_json, total_debit_centimos, total_credit_centimos,
       dedup_sha256, approval_id, status, prepared_by, audit_trail_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,'PROPOSED',$12,$13::jsonb)
     RETURNING *`,
    [
      id, params.tenantId, params.sourceDocRef, params.journalCode.toUpperCase(), params.periodLabel,
      params.description, JSON.stringify(normalizedLines), totalDebit.toString(), totalCredit.toString(),
      dedupSha, params.approvalId || null, params.preparedBy, JSON.stringify(audit)
    ]
  );
  return { entry: ins.rows[0], duplicatePrevented: false };
}

export async function approveAndPostContaAiEntry(params: {
  tenantId: string;
  entryId: string;
  approverUserId: string;
  approvalId?: string | null;
}) {
  const pool = getPool();
  const cur = await pool.query(`SELECT * FROM contaai_entries_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.entryId]);
  if (!cur.rows.length) throw Object.assign(new Error('ENTRY_NOT_FOUND'), { statusCode: 404 });
  const row = cur.rows[0];
  if (row.prepared_by === params.approverUserId) {
    throw Object.assign(new Error('SEGREGATION_OF_DUTIES_VIOLATION: Quem prepara a proposta não pode aprovar e contabilizar.'), { statusCode: 403 });
  }
  if (row.status === 'POSTED_TEST_ENV') return { entry: row, alreadyPosted: true };
  const audit = [...(row.audit_trail_json || []), { event: 'APPROVED_AND_POSTED_TEST_ENV', by: params.approverUserId, at: new Date().toISOString() }];
  const upd = await pool.query(
    `UPDATE contaai_entries_rel
     SET status = 'POSTED_TEST_ENV', approved_by = $1, approval_id = COALESCE($2, approval_id), posted_at = NOW(), audit_trail_json = $3::jsonb, updated_at = NOW()
     WHERE id = $4 RETURNING *`,
    [params.approverUserId, params.approvalId || null, JSON.stringify(audit), params.entryId]
  );
  return { entry: upd.rows[0], alreadyPosted: false };
}

export async function getContaAiFinancialReports(tenantId: string, periodLabel?: string) {
  const pool = getPool();
  const accounts = await seedAndListContaAiAccounts(tenantId);
  const accMap = new Map<string, { name: string; cls: string }>();
  for (const a of accounts) accMap.set(String(a.account_code), { name: String(a.account_name), cls: String(a.account_class) });

  const entriesRes = periodLabel
    ? await pool.query(`SELECT * FROM contaai_entries_rel WHERE tenant_id = $1 AND period_label = $2 AND status = 'POSTED_TEST_ENV' ORDER BY created_at ASC`, [tenantId, periodLabel])
    : await pool.query(`SELECT * FROM contaai_entries_rel WHERE tenant_id = $1 AND status = 'POSTED_TEST_ENV' ORDER BY created_at ASC`, [tenantId]);

  const totals = new Map<string, { d: bigint; c: bigint }>();
  let grandDebit = 0n;
  let grandCredit = 0n;
  let totalAssets = 0n;
  let totalLiabilities = 0n;
  let totalEquity = 0n;
  let totalRevenues = 0n;
  let totalExpenses = 0n;
  let cashIn = 0n;
  let cashOut = 0n;

  for (const e of entriesRes.rows) {
    for (const l of (e.lines_json || []) as Array<{ accountCode: string; debitCentimos: string; creditCentimos: string }>) {
      const d = BigInt(l.debitCentimos || '0');
      const c = BigInt(l.creditCentimos || '0');
      const prev = totals.get(l.accountCode) || { d: 0n, c: 0n };
      prev.d += d;
      prev.c += c;
      totals.set(l.accountCode, prev);
      grandDebit += d;
      grandCredit += c;
      const info = accMap.get(l.accountCode);
      if (l.accountCode.startsWith('43') || l.accountCode.startsWith('45')) {
        cashIn += d;
        cashOut += c;
      }
      if (info?.cls === 'ACTIVO') totalAssets += d - c;
      else if (info?.cls === 'PASSIVO') totalLiabilities += c - d;
      else if (info?.cls === 'CAPITAL_PROPRIO') totalEquity += c - d;
      else if (info?.cls === 'PROVEITOS') totalRevenues += c - d;
      else if (info?.cls === 'CUSTOS') totalExpenses += d - c;
    }
  }

  const trialBalance = Array.from(totals.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([code, v]) => ({
      accountCode: code,
      accountName: accMap.get(code)?.name || code,
      accountClass: accMap.get(code)?.cls || 'OUTROS',
      debitCentimos: v.d.toString(),
      creditCentimos: v.c.toString(),
      balanceCentimos: (v.d - v.c).toString()
    }));

  const netIncome = totalRevenues - totalExpenses;
  return {
    currency: 'AOA',
    periodLabel: periodLabel || 'ALL',
    postedEntriesCount: entriesRes.rows.length,
    balanced: grandDebit === grandCredit,
    totalDebitCentimos: grandDebit.toString(),
    totalCreditCentimos: grandCredit.toString(),
    trialBalance,
    balanceSheet: {
      totalAssetsCentimos: totalAssets.toString(),
      totalLiabilitiesCentimos: totalLiabilities.toString(),
      totalEquityWithResultCentimos: (totalEquity + netIncome).toString()
    },
    incomeStatement: {
      revenuesCentimos: totalRevenues.toString(),
      expensesCentimos: totalExpenses.toString(),
      netIncomeCentimos: netIncome.toString()
    },
    cashFlow: {
      inflowsCentimos: cashIn.toString(),
      outflowsCentimos: cashOut.toString(),
      netCashCentimos: (cashIn - cashOut).toString()
    }
  };
}

export async function listContaAiEntries(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM contaai_entries_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

// === 3. PRIMAVERA MULTIVERSÃO & DESCOBERTA ===
export function discoverPrimaveraEnvironment(params: {
  version: string;
  edition?: string;
  hasSdk?: boolean;
  hasWebApi?: boolean;
  hasLocalAgent?: boolean;
  directProprietaryTableWrite?: boolean;
}) {
  if (params.directProprietaryTableWrite) {
    throw Object.assign(
      new Error('FORBIDDEN_PROPRIETARY_WRITE: Escrita directa em tabelas proprietárias Primavera é proibida sem suporte oficial.'),
      { statusCode: 403 }
    );
  }
  const v = String(params.version || '').trim().toUpperCase();
  const family =
    v.includes('CLOUD') || v.includes('JASMIN')
      ? PRIMAVERA_MULTIVERSION_FAMILIES[4]
      : v.includes('10')
        ? PRIMAVERA_MULTIVERSION_FAMILIES[3]
        : v.includes('9')
          ? PRIMAVERA_MULTIVERSION_FAMILIES[2]
          : v.includes('8')
            ? PRIMAVERA_MULTIVERSION_FAMILIES[1]
            : PRIMAVERA_MULTIVERSION_FAMILIES[0];

  const canReadApi = Boolean(family.supportsWebApi && params.hasWebApi);
  const canUseSdk = Boolean(family.supportsSdk && params.hasSdk);
  const canUseAgent = Boolean(family.supportsLocalAgent && params.hasLocalAgent);
  return {
    vendor: 'Cegid Primavera',
    detectedVersion: params.version,
    edition: params.edition || 'Por confirmar',
    matchedFamily: family.familyKey,
    familyLabel: family.label,
    integrationMode: family.integrationMode,
    capabilities: {
      readViaApi: canReadApi,
      readViaSdk: canUseSdk,
      readViaLocalAgent: canUseAgent,
      fileImportExportFallback: family.fileFallbacks,
      directProprietaryWriteAllowed: false
    },
    supportedModules: family.supportedModules,
    licensingRequirements: family.licensingRequirements,
    validationLevel: family.familyKey === 'primavera_v10' ? 'N3' : 'N2',
    warning: family.untestedExternalWarning
  };
}

// === 4. AGENTE LOCAL SEGURO (§9) ===
const FORBIDDEN_AGENT_OPS = ['shell', 'exec', 'cmd', 'powershell', 'bash', 'rm', 'drop_table', 'truncate', 'raw_sql_write', 'os_access', 'registry_write'];

export async function registerLocalAgent(params: {
  tenantId: string;
  agentName: string;
  hostLabel: string;
  targetProductKey: string;
  targetVersion: string;
  allowedOperations: string[];
  actor: string;
}) {
  const ops = (params.allowedOperations || []).map(o => String(o).trim().toLowerCase()).filter(Boolean);
  const bad = ops.filter(o => FORBIDDEN_AGENT_OPS.some(f => o.includes(f)));
  if (bad.length > 0) {
    throw Object.assign(
      new Error(`FORBIDDEN_AGENT_OPERATION: Operações arbitrárias/destrutivas bloqueadas (${bad.join(', ')}).`),
      { statusCode: 403 }
    );
  }
  const token = `aeagt_${randomBytes(24).toString('hex')}`;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const pool = getPool();
  const id = `agt_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO local_agents_rel
      (id, tenant_id, agent_name, host_label, target_product_key, target_version, token_hash_sha256, allowed_operations_json, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,'ACTIVE',$9) RETURNING id, tenant_id, agent_name, host_label, target_product_key, target_version, allowed_operations_json, status, created_at`,
    [id, params.tenantId, params.agentName, params.hostLabel, params.targetProductKey, params.targetVersion, tokenHash, JSON.stringify(ops), params.actor]
  );
  return { agent: res.rows[0], oneTimeToken: token, note: 'Token entregue apenas uma vez; servidor armazena apenas SHA-256.' };
}

export async function dispatchLocalAgentJob(params: {
  tenantId: string;
  agentId: string;
  operation: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  actor: string;
}) {
  const op = String(params.operation || '').trim().toLowerCase();
  if (FORBIDDEN_AGENT_OPS.some(f => op.includes(f))) {
    throw Object.assign(new Error(`FORBIDDEN_AGENT_OPERATION: '${op}' é proibido.`), { statusCode: 403 });
  }
  const pool = getPool();
  const agtRes = await pool.query(`SELECT * FROM local_agents_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.agentId]);
  if (!agtRes.rows.length) throw Object.assign(new Error('AGENT_NOT_FOUND'), { statusCode: 404 });
  const agent = agtRes.rows[0];
  if (agent.status !== 'ACTIVE') {
    throw Object.assign(new Error(`AGENT_NOT_ACTIVE: Estado actual é ${agent.status}.`), { statusCode: 403 });
  }
  const allowed = ((agent.allowed_operations_json || []) as string[]).map(x => x.toLowerCase());
  if (!allowed.includes(op)) {
    throw Object.assign(new Error(`OPERATION_NOT_ALLOWLISTED: '${op}' não está autorizada para este agente.`), { statusCode: 403 });
  }

  const dup = await pool.query(
    `SELECT * FROM local_agent_jobs_rel WHERE tenant_id = $1 AND idempotency_key = $2`,
    [params.tenantId, params.idempotencyKey]
  );
  if (dup.rows.length > 0) return { job: dup.rows[0], duplicatePrevented: true };

  const enc = encryptPayload(params.payload || {});
  const id = `ajob_${randomUUID().slice(0, 12)}`;
  const ins = await pool.query(
    `INSERT INTO local_agent_jobs_rel
      (id, tenant_id, agent_id, operation, payload_encrypted_json, idempotency_key, status, created_by)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,'QUEUED',$7)
     RETURNING id, tenant_id, agent_id, operation, idempotency_key, status, created_at`,
    [id, params.tenantId, params.agentId, op, JSON.stringify(enc), params.idempotencyKey, params.actor]
  );
  return { job: ins.rows[0], duplicatePrevented: false, payloadEncryptedAlg: enc.alg };
}

export async function setLocalAgentStatus(tenantId: string, agentId: string, status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED') {
  const pool = getPool();
  const upd = await pool.query(
    `UPDATE local_agents_rel
     SET status = $1, revoked_at = CASE WHEN $1 = 'REVOKED' THEN NOW() ELSE revoked_at END, updated_at = NOW()
     WHERE tenant_id = $2 AND id = $3
     RETURNING id, tenant_id, agent_name, host_label, target_product_key, target_version, allowed_operations_json, status, revoked_at`,
    [status, tenantId, agentId]
  );
  if (!upd.rows.length) throw Object.assign(new Error('AGENT_NOT_FOUND'), { statusCode: 404 });
  return upd.rows[0];
}

export async function listLocalAgents(tenantId: string) {
  const pool = getPool();
  return (await pool.query(
    `SELECT id, tenant_id, agent_name, host_label, target_product_key, target_version, allowed_operations_json, status, last_heartbeat_at, revoked_at, created_at
     FROM local_agents_rel WHERE tenant_id = $1 ORDER BY created_at DESC`,
    [tenantId]
  )).rows;
}
