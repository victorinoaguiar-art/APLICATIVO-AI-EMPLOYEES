import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver, safeUUID } from '@ai-employee/shared';
import {
  getUniversalCatalog,
  PRIMAVERA_MULTIVERSION_FAMILIES,
  type ValidationLevel
} from './universalIntegrationCatalog.js';
import { CONNECTOR_CATALOG_TEMPLATES } from './integrationHubService.js';

export type FaultSimulationMode = 'EXPIRED_TOKEN' | 'LATE_RESPONSE' | 'UNAVAILABLE' | 'DUPLICATE';

export interface VersionedConnectorContract {
  productKey: string;
  name: string;
  vendor: string;
  contractVersion: string;
  supportedVersions: string[];
  authMethod: string;
  minimalScopes: string[];
  allowedOperations: string[];
  forbiddenOperations: string[];
  validationLevel: ValidationLevel | string;
  idempotencyRequired: true;
  approvalRequiredForWrite: true;
  tenantScoped: true;
  externalDependency: string;
  sourceCatalog: 'UNIVERSAL_CATALOG' | 'INTEGRATION_HUB_TEMPLATE';
}

export interface BidirectionalRecordInput {
  externalId: string;
  amountCentimos: string | number | bigint;
  currency?: string;
  tenantId?: string;
  description?: string;
  documentRef?: string;
}

export interface BidirectionalDivergence {
  externalId: string;
  type: 'MISSING_LOCAL' | 'MISSING_REMOTE' | 'AMOUNT_MISMATCH' | 'CURRENCY_MISMATCH';
  localAmountCentimos: string | null;
  remoteAmountCentimos: string | null;
  deltaCentimos: string | null;
  currency: string;
  detail: string;
}

const DEFAULT_MINIMAL_SCOPES_BY_KEY: Record<string, string[]> = {
  contaai: ['contaai.accounts.read', 'contaai.entries.propose', 'contaai.reports.read'],
  marvine_fiscal: ['marvine.originals.read', 'marvine.entries.propose', 'marvine.bank.reconcile'],
  kwanzacontrol_erp: ['kc.sales.read', 'kc.purchases.read', 'kc.treasury.read', 'kc.drafts.propose'],
  finanprime: ['finanprime.manifest.read', 'finanprime.export.read'],
  fincore_360: ['fincore.manifest.read', 'fincore.export.read'],
  bella360: ['bella360.manifest.read', 'bella360.export.read'],
  mercadopro_360: ['mercadopro.manifest.read', 'mercadopro.export.read'],
  socialflow: ['socialflow.manifest.read', 'socialflow.drafts.export'],
  cegid_primavera_v6: ['primavera.v6.export.read', 'primavera.v6.staging.import'],
  cegid_primavera_v7: ['primavera.v7.saft.read', 'primavera.v7.staging.import'],
  cegid_primavera_v8: ['primavera.v8.sdk.read', 'primavera.v8.staging.import'],
  cegid_primavera_v9: ['primavera.v9.sdk.read', 'primavera.v9.staging.import'],
  cegid_primavera_v10: ['primavera.v10.entities.read', 'primavera.v10.saft.read', 'primavera.v10.staging.propose'],
  cegid_primavera_cloud: ['primavera.cloud.entities.read', 'primavera.cloud.saft.read', 'primavera.cloud.staging.propose'],
  m365_graph: ['Files.Read.Selected', 'Mail.Read', 'Calendars.Read'],
  google_workspace: ['drive.readonly', 'gmail.readonly', 'calendar.readonly'],
  whatsapp_business: ['whatsapp.messages.read', 'whatsapp.templates.draft'],
  smtp_generic: ['smtp.draft.validate', 'smtp.tls.inspect'],
  imap_generic: ['imap.messages.read'],
  angola_banking_payments: ['bank.statements.import', 'bank.movements.reconcile', 'payments.test_adapter.prepare'],
  emis: ['emis.references.read', 'emis.settlements.reconcile'],
  multicaixa_express: ['mcx.references.read', 'mcx.webhooks.verify'],
  pharmaprime: ['pharmaprime.manifest.read', 'pharmaprime.export.read']
};

function deriveMinimalScopes(
  productKey: string,
  allowedOperations: string[],
  hubPermissions?: string[]
): string[] {
  const configured = DEFAULT_MINIMAL_SCOPES_BY_KEY[productKey];
  if (configured && configured.length > 0) return [...configured];

  const candidateScopes = (hubPermissions && hubPermissions.length > 0 ? hubPermissions : allowedOperations)
    .map(s => String(s || '').trim())
    .filter(s => s.length > 0 && s !== '*' && !/write_all|admin|super|root|shell|bypass_rls|raw_sql|direct_proprietary/i.test(s));

  if (candidateScopes.length > 0) {
    return Array.from(new Set(candidateScopes.slice(0, 4)));
  }
  return [`${productKey}.catalog.read`, `${productKey}.staging.import`];
}

