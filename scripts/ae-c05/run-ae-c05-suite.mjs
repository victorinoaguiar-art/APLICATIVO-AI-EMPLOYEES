import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import pg from 'pg';
import {
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations,
  applyProfessionalSpecializationMigrations,
  applyMaturityAndScenarioRunsMigrations,
  applyAe02IntelligenceAndOrgMigrations,
  applyAe03EnterpriseExecutionMigrations,
  applyAe04IntegrationsAndCommercialMigrations,
  applyAeC02UniversalIntegrationsMigrations,
  hasAllRequiredMigrations
} from '../../packages/shared/dist/index.js';
import { parseCentimosExact } from '../../packages/approvals/dist/index.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-C05');
const EV = path.join(OUT, 'EVIDENCIAS');
fs.mkdirSync(EV, { recursive: true });

const argTagIdx = process.argv.indexOf('--run-tag');
const RUN_TAG = argTagIdx >= 0 && process.argv[argTagIdx + 1] ? process.argv[argTagIdx + 1] : 'audit1';

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitForPg(url, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 2500 });
    p.on('error', () => {});
    try { await p.query('SELECT 1'); await p.end(); return; }
    catch { try { await p.end(); } catch {} await wait(450); }
  }
  throw new Error('PG_TIMEOUT');
}

async function waitForHttp(url, timeoutMs = 60000) {
  const start = Date.now();
  let lastInfo = 'no response';
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return; lastInfo = `HTTP ${r.status}`; }
    catch (e) { lastInfo = String(e?.message || e); }
    await wait(350);
  }
  throw new Error(`HTTP_TIMEOUT: ${url} (${lastInfo})`);
}

async function stopProc(proc) {
  if (!proc || proc.killed) return;
  try { proc.kill('SIGTERM'); } catch {}
  await new Promise(resolve => {
    const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(); }, 3500);
    proc.once('exit', () => { clearTimeout(t); resolve(); });
  });
}

async function rmDirWithRetry(dirPath, attempts = 5) {
  for (let i = 0; i < attempts; i++) {
    try {
      if (fs.existsSync(dirPath)) fs.rmSync(dirPath, { recursive: true, force: true });
      if (!fs.existsSync(dirPath)) return;
    } catch {}
    await wait(400);
  }
}

function spawnApi({ port, dbUrl, tmpRoot, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey }) {
  return spawn(process.execPath, ['apps/api/dist/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      DATABASE_RUNTIME_URL: dbUrl,
      DATABASE_URL: dbUrl,
      SKIP_AUTO_MIGRATIONS: 'true',
      USE_SQLITE_AUTH_FALLBACK: 'false',
      TEST_DETERMINISTIC_LLM: 'true',
      ALLOW_TEST_TOKEN_ISSUER: 'true',
      ALLOW_TEST_FAULT_SIMULATION: 'true',
      TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey,
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret,
      INTEGRATION_VAULT_KEY: vaultKey,
      DOCUMENT_STORAGE_DIR: docDir,
      BACKUP_ROOT_DIR: backupDir,
      RATE_LIMIT_MAX: '500000',
      RATE_LIMIT_AUTH_MAX: '100000',
      PLATFORM_DB_PATH: path.join(tmpRoot, `plat-${RUN_TAG}-${port}-${Date.now()}.db`),
      AUTH_DB_PATH: path.join(tmpRoot, `auth-${RUN_TAG}-${port}-${Date.now()}.db`)
    },
    stdio: 'ignore'
  });
}

async function issueToken(apiBase, tenantId, userId, roles, permissions) {
  const r = await fetch(`${apiBase}/api/v1/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId, userId, roles, permissions })
  });
  const j = await r.json();
  if (!r.ok || !j.token) throw new Error(`TOKEN_FAIL: ${r.status} ${JSON.stringify(j)}`);
  return j.token;
}

async function req(apiBase, token, method, urlPath, body) {
  const res = await fetch(`${apiBase}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, ok: res.ok, json };
}

async function applyAllMigrations(pool) {
  await applyOperationalSecurityMigrations(pool);
  await applyWorkerQueueMigrations(pool);
  await applyDataConsolidationMigrations(pool, { skipRlsIfUnprivileged: false });
  await applyCentralAuthAndSchedulerMigrations(pool, { skipIfUnprivileged: false });
  await applyProfessionalSpecializationMigrations(pool, { skipIfUnprivileged: false });
  await applyMaturityAndScenarioRunsMigrations(pool, { skipIfUnprivileged: false });
  await applyAe02IntelligenceAndOrgMigrations(pool, { skipIfUnprivileged: false });
  await applyAe03EnterpriseExecutionMigrations(pool, { skipIfUnprivileged: false });
  await applyAe04IntegrationsAndCommercialMigrations(pool, { skipIfUnprivileged: false });
  await applyAeC02UniversalIntegrationsMigrations(pool, { skipIfUnprivileged: false });
}

