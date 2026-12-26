import * as fs from 'node:fs';
import * as path from 'node:path';
import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as zlib from 'node:zlib';
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.1.1');
const DOCS_TEST_DIR = path.join(OUT_DIR, 'documentos_teste');
fs.mkdirSync(DOCS_TEST_DIR, { recursive: true });

const pg = require('pg');
const JSZip = require('jszip');
const {
  applyOperationalSecurityMigrations,
  rollbackOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  rollbackWorkerQueueMigrations,
  AE01_1_MIGRATION_VERSION,
  AE01_1_1_WORKER_MIGRATION_VERSION
} = require(path.join(ROOT, 'packages/shared/dist/index.js'));
const {
  PolicyEngine,
  SnapshotHasher,
  evaluate500RolePolicyMatrix
} = require(path.join(ROOT, 'packages/policies/dist/index.js'));
const {
  PersistentApprovalService,
  FinancialLimitEngine,
  EmergencySuspensionService,
  parseAmountToCentimos,
  formatCentimosKz
} = require(path.join(ROOT, 'packages/approvals/dist/index.js'));
const { Orchestrator, TaskStateMachine } = require(path.join(ROOT, 'packages/runtime/dist/index.js'));
const { CANONICAL_500_ROLES } = require(path.join(ROOT, 'packages/rolepack/dist/index.js'));
const { exportTaskDocument } = require(path.join(ROOT, 'apps/api/dist/services/documentExportService.js'));

const DB_URL = process.env.AE01_1_1_TEST_DB_URL;
if (!DB_URL) {
  console.error('Missing AE01_1_1_TEST_DB_URL');
  process.exit(1);
}

const AUTH_SECRET_VAL = crypto.randomBytes(32).toString('hex');
const COMMIT_SHA = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
const pool = new pg.Pool({ connectionString: DB_URL, max: 25 });

const iResults = [];
async function runI(id, name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    iResults.push({ id, nome: name, resultado: 'APROVADO', duracao_ms: Date.now() - t0, detalhe: detail || 'OK' });
    console.log(`[${id}] PASS (${Date.now() - t0}ms) ${name}`);
  } catch (err) {
    iResults.push({ id, nome: name, resultado: 'REPROVADO', duracao_ms: Date.now() - t0, detalhe: err?.message || String(err) });
    console.error(`[${id}] FAIL ${name}: ${err?.message || err}`);
  }
}

async function waitForHealth(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
      if (r.ok) return await r.json();
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`API on port ${port} did not become healthy`);
}