function parseExactCentimosBigInt(value: unknown, fieldLabel: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw Object.assign(
        new Error(`INVALID_AMOUNT_CENTIMOS: '${fieldLabel}' deve ser um inteiro seguro em cêntimos (sem casas decimais).`),
        { statusCode: 400, code: 'INVALID_AMOUNT_CENTIMOS' }
      );
    }
    return BigInt(value);
  }
  const raw = String(value ?? '').trim();
  if (!/^-?\d+$/.test(raw)) {
    throw Object.assign(
      new Error(`INVALID_AMOUNT_CENTIMOS: '${fieldLabel}' inválido ('${raw}'). Use inteiro exacto em cêntimos.`),
      { statusCode: 400, code: 'INVALID_AMOUNT_CENTIMOS' }
    );
  }
  return BigInt(raw);
}

const DEFAULT_FORBIDDEN_OPS = [
  'direct_proprietary_db_write',
  'raw_sql_write',
  'real_external_submission_without_approval',
  'real_funds_transfer_without_authorization',
  'shell_exec',
  'bypass_rls'
];

const PRIORITY_CONTRACT_KEYS = [
  'contaai',
  'marvine_fiscal',
  'kwanzacontrol_erp',
  'finanprime',
  'fincore_360',
  'bella360',
  'mercadopro_360',
  'socialflow',
  'cegid_primavera_v6',
  'cegid_primavera_v7',
  'cegid_primavera_v8',
  'cegid_primavera_v9',
  'cegid_primavera_v10',
  'cegid_primavera_cloud',
  'm365_graph',
  'google_workspace',
  'whatsapp_business',
  'smtp_generic',
  'imap_generic',
  'angola_banking_payments',
  'emis',
  'multicaixa_express',
  'pharmaprime'
];

function inferAuthMethod(protocols: string[], fallback = 'REST_TOKEN'): string {
  if (protocols.includes('OAuth2')) return 'OAUTH2';
  if (protocols.includes('OIDC')) return 'OIDC';
  if (protocols.includes('SDK')) return 'SDK_LICENSED';
  if (protocols.includes('LOCAL_AGENT')) return 'LOCAL_AGENT';
  if (protocols.includes('SMTP') || protocols.includes('IMAP')) return 'SMTP_IMAP_TLS';
  if (protocols.includes('REST') || protocols.includes('GraphQL') || protocols.includes('SOAP')) return 'REST_TOKEN';
  if (protocols.includes('CSV') || protocols.includes('Excel') || protocols.includes('SAF-T') || protocols.includes('XML')) return 'FILE_IMPORT_EXPORT';
  return fallback;
}

export function listVersionedConnectorContracts(): {
  contractSchemaVersion: string;
  generatedAt: string;
  count: number;
  primaveraFamilies: typeof PRIMAVERA_MULTIVERSION_FAMILIES;
  contracts: VersionedConnectorContract[];
} {
  const universalMap = new Map(getUniversalCatalog().map(p => [p.productKey, p]));
  const hubMap = new Map(CONNECTOR_CATALOG_TEMPLATES.map(t => [t.connectorKey, t]));
  const contracts: VersionedConnectorContract[] = [];
  const seen = new Set<string>();

  for (const key of PRIORITY_CONTRACT_KEYS) {
    const u = universalMap.get(key);
    if (u && !seen.has(u.productKey)) {
      seen.add(u.productKey);
      const hubMatch = hubMap.get(u.productKey);
      const baseOps = u.operationsAvailable.length > 0
        ? u.operationsAvailable
        : ['catalog.inspect', 'file.import_staging', 'file.export_structured'];
      const mergedOps = Array.from(new Set([...baseOps, ...(hubMatch?.supportedOperations || [])]));
      contracts.push({
        productKey: u.productKey,
        name: u.name,
        vendor: u.vendor,
        contractVersion: '1.0.0',
        supportedVersions: u.versions,
        authMethod: hubMatch?.authMethod || inferAuthMethod(u.protocols),
        minimalScopes: deriveMinimalScopes(u.productKey, mergedOps, hubMatch?.permissions),
        allowedOperations: mergedOps,
        forbiddenOperations: Array.from(new Set([...DEFAULT_FORBIDDEN_OPS, ...(u.operationsUnavailable || [])])),
        validationLevel: u.validationLevel,
        idempotencyRequired: true,
        approvalRequiredForWrite: true,
        tenantScoped: true,
        externalDependency: u.externalDependency,
        sourceCatalog: 'UNIVERSAL_CATALOG'
      });
      continue;
    }

    const h = hubMap.get(key);
    if (h && !seen.has(h.connectorKey)) {
      seen.add(h.connectorKey);
      contracts.push({
        productKey: h.connectorKey,
        name: h.name,
        vendor: h.provider,
        contractVersion: '1.0.0',
        supportedVersions: [h.version],
        authMethod: h.authMethod,
        minimalScopes: deriveMinimalScopes(h.connectorKey, h.supportedOperations, h.permissions),
        allowedOperations: h.supportedOperations,
        forbiddenOperations: DEFAULT_FORBIDDEN_OPS,
        validationLevel: h.defaultClassification,
        idempotencyRequired: true,
        approvalRequiredForWrite: true,
        tenantScoped: true,
        externalDependency: h.externalDependencyNote,
        sourceCatalog: 'INTEGRATION_HUB_TEMPLATE'
      });
    }
  }

  return {
    contractSchemaVersion: '1.1.0-ae-c05',
    generatedAt: new Date().toISOString(),
    count: contracts.length,
    primaveraFamilies: PRIMAVERA_MULTIVERSION_FAMILIES,
    contracts
  };
}