async function snapshotTenantState(pool, tenantId) {
  const [execs, audits, appr, lim] = await Promise.all([
    pool.query(`SELECT status, COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 GROUP BY status`, [tenantId]),
    pool.query(`SELECT outcome, COUNT(*)::int AS cnt FROM policy_decisions_audit WHERE tenant_id = $1 GROUP BY outcome`, [tenantId]),
    pool.query(`SELECT status, COUNT(*)::int AS cnt FROM approval_requests WHERE tenant_id = $1 GROUP BY status`, [tenantId]),
    pool.query(`SELECT unit_limit_centimos::text AS unit_c, daily_limit_centimos::text AS daily_c FROM financial_limit_policies WHERE tenant_id = $1 AND status = 'ACTIVE'`, [tenantId])
  ]);
  const toMap = rows => Object.fromEntries(rows.map(r => [r.status || r.outcome, Number(r.cnt)]));
  const sumVals = obj => Object.values(obj).reduce((a, b) => a + b, 0);
  const execMap = toMap(execs.rows);
  const auditMap = toMap(audits.rows);
  const apprMap = toMap(appr.rows);
  return {
    executionsTotal: sumVals(execMap),
    executionsByStatus: execMap,
    policyAuditsTotal: sumVals(auditMap),
    policyAuditsByOutcome: auditMap,
    approvalsTotal: sumVals(apprMap),
    approvalsByStatus: apprMap,
    activeLimits: lim.rows
  };
}

