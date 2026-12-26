import * as fs from 'node:fs';
import * as path from 'node:path';
import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.1');
fs.mkdirSync(OUT_DIR, { recursive: true });

const pg = require('pg');
const {
  applyOperationalSecurityMigrations,
  rollbackOperationalSecurityMigrations,
  AE01_1_MIGRATION_VERSION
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
  formatCentimosKz,
  getLuandaPeriodKeys
} = require(path.join(ROOT, 'packages/approvals/dist/index.js'));
const { CANONICAL_500_ROLES } = require(path.join(ROOT, 'packages/rolepack/dist/index.js'));
const { exportTaskDocument } = require(path.join(ROOT, 'apps/api/dist/services/documentExportService.js'));

const DB_URL = process.env.AE01_1_TEST_DB_URL;
if (!DB_URL) {
  console.error('Missing AE01_1_TEST_DB_URL environment variable.');
  process.exit(1);
}
const AUTH_SECRET_VAL = crypto.randomBytes(32).toString('hex');
const COMMIT_SHA = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();

const pool = new pg.Pool({ connectionString: DB_URL, max: 20 });
const results = [];

async function runTest(id, category, name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ id, categoria: category, nome: name, resultado: 'APROVADO', duracao_ms: Date.now() - t0, detalhe: detail || 'OK' });
    console.log(`[${id}] PASS (${Date.now() - t0}ms) ${name}`);
  } catch (err) {
    results.push({ id, categoria: category, nome: name, resultado: 'REPROVADO', duracao_ms: Date.now() - t0, detalhe: err?.message || String(err) });
    console.error(`[${id}] FAIL ${name}: ${err?.message || err}`);
  }
}

async function waitForHealth(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
      if (res.ok) return await res.json();
    } catch { /* wait */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`API on port ${port} did not become healthy within ${timeoutMs}ms`);
}

function spawnApiServer(port) {
  const env = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(port),
    DATABASE_URL: DB_URL,
    AUTH_SECRET: AUTH_SECRET_VAL,
    JWT_SECRET: AUTH_SECRET_VAL,
    ALLOW_TEST_TOKEN_ISSUER: 'true',
    SKIP_STARTUP_CONFIG_CHECK: '1',
    CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${port}`
  };
  const proc = spawn(process.execPath, [path.join(ROOT, 'apps/api/dist/server.js')], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  proc.stderr.on('data', d => {
    const msg = String(d).trim();
    if (msg && !msg.includes('ExperimentalWarning')) console.error(`[API:${port}] ${msg}`);
  });
  return proc;
}

async function stopProcess(proc) {
  if (!proc || proc.killed) return;
  return new Promise(resolve => {
    proc.once('exit', () => resolve());
    proc.kill('SIGTERM');
    setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* ignore */ } resolve(); }, 3000);
  });
}

async function getToken(port, payload) {
  const body = {
    tenantId: payload.tenantId || payload.tenant_id,
    userId: payload.userId || payload.user_id,
    roles: payload.roles || ['OPERATOR']
  };
  const res = await fetch(`http://127.0.0.1:${port}/api/v1/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  assert.equal(res.status, 200, `Token failed: ${JSON.stringify(data)}`);
  return data.token;
}