export function getVersionedConnectorContract(productKey: string): VersionedConnectorContract | null {
  const all = listVersionedConnectorContracts().contracts;
  const direct = all.find(c => c.productKey === productKey);
  if (direct) return direct;

  const u = getUniversalCatalog().find(p => p.productKey === productKey);
  if (u) {
    const allowedOps = u.operationsAvailable.length > 0 ? u.operationsAvailable : ['catalog.inspect', 'file.import_staging', 'file.export_structured'];
    return {
      productKey: u.productKey,
      name: u.name,
      vendor: u.vendor,
      contractVersion: '1.0.0',
      supportedVersions: u.versions,
      authMethod: inferAuthMethod(u.protocols),
      minimalScopes: deriveMinimalScopes(u.productKey, allowedOps),
      allowedOperations: allowedOps,
      forbiddenOperations: Array.from(new Set([...DEFAULT_FORBIDDEN_OPS, ...(u.operationsUnavailable || [])])),
      validationLevel: u.validationLevel,
      idempotencyRequired: true,
      approvalRequiredForWrite: true,
      tenantScoped: true,
      externalDependency: u.externalDependency,
      sourceCatalog: 'UNIVERSAL_CATALOG'
    };
  }
  return null;
}

export async function executeConnectorContractOperation(params: {
  tenantId: string;
  productKey: string;
  operation: string;
  approvalId: string;
  idempotencyKey?: string;
  requestedScopes?: string[];
  payload?: Record<string, unknown>;
  faultMode?: FaultSimulationMode;
  actorId: string;
}) {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) {
    throw Object.assign(new Error('POSTGRES_UNAVAILABLE: Execução por contrato exige PostgreSQL.'), { statusCode: 503 });
  }

  const contract = getVersionedConnectorContract(params.productKey);
  if (!contract) {
    throw Object.assign(new Error(`CONNECTOR_CONTRACT_NOT_FOUND: '${params.productKey}' não possui contrato registado.`), { statusCode: 404 });
  }

  const op = String(params.operation || '').trim();
  const logAudit = async (
    outcome: string,
    allowed: boolean,
    reason: string,
    roleKey = 'connector_executor',
    approvalRef: string | null = params.approvalId?.trim() || null,
    policyApplied = 'POL_CONNECTOR_CONTRACT_EXECUTION',
    policyVersion = '1.1.0-ae-c05'
  ) => {
    await pool.query(
      `INSERT INTO policy_decisions_audit (
        decision_id, tenant_id, user_id, employee_id, role_key, department,
        operation, resource_ref, risk_level, autonomy_level, amount_centimos,
        currency, policy_applied, policy_version, outcome, allowed, reason,
        approval_reference, decided_at
      ) VALUES ($1,$2,$3,$4,$5,'INTEGRATIONS',$6,$7,'R3','L2',NULL,'AOA',
        $8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT (decision_id) DO NOTHING`,
      [
        `pdec_${safeUUID()}`, params.tenantId, params.actorId, roleKey,
        roleKey, `${params.productKey}:${op || 'unknown'}`, `${params.productKey}@${contract.contractVersion}`,
        policyApplied, policyVersion, outcome, allowed, reason, approvalRef, new Date().toISOString()
      ]
    ).catch(() => {});
  };

  if (!op || contract.forbiddenOperations.includes(op) || !contract.allowedOperations.includes(op)) {
    throw Object.assign(
      new Error(`CONNECTOR_OPERATION_FORBIDDEN: Operação '${op}' não permitida no contrato '${contract.productKey}@${contract.contractVersion}'.`),
      { statusCode: 403 }
    );
  }

  // AE-C05 §2.2: Least-privilege scope enforcement against contract.minimalScopes
  const allowedScopesSet = new Set(contract.minimalScopes);
  const requestedScopes = Array.isArray(params.requestedScopes)
    ? params.requestedScopes.map(s => String(s ?? '').trim()).filter(s => s.length > 0)
    : [];
  const excessiveScopes = requestedScopes.filter(scope => !allowedScopesSet.has(scope));
  if (excessiveScopes.length > 0) {
    const reason = `EXCESSIVE_CONNECTOR_SCOPE: Escopo(s) fora do escopo mínimo permitido para '${contract.productKey}@${contract.contractVersion}': [${excessiveScopes.join(', ')}]. Escopos mínimos permitidos: [${contract.minimalScopes.join(', ')}].`;
    await logAudit('DENY', false, reason, 'connector_executor', params.approvalId?.trim() || null, 'POL_CONNECTOR_MINIMAL_SCOPE', '1.1.0-ae-c05');
    throw Object.assign(new Error(reason), {
      statusCode: 403,
      code: 'EXCESSIVE_CONNECTOR_SCOPE',
      excessiveScopes,
      minimalScopes: contract.minimalScopes
    });
  }
  const appliedScopes = requestedScopes.length > 0 ? Array.from(new Set(requestedScopes)) : [...contract.minimalScopes];

  if (!params.approvalId || !params.approvalId.trim()) {
    throw Object.assign(new Error('APPROVAL_REQUIRED: approvalId obrigatório para executar operação de conector.'), { statusCode: 400 });
  }

  // Strict tenant isolation check on approval
  const apprRes = await pool.query(
    `SELECT id, tenant_id, role_key, status, snapshot_hash FROM approval_requests WHERE id = $1 LIMIT 1`,
    [params.approvalId.trim()]
  );
  if (!apprRes.rows.length) {
    throw Object.assign(new Error('APPROVAL_NOT_FOUND: Pedido de aprovação inexistente.'), { statusCode: 404 });
  }
  const appr = apprRes.rows[0];
  if (String(appr.tenant_id) !== String(params.tenantId)) {
    throw Object.assign(new Error('CROSS_TENANT_ACCESS_FORBIDDEN: Aprovação pertence a outra empresa.'), { statusCode: 403 });
  }
  if (String(appr.status) !== 'APPROVED' && String(appr.status) !== 'EXECUTED' && String(appr.status) !== 'RECONCILIATION_REQUIRED') {
    throw Object.assign(new Error(`APPROVAL_NOT_APPROVED: Estado actual é '${appr.status}'.`), { statusCode: 409 });
  }

  const idemKey = String(params.idempotencyKey || `conn_exec_${params.productKey}_${appr.id}`).trim();
  const payloadHash = createHash('sha256')
    .update(`${params.tenantId}|${params.productKey}|${contract.contractVersion}|${op}|${appr.id}|${JSON.stringify(appliedScopes)}|${JSON.stringify(params.payload || {})}`)
    .digest('hex');
  const apprRoleKey = String(appr.role_key || 'connector_executor');

  // Controlled fault simulation (strictly disabled in production)
  const faultSimAllowed = process.env.NODE_ENV !== 'production' && process.env.ALLOW_TEST_FAULT_SIMULATION === 'true';
  const requestedFault = params.faultMode ? String(params.faultMode).toUpperCase() as FaultSimulationMode : undefined;

  if (requestedFault && requestedFault !== 'DUPLICATE' && !faultSimAllowed) {
    throw Object.assign(new Error('FAULT_SIMULATION_DISABLED: Simulação de falhas desactivada neste ambiente.'), { statusCode: 403 });
  }

  // Idempotency check: guarantees exactly 1 execution per approved request
  const existing = await pool.query(
    `SELECT * FROM operation_executions WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1`,
    [params.tenantId, idemKey]
  );
  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 AND approval_id = $2 AND status = 'EXECUTED'`,
      [params.tenantId, appr.id]
    );
    await logAudit('ALLOW', true, `Execução duplicada prevenida (idempotency_key=${idemKey}, estado=${row.status}).`, apprRoleKey, appr.id);
    return {
      statusCode: 200,
      body: {
        duplicatePrevented: true,
        executionCount: Number(countRes.rows[0]?.cnt || 0),
        contractVersion: contract.contractVersion,
        productKey: contract.productKey,
        operation: op,
        minimalScopes: contract.minimalScopes,
        appliedScopes,
        approvalId: appr.id,
        tenantId: params.tenantId,
        idempotencyKey: idemKey,
        execution: row
      }
    };
  }

  if (requestedFault === 'EXPIRED_TOKEN') {
    await logAudit('DENY', false, `Falha simulada EXPIRED_TOKEN em ${contract.productKey}:${op} — zero execução efectuada.`, apprRoleKey, appr.id);
    throw Object.assign(new Error(`CONNECTOR_TOKEN_EXPIRED: Token expirado ao contactar ${contract.productKey}. Renove autorização e tente novamente.`), { statusCode: 401 });
  }

  if (requestedFault === 'UNAVAILABLE') {
    await logAudit('DENY', false, `Falha simulada UNAVAILABLE em ${contract.productKey}:${op} — fail-closed sem efeito parcial.`, apprRoleKey, appr.id);
    throw Object.assign(new Error(`CONNECTOR_UNAVAILABLE: Serviço ${contract.productKey} temporariamente indisponível (fail-closed).`), { statusCode: 503 });
  }

  if (requestedFault === 'LATE_RESPONSE') {
    const exId = `opex_${randomUUID().slice(0, 12)}`;
    const ins = await pool.query(
      `INSERT INTO operation_executions (
        id, tenant_id, idempotency_key, payload_hash, approval_id, role_key,
        operation_type, status, error_message, result_json, started_by, version
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,'RECONCILIATION_REQUIRED',$8,$9::jsonb,$10,1)
      RETURNING *`,
      [
        exId, params.tenantId, idemKey, payloadHash, appr.id, apprRoleKey,
        `connector:${contract.productKey}:${op}`,
        'TIMEOUT_LATE_RESPONSE: Resposta tardia simulada — reconciliação obrigatória antes de repetir.',
        JSON.stringify({ mode: 'SIMULATED_FAULT_LATE_RESPONSE', contractVersion: contract.contractVersion, minimalScopes: contract.minimalScopes, appliedScopes, externalCostKz: 0 }),
        params.actorId
      ]
    );
    await logAudit('DENY', false, `Falha simulada LATE_RESPONSE em ${contract.productKey}:${op} — marcado RECONCILIATION_REQUIRED (${exId}).`, apprRoleKey, appr.id);
    throw Object.assign(
      new Error(`CONNECTOR_TIMEOUT: Resposta tardia de ${contract.productKey}; execução ${exId} marcada como RECONCILIATION_REQUIRED para evitar duplicação.`),
      { statusCode: 504, execution: ins.rows[0] }
    );
  }

  // Nominal execution (zero external cost, local versioned contract adapter)
  const exId = `opex_${randomUUID().slice(0, 12)}`;
  const resultPayload = {
    mode: 'LOCAL_CONTRACT_ADAPTER_NO_EXTERNAL_COST',
    environmentType: 'LOCAL_CONTRACT',
    officialExternalEnvStatus: 'BLOQUEADO_SEM_CREDENCIAS_N4_N5',
    contractVersion: contract.contractVersion,
    productKey: contract.productKey,
    operation: op,
    authMethod: contract.authMethod,
    minimalScopes: contract.minimalScopes,
    appliedScopes,
    validationLevel: contract.validationLevel,
    externalCostKz: 0
  };
  const ins = await pool.query(
    `INSERT INTO operation_executions (
      id, tenant_id, idempotency_key, payload_hash, approval_id, role_key,
      operation_type, status, result_json, started_by, completed_at, version
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,'EXECUTED',$8::jsonb,$9,NOW(),1)
    RETURNING *`,
    [
      exId, params.tenantId, idemKey, payloadHash, appr.id, apprRoleKey,
      `connector:${contract.productKey}:${op}`, JSON.stringify(resultPayload), params.actorId
    ]
  );
  await logAudit('ALLOW', true, `Contrato ${contract.productKey}@${contract.contractVersion} (${op}) executado localmente com escopos mínimos [${appliedScopes.join(', ')}] e custo 0,00 Kz (${exId}).`, apprRoleKey, appr.id);

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 AND approval_id = $2 AND status = 'EXECUTED'`,
    [params.tenantId, appr.id]
  );

  return {
    statusCode: 201,
    body: {
      duplicatePrevented: false,
      executionCount: Number(countRes.rows[0]?.cnt || 1),
      contractVersion: contract.contractVersion,
      productKey: contract.productKey,
      operation: op,
      minimalScopes: contract.minimalScopes,
      appliedScopes,
      approvalId: appr.id,
      tenantId: params.tenantId,
      idempotencyKey: idemKey,
      execution: ins.rows[0]
    }
  };
}

