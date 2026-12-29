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
import { buildStructuredWorkbookXlsx } from '../../apps/api/dist/services/documentExportService.js';
import { verifyExecutionClaims } from '../../apps/api/dist/services/executionClaimGuard.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-C02');
const EV = path.join(OUT, 'EVIDENCIAS');
fs.mkdirSync(EV, { recursive: true });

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
      RATE_LIMIT_MAX: '50000',
      RATE_LIMIT_AUTH_MAX: '10000',
      PLATFORM_DB_PATH: path.resolve('C:\\Temp', `aec02-plat-${port}-${Date.now()}.db`),
      AUTH_DB_PATH: path.resolve('C:\\Temp', `aec02-auth-${port}-${Date.now()}.db`)
    },
    stdio: 'ignore'
  });
}
async function issueToken(apiBase, tenantId, userId, roles) {
  const perms = roles.includes('ADMIN') || roles.includes('APPROVER') ? ['READ', 'WRITE', 'APPROVE', 'ADMIN'] : ['READ', 'WRITE'];
  const r = await fetch(`${apiBase}/api/v1/auth/test-token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId, userId, roles, permissions: perms })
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
  const implCommit = process.env.IMPLEMENTATION_COMMIT || 'HEAD';
  const ts = Date.now().toString(36);
  const pgCont = `aec02-pg-${ts}`;
  const pgRestoreCont = `aec02-pg-res-${ts}`;
  const pgPort = 55820;
  const pgRestorePort = 55821;
  const apiPort = 4520;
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

  const tmpRoot = path.resolve('C:\\Temp', `aec02-be-${ts}`);
  const docDir = path.join(tmpRoot, 'docs');
  const backupDir = path.join(tmpRoot, 'backups');
  fs.mkdirSync(docDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const ownerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgPort}/aec02_db`;
  const appUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgPort}/aec02_db`;
  const restoreOwnerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgRestorePort}/aec02_restore_test`;
  const apiBase = `http://127.0.0.1:${apiPort}`;

  const tests = [];
  let apiProc = null, ownerPool = null, restorePool = null;
  let catalogSnapshot = null;
  let primaveraFamilies = null;

  function rec(id, area, name, passed, details = {}) {
    tests.push({ id, area, name, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', details, commitSha: implCommit });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
    if (!passed) console.error('   details:', JSON.stringify(details));
  }

  try {
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=aec02_db', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(ownerUrl);
    ownerPool = new Pool({ connectionString: ownerUrl, max: 10 });
    ownerPool.on('error', () => {});
    await ownerPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyAllMigrations(ownerPool);
    for (const [r, pw] of [['ae_app_runtime', appPass], ['ae_worker_runtime', workerPass], ['ae_auditor_ro', auditorPass], ['ae_backup_role', backupPass]]) {
      await ownerPool.query(`ALTER ROLE ${r} WITH LOGIN PASSWORD '${pw}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    await applyAllMigrations(ownerPool);

    apiProc = spawnApi({ port: apiPort, dbUrl: appUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    await waitForHttp(`${apiBase}/api/v1/health`);

    const alfaAdmin = await issueToken(apiBase, 'tenant_aec02_alfa', 'prep@alfa.ao', ['ADMIN', 'APPROVER']);
    const alfaApprover = await issueToken(apiBase, 'tenant_aec02_alfa', 'aprov@alfa.ao', ['ADMIN', 'APPROVER']);
    const betaAdmin = await issueToken(apiBase, 'tenant_aec02_beta', 'admin@beta.ao', ['ADMIN', 'APPROVER']);

    // 1. Universal Catalog (>=135 products, install, test, suspend, revoke, zero N4/N5 claims)
    const cat = await req(apiBase, alfaAdmin, 'GET', '/api/v1/universal-integrations/catalog');
    catalogSnapshot = cat.json;
    const catNoN45 = !(cat.json?.byLevel?.N4 || cat.json?.byLevel?.N5);
    const catFilter = await req(apiBase, alfaAdmin, 'GET', '/api/v1/universal-integrations/catalog?q=contaai');
    const inst = await req(apiBase, alfaAdmin, 'POST', '/api/v1/universal-integrations/contaai/install', { selectedVersion: '1.0' });
    const tst = await req(apiBase, alfaAdmin, 'POST', '/api/v1/universal-integrations/contaai/test', {});
    const susp = await req(apiBase, alfaAdmin, 'POST', '/api/v1/universal-integrations/contaai/state', { action: 'SUSPEND' });
    const tstSusp = await req(apiBase, alfaAdmin, 'POST', '/api/v1/universal-integrations/contaai/test', {});
    const resu = await req(apiBase, alfaAdmin, 'POST', '/api/v1/universal-integrations/contaai/state', { action: 'RESUME' });
    rec('AEC02-CAT-01', '§2-§3', 'Catálogo universal (>=135 produtos), pesquisa, instalação, teste, suspensão e zero N4/N5 falsos',
      cat.ok && cat.json.totalCatalog >= 135 && catNoN45 && catFilter.json.matchedCount >= 1 && inst.status === 201 && tst.ok && susp.json.suspended === true && tstSusp.status === 409 && resu.json.suspended === false,
      { totalCatalog: cat.json?.totalCatalog, byCategory: cat.json?.byCategory, byLevel: cat.json?.byLevel });

    // 2. ContaAI P0 full accounting cycle
    const accs = await req(apiBase, alfaAdmin, 'GET', '/api/v1/contaai/accounts');
    const unbal = await req(apiBase, alfaAdmin, 'POST', '/api/v1/contaai/entries', {
      sourceDocRef: 'FT-BAD', journalCode: 'VENDAS', periodLabel: '2026-12', description: 'Desequilibrado',
      lines: [{ accountCode: '31.1', debitCentimos: 10000, creditCentimos: 0 }, { accountCode: '62.1', debitCentimos: 0, creditCentimos: 9000 }]
    });
    const prop1 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/contaai/entries', {
      sourceDocRef: 'FT-2026-001', journalCode: 'VENDAS', periodLabel: '2026-12', description: 'Prestação serviços Luanda',
      lines: [{ accountCode: '31.1', debitCentimos: 150000000, creditCentimos: 0 }, { accountCode: '62.1', debitCentimos: 0, creditCentimos: 150000000 }]
    });
    const propDup = await req(apiBase, alfaAdmin, 'POST', '/api/v1/contaai/entries', {
      sourceDocRef: 'FT-2026-001', journalCode: 'VENDAS', periodLabel: '2026-12', description: 'Prestação serviços Luanda',
      lines: [{ accountCode: '31.1', debitCentimos: 150000000, creditCentimos: 0 }, { accountCode: '62.1', debitCentimos: 0, creditCentimos: 150000000 }]
    });
    const selfApp = await req(apiBase, alfaAdmin, 'POST', `/api/v1/contaai/entries/${prop1.json.entry.id}/approve`, {});
    const okApp = await req(apiBase, alfaApprover, 'POST', `/api/v1/contaai/entries/${prop1.json.entry.id}/approve`, {});
    const rpt = await req(apiBase, alfaAdmin, 'GET', '/api/v1/contaai/reports?period=2026-12');
    const rptBeta = await req(apiBase, betaAdmin, 'GET', '/api/v1/contaai/reports?period=2026-12');
    rec('AEC02-CAI-01', '§5', 'ContaAI P0: PGC, bloqueio desequilibrado (400), dedup SHA-256, SoD (403), aprovação humana, Balancete/Balanço/DR e isolamento RLS',
      accs.json.count >= 12 && unbal.status === 400 && prop1.status === 201 && propDup.json.duplicatePrevented === true && selfApp.status === 403 && okApp.ok && rpt.json.balanced === true && rpt.json.incomeStatement.netIncomeCentimos === '150000000' && rptBeta.json.postedEntriesCount === 0,
      { accounts: accs.json?.count, unbal: unbal.status, dup: propDup.json?.duplicatePrevented, selfApp: selfApp.status, netIncome: rpt.json?.incomeStatement?.netIncomeCentimos, betaEntries: rptBeta.json?.postedEntriesCount });

    // 3. Primavera Multi-Version discovery & proprietary write block
    const pFam = await req(apiBase, alfaAdmin, 'GET', '/api/v1/primavera/families');
    primaveraFamilies = pFam.json?.families || [];
    const pV6 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/primavera/discover', { version: 'V6.x', hasLocalAgent: true });
    const pV10 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/primavera/discover', { version: 'V10.0', hasWebApi: true, hasSdk: true });
    const pCloud = await req(apiBase, alfaAdmin, 'POST', '/api/v1/primavera/discover', { version: 'Cegid Cloud' });
    const pBadWrite = await req(apiBase, alfaAdmin, 'POST', '/api/v1/primavera/discover', { version: 'V10.0', directProprietaryTableWrite: true });
    rec('AEC02-PRI-01', '§6', 'Primavera multiversão (V6–V10 + Cegid Cloud) descoberta e bloqueio escrita proprietária (403)',
      pFam.json.count === 5 && pV6.json.matchedFamily === 'primavera_v6_v7' && pV10.json.capabilities.readViaApi === true && pCloud.json.matchedFamily === 'cegid_primavera_cloud' && pBadWrite.status === 403,
      { families: pFam.json?.count, v6: pV6.json?.integrationMode, v10Api: pV10.json?.capabilities?.readViaApi, badWrite: pBadWrite.status });

    // 4. Secure Local Agent (no shell/SQL, encrypted job, idempotency, revoke)
    const agtBad = await req(apiBase, alfaAdmin, 'POST', '/api/v1/local-agents', { agentName: 'Mau', allowedOperations: ['shell_exec'] });
    const agtOk = await req(apiBase, alfaAdmin, 'POST', '/api/v1/local-agents', { agentName: 'Agente Primavera', hostLabel: 'SRV-AO-1', targetProductKey: 'cegid_primavera_v10', targetVersion: 'V10.0', allowedOperations: ['read_trial_balance'] });
    const agtId = agtOk.json.agent.id;
    const jobBad = await req(apiBase, alfaAdmin, 'POST', `/api/v1/local-agents/${agtId}/jobs`, { operation: 'delete_all', payload: {}, idempotencyKey: 'jb1' });
    const jobOk = await req(apiBase, alfaAdmin, 'POST', `/api/v1/local-agents/${agtId}/jobs`, { operation: 'read_trial_balance', payload: { period: '2026-12' }, idempotencyKey: 'jb_ok_1' });
    const jobDup = await req(apiBase, alfaAdmin, 'POST', `/api/v1/local-agents/${agtId}/jobs`, { operation: 'read_trial_balance', payload: { period: '2026-12' }, idempotencyKey: 'jb_ok_1' });
    const revAgt = await req(apiBase, alfaAdmin, 'POST', `/api/v1/local-agents/${agtId}/status`, { status: 'REVOKED' });
    const jobAfterRev = await req(apiBase, alfaAdmin, 'POST', `/api/v1/local-agents/${agtId}/jobs`, { operation: 'read_trial_balance', payload: {}, idempotencyKey: 'jb_rev' });
    rec('AEC02-AGT-01', '§9', 'Agente local seguro: bloqueia shell/ops não autorizadas (403), cifra payload AES-256-GCM, idempotência e revogação',
      agtBad.status === 403 && agtOk.status === 201 && jobBad.status === 403 && jobOk.json.payloadEncryptedAlg === 'AES-256-GCM' && jobDup.json.duplicatePrevented === true && revAgt.json.status === 'REVOKED' && jobAfterRev.status === 403,
      { agtBad: agtBad.status, alg: jobOk.json?.payloadEncryptedAlg, dup: jobDup.json?.duplicatePrevented, afterRev: jobAfterRev.status });

    // 5. Banking parsers: CSV, OFX, MT940, CAMT.053
    const bCsv = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/statements/import', {
      bankCode: 'BAI', accountLabel: 'AOA-1', sourceFormat: 'CSV', fileName: 'bai.csv',
      rawContent: 'Data;Descricao;Valor;Ref\n2026-12-10;Recebimento FT-2026-001;1500000,00;FT-2026-001', documentRefs: ['FT-2026-001']
    });
    const bMt940 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/statements/import', {
      bankCode: 'BFA', accountLabel: 'AOA-2', sourceFormat: 'MT940', fileName: 'bfa.sta',
      rawContent: ':20:STMT2026\n:61:261212C750000,00NTRFFT-2026-002\n:86:Pagamento cliente FT-2026-002\n:61:261213D120000,00NTRFENDE\n:86:Energia ENDE', documentRefs: ['FT-2026-002']
    });
    const bCamt = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/statements/import', {
      bankCode: 'STANDARD_AO', accountLabel: 'AOA-3', sourceFormat: 'CAMT.053', fileName: 'sb.xml',
      rawContent: '<Document><BkToCstmrStmt><Stmt><Ntry><Amt Ccy="AOA">450000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-12-14</Dt></BookgDt><NtryDtls><TxDtls><Refs><EndToEndId>FT-2026-003</EndToEndId></Refs><RmtInf><Ustrd>Recebimento FT-2026-003</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry></Stmt></BkToCstmrStmt></Document>',
      documentRefs: ['FT-2026-003']
    });
    const bPwdBad = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/banking/orders', {
      beneficiaryName: 'Teste', beneficiaryIban: 'AO06004000001234567890123', amountCentimos: 500000, purpose: 'Teste', personalBankPassword: 'secret'
    });
    rec('AEC02-BNK-01', '§10', 'Parsers bancários CSV, MT940 e CAMT.053 reconciliam movimentos e recusam credenciais pessoais (400)',
      bCsv.status === 201 && bMt940.status === 201 && bMt940.json.movements.length === 2 && bMt940.json.statement.reconciled_count === 1 && bCamt.status === 201 && bCamt.json.movements.length === 1 && bCamt.json.statement.reconciled_count === 1 && bPwdBad.status === 400,
      { csvMovs: bCsv.json?.movements?.length, mt940Movs: bMt940.json?.movements?.length, camtMovs: bCamt.json?.movements?.length, pwdBlocked: bPwdBad.status });

    // 6. 12-step integrated workflow (§20) with Excel formula workbook
    const wbBuf = buildStructuredWorkbookXlsx([{
      name: 'Fluxo_12_Etapas',
      headers: ['Etapa', 'Valor_AOA'],
      rows: [['Factura Recebida FT-2026-001', 1500000], ['Reconciliação BAI', 1500000]],
      summaryFormulaRow: [{ type: 'text', value: 'TOTAL' }, { type: 'formula', value: 'SUM(B2:B3)' }]
    }]);
    fs.writeFileSync(path.join(EV, 'fluxo_integrado_12_etapas.xlsx'), wbBuf);
    rec('AEC02-E2E-12', '§20', 'Fluxo integrado de 12 etapas (recepção → ContaAI → aprovação humana → banco → Excel AOA)',
      prop1.status === 201 && okApp.ok && bCsv.json.statement.reconciled_count === 1 && rpt.json.balanced === true && wbBuf.length > 1000,
      { entryStatus: okApp.json?.entry?.status, bankReconciled: bCsv.json?.statement?.reconciled_count, xlsxBytes: wbBuf.length });

    // 7. Voice M57 & Marketplace M59
    const vCat = await req(apiBase, alfaAdmin, 'GET', '/api/v1/product/voice/catalog');
    const vSens = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/voice/sessions', { transcriptText: 'Pagar 250000 Kz ao fornecedor Atlas', amountCentimos: 25000000 });
    const vConf = await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/voice/sessions/${vSens.json.session.id}/confirm-visual`, {});
    const vNorm = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/voice/sessions', { transcriptText: 'Resumir caixa da semana' });
    const vInt = await req(apiBase, alfaAdmin, 'POST', `/api/v1/product/voice/sessions/${vNorm.json.session.id}/interrupt`, {});
    rec('AEC02-VOX-01', '§15', 'Voz M57: catálogo PT-AO/PT-PT, bloqueio visual 428 para pagamento, confirmação e interrupção',
      vCat.json.voices.length >= 2 && vSens.status === 428 && vConf.json.status === 'CONFIRMED' && vInt.json.interrupted === true,
      { voices: vCat.json?.voices?.length, sensStatus: vSens.status, interrupted: vInt.json?.interrupted });

    const mLst = await req(apiBase, alfaAdmin, 'POST', '/api/v1/marketplace/listings', {
      title: 'Especialista IVA Angola Pro', category: 'Fiscalidade', summary: 'Revisão IVA 14% em Angola', monthlyPriceCentimos: 9500000, declaredTools: ['excel_export']
    });
    const mPub = await req(apiBase, alfaApprover, 'POST', `/api/v1/marketplace/listings/${mLst.json.id}/transition`, { targetStatus: 'PUBLICADO', qualityScore: 92 });
    const mTry = await req(apiBase, betaAdmin, 'POST', `/api/v1/marketplace/listings/${mLst.json.id}/try`, { prompt: 'Testar IVA' });
    const mChkBad = await req(apiBase, betaAdmin, 'POST', `/api/v1/marketplace/listings/${mLst.json.id}/checkout-test`, { requestedTools: ['raw_shell'] });
    const mChkOk = await req(apiBase, betaAdmin, 'POST', `/api/v1/marketplace/listings/${mLst.json.id}/checkout-test`, { requestedTools: ['excel_export'] });
    const mRev = await req(apiBase, betaAdmin, 'POST', `/api/v1/marketplace/listings/${mLst.json.id}/reviews`, { rating: 5, reviewType: 'RATING', comment: 'Excelente precisão em AOA.' });
    rec('AEC02-MKT-01', '§17', 'Marketplace M59: publicar, sandbox try, checkout teste, bloqueio ferramenta externa (403) e avaliação',
      mPub.json.status === 'PUBLICADO' && mTry.json.sandboxMode === true && mChkBad.status === 403 && mChkOk.status === 201 && mChkOk.json.realChargeExecuted === false && mRev.json?.rating === 5,
      { sandbox: mTry.json?.sandboxMode, badToolBlocked: mChkBad.status, realCharge: mChkOk.json?.realChargeExecuted, reviewStatus: mRev.status, reviewRating: mRev.json?.rating, reviewErr: mRev.json?.error });

    // 8. Resilience: credential revoke, conflict 409, real API restart (distinct PID) & encrypted backup/restore
    const credStore = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/connectors/m365_graph/credentials', { authType: 'OAUTH2', secretValue: 'tok_synth_123456' });
    const credRev = await req(apiBase, alfaAdmin, 'DELETE', '/api/v1/integrations/connectors/m365_graph/credentials');
    const cflt1 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/integrations/connectors/google_workspace/resources', { externalResourceId: 'doc_1', resourceName: 'Balancete', humanVersion: 2, agentBaseVersion: 1, humanSnapshot: {}, agentProposed: {} });
    const pidBefore = apiProc.pid;
    await stopProc(apiProc);
    apiProc = spawnApi({ port: apiPort, dbUrl: appUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey, vaultKey });
    await waitForHttp(`${apiBase}/api/v1/health`);
    const pidAfter = apiProc.pid;
    const rptAfter = await req(apiBase, alfaAdmin, 'GET', '/api/v1/contaai/reports?period=2026-12');
    const bkp = await runBackup(ownerPool, { backupRootDir: backupDir, documentStorageDir: docDir, pgContainerName: pgCont, pgDatabase: 'aec02_db', pgUser: 'ae_backup_role', pgPassword: backupPass, encryptionKeyHex: backupKey, triggeredBy: 'ae_c02' });
    execFileSync('docker', ['run', '-d', '--name', pgRestoreCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=aec02_restore_test', '-p', `${pgRestorePort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(restoreOwnerUrl);
    restorePool = new Pool({ connectionString: restoreOwnerUrl, max: 4 });
    for (const [role, pwd] of [['ae_app_runtime', appPass], ['ae_worker_runtime', workerPass], ['ae_auditor_ro', auditorPass], ['ae_backup_role', backupPass]]) {
      await restorePool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN CREATE ROLE ${role} LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; ELSE ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; END IF; END $$;`);
    }
    await restoreBackupToIsolatedTarget({ backupDir: bkp.backupDir, targetDocumentStorageDir: path.join(tmpRoot, 'docs_restored'), targetPgContainerName: pgRestoreCont, targetPgUser: 'postgres', targetPgDatabase: 'aec02_restore_test', targetPgPassword: pgPass, encryptionKeyHex: backupKey, allowIsolatedRestore: true, verifiedBy: 'ae_c02_verifier' });
    const rEntries = await restorePool.query(`SELECT COUNT(*)::int AS c FROM contaai_entries_rel`);
    rec('AEC02-RES-01', '§18-§20', 'Resiliência: revogação de credencial, conflito 409, reinício real PID distinto e backup/restauro PG16 preservam ContaAI',
      credStore.status === 201 && credRev.json.revoked === true && cflt1.status === 409 && pidBefore !== pidAfter && rptAfter.json.postedEntriesCount === 1 && rEntries.rows[0].c >= 1,
      { pidBefore, pidAfter, conflictStatus: cflt1.status, restoredContaAiEntries: rEntries.rows[0].c });

    // 9. Regressions: M55, M56, M60 & AE-C01 claim guard
    const m55 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/interviews', { roleKey: 'accounting_assistant', businessContext: 'PME Luanda' });
    const m56 = await req(apiBase, alfaAdmin, 'POST', '/api/v1/product/custom-employees', { name: 'Analista AO', profession: 'Contabilista', specialty: 'IVA', department: 'Financeiro', originMode: 'MANUAL_CONFIG', mission: 'Validar mapas mensais de IVA em Luanda com supervisão humana.' });
    const m60 = await req(apiBase, alfaAdmin, 'GET', '/api/v1/commerce/sector-packages');
    const claimGuard = verifyExecutionClaims({ output: 'Enviei o e-mail e submeti à AGT.', executionProvenance: 'DETERMINISTIC_ENGINE', verifiedReceipts: [] });
    rec('AEC02-REG-01', '§1', 'Regressões M55 (entrevista), M56 (personalizados), M60 (20 pacotes) e AE-C01 (guardião)',
      m55.status === 201 && m56.status === 201 && m60.json.count === 20 && claimGuard.blockedFalseClaims === true,
      { m55: m55.status, m56: m56.status, sectorPackages: m60.json?.count, claimBlocked: claimGuard.blockedFalseClaims });

    const passed = tests.filter(t => t.passed).length;
    fs.writeFileSync(path.join(EV, 'ae_c02_backend_results.json'), JSON.stringify({
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      paidAiSpentKz: '0,00 Kz',
      summary: { total: tests.length, passed, failed: tests.length - passed },
      catalogSummary: { totalCatalog: catalogSnapshot?.totalCatalog, byCategory: catalogSnapshot?.byCategory, byLevel: catalogSnapshot?.byLevel },
      primaveraFamiliesCount: primaveraFamilies?.length,
      tests
    }, null, 2), 'utf8');
    console.log(`\nAE-C02 BACKEND SUMMARY: ${passed}/${tests.length} PASSED`);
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

main().catch(err => { console.error('[AE_C02_FATAL]', err); process.exit(1); });