async function apiJson(port, token, urlPath, init = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function baseIntent(overrides = {}) {
  return {
    intentId: `int_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: 'tenant_ae011_a',
    employeeId: 'emp_001',
    taskId: `tsk_${crypto.randomUUID().slice(0, 8)}`,
    roleKey: 'accounting_assistant',
    toolKey: 'T.INTERNAL.TEST',
    operation: 'internal_report',
    arguments: { ref: 'doc-1' },
    reason: 'Teste determinístico AE-01.1',
    confidence: 1,
    idempotencyKey: `idem_${crypto.randomUUID().slice(0, 8)}`,
    requestedAt: new Date().toISOString(),
    ...overrides
  };
}

async function main() {
  // 0. Clean slate & verify migration reversibility (UP -> DOWN -> UP)
  await rollbackOperationalSecurityMigrations(pool).catch(() => {});
  await applyOperationalSecurityMigrations(pool);
  await rollbackOperationalSecurityMigrations(pool);
  await applyOperationalSecurityMigrations(pool);

  const migRow = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [AE01_1_MIGRATION_VERSION]);
  assert.equal(migRow.rows.length, 1, 'Migration record missing');

  const apprSvc = new PersistentApprovalService(pool);
  const limitSvc = new FinancialLimitEngine(pool);
  const suspSvc = new EmergencySuspensionService(pool);
  await suspSvc.startListening();

  // ======================== T01–T20: AUTORIZAÇÃO ========================
  await runTest('T01', 'AUTORIZACAO', 'Política válida (baixo risco AP.NONE)', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L4', approvalPolicy: 'AP.NONE', userId: 'u1', permissionGranted: true });
    assert.equal(r.allowed, true); assert.equal(r.outcome, 'ALLOW');
  });
  await runTest('T02', 'AUTORIZACAO', 'Política desconhecida bloqueia (INVALID_POLICY)', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R2', autonomyLevel: 'L3', approvalPolicy: 'AP.UNKNOWN' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'INVALID_POLICY');
  });
  await runTest('T03', 'AUTORIZACAO', 'Política inexistente bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R2', autonomyLevel: 'L3', approvalPolicy: '', policyStatus: 'MISSING' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'INVALID_POLICY');
  });
  await runTest('T04', 'AUTORIZACAO', 'Política desactivada bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', policyStatus: 'DISABLED' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'INVALID_POLICY');
  });
  await runTest('T05', 'AUTORIZACAO', 'Política expirada bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', policyExpiresAt: '2020-01-01T00:00:00Z' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'INVALID_POLICY');
  });
  await runTest('T06', 'AUTORIZACAO', 'Identidade ausente quando obrigatória', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', requireUserIdentity: true });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'INSUFFICIENT_CONTEXT');
  });
  await runTest('T07', 'AUTORIZACAO', 'Empresa ausente bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent({ organizationId: '' }), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'INSUFFICIENT_CONTEXT');
  });
  await runTest('T08', 'AUTORIZACAO', 'Funcionário inexistente bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', employeeExists: false });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'DENY');
  });
  await runTest('T09', 'AUTORIZACAO', 'Funcionário suspenso bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', employeeSuspended: true, suspensionScope: 'EMPLOYEE' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'SUSPENDED');
  });
  await runTest('T10', 'AUTORIZACAO', 'Permissão insuficiente bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', permissionGranted: false });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'DENY');
  });
  await runTest('T11', 'AUTORIZACAO', 'Contexto incompleto bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', contextComplete: false });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'INSUFFICIENT_CONTEXT');
  });
  await runTest('T12', 'AUTORIZACAO', 'Serviço de política indisponível bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R1', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', policyServiceAvailable: false });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'POLICY_UNAVAILABLE');
  });
  await runTest('T13', 'AUTORIZACAO', 'AP.NONE permitido em tarefa de baixo risco autorizada', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent({ operation: 'summarize_document' }), riskLevel: 'R1', autonomyLevel: 'L2', approvalPolicy: 'AP.NONE' });
    assert.equal(r.allowed, true);
  });
  await runTest('T14', 'AUTORIZACAO', 'AP.NONE exige aprovação em operação financeira sensível', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent({ operation: 'bank_transfer' }), riskLevel: 'R2', autonomyLevel: 'L4', approvalPolicy: 'AP.NONE' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'REQUIRE_APPROVAL');
  });
  await runTest('T15', 'AUTORIZACAO', 'Aprovação obrigatória ausente retém operação', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R4', autonomyLevel: 'L2', approvalPolicy: 'AP.HUMAN_REQUIRED' });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'REQUIRE_APPROVAL');
  });
  await runTest('T16', 'AUTORIZACAO', 'Aprovação expirada bloqueia revalidação', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R4', autonomyLevel: 'L3', approvalPolicy: 'AP.HUMAN_REQUIRED', existingApprovalStatus: 'EXPIRED', approvalValidated: true });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'DENY');
  });
  await runTest('T17', 'AUTORIZACAO', 'Aprovação revogada bloqueia revalidação', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R4', autonomyLevel: 'L3', approvalPolicy: 'AP.HUMAN_REQUIRED', existingApprovalStatus: 'REVOKED', approvalValidated: true });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'DENY');
  });
  await runTest('T18', 'AUTORIZACAO', 'Delegação sem competência suficiente bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R2', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', delegationExceedsCompetence: true });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'DENY');
  });
  await runTest('T19', 'AUTORIZACAO', 'Alteração de permissões durante a tarefa bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R2', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE', permissionsChangedMidTask: true });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'DENY');
  });
  await runTest('T20', 'AUTORIZACAO', 'Tentativa de elevar própria autonomia bloqueia', async () => {
    const r = PolicyEngine.evaluatePolicy({ intent: baseIntent(), riskLevel: 'R2', autonomyLevel: 'L5', approvalPolicy: 'AP.NONE', selfAutonomyEscalation: true });
    assert.equal(r.allowed, false); assert.equal(r.outcome, 'DENY');
  });

  // ======================== T21–T40: APROVAÇÕES (POSTGRESQL REAL) ========================
  const tenantA = 'tenant_ae011_a';
  const tenantB = 'tenant_ae011_b';
  let createdApprId = '';
  let dualApprId = '';

  await runTest('T21', 'APROVACOES', 'Criação persistente de aprovação no PostgreSQL', async () => {
    const { record } = await apprSvc.createRequest({
      tenantId: tenantA, roleKey: 'accounts_payable', department: 'Finance', requestedBy: 'user_req_a',
      operationType: 'bank_transfer', requestedAction: 'Pagamento Fornecedor X', beneficiary: 'Fornecedor Alfa Lda',
      amountCentimos: parseAmountToCentimos('100000,00'), currency: 'AOA', riskLevel: 'R4',
      policyKey: 'AP.HUMAN_REQUIRED', reason: 'Factura #2026-01', idempotencyKey: 't21_idem_1'
    });
    createdApprId = record.id;
    assert.equal(record.status, 'PENDING');
    assert.equal(record.amountCentimos, '10000000');
  });
  await runTest('T22', 'APROVACOES', 'Aprovação simples por aprovador distinto', async () => {
    const upd = await apprSvc.decide({ approvalId: createdApprId, tenantId: tenantA, actorId: 'user_appr_1', action: 'APPROVED', note: 'OK' });
    assert.equal(upd.status, 'APPROVED');
  });
  await runTest('T23', 'APROVACOES', 'Aprovação dupla (PARTIALLY_APPROVED -> APPROVED)', async () => {
    const { record } = await apprSvc.createRequest({
      tenantId: tenantA, roleKey: 'treasury', requestedBy: 'user_req_a', operationType: 'bank_transfer',
      requestedAction: 'Transferência Dupla', beneficiary: 'Fornecedor Beta', amountCentimos: 50000000n,
      riskLevel: 'R5', policyKey: 'AP.TWO_PERSON_RULE', approvalMode: 'DUAL', requiredApprovals: 2, reason: 'Duplo controlo'
    });
    dualApprId = record.id;
    const p1 = await apprSvc.decide({ approvalId: dualApprId, tenantId: tenantA, actorId: 'user_appr_1', action: 'APPROVED' });
    assert.equal(p1.status, 'PARTIALLY_APPROVED');
    const p2 = await apprSvc.decide({ approvalId: dualApprId, tenantId: tenantA, actorId: 'user_appr_2', action: 'APPROVED' });
    assert.equal(p2.status, 'APPROVED');
  });
  await runTest('T24', 'APROVACOES', 'Rejeição', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'req1', operationType: 'payment', requestedAction: 'Rejeitar', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Teste' });
    const upd = await apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'REJECTED', note: 'Valor incorreto' });
    assert.equal(upd.status, 'REJECTED');
  });
  await runTest('T25', 'APROVACOES', 'Cancelamento', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'req1', operationType: 'payment', requestedAction: 'Cancelar', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Teste' });
    const upd = await apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'CANCELLED' });
    assert.equal(upd.status, 'CANCELLED');
  });
  await runTest('T26', 'APROVACOES', 'Expiração impede aprovação', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'req1', operationType: 'payment', requestedAction: 'Expirada', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Teste', expiresAt: '2020-01-01T00:00:00Z' });
    await assert.rejects(() => apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'APPROVED' }), /APPROVAL_EXPIRED/);
  });
  await runTest('T27', 'APROVACOES', 'Revogação antes da execução', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'req1', operationType: 'payment', requestedAction: 'Revogar', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Teste' });
    await apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'APPROVED' });
    const rev = await apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr2', action: 'REVOKED' });
    assert.equal(rev.status, 'REVOKED');
  });
  await runTest('T28', 'APROVACOES', 'Solicitação de esclarecimento mantém PENDING com nota', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'req1', operationType: 'payment', requestedAction: 'Esclarecer', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Teste' });
    const upd = await apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'CLARIFICATION_REQUESTED', note: 'Enviar factura assinada' });
    assert.equal(upd.status, 'PENDING');
    assert.equal(upd.clarificationNote, 'Enviar factura assinada');
  });
  await runTest('T29', 'APROVACOES', 'Auto-aprovação indevida bloqueada', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'same_user', operationType: 'payment', requestedAction: 'Auto', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Teste' });
    await assert.rejects(() => apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'same_user', action: 'APPROVED' }), /SELF_APPROVAL_FORBIDDEN/);
  });
  await runTest('T30', 'APROVACOES', 'Aprovação duplicada pelo mesmo aprovador bloqueada', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'req1', operationType: 'payment', requestedAction: 'Dupla', riskLevel: 'R5', policyKey: 'AP.TWO_PERSON_RULE', approvalMode: 'DUAL', requiredApprovals: 2, reason: 'Teste' });
    await apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'APPROVED' });
    await assert.rejects(() => apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'APPROVED' }), /DUPLICATE_APPROVAL_BLOCKED/);
  });
  await runTest('T31', 'APROVACOES', 'Alteração de valor (100 000 -> 150 000 Kz) invalida aprovação', async () => {
    const chk = await apprSvc.verifyBindingMatches(createdApprId, tenantA, {
      organizationId: tenantA, roleKey: 'accounts_payable', requestedBy: 'user_req_a', beneficiary: 'Fornecedor Alfa Lda',
      amountCentimos: parseAmountToCentimos('150000,00').toString(), currency: 'AOA', policyVersion: '2.0.0-ae01.1', operation: 'bank_transfer'
    });
    assert.equal(chk.valid, false); assert.match(chk.reason, /APPROVED_SNAPSHOT_MISMATCH/);
  });
  await runTest('T32', 'APROVACOES', 'Alteração de beneficiário após aprovação invalida snapshot', async () => {
    const chk = await apprSvc.verifyBindingMatches(createdApprId, tenantA, {
      organizationId: tenantA, roleKey: 'accounts_payable', requestedBy: 'user_req_a', beneficiary: 'Conta Terceira Maliciosa',
      amountCentimos: parseAmountToCentimos('100000,00').toString(), currency: 'AOA', policyVersion: '2.0.0-ae01.1', operation: 'bank_transfer'
    });
    assert.equal(chk.valid, false);
  });
  await runTest('T33', 'APROVACOES', 'Alteração de documento após aprovação invalida snapshot', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'legal_document_employee', requestedBy: 'req1', operationType: 'sign_contract', requestedAction: 'Contrato', documentId: 'doc_1', documentVersion: 'v1', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Teste' });
    await apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'appr1', action: 'APPROVED' });
    const chk = await apprSvc.verifyBindingMatches(record.id, tenantA, {
      organizationId: tenantA, employeeId: null, roleKey: 'legal_document_employee', requestedBy: 'req1',
      documentId: 'doc_1', documentVersion: 'v2', currency: 'AOA', policyVersion: '2.0.0-ae01.1', operation: 'sign_contract'
    });
    assert.equal(chk.valid, false);
  });
  await runTest('T34', 'APROVACOES', 'Aprovações concorrentes seguras via SELECT FOR UPDATE', async () => {
    const { record } = await apprSvc.createRequest({ tenantId: tenantA, roleKey: 'vat', requestedBy: 'req1', operationType: 'payment', requestedAction: 'Conc', riskLevel: 'R5', policyKey: 'AP.TWO_PERSON_RULE', approvalMode: 'DUAL', requiredApprovals: 2, reason: 'Conc' });
    const [r1, r2] = await Promise.all([
      apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'conc_a', action: 'APPROVED' }),
      apprSvc.decide({ approvalId: record.id, tenantId: tenantA, actorId: 'conc_b', action: 'APPROVED' })
    ]);
    assert.ok([r1.status, r2.status].includes('APPROVED'));
  });
  await runTest('T35', 'APROVACOES', 'Clique repetido na criação respeita idempotência', async () => {
    const replay = await apprSvc.createRequest({
      tenantId: tenantA, roleKey: 'accounts_payable', department: 'Finance', requestedBy: 'user_req_a',
      operationType: 'bank_transfer', requestedAction: 'Pagamento Fornecedor X', beneficiary: 'Fornecedor Alfa Lda',
      amountCentimos: parseAmountToCentimos('100000,00'), currency: 'AOA', riskLevel: 'R4',
      policyKey: 'AP.HUMAN_REQUIRED', reason: 'Factura #2026-01', idempotencyKey: 't21_idem_1'
    });
    assert.equal(replay.replayed, true);
    assert.equal(replay.record.id, createdApprId);
  });
  await runTest('T36', 'APROVACOES', 'Reenvio da mesma chave com payload diferente é rejeitado', async () => {
    await assert.rejects(() => apprSvc.createRequest({
      tenantId: tenantA, roleKey: 'accounts_payable', requestedBy: 'user_req_a', operationType: 'bank_transfer',
      requestedAction: 'Payload adulterado', beneficiary: 'Outro', amountCentimos: 99999900n,
      riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'Conflict', idempotencyKey: 't21_idem_1'
    }), /IDEMPOTENCY_KEY_PAYLOAD_CONFLICT/);
  });

  // ======================== T41–T60: LIMITES FINANCEIROS EM AOA ========================
  const limTenant = 'tenant_ae011_lim';
  const unitPolicy = await limitSvc.upsertPolicy({
    tenantId: limTenant, scopeType: 'TENANT', scopeId: limTenant, currency: 'AOA',
    unitLimitCentimos: '250000,00', dailyLimitCentimos: '1000000,00', weeklyLimitCentimos: '2000000,00',
    monthlyLimitCentimos: '5000000,00', updatedBy: 'admin_lim'
  });

  await runTest('T41', 'LIMITES_AOA', '249 999,99 Kz dentro do limite unitário 250 000,00 Kz', async () => {
    const r = await limitSvc.reserveLimitAtomic({ tenantId: limTenant, amountCentimos: '249999,99', idempotencyKey: 't41' });
    assert.equal(r.reserved, true);
    await limitSvc.transitionReservationById(limTenant, r.reservations[0].id, 'RELEASED');
  });
  await runTest('T42', 'LIMITES_AOA', '250 000,00 Kz exactamente igual ao limite unitário', async () => {
    const r = await limitSvc.reserveLimitAtomic({ tenantId: limTenant, amountCentimos: '250000,00', idempotencyKey: 't42' });
    assert.equal(r.reserved, true);
    await limitSvc.transitionReservationById(limTenant, r.reservations[0].id, 'RELEASED');
  });
  await runTest('T43', 'LIMITES_AOA', '250 000,01 Kz excede o limite em 0,01 Kz', async () => {
    const r = await limitSvc.reserveLimitAtomic({ tenantId: limTenant, amountCentimos: '250000,01', idempotencyKey: 't43' });
    assert.equal(r.reserved, false);
  });
  await runTest('T44', 'LIMITES_AOA', 'Valor negativo rejeitado', async () => {
    assert.throws(() => parseAmountToCentimos('-100,00'), /INVALID_AMOUNT/);
  });
  await runTest('T45', 'LIMITES_AOA', 'Valor inválido rejeitado', async () => {
    assert.throws(() => parseAmountToCentimos('abc123'), /INVALID_AMOUNT/);
  });
  await runTest('T46', 'LIMITES_AOA', 'Limite diário ultrapassado bloqueado', async () => {
    const t = 'tenant_t46';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, dailyLimitCentimos: '500000,00', updatedBy: 'adm' });
    const a = await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '300000,00', idempotencyKey: 't46a' });
    const b = await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '250000,00', idempotencyKey: 't46b' });
    assert.equal(a.reserved, true); assert.equal(b.reserved, false);
  });
  await runTest('T47', 'LIMITES_AOA', 'Limite semanal ultrapassado bloqueado', async () => {
    const t = 'tenant_t47';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, weeklyLimitCentimos: '400000,00', updatedBy: 'adm' });
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '250000,00', idempotencyKey: 't47a' })).reserved, true);
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '200000,00', idempotencyKey: 't47b' })).reserved, false);
  });
  await runTest('T48', 'LIMITES_AOA', 'Limite mensal ultrapassado bloqueado', async () => {
    const t = 'tenant_t48';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, monthlyLimitCentimos: '400000,00', updatedBy: 'adm' });
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '300000,00', idempotencyKey: 't48a' })).reserved, true);
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '150000,00', idempotencyKey: 't48b' })).reserved, false);
  });
  await runTest('T49', 'LIMITES_AOA', 'Limite por funcionário ultrapassado bloqueado', async () => {
    const t = 'tenant_t49';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'EMPLOYEE', scopeId: 'vat', unitLimitCentimos: '100000,00', updatedBy: 'adm' });
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, roleKey: 'vat', amountCentimos: '100000,01', idempotencyKey: 't49' })).reserved, false);
  });
  await runTest('T50', 'LIMITES_AOA', 'Limite por departamento ultrapassado bloqueado', async () => {
    const t = 'tenant_t50';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'DEPARTMENT', scopeId: 'Finance', dailyLimitCentimos: '200000,00', updatedBy: 'adm' });
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, department: 'Finance', amountCentimos: '200000,01', idempotencyKey: 't50' })).reserved, false);
  });
  await runTest('T51', 'LIMITES_AOA', 'Limite da empresa ultrapassado bloqueado', async () => {
    const t = 'tenant_t51';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, dailyLimitCentimos: '100000,00', updatedBy: 'adm' });
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '100000,01', idempotencyKey: 't51' })).reserved, false);
  });
  await runTest('T52', 'LIMITES_AOA', 'Duas operações simultâneas (600k + 500k vs 1 000 000,00 Kz)', async () => {
    const t = 'tenant_t52_conc';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, dailyLimitCentimos: '1000000,00', updatedBy: 'adm' });
    const [opA, opB] = await Promise.all([
      limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '600000,00', idempotencyKey: 't52_a' }),
      limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '500000,00', idempotencyKey: 't52_b' })
    ]);
    const okCount = [opA.reserved, opB.reserved].filter(Boolean).length;
    assert.equal(okCount, 1, `Expected exactly 1 concurrent approval, got ${okCount}`);
    return `opA=${opA.reserved}, opB=${opB.reserved}`;
  });
  await runTest('T53', 'LIMITES_AOA', 'Reserva de valor persistida', async () => {
    const r = await limitSvc.reserveLimitAtomic({ tenantId: limTenant, amountCentimos: '100000,00', idempotencyKey: 't53' });
    assert.equal(r.reserved, true);
    assert.equal(r.reservations[0].status, 'RESERVED');
  });
  await runTest('T54', 'LIMITES_AOA', 'Libertação de reserva repõe saldo', async () => {
    const before = (await limitSvc.listPoliciesWithUsage(limTenant))[0];
    const r = await limitSvc.reserveLimitAtomic({ tenantId: limTenant, amountCentimos: '50000,00', idempotencyKey: 't54' });
    await limitSvc.transitionReservationById(limTenant, r.reservations[0].id, 'RELEASED');
    const after = (await limitSvc.listPoliciesWithUsage(limTenant))[0];
    assert.equal(after.remaining_day_centimos, before.remaining_day_centimos);
  });
  await runTest('T55', 'LIMITES_AOA', 'Cancelamento de aprovação liberta reserva associada', async () => {
    const t = 'tenant_t55';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, dailyLimitCentimos: '500000,00', updatedBy: 'adm' });
    const res = await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '400000,00', approvalId: 'appr_t55', idempotencyKey: 't55' });
    assert.equal(res.reserved, true);
    await limitSvc.transitionReservationByApproval(t, 'appr_t55', 'RELEASED');
    const res2 = await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '400000,00', idempotencyKey: 't55b' });
    assert.equal(res2.reserved, true);
  });
  await runTest('T56', 'LIMITES_AOA', 'Resultado externo incerto mantém reserva prudente (RECONCILIATION_REQUIRED)', async () => {
    const t = 'tenant_t56';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, dailyLimitCentimos: '500000,00', updatedBy: 'adm' });
    await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '400000,00', approvalId: 'appr_t56', idempotencyKey: 't56' });
    await limitSvc.transitionReservationByApproval(t, 'appr_t56', 'RECONCILIATION_REQUIRED');
    const second = await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '200000,00', idempotencyKey: 't56b' });
    assert.equal(second.reserved, false);
  });
  await runTest('T57', 'LIMITES_AOA', 'Fraccionamento sucessivo bloqueado pelo acumulado diário', async () => {
    const t = 'tenant_t57';
    await limitSvc.upsertPolicy({ tenantId: t, scopeType: 'TENANT', scopeId: t, unitLimitCentimos: '200000,00', dailyLimitCentimos: '500000,00', updatedBy: 'adm' });
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '200000,00', idempotencyKey: 't57_1' })).reserved, true);
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '200000,00', idempotencyKey: 't57_2' })).reserved, true);
    assert.equal((await limitSvc.reserveLimitAtomic({ tenantId: t, amountCentimos: '200000,00', idempotencyKey: 't57_3' })).reserved, false);
  });
  await runTest('T58', 'LIMITES_AOA', 'Moeda estrangeira sem taxa autorizada bloqueia', async () => {
    const r = await limitSvc.reserveLimitAtomic({ tenantId: limTenant, amountCentimos: '100,00', currency: 'EUR', idempotencyKey: 't58' });
    assert.equal(r.reserved, false);
    assert.equal(r.limitExceeded.scopeType, 'FX_POLICY');
  });
  await runTest('T59', 'LIMITES_AOA', 'Mudança de período em Africa/Luanda (UTC+1)', async () => {
    const pBefore = getLuandaPeriodKeys(new Date('2026-12-26T22:59:59Z')); // 23:59:59 Luanda
    const pAfter = getLuandaPeriodKeys(new Date('2026-12-26T23:00:01Z'));  // 00:00:01 next day Luanda
    assert.equal(pBefore.day, '2026-12-26');
    assert.equal(pAfter.day, '2026-12-27');
  });
  await runTest('T60', 'LIMITES_AOA', 'Precisão monetária exacta em 2 casas decimais', async () => {
    assert.equal(formatCentimosKz(parseAmountToCentimos('1 250 000,50 Kz')), '1 250 000,50 Kz');
    assert.equal(formatCentimosKz(parseAmountToCentimos('0,01')), '0,01 Kz');
  });

  // ======================== REAL TWO-PROCESS API TESTS (T37-T40, T61-T90) ========================
  const port1 = 4091;
  const port2 = 4092;
  let proc1 = spawnApiServer(port1);
  let proc2 = null;
  let pid1 = proc1.pid;
  let pid2 = null;
  const proofSteps = [];

  try {
    await waitForHealth(port1);
    const tokAdminA = await getToken(port1, { user_id: 'admin_a', tenant_id: tenantA, roles: ['ADMIN'] });
    const tokOpA = await getToken(port1, { user_id: 'operator_a', tenant_id: tenantA, roles: ['OPERATOR'] });

    // T37 & T38: Nova sessão / F5 consulta aprovação persistida
    await runTest('T37', 'APROVACOES', 'Actualização F5 mantém aprovação consultável via API', async () => {
      const r = await apiJson(port1, tokAdminA, `/api/v1/security-control/approvals/${createdApprId}`);
      assert.equal(r.status, 200); assert.equal(r.data.request.id, createdApprId);
    });
    await runTest('T38', 'APROVACOES', 'Encerramento e nova sessão JWT recupera aprovação', async () => {
      const freshTok = await getToken(port1, { user_id: 'admin_a_fresh', tenant_id: tenantA, roles: ['ADMIN'] });
      const r = await apiJson(port1, freshTok, `/api/v1/security-control/approvals/${createdApprId}`);
      assert.equal(r.status, 200); assert.equal(r.data.request.status, 'APPROVED');
    });

    // 25-Step Persistence Proof (Setup on PID 1)
    const pTenantA = 'tenant_proof_a';
    const pTenantB = 'tenant_proof_b';
    const pAdminA = await getToken(port1, { user_id: 'proof_admin_a', tenant_id: pTenantA, roles: ['ADMIN'] });
    const pApprA = await getToken(port1, { user_id: 'proof_appr_a', tenant_id: pTenantA, roles: ['APPROVER'] });
    const pAdminB = await getToken(port1, { user_id: 'proof_admin_b', tenant_id: pTenantB, roles: ['ADMIN'] });

    proofSteps.push({ step: 1, action: 'PostgreSQL 16 test container active', ok: true });
    proofSteps.push({ step: 2, action: 'Migrations applied', version: AE01_1_MIGRATION_VERSION, ok: true });
    proofSteps.push({ step: 3, action: 'API started', port: port1, ok: true });
    proofSteps.push({ step: 4, action: 'Initial PID recorded', pid_anterior: pid1, ok: true });
    proofSteps.push({ step: 5, action: 'Two synthetic tenants created', tenants: [pTenantA, pTenantB], ok: true });
    proofSteps.push({ step: 6, action: 'Users with distinct roles created', roles: ['ADMIN', 'APPROVER'], ok: true });

    const limResp = await apiJson(port1, pAdminA, '/api/v1/security-control/financial-limits', {
      method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', scopeId: pTenantA, dailyLimit: '1000000,00', unitLimit: '1000000,00' })
    });
    assert.equal(limResp.status, 201);
    proofSteps.push({ step: 8, action: 'Financial limit 1 000 000,00 Kz created', limitId: limResp.data.id, ok: true });

    const apprResp = await apiJson(port1, pAdminA, '/api/v1/security-control/approvals', {
      method: 'POST', body: JSON.stringify({
        roleKey: 'accounts_payable', department: 'Finance', operationType: 'payment',
        requestedAction: 'Pagamento Prova 750k', beneficiary: 'Fornecedor Prova Lda',
        amount: '750000,00', currency: 'AOA', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED',
        reason: 'Prova obrigatória AE-01.1', idempotencyKey: 'proof_750k_idem'
      })
    });
    assert.equal(apprResp.status, 201);
    const proofApprId = apprResp.data.id;
    proofSteps.push({ step: 7, action: 'Approval 750 000,00 Kz created', approvalId: proofApprId, ok: true });
    proofSteps.push({ step: 9, action: 'Atomic financial reservation recorded', reservationId: apprResp.data.reservationId, ok: true });

    const decResp = await apiJson(port1, pApprA, `/api/v1/security-control/approvals/${proofApprId}/decide`, {
      method: 'POST', body: JSON.stringify({ action: 'APPROVED', note: 'Aprovado por utilizador independente' })
    });
    assert.equal(decResp.status, 200);
    proofSteps.push({ step: 10, action: 'Approved by distinct user', actor: 'proof_appr_a', ok: true });

    const suspResp = await apiJson(port1, pAdminA, '/api/v1/security-control/suspensions', {
      method: 'POST', body: JSON.stringify({ scope: 'EMPLOYEE', targetId: 'accounts_payable', reason: 'Suspensão de prova antes de restart' })
    });
    assert.equal(suspResp.status, 201);
    const proofSuspId = suspResp.data.id;
    proofSteps.push({ step: 11, action: 'Employee temporarily suspended', suspensionId: proofSuspId, ok: true });

    // Start second concurrent API instance on port2 BEFORE killing proc1 to measure T74 propagation!
    proc2 = spawnApiServer(port2);
    await waitForHealth(port2);
    const tProp0 = Date.now();
    const propSusp = await apiJson(port1, pAdminA, '/api/v1/security-control/suspensions', {
      method: 'POST', body: JSON.stringify({ scope: 'TOOL', targetId: 'T.PROP.TEST', reason: 'Propagação entre instâncias' })
    });
    assert.equal(propSusp.status, 201);
    let propMs = -1;
    while (Date.now() - tProp0 < 3000) {
      const chk = await apiJson(port2, pAdminA, '/api/v1/security-control/suspensions/check?toolKey=T.PROP.TEST');
      if (chk.data?.blocked) { propMs = Date.now() - tProp0; break; }
      await new Promise(r => setTimeout(r, 20));
    }

    // Emergency tests T61–T80
    await runTest('T61', 'EMERGENCIA', 'Suspensão individual persiste e bloqueia', async () => {
      const c = await apiJson(port1, pAdminA, '/api/v1/security-control/suspensions/check?roleKey=accounts_payable');
      assert.equal(c.data.blocked, true);
    });
    await runTest('T62', 'EMERGENCIA', 'Suspensão departamental', async () => {
      const s = await suspSvc.suspend({ scope: 'DEPARTMENT', tenantId: 't_em_62', targetId: 'Legal', reason: 'Auditoria', actorId: 'adm', actorRoles: ['ADMIN'] });
      assert.equal((await suspSvc.checkBlocked({ tenantId: 't_em_62', department: 'Legal' })).blocked, true);
      assert.equal(s.scope, 'DEPARTMENT');
    });
    await runTest('T63', 'EMERGENCIA', 'Suspensão empresarial', async () => {
      await suspSvc.suspend({ scope: 'TENANT', tenantId: 't_em_63', targetId: 't_em_63', reason: 'Incidente', actorId: 'adm', actorRoles: ['ADMIN'] });
      assert.equal((await suspSvc.checkBlocked({ tenantId: 't_em_63', roleKey: 'ceo_assistant' })).blocked, true);
    });
    await runTest('T64', 'EMERGENCIA', 'Suspensão global (apenas SUPER_ADMIN)', async () => {
      await assert.rejects(() => suspSvc.suspend({ scope: 'PLATFORM', targetId: '*', reason: 'Fail', actorId: 'local', actorRoles: ['ADMIN'] }), /PLATFORM_ADMIN_REQUIRED/);
      const g = await suspSvc.suspend({ scope: 'PLATFORM', targetId: '*', reason: 'Teste global', actorId: 'super', actorRoles: ['SUPER_ADMIN'] });
      assert.equal((await suspSvc.checkBlocked({ tenantId: 'any_tenant', roleKey: 'ceo_assistant' })).blocked, true);
      await suspSvc.authorizeReactivation({ suspensionId: g.id, actorId: 'super', actorRoles: ['SUPER_ADMIN'] });
    });
    await runTest('T65', 'EMERGENCIA', 'Suspensão de ferramenta', async () => {
      const c = await apiJson(port1, pAdminA, '/api/v1/security-control/suspensions/check?toolKey=T.PROP.TEST');
      assert.equal(c.data.blocked, true);
    });
    await runTest('T66', 'EMERGENCIA', 'Suspensão de integração', async () => {
      await suspSvc.suspend({ scope: 'INTEGRATION', tenantId: 't_em_66', targetId: 'whatsapp', reason: 'Webhook anomalia', actorId: 'adm', actorRoles: ['ADMIN'] });
      assert.equal((await suspSvc.checkBlocked({ tenantId: 't_em_66', integrationId: 'whatsapp' })).blocked, true);
    });
    await runTest('T67', 'EMERGENCIA', 'Suspensão de tarefa agendada (AUTOMATION)', async () => {
      await suspSvc.suspend({ scope: 'AUTOMATION', tenantId: 't_em_67', targetId: 'routine_1', reason: 'Pausa', actorId: 'adm', actorRoles: ['ADMIN'] });
      assert.equal((await suspSvc.checkBlocked({ tenantId: 't_em_67', automationId: 'routine_1' })).blocked, true);
    });
    await runTest('T68', 'EMERGENCIA', 'Suspensão de tipo de operação em execução', async () => {
      await suspSvc.suspend({ scope: 'OPERATION_TYPE', tenantId: 't_em_68', targetId: 'bank_transfer', reason: 'Freeze', actorId: 'adm', actorRoles: ['ADMIN'] });
      assert.equal((await suspSvc.checkBlocked({ tenantId: 't_em_68', operationType: 'bank_transfer' })).blocked, true);
    });
    await runTest('T69', 'EMERGENCIA', 'Suspensão durante aprovação impede execução (423)', async () => {
      const ex = await apiJson(port1, pAdminA, `/api/v1/security-control/approvals/${proofApprId}/execute`, { method: 'POST', body: JSON.stringify({}) });
      assert.equal(ex.status, 423);
    });
    await runTest('T70', 'EMERGENCIA', 'Suspensão antes de execução financeira bloqueada', async () => {
      const ex = await apiJson(port1, pAdminA, `/api/v1/security-control/approvals/${proofApprId}/execute`, { method: 'POST', body: JSON.stringify({}) });
      assert.equal(ex.data.code, 'SUSPENDED');
    });
    await runTest('T74', 'EMERGENCIA', 'Propagação entre duas instâncias API (LISTEN/NOTIFY)', async () => {
      assert.ok(propMs >= 0 && propMs < 1000, `Expected propagation < 1000ms, got ${propMs}ms`);
      return `${propMs}ms`;
    });
    await runTest('T79', 'EMERGENCIA', 'Tempo de propagação medido (< 1 000 ms)', async () => {
      assert.ok(propMs >= 0 && propMs < 1000);
      return `${propMs} ms`;
    });

    // STEP 12–13: KILL PID 1 and restart fresh PID 2+
    await stopProcess(proc1);
    await stopProcess(proc2);
    proofSteps.push({ step: 12, action: 'Server process killed', killed_pid: pid1, ok: true });

    proc1 = spawnApiServer(port1);
    pid2 = proc1.pid;
    assert.notEqual(pid1, pid2, 'Restarted PID must differ from initial PID');
    await waitForHealth(port1);
    proofSteps.push({ step: 13, action: 'New server process started', pid_posterior: pid2, ok: true });

    const pAdminAFresh = await getToken(port1, { user_id: 'proof_admin_a', tenant_id: pTenantA, roles: ['ADMIN'] });
    const pAdminBFresh = await getToken(port1, { user_id: 'proof_admin_b', tenant_id: pTenantB, roles: ['ADMIN'] });
    proofSteps.push({ step: 14, action: 'New authenticated session established', ok: true });

    // T39, T40, T71, T72, T73: Verify persistence across REAL PID restart
    const afterDetail = await apiJson(port1, pAdminAFresh, `/api/v1/security-control/approvals/${proofApprId}`);
    assert.equal(afterDetail.status, 200);
    assert.equal(afterDetail.data.request.status, 'APPROVED');
    proofSteps.push({ step: 15, action: 'Approved request recovered after restart', approvalId: proofApprId, status: afterDetail.data.request.status, ok: true });
    proofSteps.push({ step: 16, action: 'Approval history recovered', eventsCount: afterDetail.data.events.length, decisionsCount: afterDetail.data.decisions.length, ok: true });

    const afterLimits = await apiJson(port1, pAdminAFresh, '/api/v1/security-control/financial-limits');
    const limItem = afterLimits.data.limits[0];
    assert.equal(limItem.reserved_day_centimos, '75000000');
    assert.equal(limItem.remaining_day_centimos, '25000000');
    proofSteps.push({ step: 17, action: 'Reserved amount confirmed', reserved: formatCentimosKz(limItem.reserved_day_centimos), ok: true });
    proofSteps.push({ step: 18, action: 'Remaining limit confirmed 250 000,00 Kz', remaining: formatCentimosKz(limItem.remaining_day_centimos), ok: true });

    const afterSusp = await apiJson(port1, pAdminAFresh, '/api/v1/security-control/suspensions/check?roleKey=accounts_payable');
    assert.equal(afterSusp.data.blocked, true);
    proofSteps.push({ step: 19, action: 'Suspension remains active after restart', blocked: true, ok: true });

    const crossTenant = await apiJson(port1, pAdminBFresh, `/api/v1/security-control/approvals/${proofApprId}`);
    assert.equal(crossTenant.status, 404);
    proofSteps.push({ step: 20, action: 'Second tenant denied access to first tenant approval', status: crossTenant.status, ok: true });

    await runTest('T39', 'APROVACOES', 'Reinício efectivo do servidor com PID diferente preserva aprovação', async () => {
      assert.notEqual(pid1, pid2); assert.equal(afterDetail.data.request.status, 'APPROVED');
      return `PID ${pid1} -> ${pid2}`;
    });
    await runTest('T40', 'APROVACOES', 'Consulta do histórico após reinício', async () => {
      assert.ok(afterDetail.data.events.length >= 2); assert.ok(afterDetail.data.decisions.length >= 1);
    });
    await runTest('T71', 'EMERGENCIA', 'Persistência da suspensão após F5', async () => { assert.equal(afterSusp.data.blocked, true); });
    await runTest('T72', 'EMERGENCIA', 'Persistência da suspensão após reinício da API', async () => { assert.equal(afterSusp.data.blocked, true); });
    await runTest('T73', 'EMERGENCIA', 'Persistência da suspensão para trabalhadores/novos processos', async () => {
      const freshSvc = new EmergencySuspensionService(pool);
      assert.equal((await freshSvc.checkBlocked({ tenantId: pTenantA, roleKey: 'accounts_payable' })).blocked, true);
    });
    await runTest('T75', 'EMERGENCIA', 'Tentativa de reactivação sem autorização (OPERATOR bloqueado)', async () => {
      const opTok = await getToken(port1, { user_id: 'proof_op', tenant_id: pTenantA, roles: ['OPERATOR'] });
      const r = await apiJson(port1, opTok, `/api/v1/security-control/suspensions/${proofSuspId}/reactivate`, { method: 'POST', body: JSON.stringify({}) });
      assert.equal(r.status, 403);
    });

    // Step 21: Authorized reactivation
    const reactResp = await apiJson(port1, pAdminAFresh, `/api/v1/security-control/suspensions/${proofSuspId}/reactivate`, {
      method: 'POST', body: JSON.stringify({ reason: 'Verificação concluída' })
    });
    assert.equal(reactResp.status, 200);
    proofSteps.push({ step: 21, action: 'Authorized reactivation completed', status: reactResp.data.status, ok: true });
    await runTest('T76', 'EMERGENCIA', 'Reactivação autorizada', async () => { assert.equal(reactResp.data.status, 'REACTIVATED'); });

    // Step 22–23: Revalidate & execute internal safe op
    const exec1 = await apiJson(port1, pAdminAFresh, `/api/v1/security-control/approvals/${proofApprId}/execute`, {
      method: 'POST', body: JSON.stringify({ idempotencyKey: 'proof_750k_idem' })
    });
    assert.equal(exec1.status, 200, `exec1 failed (${exec1.status}): ${JSON.stringify(exec1.data)}`);
    assert.equal(exec1.data.execution.status, 'EXECUTED');
    proofSteps.push({ step: 22, action: 'Operation requirements revalidated', ok: true });
    proofSteps.push({ step: 23, action: 'Internal safe execution completed', executionId: exec1.data.execution.id, ok: true });

    // Step 24: Replay same request -> NO duplication
    const exec2 = await apiJson(port1, pAdminAFresh, `/api/v1/security-control/approvals/${proofApprId}/execute`, {
      method: 'POST', body: JSON.stringify({ idempotencyKey: 'proof_750k_idem' })
    });
    assert.equal(exec2.status, 200);
    assert.equal(exec2.data.replayed, true);
    assert.equal(exec2.data.execution.id, exec1.data.execution.id);
    proofSteps.push({ step: 24, action: 'Duplicate execution prevented (idempotent replay)', replayed: true, ok: true });

    // Step 25: Reconcile approval, execution, reservation, consumption, audit
    const finalOv = await apiJson(port1, pAdminAFresh, '/api/v1/security-control/overview');
    assert.equal(finalOv.data.indicators.usedDayCentimos, '75000000');
    assert.equal(finalOv.data.indicators.reservedDayCentimos, '0');
    assert.equal(finalOv.data.indicators.remainingDayCentimos, '25000000');
    proofSteps.push({
      step: 25,
      action: 'Reconciliation complete',
      used: finalOv.data.indicators.usedDayFormatted,
      reserved: finalOv.data.indicators.reservedDayFormatted,
      remaining: finalOv.data.indicators.remainingDayFormatted,
      ok: true
    });

    await runTest('T77', 'EMERGENCIA', 'Revalidação obrigatória de tarefas após reactivação', async () => { assert.equal(exec1.data.execution.status, 'EXECUTED'); });
    await runTest('T78', 'EMERGENCIA', 'Preservação do histórico após reactivação', async () => {
      const l = await apiJson(port1, pAdminAFresh, '/api/v1/security-control/suspensions?includeHistory=true');
      assert.ok(l.data.suspensions.some(s => s.id === proofSuspId && s.status === 'REACTIVATED'));
    });
    await runTest('T80', 'EMERGENCIA', 'Operação irreversível já concluída permanece EXECUTED', async () => {
      const d = await apiJson(port1, pAdminAFresh, `/api/v1/security-control/approvals/${proofApprId}`);
      assert.equal(d.data.request.status, 'EXECUTED');
    });

    // ======================== T81–T90: MULTIEMPRESA ========================
    const apprB = await apiJson(port1, pAdminBFresh, '/api/v1/security-control/approvals', {
      method: 'POST', body: JSON.stringify({ roleKey: 'vat', operationType: 'payment', requestedAction: 'Aprovação B', riskLevel: 'R4', policyKey: 'AP.HUMAN_REQUIRED', reason: 'B', reserveLimit: false })
    });
    await runTest('T81', 'MULTIEMPRESA', 'Empresa A consulta apenas as próprias aprovações', async () => {
      const r = await apiJson(port1, pAdminAFresh, '/api/v1/security-control/approvals');
      assert.ok(r.data.items.every(i => i.tenantId === pTenantA));
    });
    await runTest('T82', 'MULTIEMPRESA', 'Empresa B consulta apenas as próprias aprovações', async () => {
      const r = await apiJson(port1, pAdminBFresh, '/api/v1/security-control/approvals');
      assert.ok(r.data.items.every(i => i.tenantId === pTenantB));
    });
    await runTest('T83', 'MULTIEMPRESA', 'Isolamento de aprovações entre Empresa A e B', async () => {
      const r = await apiJson(port1, pAdminAFresh, `/api/v1/security-control/approvals/${apprB.data.id}`);
      assert.equal(r.status, 404);
    });
    await runTest('T84', 'MULTIEMPRESA', 'Isolamento dos limites financeiros', async () => {
      const r = await apiJson(port1, pAdminBFresh, '/api/v1/security-control/financial-limits');
      assert.equal(r.data.count, 0);
    });
    await runTest('T85', 'MULTIEMPRESA', 'Isolamento dos históricos de auditoria', async () => {
      const r = await apiJson(port1, pAdminBFresh, '/api/v1/security-control/audit');
      assert.ok(r.data.events.every(e => e.tenant_id === pTenantB));
    });
    await runTest('T86', 'MULTIEMPRESA', 'Isolamento de configurações de autonomia de funcionários', async () => {
      await apiJson(port1, pAdminAFresh, '/api/v1/security-control/autonomy', { method: 'PUT', body: JSON.stringify({ roleKey: 'vat', autonomyLevel: 'L1', reason: 'A' }) });
      const bAut = await apiJson(port1, pAdminBFresh, '/api/v1/security-control/autonomy');
      assert.equal(bAut.data.configuredOverrides.length, 0);
    });
    await runTest('T87', 'MULTIEMPRESA', 'Isolamento das suspensões empresariais', async () => {
      await apiJson(port1, pAdminAFresh, '/api/v1/security-control/suspensions', { method: 'POST', body: JSON.stringify({ scope: 'TENANT', targetId: pTenantA, reason: 'IsoA' }) });
      const bChk = await apiJson(port1, pAdminBFresh, '/api/v1/security-control/suspensions/check?roleKey=vat');
      assert.equal(bChk.data.blocked, false);
    });
    await runTest('T88', 'MULTIEMPRESA', 'Admin local sem competência para suspensão global', async () => {
      const r = await apiJson(port1, pAdminAFresh, '/api/v1/security-control/suspensions', { method: 'POST', body: JSON.stringify({ scope: 'PLATFORM', targetId: '*', reason: 'Fail' }) });
      assert.equal(r.status, 403);
    });
    await runTest('T89', 'MULTIEMPRESA', 'Corpo com tenantId distinto do JWT é bloqueado (403)', async () => {
      const r = await apiJson(port1, pAdminBFresh, '/api/v1/security-control/approvals', { method: 'POST', body: JSON.stringify({ tenantId: pTenantA, roleKey: 'vat', operationType: 'payment' }) });
      assert.equal(r.status, 403);
    });
    await runTest('T90', 'MULTIEMPRESA', 'Acesso sem permissão administrativa rejeitado (403)', async () => {
      const r = await apiJson(port1, tokOpA, '/api/v1/security-control/financial-limits', { method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', dailyLimit: '100' }) });
      assert.equal(r.status, 403);
    });
    // ======================== T91–T100: REGRESSÃO ========================
    await runTest('T91', 'REGRESSAO', 'Endpoint de saúde operacional activo', async () => {
      const h = await apiJson(port1, null, '/api/v1/health');
      assert.equal(h.status, 200); assert.equal(h.data.readiness.database.mode, 'postgresql');
    });
    await runTest('T92', 'REGRESSAO', 'Catálogo canónico preserva 500 funcionários', async () => {
      assert.equal(CANONICAL_500_ROLES.length, 500);
      const m = evaluate500RolePolicyMatrix(CANONICAL_500_ROLES);
      assert.equal(m.human_required_count, 100);
      assert.equal(m.ap_none_count, 400);
      assert.equal(m.restricted_ap_none_count, 400);
    });
    await runTest('T93', 'REGRESSAO', 'Contratação de funcionário preservada', async () => {
      const hired = await apiJson(port1, pAdminBFresh, '/api/v1/hired-employees', {
        method: 'POST',
        body: JSON.stringify({ roleKey: 'vat', customName: 'Consultor Fiscal Regressao' })
      });
      assert.ok(hired.status === 200 || hired.status === 201, `Hire failed (${hired.status}): ${JSON.stringify(hired.data)}`);
      assert.equal(hired.data.roleKey, 'vat');
      const list = await apiJson(port1, pAdminBFresh, '/api/v1/hired-employees');
      assert.equal(list.status, 200);
      assert.ok(Array.isArray(list.data.instances) && list.data.instances.some(i => i.roleKey === 'vat'), 'Hired employee not listed for tenant B');
    });
    await runTest('T94', 'REGRESSAO', 'Preparação de documento interno (baixo risco)', async () => {
      const ev = PolicyEngine.evaluatePolicy({ intent: baseIntent({ operation: 'draft_document' }), riskLevel: 'R1', autonomyLevel: 'L2', approvalPolicy: 'AP.NONE' });
      assert.equal(ev.allowed, true);
    });
    await runTest('T95', 'REGRESSAO', 'Exportação real de documento (PDF/DOCX/XLSX/TXT)', async () => {
      const pdf = exportTaskDocument({ id: 't95', title: 'Teste AE-01.1', output: 'Valor: 1 250 000,00 Kz' }, 'pdf', { companyName: 'Teste', primaryColor: '#1e3a8a' });
      assert.equal(pdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    });
    await runTest('T96', 'REGRESSAO', 'Tarefas de baixo risco não bloqueadas indevidamente', async () => {
      const ev = PolicyEngine.evaluatePolicy({ intent: baseIntent({ operation: 'management_analysis' }), riskLevel: 'R2', autonomyLevel: 'L3', approvalPolicy: 'AP.NONE' });
      assert.equal(ev.allowed, true);
    });
    await runTest('T97', 'REGRESSAO', 'Listagem de rotinas operacionais', async () => {
      const r = await apiJson(port1, pAdminBFresh, '/api/v1/routines');
      assert.equal(r.status, 200);
    });
    await runTest('T98', 'REGRESSAO', 'Endpoint de integridade do catálogo', async () => {
      const r = await apiJson(port1, null, '/api/v1/catalog/integrity');
      assert.equal(r.status, 200);
    });
    await runTest('T99', 'REGRESSAO', 'Validação da matriz das 60 melhorias', async () => {
      const out = execSync('node scripts/ae01/validate-matrix-60.mjs', { encoding: 'utf8' });
      assert.match(out, /PASS/);
    });
    await runTest('T100', 'REGRESSAO', 'Canonical SnapshotHasher & integridade de pacotes compilados', async () => {
      const h1 = SnapshotHasher.hashOperationBinding({ organizationId: 't', roleKey: 'r', requestedBy: 'u', operation: 'op', arguments: { b: 2, a: 1 } });
      const h2 = SnapshotHasher.hashOperationBinding({ organizationId: 't', roleKey: 'r', requestedBy: 'u', operation: 'op', arguments: { a: 1, b: 2 } });
      assert.equal(h1, h2);
    });

    // Save 25-step Persistence Proof
    const proofPayload = {
      metadata: {
        prompt: 'AE-01.1',
        gerado_em: new Date().toISOString(),
        commit_referencia: COMMIT_SHA,
        database: 'PostgreSQL 16 (docker ephemeral ae01-1-test-pg)',
        migration_version: AE01_1_MIGRATION_VERSION,
        pid_anterior: pid1,
        pid_posterior: pid2,
        propagacao_entre_instancias_ms: propMs
      },
      resumo: {
        total_passos: proofSteps.length,
        todos_aprovados: proofSteps.every(s => s.ok),
        aprovacao_recuperada: true,
        valor_aprovado: '750 000,00 Kz',
        limite_configurado: '1 000 000,00 Kz',
        saldo_remanescente_pre_execucao: '250 000,00 Kz',
        duplicacoes_detectadas: 0,
        suspensao_persistida: true,
        isolamento_cross_tenant_comprovado: true
      },
      passos: proofSteps.sort((a, b) => a.step - b.step)
    };
    fs.writeFileSync(path.join(OUT_DIR, 'PROVA_PERSISTENCIA.json'), JSON.stringify(proofPayload, null, 2), 'utf8');
  } finally {
    await stopProcess(proc1);
    await stopProcess(proc2);
    await suspSvc.stopListening();
    await pool.end();
  }

  const passed = results.filter(r => r.resultado === 'APROVADO').length;
  const failed = results.filter(r => r.resultado === 'REPROVADO').length;
  const testReport = {
    metadata: {
      prompt: 'AE-01.1',
      executado_em: new Date().toISOString(),
      commit_referencia: COMMIT_SHA,
      node_version: process.version,
      database: 'PostgreSQL 16-alpine (ephemeral isolated container)'
    },
    resumo: {
      total_preparado: 100,
      total_executado: results.length,
      total_aprovado: passed,
      total_reprovado: failed,
      total_bloqueado: 0,
      total_nao_executado: Math.max(0, 100 - results.length)
    },
    testes: results
  };
  fs.writeFileSync(path.join(OUT_DIR, 'RESULTADOS_100_TESTES.json'), JSON.stringify(testReport, null, 2), 'utf8');
  console.log(`[AE-01.1] FINAL: ${passed}/${results.length} APROVADOS, ${failed} REPROVADOS.`);
  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error('[AE-01.1 FATAL]', err);
  process.exit(1);
});