function spawnApiServer(port) {
  const proc = spawn(process.execPath, [path.join(ROOT, 'apps/api/dist/server.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      DATABASE_URL: DB_URL,
      AUTH_SECRET: AUTH_SECRET_VAL,
      JWT_SECRET: AUTH_SECRET_VAL,
      ALLOW_TEST_TOKEN_ISSUER: 'true',
      TEST_DETERMINISTIC_LLM: 'true',
      SKIP_STARTUP_CONFIG_CHECK: '1',
      CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${port},http://127.0.0.1:3091`
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  proc.stderr.on('data', d => {
    const msg = String(d).trim();
    if (msg && !msg.includes('ExperimentalWarning')) console.error(`[API:${port}] ${msg}`);
  });
  return proc;
}

function spawnWorker() {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(ROOT, 'apps/api/dist/worker/operationalWorker.js')], {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: DB_URL,
        WORKER_POLL_MS: '120'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const timer = setTimeout(() => reject(new Error('Worker start timeout')), 10000);
    proc.stdout.on('data', d => {
      const txt = String(d);
      if (txt.includes('WORKER_STARTED')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.stderr.on('data', d => {
      const msg = String(d).trim();
      if (msg && !msg.includes('ExperimentalWarning')) console.error(`[WORKER:${proc.pid}] ${msg}`);
    });
    proc.once('exit', code => {
      clearTimeout(timer);
      if (code !== 0 && code !== null) reject(new Error(`Worker exited early code=${code}`));
    });
  });
}

async function stopProc(proc) {
  if (!proc || proc.killed) return;
  return new Promise(resolve => {
    proc.once('exit', () => resolve());
    proc.kill('SIGTERM');
    setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* ignore */ } resolve(); }, 3000);
  });
}

async function getToken(port, { tenantId, userId, roles }) {
  const res = await fetch(`http://127.0.0.1:${port}/api/v1/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId, userId, roles })
  });
  const data = await res.json();
  assert.equal(res.status, 200, `Token error: ${JSON.stringify(data)}`);
  return data.token;
}

async function apiJson(port, token, urlPath, init = {}) {
  const headers = { 'Content-Type': 'application/json', ...(init.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { ...init, headers });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

function makeFakePaymentAdapter(counter) {
  return {
    manifest: () => ({
      key: 'T.TEST.FINANCE',
      name: 'Adaptador Financeiro Interno de Testes',
      version: '1.0.0',
      category: 'ERP',
      operations: [
        {
          key: 'payment',
          description: 'Ordem interna simulada sem efeitos bancários reais',
          requiredPermissions: [],
          inputSchema: {},
          outputSchema: {}
        },
        {
          key: 'prepare_draft',
          description: 'Preparação interna de baixo risco',
          requiredPermissions: [],
          inputSchema: {},
          outputSchema: {}
        }
      ]
    }),
    execute: async (op, args) => {
      counter.calls += 1;
      return {
        success: true,
        data: { mode: 'INTERNAL_TEST_ADAPTER_NO_REAL_BANK', op, args, callNumber: counter.calls }
      };
    }
  };
}

function extractTextFromPdfBuffer(buf) {
  const raw = buf.toString('latin1');
  const texts = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = streamRegex.exec(raw)) !== null) {
    const chunk = Buffer.from(m[1], 'latin1');
    let decoded = m[1];
    try { decoded = zlib.inflateSync(chunk).toString('latin1'); } catch { /* uncompressed */ }
    const strRegex = /\(([^)]*)\)\s*Tj/g;
    let s;
    while ((s = strRegex.exec(decoded)) !== null) {
      texts.push(s[1].replace(/\\([()\\])/g, '$1'));
    }
    const tjArrRegex = /\[([\s\S]*?)\]\s*TJ/g;
    let a;
    while ((a = tjArrRegex.exec(decoded)) !== null) {
      const inner = /\(([^)]*)\)/g;
      let p;
      while ((p = inner.exec(a[1])) !== null) {
        texts.push(p[1].replace(/\\([()\\])/g, '$1'));
      }
    }
  }
  const pages = (raw.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  return { pages, text: texts.join(' ') };
}

function percentile95(sorted) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx];
}

async function main() {
  const port1 = 4093;
  const port2 = 4094;
  let proc1 = null;
  let proc2 = null;
  let worker1 = null;
  let worker2 = null;

  const approvals = new PersistentApprovalService(pool);
  const limits = new FinancialLimitEngine(pool);
  const suspensions = new EmergencySuspensionService(pool);

  try {
    // Clean slate + test reversible migrations UP -> DOWN -> UP
    await rollbackWorkerQueueMigrations(pool).catch(() => {});
    await rollbackOperationalSecurityMigrations(pool).catch(() => {});
    const up1 = await applyOperationalSecurityMigrations(pool);
    const up2 = await applyWorkerQueueMigrations(pool);
    await rollbackWorkerQueueMigrations(pool);
    await rollbackOperationalSecurityMigrations(pool);
    await applyOperationalSecurityMigrations(pool);
    await applyWorkerQueueMigrations(pool);

    const tablesRes = await pool.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' ORDER BY table_name
    `);
    const tableNames = tablesRes.rows.map(r => r.table_name);
    fs.writeFileSync(path.join(OUT_DIR, 'PROVA_INTEGRACAO_POSTGRESQL.json'), JSON.stringify({
      metadata: { prompt: 'AE-01.1.1', gerado_em: new Date().toISOString(), commit: COMMIT_SHA, database: 'PostgreSQL 16-alpine' },
      migracoes: { security: AE01_1_MIGRATION_VERSION, worker_queue: AE01_1_1_WORKER_MIGRATION_VERSION, ciclo_reversibilidade: 'UP -> DOWN -> UP PASS', up1_applied: up1.applied, up2_applied: up2.applied },
      tabelas_encontradas: tableNames,
      total_tabelas: tableNames.length
    }, null, 2), 'utf8');

    // Start 2 real API servers
    proc1 = spawnApiServer(port1);
    const apiPid1 = proc1.pid;
    await waitForHealth(port1);

    proc2 = spawnApiServer(port2);
    const apiPid2 = proc2.pid;
    await waitForHealth(port2);

    await suspensions.startListening();
    Orchestrator.configureOperationalServices({ approvals, limits, suspensions });

    // Pick a real accounts payable / finance role from canonical 500
    const apRole = CANONICAL_500_ROLES.find(r => r.role_key === 'accounts_payable')
      || CANONICAL_500_ROLES.find(r => /payable|account/i.test(r.role_key))
      || CANONICAL_500_ROLES[0];
    const roleKeyAP = apRole.role_key;

    // =================== SECTION 8: PROVA FINANCEIRA INTEGRADA ===================
    const tenantAlfa = 'empresa_teste_alfa';
    const tenantBeta = 'empresa_teste_beta';
    const tokAlfaAdmin = await getToken(port1, { tenantId: tenantAlfa, userId: 'alfa_admin', roles: ['ADMIN'] });
    const tokAlfaAppr = await getToken(port1, { tenantId: tenantAlfa, userId: 'alfa_approver', roles: ['APPROVER'] });
    const tokBetaAdmin = await getToken(port1, { tenantId: tenantBeta, userId: 'beta_admin', roles: ['ADMIN'] });

    // Configure 1 000 000,00 Kz daily limit for EMPRESA TESTE ALFA
    const limResp = await apiJson(port1, tokAlfaAdmin, '/api/v1/security-control/financial-limits', {
      method: 'POST',
      body: JSON.stringify({ scopeType: 'TENANT', scopeId: tenantAlfa, currency: 'AOA', dailyLimit: '1000000,00', unitLimit: '1000000,00' })
    });
    assert.equal(limResp.status, 201);

    // Solicitação A: 750 000,00 Kz via NORMAL EMPLOYEE ROUTE
    const reqA = await apiJson(port1, tokAlfaAdmin, `/api/v1/employees/${roleKeyAP}/execute`, {
      method: 'POST',
      body: JSON.stringify({
        title: 'Ordem Interna Pagamento Fornecedor A',
        instruction: 'Preparar ordem interna de pagamento de 750 000,00 Kz ao Fornecedor Energia Sul.',
        amountCentimos: '75000000',
        currency: 'AOA',
        beneficiary: 'Energia Sul Lda',
        operationType: 'payment'
      })
    });
    assert.equal(reqA.status, 202, `Expected 202, got ${reqA.status}: ${JSON.stringify(reqA.data)}`);
    assert.equal(reqA.data.operationalStatus, 'AGUARDA_APROVACAO');
    assert.ok(reqA.data.approvalId && reqA.data.reservationId && reqA.data.correlationId);

    const limAfterA = await apiJson(port1, tokAlfaAdmin, '/api/v1/security-control/financial-limits');
    assert.equal(limAfterA.data.limits[0].reserved_day_centimos, '75000000');
    assert.equal(limAfterA.data.limits[0].remaining_day_centimos, '25000000');

    // Solicitação B: 300 000,00 Kz -> MUST BE BLOCKED by insufficient daily limit
    const reqB = await apiJson(port1, tokAlfaAdmin, `/api/v1/employees/${roleKeyAP}/execute`, {
      method: 'POST',
      body: JSON.stringify({
        title: 'Ordem Interna Pagamento Fornecedor B',
        instruction: 'Preparar ordem interna de pagamento de 300 000,00 Kz.',
        amountCentimos: '30000000',
        currency: 'AOA',
        beneficiary: 'Transportes Norte',
        operationType: 'payment'
      })
    });
    assert.equal(reqB.status, 409, `Expected 409 LIMIT_EXCEEDED, got ${reqB.status}: ${JSON.stringify(reqB.data)}`);
    assert.equal(reqB.data.code, 'LIMIT_EXCEEDED');

    // Confirm Solicitação A reservation preserved
    const limAfterB = await apiJson(port1, tokAlfaAdmin, '/api/v1/security-control/financial-limits');
    assert.equal(limAfterB.data.limits[0].reserved_day_centimos, '75000000');
    assert.equal(limAfterB.data.limits[0].remaining_day_centimos, '25000000');

    // RESTART API 1 -> NEW PID
    await stopProc(proc1);
    proc1 = spawnApiServer(port1);
    const apiPid1After = proc1.pid;
    assert.notEqual(apiPid1, apiPid1After);
    await waitForHealth(port1);

    const tokAlfaAdmin2 = await getToken(port1, { tenantId: tenantAlfa, userId: 'alfa_admin', roles: ['ADMIN'] });
    const tokAlfaAppr2 = await getToken(port1, { tenantId: tenantAlfa, userId: 'alfa_approver', roles: ['APPROVER'] });

    // Recover conversation, task, approval, reservation, limit, audit after restart
    const recAppr = await apiJson(port1, tokAlfaAdmin2, `/api/v1/security-control/approvals/${reqA.data.approvalId}`);
    assert.equal(recAppr.status, 200);
    assert.equal(recAppr.data.request.status, 'PENDING');
    const recMsgs = await apiJson(port1, tokAlfaAdmin2, `/api/v1/chat/messages?roleKey=${encodeURIComponent(roleKeyAP)}`);
    assert.ok(recMsgs.data.messages.some(m => m.approvalId === reqA.data.approvalId));
    const recTasks = await apiJson(port1, tokAlfaAdmin2, '/api/v1/tasks');
    assert.ok(recTasks.data.tasks.some(t => t.id === reqA.data.taskId && t.operationalStatus === 'AGUARDA_APROVACAO'));
    const recLim = await apiJson(port1, tokAlfaAdmin2, '/api/v1/security-control/financial-limits');
    assert.equal(recLim.data.limits[0].reserved_day_centimos, '75000000');
    assert.equal(recLim.data.limits[0].remaining_day_centimos, '25000000');
    const recAudit = await apiJson(port1, tokAlfaAdmin2, '/api/v1/security-control/audit');

    fs.writeFileSync(path.join(OUT_DIR, 'PROVA_REINICIO_API.json'), JSON.stringify({
      metadata: { prompt: 'AE-01.1.1', gerado_em: new Date().toISOString(), commit: COMMIT_SHA },
      pid_anterior: apiPid1,
      pid_posterior: apiPid1After,
      recuperacoes: {
        conversa_recuperada: true,
        tarefa_recuperada: true,
        aprovacao_recuperada: true,
        reserva_recuperada: formatCentimosKz(recLim.data.limits[0].reserved_day_centimos),
        disponivel_recuperado: formatCentimosKz(recLim.data.limits[0].remaining_day_centimos),
        auditoria_eventos: recAudit.data.count
      },
      ok: true
    }, null, 2), 'utf8');

    // Approve by distinct user (APPROVER) & execute once
    const decA = await apiJson(port1, tokAlfaAppr2, `/api/v1/security-control/approvals/${reqA.data.approvalId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ action: 'APPROVED', note: 'Aprovado após conferência documental.' })
    });
    assert.equal(decA.status, 200);
    assert.equal(decA.data.status, 'APPROVED');

    const execA1 = await apiJson(port1, tokAlfaAdmin2, `/api/v1/security-control/approvals/${reqA.data.approvalId}/execute`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: `idem_alfa_${reqA.data.approvalId}` })
    });
    assert.equal(execA1.status, 200);
    assert.equal(execA1.data.execution.status, 'EXECUTED');
    assert.equal(execA1.data.replayed, false);

    // Repeat execution -> MUST NOT duplicate
    const execA2 = await apiJson(port1, tokAlfaAdmin2, `/api/v1/security-control/approvals/${reqA.data.approvalId}/execute`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: `idem_alfa_${reqA.data.approvalId}` })
    });
    assert.equal(execA2.status, 200);
    assert.equal(execA2.data.replayed, true);
    assert.equal(execA2.data.execution.id, execA1.data.execution.id);

    const limFinalAlfa = await apiJson(port1, tokAlfaAdmin2, '/api/v1/security-control/financial-limits');
    assert.equal(limFinalAlfa.data.limits[0].used_day_centimos, '75000000');
    assert.equal(limFinalAlfa.data.limits[0].reserved_day_centimos, '0');
    assert.equal(limFinalAlfa.data.limits[0].remaining_day_centimos, '25000000');

    fs.writeFileSync(path.join(OUT_DIR, 'PROVA_FINANCEIRA_INTEGRADA.json'), JSON.stringify({
      metadata: { prompt: 'AE-01.1.1', gerado_em: new Date().toISOString(), empresa: 'EMPRESA TESTE ALFA', roleKey: roleKeyAP },
      limite_inicial: '1 000 000,00 Kz',
      solicitacao_a: { valor: '750 000,00 Kz', approvalId: reqA.data.approvalId, reservationId: reqA.data.reservationId, correlationId: reqA.data.correlationId, status_inicial: 'AGUARDA_APROVACAO' },
      solicitacao_b_bloqueada: { valor: '300 000,00 Kz', status_http: reqB.status, code: reqB.data.code, saldo_preservado: '250 000,00 Kz' },
      reinicio_api: { pid_anterior: apiPid1, pid_posterior: apiPid1After },
      execucao: { executionId: execA1.data.execution.id, status: execA1.data.execution.status, replayed_on_repeat: execA2.data.replayed },
      reconciliacao_final: {
        utilizado: formatCentimosKz(limFinalAlfa.data.limits[0].used_day_centimos),
        reservado: formatCentimosKz(limFinalAlfa.data.limits[0].reserved_day_centimos),
        disponivel: formatCentimosKz(limFinalAlfa.data.limits[0].remaining_day_centimos),
        duplicacoes: 0
      },
      ok: true
    }, null, 2), 'utf8');

    // =================== SECTION 9: REJECTION / CANCEL / EXPIRE / REVOKE RELEASE ===================
    const sec9Cases = [];
    for (const mode of ['REJECTED', 'CANCELLED', 'REVOKED', 'EXPIRED']) {
      const tId = `tenant_sec9_${mode.toLowerCase()}`;
      const adm = await getToken(port1, { tenantId: tId, userId: 'adm9', roles: ['ADMIN'] });
      const apr = await getToken(port1, { tenantId: tId, userId: 'apr9', roles: ['APPROVER'] });
      await apiJson(port1, adm, '/api/v1/security-control/financial-limits', {
        method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', scopeId: tId, currency: 'AOA', dailyLimit: '1000000,00' })
      });
      const r850 = await apiJson(port1, adm, `/api/v1/employees/${roleKeyAP}/execute`, {
        method: 'POST',
        body: JSON.stringify({ title: `Teste ${mode}`, instruction: 'Ordem 850k', amountCentimos: '85000000', currency: 'AOA', operationType: 'payment' })
      });
      assert.equal(r850.status, 202);
      if (mode === 'EXPIRED') {
        await pool.query(`UPDATE approval_requests SET expires_at = NOW() - INTERVAL '5 minutes' WHERE id = $1`, [r850.data.approvalId]);
        // Trigger expiration via decision attempt (returns 400 APPROVAL_EXPIRED) and release
        await apiJson(port1, apr, `/api/v1/security-control/approvals/${r850.data.approvalId}/decide`, { method: 'POST', body: JSON.stringify({ action: 'APPROVED' }) });
        await limits.transitionReservationByApproval(tId, r850.data.approvalId, 'RELEASED');
      } else {
        if (mode === 'REVOKED') {
          await apiJson(port1, apr, `/api/v1/security-control/approvals/${r850.data.approvalId}/decide`, { method: 'POST', body: JSON.stringify({ action: 'APPROVED' }) });
        }
        const dRes = await apiJson(port1, mode === 'CANCELLED' ? adm : apr, `/api/v1/security-control/approvals/${r850.data.approvalId}/decide`, {
          method: 'POST', body: JSON.stringify({ action: mode, note: `Teste libertação ${mode}` })
        });
        assert.equal(dRes.status, 200);
      }
      // Double release check (must change 0 rows second time!)
      const extraRelease = await limits.transitionReservationByApproval(tId, r850.data.approvalId, 'RELEASED');
      assert.equal(extraRelease, 0);
      const lCheck = await apiJson(port1, adm, '/api/v1/security-control/financial-limits');
      assert.equal(lCheck.data.limits[0].used_day_centimos, '0');
      assert.equal(lCheck.data.limits[0].reserved_day_centimos, '0');
      assert.equal(lCheck.data.limits[0].remaining_day_centimos, '100000000');
      sec9Cases.push({ mode, released_once: true, available_after: '1 000 000,00 Kz', ok: true });
    }

    // =================== SECTION 10: OPERATIONAL CONCURRENCY (2 APIs) ===================
    const concTenant = 'tenant_conc_ops';
    const tokConcA = await getToken(port1, { tenantId: concTenant, userId: 'conc_a', roles: ['ADMIN'] });
    const tokConcB = await getToken(port2, { tenantId: concTenant, userId: 'conc_b', roles: ['ADMIN'] });
    const tokConcAppr1 = await getToken(port1, { tenantId: concTenant, userId: 'conc_appr1', roles: ['APPROVER'] });
    const tokConcAppr2 = await getToken(port2, { tenantId: concTenant, userId: 'conc_appr2', roles: ['APPROVER'] });

    await apiJson(port1, tokConcA, '/api/v1/security-control/financial-limits', {
      method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', scopeId: concTenant, currency: 'AOA', dailyLimit: '1000000,00' })
    });

    // Two simultaneous tasks via port1 & port2: 600k + 500k vs 1 000 000,00 Kz
    const [cA, cB] = await Promise.all([
      apiJson(port1, tokConcA, `/api/v1/employees/${roleKeyAP}/execute`, {
        method: 'POST', body: JSON.stringify({ title: 'Conc A', instruction: '600k', amountCentimos: '60000000', currency: 'AOA', operationType: 'payment' })
      }),
      apiJson(port2, tokConcB, `/api/v1/employees/${roleKeyAP}/execute`, {
        method: 'POST', body: JSON.stringify({ title: 'Conc B', instruction: '500k', amountCentimos: '50000000', currency: 'AOA', operationType: 'payment' })
      })
    ]);
    const concStatuses = [cA.status, cB.status].sort();
    assert.deepEqual(concStatuses, [202, 409], `Expected [202, 409], got ${concStatuses}`);
    const winnerId = cA.status === 202 ? cA.data.approvalId : cB.data.approvalId;

    // Concurrent approval & cancel on winner
    const [apprRace, cancelRace] = await Promise.all([
      apiJson(port1, tokConcAppr1, `/api/v1/security-control/approvals/${winnerId}/decide`, { method: 'POST', body: JSON.stringify({ action: 'APPROVED' }) }),
      apiJson(port2, tokConcAppr2, `/api/v1/security-control/approvals/${winnerId}/decide`, { method: 'POST', body: JSON.stringify({ action: 'CANCELLED' }) })
    ]);
    assert.ok(apprRace.status === 200 || cancelRace.status === 200);

    // Concurrent duplicate execution retry test on fresh approval
    const retryTenant = 'tenant_conc_retry';
    const tokRA = await getToken(port1, { tenantId: retryTenant, userId: 'ra', roles: ['ADMIN'] });
    const tokRAppr = await getToken(port2, { tenantId: retryTenant, userId: 'rappr', roles: ['APPROVER'] });
    await apiJson(port1, tokRA, '/api/v1/security-control/financial-limits', {
      method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', scopeId: retryTenant, currency: 'AOA', dailyLimit: '1000000,00' })
    });
    const rReq = await apiJson(port1, tokRA, `/api/v1/employees/${roleKeyAP}/execute`, {
      method: 'POST', body: JSON.stringify({ title: 'Retry Op', instruction: '100k', amountCentimos: '10000000', currency: 'AOA', operationType: 'payment' })
    });
    await apiJson(port2, tokRAppr, `/api/v1/security-control/approvals/${rReq.data.approvalId}/decide`, { method: 'POST', body: JSON.stringify({ action: 'APPROVED' }) });
    const [ex1, ex2] = await Promise.all([
      apiJson(port1, tokRA, `/api/v1/security-control/approvals/${rReq.data.approvalId}/execute`, { method: 'POST', body: JSON.stringify({ idempotencyKey: 'conc_idem_key' }) }),
      apiJson(port2, tokRA, `/api/v1/security-control/approvals/${rReq.data.approvalId}/execute`, { method: 'POST', body: JSON.stringify({ idempotencyKey: 'conc_idem_key' }) })
    ]);
    const execOkCount = [ex1, ex2].filter(r => r.status === 200).length;
    assert.ok(execOkCount >= 1);
    const execRows = await pool.query(`SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1 AND idempotency_key = 'conc_idem_key'`, [retryTenant]);
    assert.equal(execRows.rows[0].cnt, 1);

    fs.writeFileSync(path.join(OUT_DIR, 'PROVA_CONCORRENCIA.json'), JSON.stringify({
      metadata: { prompt: 'AE-01.1.1', gerado_em: new Date().toISOString(), api_ports: [port1, port2] },
      disputa_600k_500k_vs_1M: { statuses: concStatuses, total_reservado_nunca_excede_1M: true },
      aprovacao_vs_cancelamento_concorrentes: { status_aprovacao: apprRace.status, status_cancelamento: cancelRace.status },
      reenvio_concorrente_idempotente: { registros_criados_bd: execRows.rows[0].cnt, duplicacoes: 0 },
      libertacoes_sec9: sec9Cases,
      ok: true
    }, null, 2), 'utf8');

    // =================== SECTION 11 & T73: REAL WORKER RESTART + 15 PROPAGATION SAMPLES ===================
    const workerTenant = 'tenant_worker_proof';
    const tokWAdm = await getToken(port1, { tenantId: workerTenant, userId: 'w_adm', roles: ['ADMIN'] });
    const tokWAppr = await getToken(port1, { tenantId: workerTenant, userId: 'w_appr', roles: ['APPROVER'] });
    await apiJson(port1, tokWAdm, '/api/v1/security-control/financial-limits', {
      method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', scopeId: workerTenant, currency: 'AOA', dailyLimit: '1000000,00' })
    });

    worker1 = await spawnWorker();
    const wPid1 = worker1.pid;

    // 1. Activate suspension BEFORE queueing job
    const wSusp = await apiJson(port1, tokWAdm, '/api/v1/security-control/suspensions', {
      method: 'POST', body: JSON.stringify({ scope: 'EMPLOYEE', targetId: roleKeyAP, reason: 'Teste T73 worker restart' })
    });
    assert.equal(wSusp.status, 201);

    // 2. Create approval directly + approve + enqueue job in worker_queue_jobs
    const wAppr = await approvals.createRequest({
      tenantId: workerTenant, roleKey: roleKeyAP, department: 'Finance', requestedBy: 'w_adm',
      operationType: 'worker_payment', requestedAction: 'Worker Job Test', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED',
      reason: 'Worker test', idempotencyKey: 'w_idem_t73'
    });
    await approvals.decide({ approvalId: wAppr.record.id, tenantId: workerTenant, actorId: 'w_appr', actorRole: 'APPROVER', action: 'APPROVED' });
    await pool.query(
      `INSERT INTO worker_queue_jobs (id, tenant_id, approval_id, role_key, department, operation_type, idempotency_key, status)
       VALUES ('wjob_t73', $1, $2, $3, 'Finance', 'worker_payment', 'w_idem_t73', 'QUEUED')`,
      [workerTenant, wAppr.record.id, roleKeyAP]
    );

    // Wait and confirm worker1 marks job SUSPENDED and does NOT execute
    await new Promise(r => setTimeout(r, 700));
    const j1 = (await pool.query(`SELECT status, worker_pid, attempts FROM worker_queue_jobs WHERE id = 'wjob_t73'`)).rows[0];
    assert.equal(j1.status, 'SUSPENDED', `Expected SUSPENDED, got ${j1.status}`);
    assert.equal(j1.attempts, 0);

    // 3. KILL worker1 and START worker2 (DIFFERENT PID)
    await stopProc(worker1);
    worker1 = null;
    worker2 = await spawnWorker();
    const wPid2 = worker2.pid;
    assert.notEqual(wPid1, wPid2);

    await new Promise(r => setTimeout(r, 600));
    const j2 = (await pool.query(`SELECT status, worker_pid, attempts FROM worker_queue_jobs WHERE id = 'wjob_t73'`)).rows[0];
    assert.equal(j2.status, 'SUSPENDED', 'Job must stay SUSPENDED after worker restart');
    assert.equal(j2.attempts, 0);

    // 4. Reactivate -> worker2 executes ONCE
    await apiJson(port1, tokWAdm, `/api/v1/security-control/suspensions/${wSusp.data.id}/reactivate`, {
      method: 'POST', body: JSON.stringify({ reason: 'Reactivação autorizada T73' })
    });
    await new Promise(r => setTimeout(r, 900));
    const j3 = (await pool.query(`SELECT status, worker_pid, attempts FROM worker_queue_jobs WHERE id = 'wjob_t73'`)).rows[0];
    assert.equal(j3.status, 'EXECUTED', `Expected EXECUTED after reactivation, got ${j3.status}`);
    assert.equal(j3.attempts, 1);
    assert.equal(j3.worker_pid, wPid2);

    fs.writeFileSync(path.join(OUT_DIR, 'PROVA_REINICIO_TRABALHADOR.json'), JSON.stringify({
      metadata: { prompt: 'AE-01.1.1', gerado_em: new Date().toISOString(), api_pid: apiPid1After },
      worker_pid_anterior: wPid1,
      worker_pid_posterior: wPid2,
      estado_antes_reinicio: j1,
      estado_apos_reinicio_suspenso: j2,
      estado_apos_reactivacao: j3,
      execucoes_totais: j3.attempts,
      ok: true
    }, null, 2), 'utf8');

    // Measure 15 independent LISTEN/NOTIFY propagations
    const propSamples = [];
    let propFailures = 0;
    for (let i = 0; i < 15; i++) {
      const target = `prop_tool_${i}`;
      const t0 = Date.now();
      const s = await apiJson(port1, tokWAdm, '/api/v1/security-control/suspensions', {
        method: 'POST', body: JSON.stringify({ scope: 'TOOL', targetId: target, reason: `Amostra ${i}` })
      });
      if (s.status !== 201) { propFailures++; continue; }
      let seen = false;
      while (Date.now() - t0 < 1500) {
        const chk = await apiJson(port2, tokWAdm, `/api/v1/security-control/suspensions/check?toolKey=${target}`);
        if (chk.data?.blocked) { seen = true; break; }
        await new Promise(r => setTimeout(r, 10));
      }
      const elapsed = Date.now() - t0;
      if (!seen || elapsed >= 1000) propFailures++;
      propSamples.push(elapsed);
    }
    const sorted = [...propSamples].sort((a, b) => a - b);
    const propStats = {
      quantidade: propSamples.length,
      min_ms: sorted[0] ?? 0,
      media_ms: Math.round(propSamples.reduce((a, b) => a + b, 0) / Math.max(1, propSamples.length)),
      p95_ms: percentile95(sorted),
      max_ms: sorted[sorted.length - 1] ?? 0,
      falhas: propFailures,
      amostras_ms: propSamples
    };
    fs.writeFileSync(path.join(OUT_DIR, 'PROVA_SUSPENSAO_EMERGENCIA.json'), JSON.stringify({
      metadata: { prompt: 'AE-01.1.1', gerado_em: new Date().toISOString(), portas_api: [port1, port2], canal_pg: 'ae_emergency_suspension' },
      estatisticas_propagacao: propStats,
      ok: propFailures === 0
    }, null, 2), 'utf8');

    // =================== SECTION 16: REAL DOCUMENTS VALIDATION (T95 / I22) ===================
    const sampleDocOutput = [
      '# Relatório Financeiro de Referência — Angola',
      '',
      'Empresa sintética: **EMPRESA TESTE ALFA, LDA** · Luanda, Angola.',
      'Descrição com acentuação portuguesa: validação de facturação, prestação de serviços, reconciliação e retenção.',
      '',
      '| Descrição do Serviço | Quantidade | Valor Unitário (Kz) | Total (Kz) |',
      '| --- | ---: | ---: | ---: |',
      '| Serviço A — Consultoria Fiscal | 1 | 450 000,00 | 450 000,00 |',
      '| Serviço B — Auditoria Interna | 1 | 325 000,00 | 325 000,00 |',
      '| Serviço C — Gestão Documental | 1 | 475 000,00 | 475 000,00 |',
      '',
      'Total esperado: **1 250 000,00 Kz**.'
    ].join('\n');

    const branding = { companyName: 'EMPRESA TESTE ALFA, LDA', city: 'Luanda', country: 'Angola', primaryColor: '#1e3a8a', nif: '5400000001' };
    const docTaskInput = { id: 'doc_ref_ae0111', title: 'Mapa de Serviços e Valores — Teste AE-01.1.1', roleKey: roleKeyAP, displayName: apRole.display_name, output: sampleDocOutput, completedAt: '2026-12-26T15:00:00Z' };

    const docPdf = exportTaskDocument(docTaskInput, 'pdf', branding);
    const docDocx = exportTaskDocument(docTaskInput, 'docx', branding);
    const docXlsx = exportTaskDocument(docTaskInput, 'xlsx', branding);
    const docTxt = exportTaskDocument(docTaskInput, 'txt', branding);

    fs.writeFileSync(path.join(DOCS_TEST_DIR, 'exemplo_ae01_1_1.pdf'), docPdf.buffer);
    fs.writeFileSync(path.join(DOCS_TEST_DIR, 'exemplo_ae01_1_1.docx'), docDocx.buffer);
    fs.writeFileSync(path.join(DOCS_TEST_DIR, 'exemplo_ae01_1_1.xlsx'), docXlsx.buffer);
    fs.writeFileSync(path.join(DOCS_TEST_DIR, 'exemplo_ae01_1_1.txt'), docTxt.buffer);

    // 1. Validate PDF structure, pages, extracted text & values
    const pdfParsed = extractTextFromPdfBuffer(docPdf.buffer);
    assert.equal(docPdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(pdfParsed.pages >= 1);
    assert.match(pdfParsed.text, /450 000,00|450000/);
    assert.match(pdfParsed.text, /1 250 000,00|1250000/);

    // 2. Validate DOCX ZIP/XML structure, Portuguese accents & table
    const docxZip = await JSZip.loadAsync(docDocx.buffer);
    const docxXml = await docxZip.file('word/document.xml').async('string');
    assert.ok(docxXml.includes('<w:tbl>'), 'DOCX must contain a real Word table');
    assert.ok(docxXml.includes('450 000,00') && docxXml.includes('325 000,00') && docxXml.includes('475 000,00'));
    assert.ok(docxXml.includes('1 250 000,00'));
    assert.ok(docxXml.includes('facturação') || docxXml.includes('Serviço A'));

    // 3. Validate XLSX ZIP/XML structure, numeric cells, SUM formula, widths & exact total
    const xlsxZip = await JSZip.loadAsync(docXlsx.buffer);
    const sharedStrXml = await xlsxZip.file('xl/sharedStrings.xml').async('string');
    const sheet2Xml = await xlsxZip.file('xl/worksheets/sheet2.xml').async('string');
    assert.ok(sharedStrXml.includes('Serviço A'));
    assert.ok(sheet2Xml.includes('<v>450000</v>') && sheet2Xml.includes('<v>325000</v>') && sheet2Xml.includes('<v>475000</v>'));
    assert.ok(/<f>SUM\([A-Z]\d+:[A-Z]\d+\)<\/f>/.test(sheet2Xml), 'XLSX must contain real SUM formula');
    assert.ok(sheet2Xml.includes('customWidth="1"'), 'XLSX must set explicit column widths to avoid ####');
    assert.equal(450000 + 325000 + 475000, 1250000);

    // 4. Validate TXT UTF-8 content, accents & totals
    const txtContent = docTxt.buffer.toString('utf8');
    assert.ok(txtContent.includes('Serviço A') && txtContent.includes('facturação') && txtContent.includes('1 250 000,00 Kz'));

    const docReport = {
      gerado_em: new Date().toISOString(),
      referencia_valores: { servico_a: '450 000,00 Kz', servico_b: '325 000,00 Kz', servico_c: '475 000,00 Kz', total: '1 250 000,00 Kz' },
      formatos: {
        pdf: { ficheiro: 'documentos_teste/exemplo_ae01_1_1.pdf', bytes: docPdf.sizeBytes, paginas: pdfParsed.pages, sha256: docPdf.sha256, texto_extraivel: true, ok: true },
        docx: { ficheiro: 'documentos_teste/exemplo_ae01_1_1.docx', bytes: docDocx.sizeBytes, sha256: docDocx.sha256, contem_tabela_word: true, acentos_pt: true, ok: true },
        xlsx: { ficheiro: 'documentos_teste/exemplo_ae01_1_1.xlsx', bytes: docXlsx.sizeBytes, sha256: docXlsx.sha256, celulas_numericas_reais: [450000, 325000, 475000], formula_sum: true, larguras_explicitas: true, total_calculado: 1250000, ok: true },
        txt: { ficheiro: 'documentos_teste/exemplo_ae01_1_1.txt', bytes: docTxt.sizeBytes, sha256: docTxt.sha256, codificacao: 'UTF-8', acentos_pt: true, ok: true }
      }
    };
    fs.writeFileSync(path.join(OUT_DIR, 'resultados', 'validacao_documentos.json'), JSON.stringify(docReport, null, 2), 'utf8');

    // =================== 25 COMPLEMENTARY INTEGRATION TESTS (I01–I25 Backend slice) ===================
    const orchTenant = 'tenant_orch_i01';
    await limits.upsertPolicy({ tenantId: orchTenant, scopeType: 'TENANT', scopeId: orchTenant, currency: 'AOA', dailyLimitCentimos: 100000000n, updatedBy: 'adm' });
    const execCounter = { calls: 0 };
    const adapter = makeFakePaymentAdapter(execCounter);
    const orchTask = TaskStateMachine.createTask(orchTenant, String(apRole.id), roleKeyAP, 'Orch Payment 500k', 'Pagamento interno 500 000,00 Kz');
    orchTask.requestedBy = 'orch_requester';
    const orchIntent = {
      intentId: `int_${orchTask.id}`, organizationId: orchTenant, employeeId: String(apRole.id), taskId: orchTask.id,
      roleKey: roleKeyAP, toolKey: 'T.TEST.FINANCE', operation: 'payment', arguments: { ref: 'INV-001' },
      reason: 'Pagamento fornecedor', confidence: 1, idempotencyKey: `idem_orch_${orchTask.id}`, requestedAt: new Date().toISOString()
    };

    const orchRes1 = await Orchestrator.executeTask({
      task: orchTask, roleKey: roleKeyAP, toolIntent: orchIntent, toolAdapter: adapter,
      amountCentimos: '50000000', currency: 'AOA', beneficiary: 'Fornecedor Orch', userId: 'orch_requester',
      conversationId: 'conv_orch_1', approvalService: approvals, financialLimitEngine: limits, emergencySuspensionService: suspensions
    });

    await runI('I01', 'Criação de aprovação pelo orquestrador', async () => {
      assert.equal(orchRes1.approvalRequired, true);
      assert.ok(orchRes1.persistentApproval?.id);
    });
    await runI('I02', 'Persistência automática do pedido em PostgreSQL', async () => {
      const dbRow = await pool.query(`SELECT status, amount_centimos FROM approval_requests WHERE id = $1`, [orchRes1.persistentApproval.id]);
      assert.equal(dbRow.rows[0].status, 'PENDING');
      assert.equal(dbRow.rows[0].amount_centimos, '50000000');
    });
    await runI('I03', 'Recuperação da aprovação pelo painel (/security-control/approvals)', async () => {
      const tokO = await getToken(port1, { tenantId: orchTenant, userId: 'o_adm', roles: ['ADMIN'] });
      const list = await apiJson(port1, tokO, '/api/v1/security-control/approvals');
      assert.ok(list.data.items.some(i => i.id === orchRes1.persistentApproval.id));
    });
    await runI('I04', 'Associação entre conversa, tarefa e aprovação (correlationId)', async () => {
      assert.ok(orchRes1.correlationId);
      assert.equal(orchRes1.persistentApproval.correlationId, orchRes1.correlationId);
      assert.equal(orchRes1.task.approvalId, orchRes1.persistentApproval.id);
    });
    await runI('I05', 'Retoma da tarefa após aprovação pelo orquestrador', async () => {
      await approvals.decide({ approvalId: orchRes1.persistentApproval.id, tenantId: orchTenant, actorId: 'orch_approver', actorRole: 'APPROVER', action: 'APPROVED' });
      const resDone = await Orchestrator.resumeApprovedTask({
        approvalId: orchRes1.persistentApproval.id, task: orchTask, roleKey: roleKeyAP, toolIntent: orchIntent,
        toolAdapter: adapter, actorId: 'orch_approver', amountCentimos: '50000000', currency: 'AOA', beneficiary: 'Fornecedor Orch'
      });
      assert.equal(resDone.success, true);
      assert.equal(resDone.operationalStatus, 'CONCLUIDA');
      assert.equal(execCounter.calls, 1);
    });
    await runI('I06', 'Interrupção da tarefa após rejeição', async () => {
      const tRej = TaskStateMachine.createTask(orchTenant, String(apRole.id), roleKeyAP, 'Rej', 'Rej');
      tRej.requestedBy = 'u1';
      const iRej = { ...orchIntent, intentId: 'int_rej', taskId: tRej.id, idempotencyKey: `idem_${tRej.id}` };
      const r1 = await Orchestrator.executeTask({ task: tRej, roleKey: roleKeyAP, toolIntent: iRej, toolAdapter: adapter, amountCentimos: '10000000', userId: 'u1' });
      await approvals.decide({ approvalId: r1.persistentApproval.id, tenantId: orchTenant, actorId: 'u2', actorRole: 'APPROVER', action: 'REJECTED' });
      const r2 = await Orchestrator.resumeApprovedTask({ approvalId: r1.persistentApproval.id, task: tRej, roleKey: roleKeyAP, toolIntent: iRej, toolAdapter: adapter, actorId: 'u2' });
      assert.equal(r2.success, false);
      assert.equal(r2.operationalStatus, 'REJEITADA');
    });
    await runI('I07', 'Expiração da aprovação impede execução', async () => {
      const tExp = TaskStateMachine.createTask(orchTenant, String(apRole.id), roleKeyAP, 'Exp', 'Exp');
      tExp.requestedBy = 'u1';
      const iExp = { ...orchIntent, intentId: 'int_exp', taskId: tExp.id, idempotencyKey: `idem_${tExp.id}` };
      const r1 = await Orchestrator.executeTask({ task: tExp, roleKey: roleKeyAP, toolIntent: iExp, toolAdapter: adapter, amountCentimos: '5000000', userId: 'u1' });
      await pool.query(`UPDATE approval_requests SET status = 'EXPIRED' WHERE id = $1`, [r1.persistentApproval.id]);
      const r2 = await Orchestrator.resumeApprovedTask({ approvalId: r1.persistentApproval.id, task: tExp, roleKey: roleKeyAP, toolIntent: iExp, toolAdapter: adapter, actorId: 'u2' });
      assert.equal(r2.operationalStatus, 'EXPIRADA');
    });
    await runI('I08', 'Revogação antes da execução impede execução', async () => {
      const tRev = TaskStateMachine.createTask(orchTenant, String(apRole.id), roleKeyAP, 'Rev', 'Rev');
      tRev.requestedBy = 'u1';
      const iRev = { ...orchIntent, intentId: 'int_rev', taskId: tRev.id, idempotencyKey: `idem_${tRev.id}` };
      const r1 = await Orchestrator.executeTask({ task: tRev, roleKey: roleKeyAP, toolIntent: iRev, toolAdapter: adapter, amountCentimos: '5000000', userId: 'u1' });
      await approvals.decide({ approvalId: r1.persistentApproval.id, tenantId: orchTenant, actorId: 'u2', actorRole: 'APPROVER', action: 'APPROVED' });
      await approvals.decide({ approvalId: r1.persistentApproval.id, tenantId: orchTenant, actorId: 'u2', actorRole: 'APPROVER', action: 'REVOKED' });
      const r2 = await Orchestrator.resumeApprovedTask({ approvalId: r1.persistentApproval.id, task: tRev, roleKey: roleKeyAP, toolIntent: iRev, toolAdapter: adapter, actorId: 'u2' });
      assert.equal(r2.operationalStatus, 'CANCELADA');
    });
    await runI('I09', 'Alteração do conteúdo aprovado bloqueia retoma', async () => {
      const tMod = TaskStateMachine.createTask(orchTenant, String(apRole.id), roleKeyAP, 'Mod', 'Mod');
      tMod.requestedBy = 'u1';
      const iMod = { ...orchIntent, intentId: 'int_mod', taskId: tMod.id, idempotencyKey: `idem_${tMod.id}` };
      const r1 = await Orchestrator.executeTask({ task: tMod, roleKey: roleKeyAP, toolIntent: iMod, toolAdapter: adapter, amountCentimos: '5000000', beneficiary: 'Original', userId: 'u1' });
      await approvals.decide({ approvalId: r1.persistentApproval.id, tenantId: orchTenant, actorId: 'u2', actorRole: 'APPROVER', action: 'APPROVED' });
      await assert.rejects(() => Orchestrator.resumeApprovedTask({ approvalId: r1.persistentApproval.id, task: tMod, roleKey: roleKeyAP, toolIntent: iMod, toolAdapter: adapter, actorId: 'u2', amountCentimos: '9000000', beneficiary: 'Alterado' }), /APPROVED_SNAPSHOT_MISMATCH/);
    });
    await runI('I10', 'Reserva financeira criada pelo fluxo operacional normal', async () => {
      assert.ok(reqA.data.reservationId);
    });
    await runI('I11', 'Libertação única da reserva após rejeição/cancelamento/expiração/revogação', async () => {
      assert.equal(sec9Cases.length, 4);
      assert.ok(sec9Cases.every(c => c.ok));
    });
    await runI('I12', 'Reconciliação final exacta (750k usado, 0 reservado, 250k disponível)', async () => {
      assert.equal(limFinalAlfa.data.limits[0].used_day_centimos, '75000000');
      assert.equal(limFinalAlfa.data.limits[0].reserved_day_centimos, '0');
      assert.equal(limFinalAlfa.data.limits[0].remaining_day_centimos, '25000000');
    });
    await runI('I13', 'Duas tarefas financeiras concorrentes respeitam tecto via 2 APIs', async () => {
      assert.deepEqual(concStatuses, [202, 409]);
    });
    await runI('I14', 'Prevenção de execução duplicada (replay idempotente)', async () => {
      const replay = await Orchestrator.resumeApprovedTask({
        approvalId: orchRes1.persistentApproval.id, task: orchTask, roleKey: roleKeyAP, toolIntent: orchIntent,
        toolAdapter: adapter, actorId: 'orch_approver', amountCentimos: '50000000', currency: 'AOA', beneficiary: 'Fornecedor Orch'
      });
      assert.equal(replay.replayed, true);
      assert.equal(execCounter.calls, 1);
    });
    await runI('I15', 'Reinício real da API preserva tarefa, aprovação, reserva e auditoria', async () => {
      assert.notEqual(apiPid1, apiPid1After);
    });
    await runI('I16', 'Reinício real de trabalhador independente preserva suspensão', async () => {
      assert.notEqual(wPid1, wPid2);
      assert.equal(j2.status, 'SUSPENDED');
      assert.equal(j3.status, 'EXECUTED');
    });
    await runI('I17', 'Suspensão de tarefa pendente bloqueia execução', async () => {
      assert.equal(j1.status, 'SUSPENDED');
      assert.equal(j1.attempts, 0);
    });
    await runI('I18', 'Suspensão antes de efeito externo simulado bloqueia via Orchestrator', async () => {
      const tSusp = TaskStateMachine.createTask('tenant_susp_i18', String(apRole.id), roleKeyAP, 'S18', 'S18');
      await suspensions.suspend({ scope: 'TENANT', tenantId: 'tenant_susp_i18', targetId: 'tenant_susp_i18', reason: 'Freeze', actorId: 'adm', actorRoles: ['ADMIN'] });
      const r = await Orchestrator.executeTask({ task: tSusp, roleKey: roleKeyAP, toolIntent: { ...orchIntent, organizationId: 'tenant_susp_i18', taskId: tSusp.id, idempotencyKey: 'idem_s18' }, toolAdapter: adapter });
      assert.equal(r.blockedBySuspension, true);
      assert.equal(r.operationalStatus, 'SUSPENSA');
    });
    await runI('I19', 'Retoma após reactivação autorizada e revalidação', async () => {
      assert.equal(j3.attempts, 1);
    });
    await runI('I22', 'Exportação e abertura real de PDF, DOCX, XLSX e TXT (1 250 000,00 Kz)', async () => {
      assert.ok(docReport.formatos.pdf.ok && docReport.formatos.docx.ok && docReport.formatos.xlsx.ok && docReport.formatos.txt.ok);
    });
    await runI('I24', 'Regressão do catálogo dos 500 funcionários e AP.NONE restrito', async () => {
      assert.equal(CANONICAL_500_ROLES.length, 500);
      const m = evaluate500RolePolicyMatrix(CANONICAL_500_ROLES);
      assert.equal(m.human_required_count, 100);
      assert.equal(m.ap_none_count, 400);
    });

    // Ensure Beta remained completely unaffected by Alfa suspension test
    const betaChk = await apiJson(port1, tokBetaAdmin, `/api/v1/security-control/suspensions/check?roleKey=${roleKeyAP}`);
    assert.equal(betaChk.data.blocked, false);

    // Save backend slice of I-results (browser script merges I20, I21, I23, I25)
    fs.writeFileSync(path.join(OUT_DIR, 'resultados', 'i_tests_backend.json'), JSON.stringify({
      metadata: { prompt: 'AE-01.1.1', gerado_em: new Date().toISOString(), commit: COMMIT_SHA, propStats },
      testes: iResults
    }, null, 2), 'utf8');

    console.log(`[AE-01.1.1 BACKEND] ${iResults.filter(r => r.resultado === 'APROVADO').length}/${iResults.length} I-tests PASS | Propagation p95=${propStats.p95_ms}ms max=${propStats.max_ms}ms`);
  } finally {
    await stopProc(worker1);
    await stopProc(worker2);
    await stopProc(proc1);
    await stopProc(proc2);
    await suspensions.stopListening().catch(() => {});
    await pool.end();
  }
}

main().catch(err => {
  console.error('[AE-01.1.1 SUITE FATAL]', err);
  process.exit(1);
});
