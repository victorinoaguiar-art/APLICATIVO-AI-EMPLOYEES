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
  applyAe04IntegrationsAndCommercialMigrations
} from '../../packages/shared/dist/index.js';
import { runBackup, restoreBackupToIsolatedTarget } from '../../apps/api/dist/services/backupRecoveryService.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-04');
const RES_DIR = path.join(OUT_DIR, 'resultados');
fs.mkdirSync(RES_DIR, { recursive: true });

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
async function waitForPg(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 2500 });
    p.on('error', () => {});
    try { await p.query('SELECT 1'); await p.end(); return; }
    catch { try { await p.end(); } catch {} await wait(450); }
  }
  throw new Error('PG_TIMEOUT');
}
async function waitForHttp(url, timeoutMs = 35000) {
  const start = Date.now();
  let lastInfo = 'no response';
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
      lastInfo = `HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`;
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
      TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey,
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret,
      INTEGRATION_VAULT_KEY: vaultKey,
      DOCUMENT_STORAGE_DIR: docDir,
      BACKUP_ROOT_DIR: backupDir,
      RATE_LIMIT_MAX: '20000',
      RATE_LIMIT_AUTH_MAX: '5000',
      PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae04-sqlite-${port}-${Date.now()}.db`),
      AUTH_DB_PATH: path.resolve('C:\\Temp', `ae04-auth-${port}-${Date.now()}.db`)
    },
    stdio: 'inherit'
  });
}
async function issueToken(apiBase, tenantId, userId, roles, adminAuthKey) {
  const perms = roles.includes('ADMIN') || roles.includes('APPROVER') ? ['READ', 'WRITE', 'APPROVE', 'ADMIN'] : ['READ', 'WRITE'];
  const r = await fetch(`${apiBase}/api/v1/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId, userId, roles, permissions: perms, ...(roles.includes('SUPER_ADMIN') ? { adminAuthKey } : {}) })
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
function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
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
}

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `ae04-pg-${ts}`;
  const pgRestoreCont = `ae04-pg-restore-${ts}`;
  const pgPort = 55792;
  const pgRestorePort = 55793;
  const apiPort = 4496;
  const pgPass = crypto.randomBytes(12).toString('hex');
  const appPass = crypto.randomBytes(12).toString('hex');
  const workerPass = crypto.randomBytes(12).toString('hex');
  const auditorPass = crypto.randomBytes(12).toString('hex');
  const backupPass = crypto.randomBytes(12).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');
  const vaultKey = crypto.randomBytes(32).toString('hex');
  const backupKey = crypto.randomBytes(32).toString('hex');

  const tmpRoot = path.resolve('C:\\Temp', `ae04-be-${ts}`);
  const docDir = path.join(tmpRoot, 'docs');
  const backupDir = path.join(tmpRoot, 'backups');
  fs.mkdirSync(docDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const ownerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgPort}/ae04_db`;
  const appUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgPort}/ae04_db`;
  const restoreOwnerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgRestorePort}/ae04_restore_test`;
  const apiBase = `http://127.0.0.1:${apiPort}`;

  const tests = [];
  const tenCompanies = [];
  let apiProc = null;
  let ownerPool = null;
  let restorePool = null;
  let perfResults = null;
  let bankingRecoveryProof = null;

  function record(id, module, name, passed, details = {}) {
    tests.push({ id, module, name, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', details, commitSha: implCommit });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
    if (!passed) console.error('   details:', JSON.stringify(details));
  }

  try {
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=ae04_db', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(ownerUrl, 60000);
    ownerPool = new Pool({ connectionString: ownerUrl, max: 12 });
    ownerPool.on('error', () => {});
    await ownerPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyAllMigrations(ownerPool);

    await ownerPool.query(`ALTER ROLE ae_app_runtime WITH LOGIN PASSWORD '${appPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await ownerPool.query(`ALTER ROLE ae_worker_runtime WITH LOGIN PASSWORD '${workerPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await ownerPool.query(`ALTER ROLE ae_auditor_ro WITH LOGIN PASSWORD '${auditorPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await ownerPool.query(`ALTER ROLE ae_backup_role WITH LOGIN PASSWORD '${backupPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await applyAllMigrations(ownerPool);

    // Check migration 010 FORCE RLS on all 22 tables
    const rlsRes = await ownerPool.query(`
      SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
      WHERE relname IN (
        'integration_connectors_rel','integration_credentials_vault_rel','integration_sync_jobs_rel',
        'integration_conflict_versions_rel','erp_entity_mappings_rel','erp_staging_proposals_rel',
        'bank_statement_imports_rel','bank_statement_movements_rel','bank_payment_orders_rel',
        'hiring_interviews_rel','custom_employees_rel','custom_employee_versions_rel',
        'voice_sessions_rel','mobile_sync_queue_rel','marketplace_creators_rel',
        'marketplace_listings_rel','marketplace_reviews_rel','marketplace_settlements_rel',
        'digital_company_blueprints_rel','commercial_plans_rel','tenant_subscriptions_rel','commercial_usage_ledger_rel'
      )
    `);
    record('AE04-DB-01', 'DB', 'Migração 010 aplicada com ENABLE + FORCE RLS em 22 tabelas', rlsRes.rows.length === 22 && rlsRes.rows.every(r => r.relrowsecurity && r.relforcerowsecurity), { tables: rlsRes.rows.length });

    apiProc = spawnApi({ port: apiPort, dbUrl: appUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    await waitForHttp(`${apiBase}/api/v1/health`);

    const alfaAdmin = await issueToken(apiBase, 'tenant_alfa_ae04', 'admin@alfa.ao', ['ADMIN', 'APPROVER']);
    const alfaOp = await issueToken(apiBase, 'tenant_alfa_ae04', 'op@alfa.ao', ['OPERATOR']);
    const betaAdmin = await issueToken(apiBase, 'tenant_beta_ae04', 'admin@beta.ao', ['ADMIN', 'APPROVER']);
    const extCreator = await issueToken(apiBase, 'tenant_creator_ext', 'creator@externo.ao', ['OPERATOR']);

    // Configure AOA financial limit policy so M54 atomic reservation works!
    await ownerPool.query(
      `INSERT INTO financial_limit_policies (id, tenant_id, scope_type, scope_id, operation_type, currency, unit_limit_centimos, daily_limit_centimos, monthly_limit_centimos, timezone, status, owner_id, updated_by)
       VALUES ('flim_ae04_alfa', 'tenant_alfa_ae04', 'TENANT', 'tenant_alfa_ae04', '*', 'AOA', 500000000, 1000000000, 5000000000, 'Africa/Luanda', 'ACTIVE', 'admin@alfa.ao', 'admin@alfa.ao')
       ON CONFLICT DO NOTHING`
    );

    // 1. Integration Hub catalog (12 connectors incl. 6 future partner apps) + AES-256-GCM Vault
    const connList = await req(apiBase, alfaAdmin, 'GET', '/api/v1/integrations/connectors');
    const keys = (connList.json?.connectors || []).map(c => c.connector_key);
    const futureApps = ['fincore_360', 'finanprime', 'bella360', 'mercadopro_360', 'socialflow', 'pharmaprime'];
    record('AE04-HUB-01', 'HUB', 'Catálogo lista M365, Google, Primavera, Marvine, KwanzaControl, Bancos e 6 apps futuras', connList.ok && futureApps.every(k => keys.includes(k)) && keys.length >= 12, { count: keys.length });

    const vaultBad = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/connectors/angola_banking_payments/credentials', { authType: 'personal_bank_password', secretValue: 'MinhaSenhaBancaria123' });
    const vaultOk = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/connectors/m365_graph/credentials', { authType: 'OAUTH2', secretValue: 'oauth_test_secret_token_998877', scopes: ['Files.ReadWrite.Selected'] });
    const rawVaultRow = await ownerPool.query(`SELECT ciphertext_b64, plaintext_stored FROM integration_credentials_vault_rel WHERE tenant_id = 'tenant_alfa_ae04' AND connector_key = 'm365_graph'`);
    const leaked = JSON.stringify(vaultOk.json || {}).includes('oauth_test_secret_token_998877') || String(rawVaultRow.rows[0]?.ciphertext_b64 || '').includes('oauth_test_secret_token_998877');
    record('AE04-VAULT-01', 'HUB', 'Cofre AES-256-GCM cifra segredos, bloqueia credenciais bancárias pessoais (400) e nunca expõe texto simples', vaultBad.status === 400 && vaultOk.status === 201 && !leaked && rawVaultRow.rows[0]?.plaintext_stored === false, { badStatus: vaultBad.status, leaked });

    // 2. M49 M365 + M50 Google Workspace optimistic version conflict
    const syncM365 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/connectors/m365_graph/sync', { syncMode: 'INCREMENTAL', idempotencyKey: 'sync_m365_1' });
    const syncM365Dup = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/connectors/m365_graph/sync', { syncMode: 'INCREMENTAL', idempotencyKey: 'sync_m365_1' });
    const gwConflict = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/connectors/google_workspace/resources', {
      externalResourceId: 'doc_sheets_2026', resourceName: 'Balancete Dezembro', humanVersion: 5, agentBaseVersion: 3, humanSnapshot: { total: 500000 }, agentProposed: { total: 480000 }
    });
    const gwResolve = gwConflict.json?.conflict?.id
      ? await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/conflicts/${gwConflict.json.conflict.id}/resolve`, { resolution: 'RESOLVED_KEEP_HUMAN' })
      : { ok: false };
    record('AE04-M49-M50', 'M49/M50', 'Sync idempotente M365 + bloqueio de sobrescrita humana (409) no Google Workspace', syncM365.status === 201 && syncM365Dup.json?.duplicatePrevented === true && gwConflict.status === 409 && gwResolve.ok, { gwStatus: gwConflict.status });

    // 3. M51 Primavera, M52 Marvine, M53 KwanzaControl
    const pProp = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/erp/proposals', { erpKey: 'primavera_v10', sourceFormat: 'XML_SAFT', periodLabel: '2026-12', payload: { doc: 'FT-2026-01', totalKz: 350000 } });
    const pDup = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/erp/proposals', { erpKey: 'primavera_v10', sourceFormat: 'XML_SAFT', periodLabel: '2026-12', payload: { doc: 'FT-2026-01', totalKz: 350000 } });
    const pDirect = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/erp/proposals', { erpKey: 'primavera_v10', sourceFormat: 'MANUAL', directProprietaryTableWrite: true, payload: {} });
    const marvClosed = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/erp/proposals', { erpKey: 'marvine_fiscal', sourceFormat: 'CSV', periodLabel: '2025-12', isClosedPeriod: true, payload: {} });
    const kcFiscal = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/erp/proposals', { erpKey: 'kwanzacontrol_erp', sourceFormat: 'OFFICIAL_API', emitOfficialFiscalDocument: true, payload: {} });
    record('AE04-M51-M53', 'ERP', 'Primavera dedup + bloqueio escrita proprietária (403) + Marvine período encerrado (409) + KwanzaControl fiscal (403)', pProp.status === 201 && pDup.json?.duplicatePrevented === true && pDirect.status === 403 && marvClosed.status === 409 && kcFiscal.status === 403, { pDirect: pDirect.status, marvClosed: marvClosed.status, kcFiscal: kcFiscal.status });

    // 4. M54 Banking CSV & OFX + full payment order lifecycle + real API restart recovery (distinct PID)
    const csvImp = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/statements/import', {
      bankCode: 'BAI', accountLabel: 'AOA Op', sourceFormat: 'CSV', fileName: 'bai_dez.csv',
      rawContent: 'Data;Descricao;Valor;Ref\n2026-12-10;Recebimento Cliente FT-900;850000,00;FT-900\n2026-12-11;Pagamento AGT IVA;-120000,00;AGT-12',
      documentRefs: ['FT-900']
    });
    const ofxImp = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/statements/import', {
      bankCode: 'BFA', accountLabel: 'AOA Tesouraria', sourceFormat: 'OFX', fileName: 'bfa_dez.ofx',
      rawContent: '<STMTTRN><DTPOSTED>20261212<TRNAMT>-45000.00<FITID>OFX-1<MEMO>Pagamento ENDE</STMTTRN>'
    });
    const ord1 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/orders', {
      beneficiaryName: 'Fornecedor Atlas Lda', beneficiaryIban: 'AO06004000001234567890123', amountCentimos: 25000000, purpose: 'Pagamento FT-901'
    });
    const ord1Id = ord1.json?.order?.id;
    const rsv1 = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${ord1Id}/transition`, { action: 'APPROVE_AND_RESERVE' });
    const exec1 = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${ord1Id}/transition`, { action: 'EXECUTE_TEST' });
    const exec1Dup = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${ord1Id}/transition`, { action: 'EXECUTE_TEST' });
    const rec1 = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${ord1Id}/transition`, { action: 'RECONCILE' });

    const ordRej = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/orders', { beneficiaryName: 'Teste Rej', beneficiaryIban: 'AO06000011112222', amountCentimos: 5000000, purpose: 'Rejeição', idempotencyKey: 'ord_rej_ae04' });
    const rejRes = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${ordRej.json?.order?.id}/transition`, { action: 'REJECT' });
    const ordCan = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/orders', { beneficiaryName: 'Teste Cancel', beneficiaryIban: 'AO06000011113333', amountCentimos: 3000000, purpose: 'Cancelamento', idempotencyKey: 'ord_can_ae04' });
    const canRes = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${ordCan.json?.order?.id}/transition`, { action: 'CANCEL' });

    // Uncertain result recovered across REAL API restart with distinct PID!
    const ordUnc = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/orders', { beneficiaryName: 'Fornecedor Timeout', beneficiaryIban: 'AO06004099998888777766665', amountCentimos: 10000000, purpose: 'Recuperação pós-reinício', idempotencyKey: 'ord_unc_ae04' });
    const uncId = ordUnc.json?.order?.id;
    await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${uncId}/transition`, { action: 'APPROVE_AND_RESERVE' });
    const uncRes = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${uncId}/transition`, { action: 'SIMULATE_UNCERTAIN' });
    const pidBefore = apiProc.pid;
    await stopProc(apiProc);
    apiProc = spawnApi({ port: apiPort, dbUrl: appUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    await waitForHttp(`${apiBase}/api/v1/health`);
    const pidAfter = apiProc.pid;
    const recAfterRestart = await req(apiBase, alfaAdmin, 'POST', `/api/v1/integrations/banking/orders/${uncId}/transition`, { action: 'RECONCILE', note: 'Reconciliado pós-reinício' });
    bankingRecoveryProof = { orderId: uncId, pidBefore, pidAfter, distinctPid: pidBefore !== pidAfter, statusBeforeRestart: uncRes.json?.status, statusAfterRestart: recAfterRestart.json?.status, executedRealPayment: recAfterRestart.json?.executed_real_payment };
    record('AE04-M54-01', 'M54', 'Bancos CSV/OFX + ordem (aprovação/reserva/execução única/reconciliação/rejeição/cancelamento/recuperação PID distinto)',
      csvImp.status === 201 && ofxImp.status === 201 && rsv1.json?.status === 'RESERVADA' && exec1.json?.status === 'EXECUTED_TEST' && exec1Dup.json?.duplicateExecutionPrevented === true && rec1.json?.status === 'RECONCILED' && rejRes.json?.status === 'REJECTED' && canRes.json?.status === 'CANCELLED' && bankingRecoveryProof.distinctPid && bankingRecoveryProof.statusAfterRestart === 'RECONCILED' && bankingRecoveryProof.executedRealPayment === false,
      bankingRecoveryProof
    );

    // 5. M55 Hiring interview
    const iv = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/interviews', { roleKey: 'bank_reconciliation', businessContext: 'Distribuidora Luanda' });
    const ivId = iv.json?.interview?.id;
    await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/interviews/${ivId}/lifecycle`, { action: 'ASSIGN_TRIAL' });
    await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/interviews/${ivId}/lifecycle`, { action: 'EVALUATE', trialScoreNumeric: 84 });
    const ivHired = await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/interviews/${ivId}/lifecycle`, { action: 'HIRE' });
    record('AE04-M55-01', 'M55', 'Entrevista simulada não certificada + tarefa experimental + contratação', iv.status === 201 && iv.json?.interview?.is_simulated_interview === true && iv.json?.interview?.certified_assessment_flag === false && ivHired.json?.status === 'HIRED', { status: ivHired.json?.status });

    // 6. M56 Custom employee + escalation block + version + rollback
    const ceBad = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/custom-employees', { name: 'Bad', profession: 'Admin', specialty: 'Root', department: 'TI', mission: 'Testar bloqueio de escalação de ferramentas proibidas.', tools: ['raw_shell'] });
    const ceOk = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/custom-employees', { name: 'Cobrador Digital Luanda', profession: 'Cobranças', specialty: 'B2B AOA', department: 'Financeiro', mission: 'Gerir cobranças B2B com supervisão humana e mapas semanais.', autonomyLevel: 'L1', financialLimitCentimos: 10000000, approvalPolicy: 'AP.NONE', tools: ['excel_export'] });
    const ceId = ceOk.json?.id;
    const ceV2 = await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/custom-employees/${ceId}/version`, { mission: 'Missão revista v2 para grandes contas em Benguela.', status: 'PUBLISHED_INTERNAL', changeNote: 'Expansão Benguela' });
    const ceRb = await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/custom-employees/${ceId}/rollback`, { targetVersion: 1 });
    record('AE04-M56-01', 'M56', 'Funcionário personalizado bloqueia ferramentas proibidas (403), força AP.HUMAN_REQUIRED, versiona e faz rollback', ceBad.status === 403 && ceOk.json?.approval_policy === 'AP.HUMAN_REQUIRED' && ceV2.json?.current_version === 2 && ceRb.json?.current_version === 3 && String(ceRb.json?.mission || '').includes('Gerir cobranças B2B'), { ceBad: ceBad.status, policy: ceOk.json?.approval_policy, v2: ceV2.json?.current_version, rbVer: ceRb.json?.current_version, rbMission: ceRb.json?.mission });

    // 7. M57 Voice visual confirmation gate
    const vxSens = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/voice/sessions', { transcriptText: 'Pagar 500000 Kz ao fornecedor Atlas', amountCentimos: 50000000, beneficiary: 'Atlas Lda', documentRef: 'FT-901' });
    const vxConf = vxSens.json?.session?.id
      ? await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/voice/sessions/${vxSens.json.session.id}/confirm-visual`, {})
      : { ok: false };
    record('AE04-M57-01', 'M57', 'Voz detecta operação sensível e exige confirmação visual obrigatória (428)', vxSens.status === 428 && vxSens.json?.requiresVisualConfirmation === true && vxConf.json?.status === 'CONFIRMED', { vxStatus: vxSens.status });

    // 8. M58 Mobile offline sync queue
    const mobBoot = await req(apiBase, alfaAdmin, 'GET', '/api/v1/mobile/bootstrap');
    const mobOk = await req(apiBase, alfaAdmin, 'POST', '/api/v1/mobile/sync', { deviceId: 'android-test-1', idempotencyKey: 'mob_k1', actionType: 'DOCUMENT_CAPTURE', payload: { file: 'recibo.jpg' } });
    const mobDup = await req(apiBase, alfaAdmin, 'POST', '/api/v1/mobile/sync', { deviceId: 'android-test-1', idempotencyKey: 'mob_k1', actionType: 'DOCUMENT_CAPTURE', payload: { file: 'recibo.jpg' } });
    const mobBad = await req(apiBase, alfaAdmin, 'POST', '/api/v1/mobile/sync', { deviceId: 'android-test-1', idempotencyKey: 'mob_bad1', actionType: 'PAYMENT', payload: { amountKz: 10000 } });
    record('AE04-M58-01', 'M58', 'Sync móvel offline idempotente e bloqueio de pagamento offline (403)', mobBoot.ok && mobOk.status === 201 && mobDup.json?.duplicatePrevented === true && mobBad.status === 403, { mobBad: mobBad.status });

    // 9. M59 Marketplace 7 states + RBAC + external creator isolation + settlement
    const lst = await req(apiBase, alfaAdmin, 'POST', '/api/v1/marketplace/listings', { title: 'Auditor Fiscal Angola', category: 'Fiscalidade', summary: 'Revisão IVA/IRT', monthlyPriceCentimos: 12000000 });
    const lstId = lst.json?.id;
    const opPubTry = await req(apiBase, alfaOp, 'POST', `/api/v1/marketplace/listings/${lstId}/transition`, { targetStatus: 'PUBLICADO' });
    await req(apiBase, alfaAdmin, 'POST', `/api/v1/marketplace/listings/${lstId}/transition`, { targetStatus: 'EM_VALIDACAO' });
    await req(apiBase, alfaAdmin, 'POST', `/api/v1/marketplace/listings/${lstId}/transition`, { targetStatus: 'APROVADO', qualityScore: 88 });
    const pub = await req(apiBase, alfaAdmin, 'POST', `/api/v1/marketplace/listings/${lstId}/transition`, { targetStatus: 'PUBLICADO' });
    const setl = await req(apiBase, alfaAdmin, 'POST', `/api/v1/marketplace/listings/${lstId}/settlement`, { referencePeriod: '2026-12' });
    const extBank = await req(apiBase, extCreator, 'GET', '/api/v1/integrations/banking');
    record('AE04-M59-01', 'M59', 'Marketplace fluxo RASCUNHO→PUBLICADO, RBAC (403), comissão 30/70 e criador externo isolado', opPubTry.status === 403 && pub.json?.status === 'PUBLICADO' && Number(setl.json?.commission_centimos) === 3600000 && Number(setl.json?.creator_net_centimos) === 8400000 && (extBank.json?.paymentOrders || []).length === 0, { opPubTry: opPubTry.status, extOrders: (extBank.json?.paymentOrders || []).length });

    // 10. RBAC negative sweep + RLS Beta isolation
    const r1 = await req(apiBase, alfaOp, 'POST', '/api/v1/integrations/connectors/google_workspace/credentials', { authType: 'OAUTH2', secretValue: '123456789' });
    const r2 = await req(apiBase, alfaOp, 'POST', '/api/v1/integrations/connectors/google_workspace/toggle', { operation: 'gmail.search', enabled: false });
    const r3 = await req(apiBase, alfaOp, 'POST', `/api/v1/integrations/erp/proposals/${pProp.json?.proposal?.id}/approve`, {});
    const r4 = await req(apiBase, alfaOp, 'POST', '/api/v1/commerce/subscription', { planCode: 'ENTERPRISE', status: 'ACTIVE' });
    const r5 = await req(apiBase, alfaOp, 'POST', `/api/v1/product/interviews/${ivId}/lifecycle`, { action: 'TERMINATE' });
    record('AE04-RBAC-01', 'RBAC', 'OPERATOR bloqueado (403) em cofre, toggles, aprovação ERP, subscrição e termo de entrevista', r1.status === 403 && r2.status === 403 && r3.status === 403 && r4.status === 403 && r5.status === 403, { r1: r1.status, r2: r2.status, r3: r3.status, r4: r4.status, r5: r5.status });

    const bOrders = await req(apiBase, betaAdmin, 'GET', '/api/v1/integrations/banking');
    const bCustoms = await req(apiBase, betaAdmin, 'GET', '/api/v1/product/custom-employees');
    const bInterviews = await req(apiBase, betaAdmin, 'GET', '/api/v1/product/interviews');
    record('AE04-RLS-01', 'RLS', 'Isolamento multiempresa migração 010 (Beta vê 0 registos privados da Alfa)', (bOrders.json?.paymentOrders || []).length === 0 && (bCustoms.json?.employees || []).length === 0 && (bInterviews.json?.interviews || []).length === 0, { betaOrders: (bOrders.json?.paymentOrders || []).length, betaCustoms: (bCustoms.json?.employees || []).length });

    // 11. §21 — 10 Synthetic Companies End-to-End Cycle
    const sectorSpecs = [
      { id: 'c01_contab', name: 'ContabLuanda Teste Lda', sector: 'gabinete_contabilidade', turnover: 18000000000, rev: 45000000 },
      { id: 'c02_distrib', name: 'DistribZango Teste SA', sector: 'distribuicao_grossista', turnover: 95000000000, rev: 120000000 },
      { id: 'c03_super', name: 'SuperViana Teste Lda', sector: 'supermercados', turnover: 64000000000, rev: 88000000 },
      { id: 'c04_constr', name: 'ConstrKilamba Teste SA', sector: 'construcao_civil', turnover: 140000000000, rev: 210000000 },
      { id: 'c05_escola', name: 'ColégioTalatona Teste', sector: 'instituicoes_ensino', turnover: 22000000000, rev: 32000000 },
      { id: 'c06_transp', name: 'TransLobito Teste Lda', sector: 'transportes', turnover: 41000000000, rev: 67000000 },
      { id: 'c07_salao', name: 'SalãoBellaTeste Miramar', sector: 'saloes_beleza', turnover: 6500000000, rev: 11000000 },
      { id: 'c08_serv', name: 'ServMaianga Teste Lda', sector: 'prestacao_servicos', turnover: 15000000000, rev: 29000000 },
      { id: 'c09_ind', name: 'IndBenguela Teste SA', sector: 'empresas_industriais', turnover: 220000000000, rev: 310000000 },
      { id: 'c10_tech', name: 'TechLuanda Teste Lda', sector: 'empresas_tecnologicas', turnover: 38000000000, rev: 54000000 }
    ];
    for (const sp of sectorSpecs) {
      const tok = await issueToken(apiBase, `tenant_${sp.id}`, `admin@${sp.id}.ao`, ['ADMIN', 'APPROVER']);
      const bp = await req(apiBase, tok, 'POST', '/api/v1/commerce/blueprints', {
        companyName: sp.name, sectorKey: sp.sector, activity: sp.sector, sizeTier: 'PME', employeesCount: 25, annualTurnoverCentimos: sp.turnover, selectedTier: 'PROFISSIONAL'
      });
      const bpId = bp.json?.blueprint?.id;
      const conf = await req(apiBase, tok, 'POST', `/api/v1/commerce/blueprints/${bpId}/confirm`, {});
      const ivc = await req(apiBase, tok, 'POST', '/api/v1/product/interviews', { roleKey: 'ceo_assistant', businessContext: sp.name });
      const stmt = await req(apiBase, tok, 'POST', '/api/v1/integrations/banking/statements/import', {
        bankCode: 'BAI', accountLabel: `AOA ${sp.id}`, sourceFormat: 'CSV', fileName: `${sp.id}.csv`,
        rawContent: `Data;Descricao;Valor;Ref\n2026-12-15;Recebimento ${sp.id};${sp.rev / 100},00;FT-${sp.id}`
      });
      const sub = await req(apiBase, tok, 'POST', '/api/v1/commerce/subscription', { planCode: 'PROFISSIONAL', status: 'TRIAL', monthlyFeeCentimos: 18500000, dataProvenance: 'SIMULATION' });
      const mtr = await req(apiBase, tok, 'GET', '/api/v1/commerce/metrics');
      tenCompanies.push({
        id: sp.id, name: sp.name, sector: sp.sector, blueprintId: bpId,
        confirmed: conf.json?.blueprint?.status === 'CONFIRMED_CREATED',
        interviewCreated: ivc.status === 201,
        bankImported: stmt.status === 201,
        subscriptionStatus: sub.json?.status,
        paidServicesAutoPurchased: conf.json?.blueprint?.auto_purchased_paid_services === false,
        realMrrIsZero: mtr.json?.realDbSnapshot?.activePaidMrrKz === 0
      });
    }
    record('AE04-10EMP-01', '§21', '10 empresas sintéticas independentes executaram ciclo completo (blueprint→confirmação→entrevista→banco→subscrição→métricas)', tenCompanies.length === 10 && tenCompanies.every(c => c.confirmed && c.interviewCreated && c.bankImported && c.paidServicesAutoPurchased && c.realMrrIsZero), { count: tenCompanies.length });

    // 12. §22 — Controlled Performance & Scalability Benchmark (local isolated DB!)
    const benchScales = [];
    const tenantCountTiers = [10, 50, 100, 500, 1000];
    let seededCount = 0;
    for (const target of tenantCountTiers) {
      const toAdd = target - seededCount;
      if (toAdd > 0) {
        const vals = [];
        for (let i = 0; i < toAdd; i++) {
          const idx = seededCount + i;
          vals.push(`('sub_perf_${idx}','tenant_perf_${idx}','ESSENCIAL','TRIAL',100000,6,7500000,'AOA','SIMULATION','[]'::jsonb,'bench')`);
        }
        await ownerPool.query(`INSERT INTO tenant_subscriptions_rel (id, tenant_id, plan_code, status, credits_balance, hired_employees_count, monthly_fee_centimos, currency, data_provenance, history_json, updated_by) VALUES ${vals.join(',')} ON CONFLICT DO NOTHING`);
        seededCount = target;
      }
      const lats = [];
      let errors = 0;
      const tStart = performance.now();
      const batch = Array.from({ length: 20 }, (_, i) => (async () => {
        const s = performance.now();
        const r = await req(apiBase, alfaAdmin, 'GET', `/api/v1/commerce/metrics?avgArpuKz=${150000 + i * 1000}`);
        lats.push(performance.now() - s);
        if (!r.ok) errors++;
      })());
      await Promise.all(batch);
      const durationMs = Number((performance.now() - tStart).toFixed(2));
      lats.sort((a, b) => a - b);
      const memMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
      benchScales.push({
        registeredCompaniesInDb: target,
        concurrentProbes: 20,
        durationMs,
        medianMs: percentile(lats, 50),
        p95Ms: percentile(lats, 95),
        p99Ms: percentile(lats, 99),
        errorRatePct: Number(((errors / 20) * 100).toFixed(2)),
        nodeRssMb: memMb,
        environment: 'LOCAL_ISOLATED_DOCKER_PG16'
      });
    }
    perfResults = {
      executedAt: new Date().toISOString(),
      note: 'Ensaio controlado em ambiente local isolado (Docker PG16); não substitui teste de carga em homologação Hetzner nem declara capacidade de produção.',
      scales: benchScales
    };
    record('AE04-PERF-01', '§22', 'Ensaio de escalabilidade local executado (10, 50, 100, 500 e 1 000 empresas)', benchScales.length === 5 && benchScales.every(s => s.errorRatePct === 0), { maxScale: 1000, p95At1000Ms: benchScales[4].p95Ms });

    // 13. §23 — Encrypted Backup & Isolated PG16 Restore (verifying migration 010 tables!)
    const bkp = await runBackup(ownerPool, {
      backupRootDir: backupDir,
      documentStorageDir: docDir,
      pgContainerName: pgCont,
      pgDatabase: 'ae04_db',
      pgUser: 'ae_backup_role',
      pgPassword: backupPass,
      encryptionKeyHex: backupKey,
      triggeredBy: 'ae04_backup_test'
    });
    execFileSync('docker', ['run', '-d', '--name', pgRestoreCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=ae04_restore_test', '-p', `${pgRestorePort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(restoreOwnerUrl, 60000);
    restorePool = new Pool({ connectionString: restoreOwnerUrl, max: 6 });
    restorePool.on('error', () => {});
    for (const [role, pwd] of [['ae_app_runtime', appPass], ['ae_worker_runtime', workerPass], ['ae_auditor_ro', auditorPass], ['ae_backup_role', backupPass]]) {
      await restorePool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN CREATE ROLE ${role} LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; ELSE ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; END IF; END $$;`);
    }
    await restoreBackupToIsolatedTarget({
      backupDir: bkp.backupDir,
      targetDocumentStorageDir: path.join(tmpRoot, 'docs_restored'),
      targetPgContainerName: pgRestoreCont,
      targetPgUser: 'postgres',
      targetPgDatabase: 'ae04_restore_test',
      targetPgPassword: pgPass,
      encryptionKeyHex: backupKey,
      allowIsolatedRestore: true,
      verifiedBy: 'ae04_verifier'
    });

    const rVault = await restorePool.query(`SELECT COUNT(*)::int AS c FROM integration_credentials_vault_rel`);
    const rOrders = await restorePool.query(`SELECT COUNT(*)::int AS c FROM bank_payment_orders_rel`);
    const rCustom = await restorePool.query(`SELECT COUNT(*)::int AS c FROM custom_employees_rel`);
    const rMarket = await restorePool.query(`SELECT COUNT(*)::int AS c FROM marketplace_listings_rel`);
    const rBp = await restorePool.query(`SELECT COUNT(*)::int AS c FROM digital_company_blueprints_rel`);
    record('AE04-BKP-01', '§23', 'Backup encriptado e restauro isolado preservam entidades da migração 010',
      bkp.status === 'BACKUP_COMPLETO' && rVault.rows[0].c >= 1 && rOrders.rows[0].c >= 4 && rCustom.rows[0].c >= 1 && rMarket.rows[0].c >= 1 && rBp.rows[0].c >= 10,
      { status: bkp.status, vault: rVault.rows[0].c, orders: rOrders.rows[0].c, custom: rCustom.rows[0].c, market: rMarket.rows[0].c, blueprints: rBp.rows[0].c }
    );

    const passed = tests.filter(t => t.passed).length;
    const output = {
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      environment: 'TEST_DOCKER_PG16_LEAST_PRIVILEGE_AE_APP_RUNTIME',
      paidAiCostKz: '0,00 Kz',
      summary: { total: tests.length, passed, failed: tests.length - passed },
      bankingRecoveryProof,
      tenCompanies,
      perfResults,
      tests
    };
    fs.writeFileSync(path.join(RES_DIR, 'backend_ae04_results.json'), JSON.stringify(output, null, 2));
    console.log(`\nAE-04 BACKEND SUMMARY: ${passed}/${tests.length} PASSED`);
    if (passed !== tests.length) process.exitCode = 1;
  } finally {
    await stopProc(apiProc);
    if (ownerPool) await ownerPool.end().catch(() => {});
    if (restorePool) await restorePool.end().catch(() => {});
    try { execFileSync('docker', ['rm', '-f', pgCont], { stdio: 'ignore' }); } catch {}
    try { execFileSync('docker', ['rm', '-f', pgRestoreCont], { stdio: 'ignore' }); } catch {}
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
}

main().catch(err => {
  console.error('[AE04_BE_FATAL]', err);
  process.exit(1);
});
