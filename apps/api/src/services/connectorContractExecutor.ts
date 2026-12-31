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
  allowedOperations: string[];
  forbiddenOperations: string[];
  validationLevel: ValidationLevel | string;
  idempotencyRequired: true;
  approvalRequiredForWrite: true;
  tenantScoped: true;
  externalDependency: string;
  sourceCatalog: 'UNIVERSAL_CATALOG' | 'INTEGRATION_HUB_TEMPLATE';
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
    contractSchemaVersion: '1.0.0-ae-c04',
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
    return {
      productKey: u.productKey,
      name: u.name,
      vendor: u.vendor,
      contractVersion: '1.0.0',
      supportedVersions: u.versions,
      authMethod: inferAuthMethod(u.protocols),
      allowedOperations: u.operationsAvailable.length > 0 ? u.operationsAvailable : ['catalog.inspect', 'file.import_staging', 'file.export_structured'],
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
  if (!op || contract.forbiddenOperations.includes(op) || !contract.allowedOperations.includes(op)) {
    throw Object.assign(
      new Error(`CONNECTOR_OPERATION_FORBIDDEN: Operação '${op}' não permitida no contrato '${contract.productKey}@${contract.contractVersion}'.`),
      { statusCode: 403 }
    );
  }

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
    .update(`${params.tenantId}|${params.productKey}|${contract.contractVersion}|${op}|${appr.id}|${JSON.stringify(params.payload || {})}`)
    .digest('hex');

  const logAudit = async (outcome: string, allowed: boolean, reason: string) => {
    await pool.query(
      `INSERT INTO policy_decisions_audit (
        decision_id, tenant_id, user_id, employee_id, role_key, department,
        operation, resource_ref, risk_level, autonomy_level, amount_centimos,
        currency, policy_applied, policy_version, outcome, allowed, reason,
        approval_reference, decided_at
      ) VALUES ($1,$2,$3,$4,$5,'INTEGRATIONS',$6,$7,'R3','L2',NULL,'AOA',
        'POL_CONNECTOR_CONTRACT_EXECUTION','1.0.0-ae-c04',$8,$9,$10,$11,$12)
      ON CONFLICT (decision_id) DO NOTHING`,
      [
        `pdec_${safeUUID()}`, params.tenantId, params.actorId, appr.role_key || 'connector_executor',
        appr.role_key || 'connector_executor', `${params.productKey}:${op}`, `${params.productKey}@${contract.contractVersion}`,
        outcome, allowed, reason, appr.id, new Date().toISOString()
      ]
    ).catch(() => {});
  };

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
    await logAudit('ALLOW', true, `Execução duplicada prevenida (idempotency_key=${idemKey}, estado=${row.status}).`);
    return {
      statusCode: 200,
      body: {
        duplicatePrevented: true,
        executionCount: Number(countRes.rows[0]?.cnt || 0),
        contractVersion: contract.contractVersion,
        productKey: contract.productKey,
        operation: op,
        approvalId: appr.id,
        tenantId: params.tenantId,
        idempotencyKey: idemKey,
        execution: row
      }
    };
  }

  if (requestedFault === 'EXPIRED_TOKEN') {
    await logAudit('DENY', false, `Falha simulada EXPIRED_TOKEN em ${contract.productKey}:${op} — zero execução efectuada.`);
    throw Object.assign(new Error(`CONNECTOR_TOKEN_EXPIRED: Token expirado ao contactar ${contract.productKey}. Renove autorização e tente novamente.`), { statusCode: 401 });
  }

  if (requestedFault === 'UNAVAILABLE') {
    await logAudit('DENY', false, `Falha simulada UNAVAILABLE em ${contract.productKey}:${op} — fail-closed sem efeito parcial.`);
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
        exId, params.tenantId, idemKey, payloadHash, appr.id, appr.role_key || 'connector_executor',
        `connector:${contract.productKey}:${op}`,
        'TIMEOUT_LATE_RESPONSE: Resposta tardia simulada — reconciliação obrigatória antes de repetir.',
        JSON.stringify({ mode: 'SIMULATED_FAULT_LATE_RESPONSE', contractVersion: contract.contractVersion, externalCostKz: 0 }),
        params.actorId
      ]
    );
    await logAudit('DENY', false, `Falha simulada LATE_RESPONSE em ${contract.productKey}:${op} — marcado RECONCILIATION_REQUIRED (${exId}).`);
    throw Object.assign(
      new Error(`CONNECTOR_TIMEOUT: Resposta tardia de ${contract.productKey}; execução ${exId} marcada como RECONCILIATION_REQUIRED para evitar duplicação.`),
      { statusCode: 504, execution: ins.rows[0] }
    );
  }

  // Nominal execution (zero external cost, local versioned contract adapter)
  const exId = `opex_${randomUUID().slice(0, 12)}`;
  const resultPayload = {
    mode: 'LOCAL_CONTRACT_ADAPTER_NO_EXTERNAL_COST',
    contractVersion: contract.contractVersion,
    productKey: contract.productKey,
    operation: op,
    authMethod: contract.authMethod,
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
      exId, params.tenantId, idemKey, payloadHash, appr.id, appr.role_key || 'connector_executor',
      `connector:${contract.productKey}:${op}`, JSON.stringify(resultPayload), params.actorId
    ]
  );
  await logAudit('ALLOW', true, `Contrato ${contract.productKey}@${contract.contractVersion} (${op}) executado localmente com custo 0,00 Kz (${exId}).`);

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
      approvalId: appr.id,
      tenantId: params.tenantId,
      idempotencyKey: idemKey,
      execution: ins.rows[0]
    }
  };
}
