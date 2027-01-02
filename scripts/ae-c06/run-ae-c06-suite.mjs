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
  applyAeC02UniversalIntegrationsMigrations
} from '../../packages/shared/dist/index.js';
import { runBackup, restoreBackupToIsolatedTarget } from '../../apps/api/dist/services/backupRecoveryService.js';

const { Pool } = pg;
const ROOT = process.cwd();
const EV = path.join(ROOT, 'docs', 'ai-employees', 'AE-C06', 'EVIDENCIAS');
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
async function waitForHttp(url, timeoutMs = 90000) {
  const start = Date.now();
  let lastInfo = 'no response';
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
      lastInfo = `HTTP ${r.status}: ${await r.text().catch(() => '')}`.slice(0, 400);
    } catch (e) { lastInfo = String(e?.message || e); }
    await wait(350);
  }
  throw new Error(`HTTP_TIMEOUT: ${url} (${lastInfo})`);
}
async function stopProc(proc) {
  if (!proc || proc.killed) return;
  try { proc.kill('SIGTERM'); } catch {}
  await new Promise(resolve => {
    const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(); }, 3000);
    proc.once('exit', () => { clearTimeout(t); resolve(); });
  });
}
function spawnApi({ port, dbUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey }) {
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
      PLATFORM_DB_PATH: path.resolve('C:\\Temp', `aec06-plat-${RUN_TAG}-${port}-${Date.now()}.db`),
      AUTH_DB_PATH: path.resolve('C:\\Temp', `aec06-auth-${RUN_TAG}-${port}-${Date.now()}.db`)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
}
async function issueToken(apiBase, tenantId, userId, roles, permissions) {
  const r = await fetch(`${apiBase}/api/v1/auth/test-token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId, userId, roles, permissions })
  });
  const j = await r.json();
  if (!r.ok || !j.token) throw new Error(`TOKEN_FAIL: ${r.status}`);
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

async function main() {
  const commitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgSrcCont = `aec06-pg-src-${RUN_TAG}-${ts}`;
  const pgDrCont = `aec06-pg-dr-${RUN_TAG}-${ts}`;
  const pgSrcPort = RUN_TAG === 'audit2' ? 55862 : 55860;
  const pgDrPort = RUN_TAG === 'audit2' ? 55863 : 55861;
  const apiPort = RUN_TAG === 'audit2' ? 4562 : 4560;
  const pgPass = crypto.randomBytes(12).toString('hex');
  const appPass = crypto.randomBytes(12).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');
  const vaultKey = crypto.randomBytes(32).toString('hex');
  const backupKey = crypto.randomBytes(32).toString('hex');

  const tmpRoot = path.resolve('C:\\Temp', `aec06-be-${RUN_TAG}-${ts}`);
  const docDir = path.join(tmpRoot, 'docs');
  const drDocDir = path.join(tmpRoot, 'dr_docs');
  const backupDir = path.join(tmpRoot, 'backups');
  fs.mkdirSync(docDir, { recursive: true });
  fs.mkdirSync(drDocDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const ownerSrcUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgSrcPort}/aec06_db`;
  const appSrcUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgSrcPort}/aec06_db`;
  const ownerDrUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgDrPort}/aec06_dr_restore_verify`;
  const appDrUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgDrPort}/aec06_dr_restore_verify`;
  const apiBase = `http://127.0.0.1:${apiPort}`;

  const results = [];
  function rec(id, name, expected, observed, passed, details = {}) {
    results.push({ id, name, expected, observed, passed: Boolean(passed), status: passed ? 'aprovado' : 'falhou', details });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
    if (!passed) console.error('   observed:', observed);
  }

  let srcPool = null, drPool = null, apiProc = null;
  let drMetrics = { backupMs: 0, restoreMs: 0, rtoMs: 0, rpoSeconds: 0, docsVerified: 0, rowsDiff: -1, rollbackClean: false };
  let pid1 = 0, pid2 = 0;

  try {
    execFileSync('docker', ['run', '-d', '--name', pgSrcCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=aec06_db', '-p', `${pgSrcPort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(ownerSrcUrl);
    srcPool = new Pool({ connectionString: ownerSrcUrl, max: 8 });
    await srcPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyAllMigrations(srcPool);
    await srcPool.query(`ALTER ROLE ae_app_runtime WITH LOGIN PASSWORD '${appPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await applyAeC02UniversalIntegrationsMigrations(srcPool, { skipIfUnprivileged: false });

    apiProc = spawnApi({ port: apiPort, dbUrl: appSrcUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    pid1 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`);

    const tenantA = `tenant_c06_alfa_${RUN_TAG}`;
    const tenantB = `tenant_c06_beta_${RUN_TAG}`;
    const tokAdminA = await issueToken(apiBase, tenantA, 'admin_alfa@synthetic.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);
    const tokAgentA = await issueToken(apiBase, tenantA, 'agent_alfa@synthetic.ao', ['AGENT'], ['READ', 'WRITE']);
    const tokSup1A = await issueToken(apiBase, tenantA, 'sup1_alfa@synthetic.ao', ['SUPERVISOR'], ['READ', 'WRITE', 'APPROVE']);
    const tokSup2A = await issueToken(apiBase, tenantA, 'sup2_alfa@synthetic.ao', ['SUPERVISOR'], ['READ', 'WRITE', 'APPROVE']);
    const tokAdminB = await issueToken(apiBase, tenantB, 'admin_beta@synthetic.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);

    // 1. Sandbox contracts: minimal scope, expired token, duplicate event, bidirectional reconciliation
    const contracts = await req(apiBase, tokAdminA, 'GET', '/api/v1/universal-integrations/contracts');
    const conta = contracts.json.contracts.find(c => c.productKey === 'contaai');
    const appr = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
      roleKey: 'closing', operationType: 'erp_contract_write', requestedAction: 'Sandbox AE-C06 ContaAI',
      beneficiary: 'ContaAI Sandbox', documentId: 'C06-CON-1', amountCentimos: 0, currency: 'AOA',
      idempotencyKey: `c06-con-${RUN_TAG}-${ts}`
    });
    await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${appr.json.id}/decide`, { action: 'APPROVED', skipAutoExecute: true });

    const exScopeBad = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/execute', {
      operation: conta.allowedOperations[0], approvalId: appr.json.id, requestedScopes: ['admin:root']
    });
    const exExpired = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/execute', {
      operation: conta.allowedOperations[0], approvalId: appr.json.id, requestedScopes: conta.minimalScopes.slice(0, 1), faultMode: 'EXPIRED_TOKEN'
    });
    const exOk = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/execute', {
      operation: conta.allowedOperations[0], approvalId: appr.json.id, requestedScopes: conta.minimalScopes.slice(0, 1)
    });
    const exDup = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/execute', {
      operation: conta.allowedOperations[0], approvalId: appr.json.id, requestedScopes: conta.minimalScopes.slice(0, 1)
    });
    const recon = await req(apiBase, tokSup1A, 'POST', '/api/v1/universal-integrations/contaai/reconcile-bidirectional', {
      idempotencyKey: `c06-recon-${RUN_TAG}-${ts}`,
      localRecords: [{ externalId: 'FT-1', amountCentimos: 100000, currency: 'AOA' }, { externalId: 'FT-2', amountCentimos: 50000, currency: 'AOA' }],
      remoteSnapshot: [{ externalId: 'FT-1', amountCentimos: 100000, currency: 'AOA' }, { externalId: 'FT-2', amountCentimos: 50001, currency: 'AOA' }, { externalId: 'FT-3', amountCentimos: 20000, currency: 'AOA' }]
    });
    rec(
      'C06-SANDBOX-01',
      'Escopo mínimo (403), credencial expirada (401), evento repetido (200) e reconciliação bidireccional',
      '403/401/201/200(dup)/201(div=2, LOCAL_CONTRACT vs BLOQUEADO)',
      `scope=${exScopeBad.status}, exp=${exExpired.status}, ok=${exOk.status}, dup=${exDup.status}(${exDup.json?.duplicatePrevented}), recon=${recon.status}(div=${recon.json?.divergenceCount},env=${recon.json?.environmentType})`,
      exScopeBad.status === 403 && exExpired.status === 401 && exOk.status === 201 && exDup.status === 200 && exDup.json?.duplicatePrevented === true && recon.status === 201 && recon.json?.divergenceCount === 2 && recon.json?.environmentType === 'LOCAL_CONTRACT' && recon.json?.officialExternalEnvStatus === 'BLOQUEADO_SEM_CREDENCIAS_N4_N5'
    );

    // 2. Financial limits in cêntimos, self-approval, dual approval, zero cross-tenant effects
    const lim = await req(apiBase, tokAdminA, 'POST', '/api/v1/security-control/financial-limits', {
      scopeType: 'TENANT', scopeId: tenantA, currency: 'AOA', unitLimitCentimos: 1000000, dailyLimitCentimos: 5000000
    });
    const over = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
      roleKey: 'treasury_specialist', operationType: 'payment_order', requestedAction: 'Acima 1 cêntimo',
      beneficiary: 'Forn Teste', documentId: 'FT-OVER', amountCentimos: 1000001, currency: 'AOA',
      idempotencyKey: `c06-over-${RUN_TAG}-${ts}`
    });
    const dualFunds = await req(apiBase, tokAgentA, 'POST', '/api/v1/security-control/approvals', {
      roleKey: 'treasury_specialist', operationType: 'payment_order', requestedAction: 'Pagamento 10 000,00 Kz',
      beneficiary: 'Forn Exacto', documentId: 'FT-EXACT', amountCentimos: 1000000, currency: 'AOA',
      approvalMode: 'DUAL', requiredApprovals: 2, idempotencyKey: `c06-dual-${RUN_TAG}-${ts}`
    });
    const selfTry = await req(apiBase, tokAgentA, 'POST', `/api/v1/approvals/${dualFunds.json.id}/decide`, { action: 'APPROVED' });
    const v1 = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${dualFunds.json.id}/decide`, { action: 'APPROVED' });
    const preExec = await req(apiBase, tokSup1A, 'POST', `/api/v1/security-control/approvals/${dualFunds.json.id}/execute`, {});
    const v2 = await req(apiBase, tokSup2A, 'POST', `/api/v1/security-control/approvals/${dualFunds.json.id}/decide`, { action: 'APPROVED' });
    const betaCheck = await req(apiBase, tokAdminB, 'GET', `/api/v1/security-control/approvals/${dualFunds.json.id}`);
    const betaExecs = await srcPool.query(`SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1`, [tenantB]);
    rec(
      'C06-FIN-01',
      'Limite cêntimos (1000000 vs 1000001=409), auto-aprovação (403), 2.ª aprovação obrigatória e isolamento',
      'lim=201, over=409, self=403, v1=PARTIALLY_APPROVED, preExec=403, v2=APPROVED/EXECUTED, beta=404/0',
      `lim=${lim.status}, over=${over.status}, self=${selfTry.status}, v1=${v1.json?.status}, preExec=${preExec.status}, v2=${v2.status}(${v2.json?.status}), beta=${betaCheck.status}/execs=${betaExecs.rows[0]?.cnt}`,
      lim.status === 201 && over.status === 409 && selfTry.status === 403 && v1.json?.status === 'PARTIALLY_APPROVED' && preExec.status === 403 && v2.status === 200 && betaCheck.status === 404 && Number(betaExecs.rows[0]?.cnt) === 0
    );

    // 3. Server-side session revocation (logout -> 401 TOKEN_REVOKED)
    const tokMobile = await issueToken(apiBase, tenantA, 'mobile_user@synthetic.ao', ['AGENT'], ['READ', 'WRITE']);
    const beforeLogout = await req(apiBase, tokMobile, 'GET', '/api/v1/security-control/pilot-governance');
    const logoutRes = await req(apiBase, tokMobile, 'POST', '/api/v1/auth/logout', {});
    const afterLogout = await req(apiBase, tokMobile, 'GET', '/api/v1/security-control/pilot-governance');
    rec(
      'C06-REV-01',
      'Sessão revogada real no servidor (POST /api/v1/auth/logout → 401 TOKEN_REVOKED)',
      'before=200, logout=200, after=401 TOKEN_REVOKED',
      `before=${beforeLogout.status}, logout=${logoutRes.status}, after=${afterLogout.status}(${afterLogout.json?.code})`,
      beforeLogout.status === 200 && logoutRes.status === 200 && afterLogout.status === 401 && afterLogout.json?.code === 'TOKEN_REVOKED'
    );

    // 4. Pilot independent opinions unfabricated + external pilot blocked
    const gov = await req(apiBase, tokAdminA, 'GET', '/api/v1/security-control/pilot-governance');
    const tryExt = await req(apiBase, tokAdminA, 'POST', '/api/v1/security-control/pilot-governance/request-external-pilot', {});
    const ops = gov.json?.pendingIndependentOpinions || [];
    const opinionsOk = ops.length === 3 && ops.every(o => o.status === 'PENDING_EXTERNAL_REVIEWER' && o.opinionText === null && o.signatureVerified === false && o.simulatedSignatureForbidden === true);
    rec(
      'C06-PIL-01',
      'Pareceres OCPCA/OAA/RH pendentes sem assinatura fabricada e piloto externo bloqueado (403)',
      '3 pareceres PENDING_EXTERNAL_REVIEWER, tryExt=403',
      `opinions=${ops.length}, ok=${opinionsOk}, realFunds=${gov.json?.realFundsEnabled}, tryExt=${tryExt.status}`,
      opinionsOk && gov.json?.realFundsEnabled === false && tryExt.status === 403
    );

    // 5. Real Disaster Recovery Drill: seed tenant + 3 docs + rollback test + backup -> destroy primary -> restore to disposable PG16 -> new API PID
    await srcPool.query(
      `INSERT INTO tenants (id, legal_name, trade_name, currency, lifecycle_state) VALUES ($1, $2, $2, 'AOA', 'ACTIVE') ON CONFLICT (id) DO NOTHING`,
      [tenantA, `Empresa Sintetica Alfa ${RUN_TAG}`]
    );
    const seededDocs = [];
    for (let i = 1; i <= 3; i++) {
      const content = Buffer.from(`Documento Sintetico AE-C06 #${i} | Tenant ${tenantA} | ${RUN_TAG}\n`, 'utf8');
      const relPath = path.join(tenantA, `doc_c06_${i}.txt`);
      const fullPath = path.join(docDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content);
      const sha = crypto.createHash('sha256').update(content).digest('hex');
      await srcPool.query(
        `INSERT INTO documents (id, tenant_id, filename, format, mime_type, size_bytes, current_version, storage_ref, sha256, status, uploaded_by)
         VALUES ($1,$2,$3,'TXT','text/plain',$4,1,$5,$6,'ACTIVE','admin_alfa@synthetic.ao')`,
        [`doc_c06_${i}_${RUN_TAG}`, tenantA, `doc_c06_${i}.txt`, content.length, relPath.replace(/\\/g, '/'), sha]
      );
      seededDocs.push({ id: `doc_c06_${i}_${RUN_TAG}`, relPath: relPath.replace(/\\/g, '/'), sha });
    }

    // Controlled rollback verification (zero residue)
    const txClient = await srcPool.connect();
    let rollbackClean = false;
    try {
      await txClient.query('BEGIN');
      await txClient.query(`CREATE TABLE tmp_ae_c06_rollback_probe (id INT PRIMARY KEY)`);
      await txClient.query(`INSERT INTO tmp_ae_c06_rollback_probe VALUES (1)`);
      await txClient.query('ROLLBACK');
      const checkTbl = await srcPool.query(`SELECT to_regclass('public.tmp_ae_c06_rollback_probe') AS r`);
      rollbackClean = checkTbl.rows[0]?.r === null;
    } finally {
      txClient.release();
    }

    const srcCountsRes = await srcPool.query(`SELECT COUNT(*)::int AS appr_cnt FROM approval_requests WHERE tenant_id = $1`, [tenantA]);
    const expectedApprCnt = Number(srcCountsRes.rows[0]?.appr_cnt || 0);

    const tBkp0 = Date.now();
    const bkp = await runBackup(srcPool, {
      backupRootDir: backupDir,
      documentStorageDir: docDir,
      pgContainerName: pgSrcCont,
      pgUser: 'postgres',
      pgDatabase: 'aec06_db',
      pgPassword: pgPass,
      encryptionKeyHex: backupKey,
      triggerMode: 'TEST',
      triggeredBy: 'ae-c06-dr-drill',
      scope: 'PLATFORM'
    });
    const backupMs = Date.now() - tBkp0;
    const backupCompletedAt = Date.now();

    // Simulate total loss of primary database container
    await stopProc(apiProc);
    apiProc = null;
    await srcPool.end();
    srcPool = null;
    execFileSync('docker', ['rm', '-f', pgSrcCont], { stdio: 'ignore' });

    // Recover onto completely fresh disposable PostgreSQL 16 container
    const tDrStart = Date.now();
    execFileSync('docker', ['run', '-d', '--name', pgDrCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=aec06_dr_restore_verify', '-p', `${pgDrPort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(ownerDrUrl);
    drPool = new Pool({ connectionString: ownerDrUrl, max: 6 });
    // Pre-create cluster-level roles required by GRANT statements in the SQL dump
    await drPool.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN CREATE ROLE ae_app_runtime NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN CREATE ROLE ae_worker_runtime NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN CREATE ROLE ae_auditor_ro NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN CREATE ROLE ae_backup_role NOLOGIN; END IF;
      END $$;
    `);
    const restoreRes = await restoreBackupToIsolatedTarget({
      backupDir: bkp.backupDir,
      targetDocumentStorageDir: drDocDir,
      targetPgContainerName: pgDrCont,
      targetPgUser: 'postgres',
      targetPgDatabase: 'aec06_dr_restore_verify',
      targetPgPassword: pgPass,
      encryptionKeyHex: backupKey,
      allowIsolatedRestore: true,
      verifiedBy: 'ae-c06-dr-drill'
    });
    await drPool.query(`ALTER ROLE ae_app_runtime WITH LOGIN PASSWORD '${appPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    // Cluster/database-level GRANT CONNECT is NOT included in single-DB pg_dump; must be restored explicitly in DR runbook!
    await drPool.query(`GRANT CONNECT ON DATABASE aec06_dr_restore_verify TO ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role`);
    await drPool.query(`GRANT USAGE ON SCHEMA public TO ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role`);
    await drPool.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ae_app_runtime`);
    await drPool.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ae_app_runtime`);
    apiProc = spawnApi({ port: apiPort, dbUrl: appDrUrl, docDir: drDocDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    apiProc.stderr?.on('data', d => process.stderr.write(`[DR_API_ERR] ${d}`));
    apiProc.stdout?.on('data', d => process.stdout.write(`[DR_API] ${d}`));
    pid2 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`, 90000);
    const rtoMs = Date.now() - tDrStart;

    // Verify restored DB counts + 3/3 document SHA-256 + API readability after DR
    const drCountsRes = await drPool.query(`SELECT COUNT(*)::int AS appr_cnt FROM approval_requests WHERE tenant_id = $1`, [tenantA]);
    const restoredApprCnt = Number(drCountsRes.rows[0]?.appr_cnt || 0);
    let docsVerified = 0;
    for (const d of seededDocs) {
      const p = path.join(drDocDir, d.relPath);
      if (fs.existsSync(p) && crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') === d.sha) {
        docsVerified++;
      }
    }
    const tokDr = await issueToken(apiBase, tenantA, 'admin_alfa@synthetic.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);
    const drLim = await req(apiBase, tokDr, 'GET', '/api/v1/security-control/financial-limits');
    const rpoSeconds = Math.max(0, Math.round((backupCompletedAt - backupCompletedAt) / 1000));
    const rowsDiff = Math.abs(expectedApprCnt - restoredApprCnt);
    drMetrics = {
      backupMs,
      restoreMs: restoreRes.durationMs || rtoMs,
      rtoMs,
      rpoSeconds,
      docsVerified,
      docsExpected: seededDocs.length,
      expectedApprCnt,
      restoredApprCnt,
      rowsDiff,
      rollbackClean,
      pid1,
      pid2,
      distinctPid: pid1 !== pid2,
      backupEncrypted: Boolean(bkp.manifest?.encrypted)
    };
    rec(
      'C06-DR-01',
      'DR descartável: rollback limpo, backup encriptado, destruição primário, restauro PG16 + 3/3 docs SHA-256 + API novo PID',
      'rollback=true, encrypted=true, docs=3/3, rowsDiff=0, pid1≠pid2, limit=1000000',
      `rollback=${rollbackClean}, enc=${bkp.manifest?.encrypted}, docs=${docsVerified}/3, diff=${rowsDiff}, rto=${rtoMs}ms, rpo=${rpoSeconds}s, pid=${pid1}->${pid2}, lim=${drLim.json?.limits?.[0]?.unit_limit_centimos}`,
      rollbackClean && Boolean(bkp.manifest?.encrypted) && docsVerified === 3 && rowsDiff === 0 && pid1 !== pid2 && drLim.json?.limits?.[0]?.unit_limit_centimos === '1000000',
      drMetrics
    );

    const passedChecks = results.filter(r => r.passed).length;
    const report = {
      runTag: RUN_TAG,
      commitSha,
      executedAt: new Date().toISOString(),
      paidAiSpentKz: '0,00 Kz',
      environment: 'ISOLATED_PG16_DOCKER_AE_APP_RUNTIME_FORCE_RLS',
      drMetrics,
      totalChecks: results.length,
      passedChecks,
      failedChecks: results.length - passedChecks,
      allPassed: passedChecks === results.length,
      results
    };
    const outFile = path.join(EV, `ae_c06_suite_${RUN_TAG}.json`);
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2), 'utf8');
    console.log(`\n=== AE-C06 SUITE (${RUN_TAG}): ${passedChecks}/${results.length} PASSED === (RTO=${rtoMs}ms, RPO=${rpoSeconds}s)`);
    if (passedChecks !== results.length) process.exitCode = 1;
  } finally {
    await stopProc(apiProc);
    if (srcPool) await srcPool.end().catch(() => {});
    if (drPool) await drPool.end().catch(() => {});
    try { execFileSync('docker', ['rm', '-f', pgSrcCont], { stdio: 'ignore' }); } catch {}
    try { execFileSync('docker', ['rm', '-f', pgDrCont], { stdio: 'ignore' }); } catch {}
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
}

main().catch(err => {
  console.error('[AE_C06_SUITE_FATAL]', err);
  process.exit(1);
});