export async function reconcileConnectorBidirectional(params: {
  tenantId: string;
  productKey: string;
  localRecords: BidirectionalRecordInput[];
  remoteSnapshot: BidirectionalRecordInput[];
  idempotencyKey?: string;
  approvalId?: string;
  actorId: string;
}) {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) {
    throw Object.assign(new Error('POSTGRES_UNAVAILABLE: Reconciliação bidireccional exige PostgreSQL.'), { statusCode: 503 });
  }

  const tenantId = String(params.tenantId || '').trim();
  if (!tenantId) {
    throw Object.assign(new Error('INSUFFICIENT_CONTEXT: tenantId obrigatório para reconciliação bidireccional.'), { statusCode: 401 });
  }

  const contract = getVersionedConnectorContract(params.productKey);
  if (!contract) {
    throw Object.assign(new Error(`CONNECTOR_CONTRACT_NOT_FOUND: '${params.productKey}' não possui contrato registado.`), { statusCode: 404 });
  }

  const logAudit = async (outcome: string, allowed: boolean, reason: string, approvalRef: string | null = null) => {
    await pool.query(
      `INSERT INTO policy_decisions_audit (
        decision_id, tenant_id, user_id, employee_id, role_key, department,
        operation, resource_ref, risk_level, autonomy_level, amount_centimos,
        currency, policy_applied, policy_version, outcome, allowed, reason,
        approval_reference, decided_at
      ) VALUES ($1,$2,$3,'connector_reconciler','connector_reconciler','INTEGRATIONS',$4,$5,'R2','L2',NULL,'AOA',
        'POL_CONNECTOR_BIDIRECTIONAL_RECONCILIATION','1.1.0-ae-c05',$6,$7,$8,$9,$10)
      ON CONFLICT (decision_id) DO NOTHING`,
      [
        `pdec_${safeUUID()}`, tenantId, params.actorId,
        `${contract.productKey}:reconcile_bidirectional`,
        `${contract.productKey}@${contract.contractVersion}`,
        outcome, allowed, reason, approvalRef, new Date().toISOString()
      ]
    ).catch(() => {});
  };

  if (!Array.isArray(params.localRecords) || !Array.isArray(params.remoteSnapshot)) {
    throw Object.assign(
      new Error('INVALID_RECONCILIATION_PAYLOAD: localRecords e remoteSnapshot devem ser arrays.'),
      { statusCode: 400, code: 'INVALID_RECONCILIATION_PAYLOAD' }
    );
  }

  // Optional approval binding check (strictly tenant-scoped)
  const approvalId = params.approvalId ? String(params.approvalId).trim() : null;
  if (approvalId) {
    const apprRes = await pool.query(
      `SELECT id, tenant_id FROM approval_requests WHERE id = $1 LIMIT 1`,
      [approvalId]
    );
    if (!apprRes.rows.length) {
      throw Object.assign(new Error('APPROVAL_NOT_FOUND: Pedido de aprovação inexistente.'), { statusCode: 404 });
    }
    if (String(apprRes.rows[0].tenant_id) !== tenantId) {
      const reason = `CROSS_TENANT_ACCESS_FORBIDDEN: Aprovação '${approvalId}' pertence a outro tenant; reconciliação bloqueada sem efeitos.`;
      await logAudit('DENY', false, reason, approvalId);
      throw Object.assign(new Error(reason), { statusCode: 403, code: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
  }

  // Normalize & validate records (zero cross-tenant leakage, exact BigInt centimos, no silent duplicates)
  const normalizeSide = (
    records: BidirectionalRecordInput[],
    side: 'LOCAL' | 'REMOTE'
  ): Map<string, { externalId: string; amountCentimos: bigint; currency: string; description?: string; documentRef?: string }> => {
    const map = new Map<string, { externalId: string; amountCentimos: bigint; currency: string; description?: string; documentRef?: string }>();
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec || typeof rec !== 'object') {
        throw Object.assign(new Error(`INVALID_RECORD: Registo ${side}[${i}] inválido.`), { statusCode: 400 });
      }
      if (rec.tenantId !== undefined && rec.tenantId !== null && String(rec.tenantId).trim() !== '' && String(rec.tenantId).trim() !== tenantId) {
        const reason = `CROSS_TENANT_ACCESS_FORBIDDEN: Registo ${side}[${i}] (externalId='${String(rec.externalId || '')}') pertence a outro tenant (${String(rec.tenantId)} != ${tenantId}). Zero efeitos persistidos.`;
        throw Object.assign(new Error(reason), { statusCode: 403, code: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
      }
      const externalId = String(rec.externalId || '').trim();
      if (!externalId) {
        throw Object.assign(new Error(`INVALID_RECORD: Registo ${side}[${i}] sem externalId.`), { statusCode: 400 });
      }
      if (map.has(externalId)) {
        throw Object.assign(
          new Error(`DUPLICATE_RECORD_ID: externalId '${externalId}' duplicado em ${side}.`),
          { statusCode: 400, code: 'DUPLICATE_RECORD_ID' }
        );
      }
      const amountCentimos = parseExactCentimosBigInt(rec.amountCentimos, `${side}[${i}].amountCentimos`);
      const currency = String(rec.currency || 'AOA').trim().toUpperCase();
      map.set(externalId, {
        externalId,
        amountCentimos,
        currency,
        description: rec.description ? String(rec.description) : undefined,
        documentRef: rec.documentRef ? String(rec.documentRef) : undefined
      });
    }
    return map;
  };

  let localMap: Map<string, { externalId: string; amountCentimos: bigint; currency: string; description?: string; documentRef?: string }>;
  let remoteMap: Map<string, { externalId: string; amountCentimos: bigint; currency: string; description?: string; documentRef?: string }>;
  try {
    localMap = normalizeSide(params.localRecords, 'LOCAL');
    remoteMap = normalizeSide(params.remoteSnapshot, 'REMOTE');
  } catch (err) {
    if ((err as { code?: string })?.code === 'CROSS_TENANT_ACCESS_FORBIDDEN') {
      await logAudit('DENY', false, err instanceof Error ? err.message : 'CROSS_TENANT_ACCESS_FORBIDDEN', approvalId);
    }
    throw err;
  }

  const canonicalLocal = Array.from(localMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => ({ externalId: v.externalId, amountCentimos: v.amountCentimos.toString(), currency: v.currency }));
  const canonicalRemote = Array.from(remoteMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => ({ externalId: v.externalId, amountCentimos: v.amountCentimos.toString(), currency: v.currency }));

  const payloadHash = createHash('sha256')
    .update(`${tenantId}|${contract.productKey}|${contract.contractVersion}|reconcile_bidirectional|${JSON.stringify(canonicalLocal)}|${JSON.stringify(canonicalRemote)}`)
    .digest('hex');

  const idemKey = String(params.idempotencyKey || `conn_recon_${contract.productKey}_${payloadHash.slice(0, 20)}`).trim();

  // Idempotency check
  const existing = await pool.query(
    `SELECT * FROM operation_executions WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1`,
    [tenantId, idemKey]
  );
  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    if (String(row.payload_hash) !== payloadHash) {
      const reason = `IDEMPOTENCY_KEY_PAYLOAD_CONFLICT: Chave '${idemKey}' já foi utilizada em reconciliação com dados diferentes.`;
      await logAudit('DENY', false, reason, approvalId);
      throw Object.assign(new Error(reason), { statusCode: 409, code: 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT' });
    }
    await logAudit('ALLOW', true, `Reconciliação bidireccional duplicada prevenida (idempotency_key=${idemKey}, exec=${row.id}).`, approvalId);
    const savedSummary = (row.result_json && typeof row.result_json === 'object') ? row.result_json : {};
    return {
      statusCode: 200,
      body: {
        ...savedSummary,
        duplicatePrevented: true,
        environmentType: 'LOCAL_CONTRACT' as const,
        officialExternalEnvStatus: 'BLOQUEADO_SEM_CREDENCIAS_N4_N5' as const,
        execution: row
      }
    };
  }

  // Exact BigInt centimos comparison
  const allIds = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()])).sort((a, b) => a.localeCompare(b));
  const divergences: BidirectionalDivergence[] = [];
  let totalLocalCentimos = 0n;
  let totalRemoteCentimos = 0n;
  let matchedCount = 0;
  let missingLocalCount = 0;
  let missingRemoteCount = 0;
  let amountMismatchCount = 0;
  let currencyMismatchCount = 0;

  for (const externalId of allIds) {
    const l = localMap.get(externalId);
    const r = remoteMap.get(externalId);
    if (l && !r) {
      totalLocalCentimos += l.amountCentimos;
      missingRemoteCount += 1;
      divergences.push({
        externalId,
        type: 'MISSING_REMOTE',
        localAmountCentimos: l.amountCentimos.toString(),
        remoteAmountCentimos: null,
        deltaCentimos: (-l.amountCentimos).toString(),
        currency: l.currency,
        detail: `Registo '${externalId}' existe localmente (${l.amountCentimos.toString()} cênt.) mas está em falta no snapshot remoto.`
      });
    } else if (!l && r) {
      totalRemoteCentimos += r.amountCentimos;
      missingLocalCount += 1;
      divergences.push({
        externalId,
        type: 'MISSING_LOCAL',
        localAmountCentimos: null,
        remoteAmountCentimos: r.amountCentimos.toString(),
        deltaCentimos: r.amountCentimos.toString(),
        currency: r.currency,
        detail: `Registo '${externalId}' existe no snapshot remoto (${r.amountCentimos.toString()} cênt.) mas está em falta localmente.`
      });
    } else if (l && r) {
      totalLocalCentimos += l.amountCentimos;
      totalRemoteCentimos += r.amountCentimos;
      if (l.currency !== r.currency) {
        currencyMismatchCount += 1;
        divergences.push({
          externalId,
          type: 'CURRENCY_MISMATCH',
          localAmountCentimos: l.amountCentimos.toString(),
          remoteAmountCentimos: r.amountCentimos.toString(),
          deltaCentimos: null,
          currency: `${l.currency}/${r.currency}`,
          detail: `Moeda divergente em '${externalId}': local=${l.currency}, remoto=${r.currency}.`
        });
      } else if (l.amountCentimos !== r.amountCentimos) {
        const delta = r.amountCentimos - l.amountCentimos;
        amountMismatchCount += 1;
        divergences.push({
          externalId,
          type: 'AMOUNT_MISMATCH',
          localAmountCentimos: l.amountCentimos.toString(),
          remoteAmountCentimos: r.amountCentimos.toString(),
          deltaCentimos: delta.toString(),
          currency: l.currency,
          detail: `Desvio de montante em '${externalId}': local=${l.amountCentimos.toString()} cênt., remoto=${r.amountCentimos.toString()} cênt., delta=${delta.toString()} cênt.`
        });
      } else {
        matchedCount += 1;
      }
    }
  }

  const netDeltaCentimos = totalRemoteCentimos - totalLocalCentimos;
  const balanced = divergences.length === 0 && netDeltaCentimos === 0n;
  const exId = `opex_${randomUUID().slice(0, 12)}`;
  const summary = {
    mode: 'BIDIRECTIONAL_SYNTHETIC_RECONCILIATION',
    environmentType: 'LOCAL_CONTRACT' as const,
    officialExternalEnvStatus: 'BLOQUEADO_SEM_CREDENCIAS_N4_N5' as const,
    productKey: contract.productKey,
    contractVersion: contract.contractVersion,
    minimalScopes: contract.minimalScopes,
    tenantId,
    approvalId,
    idempotencyKey: idemKey,
    localCount: localMap.size,
    remoteCount: remoteMap.size,
    matchedCount,
    divergenceCount: divergences.length,
    missingLocalCount,
    missingRemoteCount,
    amountMismatchCount,
    currencyMismatchCount,
    totalLocalCentimos: totalLocalCentimos.toString(),
    totalRemoteCentimos: totalRemoteCentimos.toString(),
    netDeltaCentimos: netDeltaCentimos.toString(),
    balanced,
    reconciliationStatus: balanced ? 'RECONCILED' : 'DIVERGENCES_DETECTED',
    divergences,
    externalCostKz: 0,
    externalCallsMade: 0
  };

  const execStatus = balanced ? 'EXECUTED' : 'RECONCILIATION_REQUIRED';
  const errorMessage = balanced
    ? null
    : `${divergences.length} divergência(s) detectada(s) na reconciliação bidireccional (${contract.productKey}); delta líquido=${netDeltaCentimos.toString()} cênt.`;

  const ins = await pool.query(
    `INSERT INTO operation_executions (
      id, tenant_id, idempotency_key, payload_hash, approval_id, role_key,
      operation_type, status, error_message, result_json, started_by, completed_at, version
    ) VALUES ($1,$2,$3,$4,$5,'connector_reconciler',$6,$7,$8,$9::jsonb,$10,CASE WHEN $7 = 'EXECUTED' THEN NOW() ELSE NULL END,1)
    RETURNING *`,
    [
      exId, tenantId, idemKey, payloadHash, approvalId,
      `connector:${contract.productKey}:reconcile_bidirectional`,
      execStatus, errorMessage, JSON.stringify(summary), params.actorId
    ]
  );

  await logAudit(
    balanced ? 'ALLOW' : 'DENY',
    balanced,
    balanced
      ? `Reconciliação bidireccional ${contract.productKey}@${contract.contractVersion} equilibrada (${matchedCount} registos, delta=0 cênt., ambiente=LOCAL_CONTRACT, externo=BLOQUEADO_SEM_CREDENCIAS_N4_N5, exec=${exId}).`
      : `Reconciliação bidireccional ${contract.productKey}@${contract.contractVersion} com ${divergences.length} divergência(s) (missingLocal=${missingLocalCount}, missingRemote=${missingRemoteCount}, amountMismatch=${amountMismatchCount}, currencyMismatch=${currencyMismatchCount}, netDelta=${netDeltaCentimos.toString()} cênt., ambiente=LOCAL_CONTRACT, externo=BLOQUEADO_SEM_CREDENCIAS_N4_N5, exec=${exId}).`,
    approvalId
  );

  return {
    statusCode: 201,
    body: {
      ...summary,
      duplicatePrevented: false,
      execution: ins.rows[0]
    }
  };
}