async function main() {
  const commitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `aec05-pg-${RUN_TAG}-${ts}`;
  const pgPort = RUN_TAG === 'audit2' ? 55852 : 55850;
  const apiPort = RUN_TAG === 'audit2' ? 4552 : 4550;
  const pgPass = crypto.randomBytes(12).toString('hex');
  const appPass = crypto.randomBytes(12).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');
  const vaultKey = crypto.randomBytes(32).toString('hex');

  const tmpRoot = path.resolve('C:\\Temp', `aec05-be-${RUN_TAG}-${ts}`);
  const docDir = path.join(tmpRoot, 'docs');
  const backupDir = path.join(tmpRoot, 'backups');
  fs.mkdirSync(docDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const ownerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgPort}/aec05_db`;
  const appUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgPort}/aec05_db`;
  const apiBase = `http://127.0.0.1:${apiPort}`;

  const results = [];
  function rec(id, section, name, expected, observed, passed, details = {}) {
    results.push({ id, section, name, expected, observed, passed: Boolean(passed), status: passed ? 'aprovado' : 'falhou', details });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
    if (!passed) console.error('   observed:', observed, 'details:', JSON.stringify(details));
  }

  let ownerPool = null;
  let apiProc = null;
  let pid1 = 0;
  let pid2 = 0;

  try {
    // 1. Start isolated PostgreSQL 16 Docker & apply migrations 001-011 with ae_app_runtime + FORCE RLS
    execFileSync('docker', [
      'run', '-d', '--name', pgCont,
      '-e', `POSTGRES_PASSWORD=${pgPass}`,
      '-e', 'POSTGRES_DB=aec05_db',
      '-p', `${pgPort}:5432`,
      'postgres:16-alpine'
    ], { stdio: 'pipe' });
    await waitForPg(ownerUrl, 90000);
    ownerPool = new Pool({ connectionString: ownerUrl, max: 8 });
    await ownerPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyAllMigrations(ownerPool);
    await ownerPool.query(`ALTER ROLE ae_app_runtime WITH LOGIN PASSWORD '${appPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await applyAeC02UniversalIntegrationsMigrations(ownerPool, { skipIfUnprivileged: false });

    const migrationsOk = await hasAllRequiredMigrations(ownerPool);
    const rlsCheck = await ownerPool.query(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname IN ('approval_requests', 'financial_limit_policies', 'operation_executions', 'policy_decisions_audit')`
    );
    const forceRlsAll = rlsCheck.rows.length === 4 && rlsCheck.rows.every(r => r.relrowsecurity === true && r.relforcerowsecurity === true);

    apiProc = spawnApi({ port: apiPort, dbUrl: appUrl, tmpRoot, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    pid1 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`, 60000);

    const tenantA = `tenant_c05_alfa_${RUN_TAG}`;
    const tenantB = `tenant_c05_beta_${RUN_TAG}`;

    const tokAdminA = await issueToken(apiBase, tenantA, 'admin_alfa@synthetic.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);
    const tokAgentA = await issueToken(apiBase, tenantA, 'agent_alfa@synthetic.ao', ['AGENT'], ['READ', 'WRITE']);
    const tokSup1A = await issueToken(apiBase, tenantA, 'sup1_alfa@synthetic.ao', ['SUPERVISOR'], ['READ', 'WRITE', 'APPROVE']);
    const tokSup2A = await issueToken(apiBase, tenantA, 'sup2_alfa@synthetic.ao', ['SUPERVISOR'], ['READ', 'WRITE', 'APPROVE']);
    const tokAudA = await issueToken(apiBase, tenantA, 'auditor_alfa@synthetic.ao', ['AUDITOR'], ['READ']);
    const tokAdminB = await issueToken(apiBase, tenantB, 'admin_beta@synthetic.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);

    // Configure synthetic tenant financial limit (10 000,00 Kz unit / 50 000,00 Kz daily)
    const limRes = await req(apiBase, tokAdminA, 'POST', '/api/v1/security-control/financial-limits', {
      scopeType: 'TENANT',
      scopeId: tenantA,
      currency: 'AOA',
      unitLimitCentimos: 1000000,
      dailyLimitCentimos: 5000000,
      monthlyLimitCentimos: 20000000
    });
    const exactHelperOk = parseCentimosExact(1000000) === 1000000n;
    if (limRes.status !== 201 || !exactHelperOk) {
      throw new Error(`SEED_LIMIT_FAILED: HTTP ${limRes.status}`);
    }

    // Helper: create approved non-monetary contract execution approval
    const makeApprovedContract = async (suffix) => {
      const created = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
        roleKey: 'closing',
        operationType: 'erp_contract_write',
        requestedAction: `Operação contrato AE-C05 ${suffix}`,
        beneficiary: 'ERP Sandbox Sintético',
        documentId: `C05-${suffix}`,
        amountCentimos: 10000,
        currency: 'AOA',
        idempotencyKey: `c05-con-${suffix}-${RUN_TAG}-${ts}`
      });
      const dec = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${created.json?.id}/decide`, {
        action: 'APPROVED',
        skipAutoExecute: true,
        note: `Aprovação contrato ${suffix}`
      });
      if (created.status !== 201 || dec.status !== 200) {
        throw new Error(`MAKE_APPROVED_FAILED(${suffix}): create=${created.status} decide=${dec.status}`);
      }
      return created.json.id;
    };

    // === C05-CON-01: Contratos com minimalScopes + escopo mínimo (permitido + recusado 403 EXCESSIVE_CONNECTOR_SCOPE) ===
    const contractsRes = await req(apiBase, tokAdminA, 'GET', '/api/v1/universal-integrations/contracts');
    const contractsList = contractsRes.json?.contracts || [];
    const requiredKeys = [
      'contaai', 'marvine_fiscal', 'kwanzacontrol_erp', 'finanprime',
      'cegid_primavera_v6', 'cegid_primavera_v7', 'cegid_primavera_v8',
      'cegid_primavera_v9', 'cegid_primavera_v10', 'cegid_primavera_cloud'
    ];
    const contractMap = new Map(contractsList.map(c => [c.productKey, c]));
    const missingKeys = requiredKeys.filter(k => !contractMap.has(k));
    const allHaveMinimalScopes = contractsList.length > 0 && contractsList.every(c => Array.isArray(c.minimalScopes) && c.minimalScopes.length > 0);
    const contaContract = contractMap.get('contaai');

    const apprScopeOk = await makeApprovedContract('scope-ok');
    const apprScopeDeny = await makeApprovedContract('scope-deny');
    const validScopes = contaContract.minimalScopes.slice(0, 1);
    const execScopeAllowed = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/execute', {
      operation: contaContract.allowedOperations[0],
      approvalId: apprScopeOk,
      requestedScopes: validScopes
    });
    const execScopeExcessive = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/execute', {
      operation: contaContract.allowedOperations[0],
      approvalId: apprScopeDeny,
      requestedScopes: [...validScopes, 'admin:all', 'system:raw_sql_write']
    });
    const scopeAuditRow = await ownerPool.query(
      `SELECT outcome, allowed, policy_applied, reason FROM policy_decisions_audit WHERE tenant_id = $1 AND policy_applied = 'POL_CONNECTOR_MINIMAL_SCOPE' ORDER BY decided_at DESC LIMIT 1`,
      [tenantA]
    );

    rec(
      'C05-CON-01', '2.2 Conectores — Escopo Mínimo',
      'minimalScopes em todos os contratos; execução com escopo mínimo aceite (201) e escopo excessivo bloqueado (403 EXCESSIVE_CONNECTOR_SCOPE + auditoria)',
      '011 migrações + FORCE RLS, schema 1.1.0-ae-c05, allowed=201, excessive=403 EXCESSIVE_CONNECTOR_SCOPE + DENY audit',
      `mig=${migrationsOk}, forceRls=${forceRlsAll}, count=${contractsList.length}, missing=${missingKeys.length}, allMinimal=${allHaveMinimalScopes}, allow=${execScopeAllowed.status}, excessive=${execScopeExcessive.status}(${execScopeExcessive.json?.code}), audit=${scopeAuditRow.rows[0]?.outcome}/${scopeAuditRow.rows[0]?.policy_applied}`,
      migrationsOk && forceRlsAll && missingKeys.length === 0 && allHaveMinimalScopes &&
      execScopeAllowed.status === 201 &&
      execScopeExcessive.status === 403 &&
      execScopeExcessive.json?.code === 'EXCESSIVE_CONNECTOR_SCOPE' &&
      Array.isArray(execScopeExcessive.json?.excessiveScopes) &&
      execScopeExcessive.json.excessiveScopes.includes('admin:all') &&
      scopeAuditRow.rows[0]?.outcome === 'DENY' && scopeAuditRow.rows[0]?.allowed === false,
      {
        contractSchemaVersion: contractsRes.json?.contractSchemaVersion,
        contractsCount: contractsList.length,
        contaaiMinimalScopes: contaContract?.minimalScopes,
        excessiveScopesRejected: execScopeExcessive.json?.excessiveScopes
      }
    );

    // === C05-CON-02: Token expirado (401) + evento repetido (200 duplicatePrevented) ===
    const apprExp = await makeApprovedContract('expired-tok');
    const apprDup = await makeApprovedContract('dup-event');
    const marvineOp = contractMap.get('marvine_fiscal').allowedOperations[0];
    const finanOp = contractMap.get('finanprime').allowedOperations[0];

    const expiredRes = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/marvine_fiscal/execute', {
      operation: marvineOp,
      approvalId: apprExp,
      faultMode: 'EXPIRED_TOKEN'
    });
    const expExecCount = await ownerPool.query(
      `SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 AND approval_id = $2`,
      [tenantA, apprExp]
    );

    const dupFirst = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/finanprime/execute', {
      operation: finanOp,
      approvalId: apprDup,
      idempotencyKey: `c05-idem-finan-${RUN_TAG}-${ts}`
    });
    const dupSecond = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/finanprime/execute', {
      operation: finanOp,
      approvalId: apprDup,
      idempotencyKey: `c05-idem-finan-${RUN_TAG}-${ts}`
    });
    const dupDbCount = await ownerPool.query(
      `SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 AND approval_id = $2 AND status = 'EXECUTED'`,
      [tenantA, apprDup]
    );

    rec(
      'C05-CON-02', '2.2 Conectores — Token Expirado e Idempotência',
      'Token expirado rejeitado (401, 0 execuções) e evento repetido bloqueado (200 duplicatePrevented=true, 1 execução na BD)',
      'EXPIRED_TOKEN=401 (cnt=0); 1.ª=201, 2.ª=200 duplicatePrevented=true (DB cnt=1)',
      `expired=${expiredRes.status}(dbCnt=${expExecCount.rows[0]?.cnt}), first=${dupFirst.status}, repeat=${dupSecond.status}(dupPrev=${dupSecond.json?.duplicatePrevented}, dbCnt=${dupDbCount.rows[0]?.cnt})`,
      expiredRes.status === 401 && Number(expExecCount.rows[0]?.cnt) === 0 &&
      dupFirst.status === 201 && dupSecond.status === 200 && dupSecond.json?.duplicatePrevented === true &&
      Number(dupDbCount.rows[0]?.cnt) === 1
    );

    // === C05-CON-03: Reconciliação bidireccional (divergências local/remoto/montante + saldos/efeitos antes e depois + LOCAL_CONTRACT vs BLOQUEADO_SEM_CREDENCIAS_N4_N5) ===
    const beforeReconA = await snapshotTenantState(ownerPool, tenantA);
    const beforeReconB = await snapshotTenantState(ownerPool, tenantB);

    const reconIdemDiv = `c05-recon-div-${RUN_TAG}-${ts}`;
    const reconDivPayload = {
      idempotencyKey: reconIdemDiv,
      localRecords: [
        { externalId: 'DOC-MATCH-01', amountCentimos: '250000', currency: 'AOA', tenantId: tenantA, description: 'Fatura conciliada' },
        { externalId: 'DOC-ONLY-LOCAL-02', amountCentimos: '125000', currency: 'AOA', tenantId: tenantA, description: 'Apenas no sistema local' },
        { externalId: 'DOC-MISMATCH-03', amountCentimos: '400000', currency: 'AOA', tenantId: tenantA, description: 'Montante divergente' }
      ],
      remoteSnapshot: [
        { externalId: 'DOC-MATCH-01', amountCentimos: '250000', currency: 'AOA', tenantId: tenantA, description: 'Fatura conciliada' },
        { externalId: 'DOC-ONLY-REMOTE-04', amountCentimos: '75000', currency: 'AOA', tenantId: tenantA, description: 'Apenas no ERP remoto sintético' },
        { externalId: 'DOC-MISMATCH-03', amountCentimos: '405000', currency: 'AOA', tenantId: tenantA, description: 'Montante divergente (+50,00 Kz)' }
      ]
    };

    const reconDiv = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/reconcile-bidirectional', reconDivPayload);
    const reconDivReplay = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/reconcile-bidirectional', reconDivPayload);
    const reconDivConflict = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/reconcile-bidirectional', {
      ...reconDivPayload,
      localRecords: [{ externalId: 'DOC-ALTERED', amountCentimos: '100', currency: 'AOA', tenantId: tenantA }]
    });

    // Also test a balanced bidirectional reconciliation on Primavera V10
    const reconBalancedIdem = `c05-recon-bal-${RUN_TAG}-${ts}`;
    const reconBal = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/cegid_primavera_v10/reconcile-bidirectional', {
      idempotencyKey: reconBalancedIdem,
      localRecords: [
        { externalId: 'PRIM-FT-01', amountCentimos: '500000', currency: 'AOA', tenantId: tenantA }
      ],
      remoteSnapshot: [
        { externalId: 'PRIM-FT-01', amountCentimos: '500000', currency: 'AOA', tenantId: tenantA }
      ]
    });

    // Cross-tenant record injection inside reconciliation must fail closed (403) with zero effect
    const reconCrossTenant = await req(apiBase, tokAdminB, 'POST', '/api/v1/universal-integrations/contaai/reconcile-bidirectional', {
      idempotencyKey: `c05-recon-xtenant-${RUN_TAG}-${ts}`,
      localRecords: [{ externalId: 'X-01', amountCentimos: '1000', currency: 'AOA', tenantId: tenantA }],
      remoteSnapshot: []
    });

    const afterReconA = await snapshotTenantState(ownerPool, tenantA);
    const afterReconB = await snapshotTenantState(ownerPool, tenantB);

    const divTypes = new Set((reconDiv.json?.divergences || []).map(d => d.type));
    const reconPassed =
      reconDiv.status === 201 &&
      reconDiv.json?.matchedCount === 1 &&
      reconDiv.json?.missingLocalCount === 1 &&
      reconDiv.json?.missingRemoteCount === 1 &&
      reconDiv.json?.amountMismatchCount === 1 &&
      reconDiv.json?.divergenceCount === 3 &&
      reconDiv.json?.totalLocalCentimos === '775000' &&
      reconDiv.json?.totalRemoteCentimos === '730000' &&
      reconDiv.json?.netDeltaCentimos === '-45000' &&
      reconDiv.json?.balanced === false &&
      reconDiv.json?.environmentType === 'LOCAL_CONTRACT' &&
      reconDiv.json?.officialExternalEnvStatus === 'BLOQUEADO_SEM_CREDENCIAS_N4_N5' &&
      divTypes.has('MISSING_LOCAL') && divTypes.has('MISSING_REMOTE') && divTypes.has('AMOUNT_MISMATCH') &&
      reconDivReplay.status === 200 && reconDivReplay.json?.duplicatePrevented === true &&
      reconDivConflict.status === 409 && reconDivConflict.json?.code === 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT' &&
      reconBal.status === 201 && reconBal.json?.balanced === true && reconBal.json?.netDeltaCentimos === '0' &&
      reconBal.json?.environmentType === 'LOCAL_CONTRACT' &&
      reconBal.json?.officialExternalEnvStatus === 'BLOQUEADO_SEM_CREDENCIAS_N4_N5' &&
      reconCrossTenant.status === 403 && reconCrossTenant.json?.code === 'CROSS_TENANT_ACCESS_FORBIDDEN' &&
      afterReconA.executionsTotal === beforeReconA.executionsTotal + 2 &&
      afterReconB.executionsTotal === beforeReconB.executionsTotal &&
      JSON.stringify(beforeReconA.activeLimits) === JSON.stringify(afterReconA.activeLimits);

    rec(
      'C05-CON-03', '2.2 Conectores — Reconciliação Bidireccional',
      'Detecta divergências local/remoto/montante em BigInt cêntimos, previne replay/conflito, compara saldos/efeitos antes e depois e distingue LOCAL_CONTRACT vs BLOQUEADO_SEM_CREDENCIAS_N4_N5',
      'div=3 (MISSING_LOCAL,MISSING_REMOTE,AMOUNT_MISMATCH,netDelta=-45000), replay=200, conflict=409, balanced=201(0), crossTenant=403, execsA +2 / execsB +0',
      `div=${reconDiv.status}(cnt=${reconDiv.json?.divergenceCount},delta=${reconDiv.json?.netDeltaCentimos},env=${reconDiv.json?.environmentType},ext=${reconDiv.json?.officialExternalEnvStatus}), replay=${reconDivReplay.status}(prev=${reconDivReplay.json?.duplicatePrevented}), conflict=${reconDivConflict.status}, bal=${reconBal.status}(bal=${reconBal.json?.balanced}), xTenant=${reconCrossTenant.status}, execsA=${beforeReconA.executionsTotal}->${afterReconA.executionsTotal}, execsB=${beforeReconB.executionsTotal}->${afterReconB.executionsTotal}`,
      reconPassed,
      {
        beforeReconA,
        afterReconA,
        beforeReconB,
        afterReconB,
        divergentSummary: {
          localCount: reconDiv.json?.localCount,
          remoteCount: reconDiv.json?.remoteCount,
          matchedCount: reconDiv.json?.matchedCount,
          missingLocalCount: reconDiv.json?.missingLocalCount,
          missingRemoteCount: reconDiv.json?.missingRemoteCount,
          amountMismatchCount: reconDiv.json?.amountMismatchCount,
          totalLocalCentimos: reconDiv.json?.totalLocalCentimos,
          totalRemoteCentimos: reconDiv.json?.totalRemoteCentimos,
          netDeltaCentimos: reconDiv.json?.netDeltaCentimos,
          environmentType: reconDiv.json?.environmentType,
          officialExternalEnvStatus: reconDiv.json?.officialExternalEnvStatus,
          executionId: reconDiv.json?.execution?.id
        },
        balancedSummary: {
          productKey: reconBal.json?.productKey,
          matchedCount: reconBal.json?.matchedCount,
          netDeltaCentimos: reconBal.json?.netDeltaCentimos,
          balanced: reconBal.json?.balanced,
          executionId: reconBal.json?.execution?.id
        }
      }
    );

    // === C05-FIN-01: Bloqueio de movimentação de fundos sem 2.ª aprovação vs permissão com 2 decisores independentes distintos ===
    const beforeFundsA = await snapshotTenantState(ownerPool, tenantA);

    // Case A: Standard 1-approval payment_order attempt -> 1st approval MUST NOT execute funds movement (403 SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT)
    const singleFundsReq = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
      roleKey: 'treasury_specialist',
      operationType: 'payment_order',
      requestedAction: 'Ordem de pagamento sem 2.ª aprovação (deve bloquear execução)',
      beneficiary: 'Fornecedor Bloqueio 1Voto Lda',
      documentId: 'FT-C05-1VOTO',
      amountCentimos: 150000,
      currency: 'AOA',
      requiredApprovals: 1,
      idempotencyKey: `c05-funds-single-${RUN_TAG}-${ts}`
    });
    const singleFundsDecide = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${singleFundsReq.json?.id}/decide`, {
      action: 'APPROVED',
      note: 'Tentativa auto-execução com 1 voto'
    });
    const singleFundsExec = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${singleFundsReq.json?.id}/execute`, {});

    // Case B: Dual-mode bank_transfer -> 1st vote PARTIALLY_APPROVED + /execute blocked 403 -> dup vote 409 -> 2nd independent decider APPROVED + /execute permitted!
    const dualFundsReq = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
      roleKey: 'treasury_specialist',
      operationType: 'bank_transfer',
      requestedAction: 'Transferência bancária sintética com 2 decisores independentes (AE-C05)',
      beneficiary: 'Fornecedor Dupla Independente Lda',
      documentId: 'FT-C05-2VOTOS',
      amountCentimos: 200000,
      currency: 'AOA',
      approvalMode: 'DUAL',
      requiredApprovals: 2,
      idempotencyKey: `c05-funds-dual-${RUN_TAG}-${ts}`
    });
    const dualVote1 = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}/decide`, {
      action: 'APPROVED',
      note: '1.ª aprovação independente'
    });
    const dualExecPremature = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}/execute`, {});
    const dualVote1Dup = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}/decide`, {
      action: 'APPROVED',
      note: 'Tentativa 2.º voto do mesmo supervisor'
    });
    const dualVote2 = await req(apiBase, tokSup2A, 'POST', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}/decide`, {
      action: 'APPROVED',
      skipAutoExecute: true,
      note: '2.ª aprovação independente distinta'
    });
    const dualExecAllowed = await req(apiBase, tokSup2A, 'POST', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}/execute`, {});

    // Verify 2 distinct independent approvers persisted in DB
    const dualDecRows = await ownerPool.query(
      `SELECT approver_id, approver_role, decision, is_independent FROM approval_decisions WHERE approval_id = $1 ORDER BY created_at ASC`,
      [dualFundsReq.json?.id]
    );
    const singleFundsExecRows = await ownerPool.query(
      `SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 AND approval_id = $2`,
      [tenantA, singleFundsReq.json?.id]
    );
    const dualFundsExecRows = await ownerPool.query(
      `SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 AND approval_id = $2 AND status = 'EXECUTED'`,
      [tenantA, dualFundsReq.json?.id]
    );

    // Case C: Non-monetary single approval compatibility preserved
    const nonMonReq = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
      roleKey: 'closing',
      operationType: 'document_review',
      requestedAction: 'Revisão documental não-monetária (compatibilidade 1 voto)',
      documentId: 'DOC-C05-NONMON',
      requiredApprovals: 1,
      idempotencyKey: `c05-nonmon-${RUN_TAG}-${ts}`
    });
    const nonMonDecide = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${nonMonReq.json?.id}/decide`, {
      action: 'APPROVED',
      note: 'Aprovação não-monetária única'
    });

    const afterFundsA = await snapshotTenantState(ownerPool, tenantA);

    const singleBlockedOk =
      (singleFundsDecide.status === 403 && String(singleFundsDecide.json?.code || singleFundsDecide.json?.error || '').includes('SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT')) ||
      (singleFundsExec.status === 403 && String(singleFundsExec.json?.code || singleFundsExec.json?.error || '').includes('SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT'));
    const dualPrematureBlockedOk =
      dualVote1.status === 200 &&
      dualVote1.json?.status === 'PARTIALLY_APPROVED' &&
      dualVote1.json?.autoExecuted === false &&
      dualExecPremature.status === 403 &&
      String(dualExecPremature.json?.code || dualExecPremature.json?.error || '').includes('SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT');
    const dualExecutedOk =
      dualVote1Dup.status === 409 &&
      dualVote2.status === 200 &&
      dualVote2.json?.status === 'APPROVED' &&
      (dualExecAllowed.status === 200 || dualExecAllowed.status === 201) &&
      Number(singleFundsExecRows.rows[0]?.cnt) === 0 &&
      Number(dualFundsExecRows.rows[0]?.cnt) === 1 &&
      dualDecRows.rows.length === 2 &&
      dualDecRows.rows[0].approver_id !== dualDecRows.rows[1].approver_id &&
      dualDecRows.rows.every(r => r.is_independent === true);
    const nonMonOk = nonMonReq.status === 201 && nonMonDecide.status === 200;

    rec(
      'C05-FIN-01', '2.4 Controlo Humano — Movimentação de Fundos (2.ª Aprovação)',
      'Movimentação de fundos bloqueada sem 2.ª aprovação (403 SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT) e permitida apenas com 2 decisores independentes distintos; não-monetárias preservadas',
      'singleExec=403(dbCnt=0), dual1=PARTIALLY_APPROVED, prematureExec=403, dup=409, dual2=APPROVED+exec=200/201(dbCnt=1, 2 decisores distintos), nonMon=200',
      `singleDec=${singleFundsDecide.status}, singleExec=${singleFundsExec.status}(${singleFundsExec.json?.code}), singleDb=${singleFundsExecRows.rows[0]?.cnt}, dual1=${dualVote1.status}(${dualVote1.json?.status}), preExec=${dualExecPremature.status}(${dualExecPremature.json?.code}), dup=${dualVote1Dup.status}, dual2=${dualVote2.status}(${dualVote2.json?.status}), exec2=${dualExecAllowed.status}(db=${dualFundsExecRows.rows[0]?.cnt}), approvers=${dualDecRows.rows.map(r => r.approver_id).join('|')}, nonMon=${nonMonDecide.status}`,
      singleBlockedOk && dualPrematureBlockedOk && dualExecutedOk && nonMonOk,
      {
        beforeFundsA,
        afterFundsA,
        singleFundsId: singleFundsReq.json?.id,
        dualFundsId: dualFundsReq.json?.id,
        distinctApprovers: dualDecRows.rows
      }
    );

    // === C05-SEC-01: Isolamento cross-tenant (Empresa B vs Empresa A) ===
    const xReadAppr = await req(apiBase, tokAdminB, 'GET', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}`);
    const xDecideAppr = await req(apiBase, tokAdminB, 'POST', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}/decide`, { action: 'APPROVED' });
    const xExecAppr = await req(apiBase, tokAdminB, 'POST', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}/execute`, {});
    const xExecConn = await req(apiBase, tokAdminB, 'POST', '/api/v1/universal-integrations/finanprime/execute', {
      operation: finanOp,
      approvalId: apprDup
    });
    const xLimitsB = await req(apiBase, tokAdminB, 'GET', '/api/v1/security-control/financial-limits');
    const betaExecRows = await ownerPool.query(`SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1`, [tenantB]);

    rec(
      'C05-SEC-01', '2.4 Isolamento Multiempresa',
      'Empresa B não acede, decide nem executa aprovações, conectores ou limites da Empresa A (FORCE RLS)',
      'read=404, decide=404, execAppr=404/403, execConn=404/403, limitsB=0, betaExecs=0',
      `read=${xReadAppr.status}, decide=${xDecideAppr.status}, execAppr=${xExecAppr.status}, execConn=${xExecConn.status}, limitsB=${xLimitsB.json?.count}, betaExecs=${betaExecRows.rows[0]?.cnt}`,
      xReadAppr.status === 404 && xDecideAppr.status === 404 &&
      (xExecAppr.status === 404 || xExecAppr.status === 403) &&
      (xExecConn.status === 404 || xExecConn.status === 403) &&
      Number(xLimitsB.json?.count) === 0 &&
      Number(betaExecRows.rows[0]?.cnt) === 0
    );

    // === C05-SEC-02: Permissões no servidor (AGENT / SUPERVISOR / AUDITOR) ===
    const probeAppr = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
      roleKey: 'closing',
      operationType: 'document_review',
      requestedAction: 'Pedido para matriz RBAC servidor',
      documentId: 'RBAC-C05-01',
      idempotencyKey: `c05-rbac-${RUN_TAG}-${ts}`
    });
    const agApprove = await req(apiBase, tokAgentA, 'POST', `/api/v1/security-control/approvals/${probeAppr.json?.id}/decide`, { action: 'APPROVED' });
    const agLimit = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/financial-limits', { scopeType: 'TENANT', scopeId: tenantA, unitLimitCentimos: 99999999 });
    const supLimit = await req(apiBase, tokSup1A, 'POST', '/api/v1/security-control/financial-limits', { scopeType: 'TENANT', scopeId: tenantA, unitLimitCentimos: 99999999 });
    const supApprove = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${probeAppr.json?.id}/decide`, { action: 'APPROVED' });
    const audReadOverview = await req(apiBase, tokAudA, 'GET', '/api/v1/security-control/overview');
    const audReadPilot = await req(apiBase, tokAudA, 'GET', '/api/v1/security-control/pilot-governance');
    const audMutAppr = await req(apiBase, tokAudA, 'POST', '/api/v1/security-control/approvals', { roleKey: 'closing', operationType: 'document_review', requestedAction: 'blocked' });
    const audMutLimit = await req(apiBase, tokAudA, 'POST', '/api/v1/security-control/financial-limits', { scopeType: 'TENANT', scopeId: tenantA, unitLimitCentimos: 100 });
    const audMutRecon = await req(apiBase, tokAudA, 'POST', '/api/v1/universal-integrations/contaai/reconcile-bidirectional', { localRecords: [], remoteSnapshot: [] });

    rec(
      'C05-SEC-02', '2.4 Permissões no Servidor',
      'Separação estrita no servidor: AGENT não aprova nem altera limites; SUPERVISOR aprova mas não altera limites; AUDITOR lê mas não muta',
      'ag=403/403, supLim=403, supAppr=200, audRead=200/200, audMut=403/403/403',
      `ag=${agApprove.status}/${agLimit.status}, sup=${supLimit.status}/${supApprove.status}, audR=${audReadOverview.status}/${audReadPilot.status}, audM=${audMutAppr.status}/${audMutLimit.status}/${audMutRecon.status}`,
      agApprove.status === 403 && agLimit.status === 403 &&
      supLimit.status === 403 && supApprove.status === 200 &&
      audReadOverview.status === 200 && audReadPilot.status === 200 &&
      audMutAppr.status === 403 && audMutLimit.status === 403 && audMutRecon.status === 403
    );

    // === C05-PIL-01: Pareceres OCPCA/OAA/RH sem assinatura fabricada + piloto externo bloqueado (403) ===
    const gov = await req(apiBase, tokAdminA, 'GET', '/api/v1/security-control/pilot-governance');
    const tryExt = await req(apiBase, tokAdminA, 'POST', '/api/v1/security-control/pilot-governance/request-external-pilot', {
      justification: 'Tentativa AE-C05 sem pareceres independentes'
    });
    const opinions = gov.json?.pendingIndependentOpinions || [];
    const expectedBodies = ['OCPCA_AO', 'OAA_AO', 'RH_CONTROLO_INTERNO_INDEPENDENTE'];
    const actualBodies = opinions.map(o => o.body);
    const opinionsValid =
      opinions.length === 3 &&
      expectedBodies.every(b => actualBodies.includes(b)) &&
      opinions.every(o =>
        o.status === 'PENDING_EXTERNAL_REVIEWER' &&
        o.opinionText === null &&
        o.signedBy === null &&
        o.signedAt === null &&
        o.fabricatedBySystem === false &&
        o.signatureVerified === false &&
        o.simulatedSignatureForbidden === true &&
        o.reviewStage === 'AGUARDA_PARECER_INDEPENDENTE_EXTERNO' &&
        typeof o.lastCheckedAt === 'string' && o.lastCheckedAt.length > 10
      );

    rec(
      'C05-PIL-01', '2.3 Governação de Piloto — Pareceres Independentes',
      'Pareceres OCPCA/OAA/RH pendentes com signatureVerified=false, simulatedSignatureForbidden=true, sem assinatura fabricada; piloto externo bloqueado (403)',
      '3 pareceres íntegros, realFundsEnabled=false, externalPilotStatus=BLOQUEADO, request-external-pilot=403',
      `opinions=${opinions.length}, validIntegrity=${opinionsValid}, realFunds=${gov.json?.realFundsEnabled}, extStatus=${gov.json?.externalPilotStatus}, tryExt=${tryExt.status}`,
      opinionsValid && gov.json?.realFundsEnabled === false && gov.json?.externalPilotStatus === 'BLOQUEADO' && tryExt.status === 403,
      { opinions }
    );

    // === C05-REC-01: Persistência integral após reinício real da API (PID distinto) ===
    const preRestartState = await snapshotTenantState(ownerPool, tenantA);
    await stopProc(apiProc);
    apiProc = spawnApi({ port: apiPort, dbUrl: appUrl, tmpRoot, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    pid2 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`, 60000);

    const tokAdminA2 = await issueToken(apiBase, tenantA, 'admin_alfa@synthetic.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);
    const tokSup1A2 = await issueToken(apiBase, tenantA, 'sup1_alfa@synthetic.ao', ['SUPERVISOR'], ['READ', 'WRITE', 'APPROVE']);
    const postLim = await req(apiBase, tokAdminA2, 'GET', '/api/v1/security-control/financial-limits');
    const postDual = await req(apiBase, tokAdminA2, 'GET', `/api/v1/security-control/approvals/${dualFundsReq.json?.id}`);
    const postReconReplay = await req(apiBase, tokSup1A2, 'POST', '/api/v1/universal-integrations/contaai/reconcile-bidirectional', reconDivPayload);
    const postRestartState = await snapshotTenantState(ownerPool, tenantA);

    rec(
      'C05-REC-01', '2.4 Recuperação e Persistência',
      'Persistência integral após reinício real da API com PID distinto (limites, dupla aprovação de fundos e idempotência de reconciliação)',
      'pid1 ≠ pid2, limit=1000000, dualFunds=EXECUTED/APPROVED, reconReplay=200(duplicatePrevented=true), contadores preservados',
      `pid1=${pid1}, pid2=${pid2}, limit=${postLim.json?.limits?.[0]?.unit_limit_centimos}, dualStatus=${postDual.json?.request?.status}, reconReplay=${postReconReplay.status}(prev=${postReconReplay.json?.duplicatePrevented}), execs=${preRestartState.executionsTotal}->${postRestartState.executionsTotal}`,
      pid1 !== pid2 &&
      postLim.json?.limits?.[0]?.unit_limit_centimos === '1000000' &&
      (postDual.json?.request?.status === 'EXECUTED' || postDual.json?.request?.status === 'APPROVED') &&
      postReconReplay.status === 200 && postReconReplay.json?.duplicatePrevented === true &&
      preRestartState.executionsTotal === postRestartState.executionsTotal,
      { pid1, pid2, preRestartState, postRestartState }
    );

    // Save bidirectional contract evidence snapshot for deliverables
    const contractsEvidence = {
      generatedAt: new Date().toISOString(),
      commitSha,
      runTag: RUN_TAG,
      contractSchemaVersion: contractsRes.json?.contractSchemaVersion,
      count: contractsList.length,
      primaveraFamilies: contractsRes.json?.primaveraFamilies || [],
      environmentType: 'LOCAL_CONTRACT',
      officialExternalEnvStatus: 'BLOQUEADO_SEM_CREDENCIAS_N4_N5',
      contracts: contractsList,
      bidirectionalSample: {
        divergent: reconDiv.json,
        balanced: reconBal.json,
        balancesBefore: beforeReconA,
        balancesAfter: afterReconA
      }
    };
    fs.writeFileSync(path.join(EV, `ae_c05_contracts_snapshot_${RUN_TAG}.json`), JSON.stringify(contractsEvidence, null, 2), 'utf8');

    const passedCount = results.filter(r => r.passed).length;
    const summary = {
      runTag: RUN_TAG,
      commitSha,
      executedAt: new Date().toISOString(),
      paidAiSpentKz: '0,00 Kz',
      environment: 'ISOLATED_PG16_DOCKER_AE_APP_RUNTIME_FORCE_RLS',
      migrations001To011Applied: migrationsOk,
      forceRlsVerified: forceRlsAll,
      apiRestartProof: { pid1, pid2, distinctPid: pid1 !== pid2 },
      balancesComparison: {
        reconciliationBeforeA: beforeReconA,
        reconciliationAfterA: afterReconA,
        reconciliationBeforeB: beforeReconB,
        reconciliationAfterB: afterReconB,
        fundsBeforeA: beforeFundsA,
        fundsAfterA: afterFundsA,
        preRestartA: preRestartState,
        postRestartA: postRestartState
      },
      totalChecks: results.length,
      passedChecks: passedCount,
      failedChecks: results.length - passedCount,
      allPassed: passedCount === results.length,
      results
    };
    const outFile = path.join(EV, `ae_c05_suite_${RUN_TAG}.json`);
    fs.writeFileSync(outFile, JSON.stringify(summary, null, 2), 'utf8');
    console.log(`\n=== AE-C05 SUITE (${RUN_TAG}): ${passedCount}/${results.length} PASSED === -> ${outFile}`);
    if (passedCount !== results.length) process.exitCode = 1;
  } finally {
    await stopProc(apiProc);
    if (ownerPool) await ownerPool.end().catch(() => {});
    try { execFileSync('docker', ['rm', '-f', pgCont], { stdio: 'ignore' }); } catch {}
    await rmDirWithRetry(tmpRoot);
  }
}

main().catch(err => {
  console.error('[AE_C05_SUITE_FATAL]', err);
  process.exit(1);
});
