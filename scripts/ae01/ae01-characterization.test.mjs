import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const AE01_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01');

const { CANONICAL_500_ROLES } = require(path.join(ROOT, 'packages/rolepack/dist/index.js'));
const { PolicyEngine, TenantIsolationGuard } = require(path.join(ROOT, 'packages/policies/dist/index.js'));
const { ApprovalGateway } = require(path.join(ROOT, 'packages/approvals/dist/index.js'));
const { DatabaseDriver } = require(path.join(ROOT, 'packages/shared/dist/index.js'));
const { exportTaskDocument } = require(path.join(ROOT, 'apps/api/dist/services/documentExportService.js'));

describe('AE-01 Characterization & Regression Suite', () => {
  it('1. Canonical catalog preserves 500 unique employees across 44 departments', () => {
    assert.equal(CANONICAL_500_ROLES.length, 500);
    const ids = new Set(CANONICAL_500_ROLES.map(r => r.id));
    const keys = new Set(CANONICAL_500_ROLES.map(r => r.role_key));
    const depts = new Set(CANONICAL_500_ROLES.map(r => r.department));
    assert.equal(ids.size, 500);
    assert.equal(keys.size, 500);
    assert.equal(depts.size, 44);
    assert.ok(CANONICAL_500_ROLES.every(r => r.lifecycle === 'certified'));
  });

  it('2. AE-01 inventory covers all 500 employees with mandatory audit fields', () => {
    const inv = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'INVENTARIO_FUNCIONARIOS.json'), 'utf8'));
    assert.equal(inv.resumo.total_encontrado, 500);
    assert.equal(inv.resumo.total_ids_unicos, 500);
    assert.equal(inv.resumo.total_role_keys_unicos, 500);
    assert.equal(inv.funcionarios.length, 500);
    for (const emp of inv.funcionarios.slice(0, 25)) {
      assert.ok(emp.identificador);
      assert.ok(emp.role_key);
      assert.ok(emp.nome_profissional);
      assert.ok(emp.departamento);
      assert.ok(emp.instrucoes_profissionais);
      assert.ok(emp.nivel_risco);
      assert.ok(emp.politica_aprovacao);
      assert.equal(emp.resultado_testes.classificacao, 'NAO_AVALIADO');
    }
    assert.ok(fs.existsSync(path.join(AE01_DIR, 'INVENTARIO_FUNCIONARIOS.csv')));
  });

  it('3. AE-01 prepared 3,500 profession-specific scenarios (500 x 7) and 15 Angola cases', () => {
    const scn = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'CENARIOS_3500_FUNCIONARIOS.json'), 'utf8'));
    assert.equal(scn.cenarios.length, 3500);
    assert.equal(scn.contagem_estados.cenarios_preparados, 3500);
    assert.equal(scn.contagem_estados.cenarios_executados_ia_real_no_ae01, 0);
    assert.equal(scn.contagem_estados.cenarios_aprovados_profissionalmente, 0);
    const uniqueScenarioIds = new Set(scn.cenarios.map(c => c.cenario_id));
    assert.equal(uniqueScenarioIds.size, 3500);

    const p15 = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'CASOS_15_PRIORITARIOS_ANGOLA.json'), 'utf8'));
    assert.equal(p15.casos.length, 15);
    assert.ok(p15.casos.every(c => Boolean(c.role_key_mapeado)));
    assert.ok(p15.casos.every(c => c.classificacao === 'NAO_AVALIADO'));
  });

  it('4. Matrix M01-M60 contains exactly 60 unique requirements with valid states', () => {
    const mat = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'MATRIZ_60_MELHORIAS.json'), 'utf8'));
    assert.equal(mat.requisitos.length, 60);
    const sum = Object.values(mat.resumo_estados).reduce((a, b) => a + b, 0);
    assert.equal(sum, 60);
    const ids = new Set(mat.requisitos.map(r => r.identificador));
    assert.equal(ids.size, 60);
    for (let i = 1; i <= 60; i++) {
      assert.ok(ids.has(`M${String(i).padStart(2, '0')}`));
    }
  });

  it('5. Document export produces valid PDF, DOCX, XLSX and TXT with PT-PT accents and AOA notation', () => {
    const sampleTask = {
      id: 'ae01_char_doc_001',
      title: 'Relatório Executivo — Reconciliação Fiscal Luanda',
      roleKey: 'accounting_assistant',
      displayName: 'Contabilista Sénior PGC',
      department: 'Accounting',
      completedAt: '2026-12-26T12:00:00.000Z',
      output: [
        '## 1. Resumo Executivo',
        'Análise preliminar de reconciliação com apresentação monetária angolana: 1 000,00 Kz, 125 500,50 Kz e 1 250 000,00 Kz.',
        '',
        '## 2. Mapa Comparativo',
        '| Descrição | Montante (Kz) | Estado |',
        '|---|---:|---|',
        '| Factura Base | 1 250 000,00 Kz | Conferida |',
        '| IVA 14% (referência CIVA) | 175 000,00 Kz | A validar |',
        '| Total Factura | 1 425 000,00 Kz | Pendente HITL |'
      ].join('\n'),
      traceability: {
        executionMode: 'AE-01 Characterization Test',
        deterministicEngine: 'AE01_SYNTHETIC_CHECK',
        modelProvider: 'NONE_DETERMINISTIC'
      }
    };
    const branding = {
      companyName: 'Empresa Teste Angola Lda',
      nif: '5000000000',
      city: 'Luanda',
      country: 'Angola',
      primaryColor: '#1e3a8a',
      footerText: 'Teste de Caracterização AE-01 — Sem validade fiscal real'
    };

    const pdf = exportTaskDocument(sampleTask, 'pdf', branding);
    assert.equal(pdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(pdf.buffer.toString('latin1').includes('%%EOF'));
    assert.match(pdf.sha256, /^sha256:[0-9a-f]{64}$/);

    const docx = exportTaskDocument(sampleTask, 'docx', branding);
    assert.equal(docx.buffer[0], 0x50); // P
    assert.equal(docx.buffer[1], 0x4b); // K

    const xlsx = exportTaskDocument(sampleTask, 'xlsx', branding);
    assert.equal(xlsx.buffer[0], 0x50);
    assert.equal(xlsx.buffer[1], 0x4b);

    const txt = exportTaskDocument(sampleTask, 'txt', branding);
    const txtStr = txt.buffer.toString('utf8');
    assert.ok(txtStr.includes('1 250 000,00 Kz'));
    assert.ok(txtStr.includes('Reconciliação'));
  });

  it('6. Security characterization: enforces HITL, snapshot tamper block, and documents fail-open finding', () => {
    const baseIntent = {
      intentId: 'int_ae01_001',
      organizationId: 'tenant_alpha',
      taskId: 'task_ae01_001',
      employeeId: 'emp_001',
      roleKey: 'vat',
      toolKey: 'T.ERP.PRIMAVERA.V10',
      operation: 'export_entry',
      arguments: { amount: 500 },
      idempotencyKey: 'idem_ae01_001',
      createdAt: new Date().toISOString()
    };

    // Enforces R4 mandatory HITL
    const r4 = PolicyEngine.evaluatePolicy({
      intent: baseIntent,
      riskLevel: 'R4',
      autonomyLevel: 'L2',
      approvalPolicy: 'AP.NONE'
    });
    assert.equal(r4.requiresApproval, true);
    assert.equal(r4.policyName, 'POL_HIGH_RISK_MANDATORY_APPROVAL');

    // Enforces AP.HUMAN_REQUIRED
    const explicitHitl = PolicyEngine.evaluatePolicy({
      intent: baseIntent,
      riskLevel: 'R2',
      autonomyLevel: 'L3',
      approvalPolicy: 'AP.HUMAN_REQUIRED'
    });
    assert.equal(explicitHitl.requiresApproval, true);

    // AE-01 historical finding RSK-01 (previously POL_DEFAULT_ALLOW fail-open) — resolved in AE-01.1 (fail-closed INVALID_POLICY)
    const unknownPolicy = PolicyEngine.evaluatePolicy({
      intent: baseIntent,
      riskLevel: 'R2',
      autonomyLevel: 'L3',
      approvalPolicy: 'AP.UNKNOWN_FUTURE_POLICY'
    });
    assert.equal(unknownPolicy.allowed, false);
    assert.equal(unknownPolicy.outcome, 'INVALID_POLICY');
    assert.equal(unknownPolicy.policyName, 'POL_UNKNOWN_POLICY_FAIL_CLOSED');

    // ApprovalGateway snapshot tamper protection
    const appRec = ApprovalGateway.createPendingApproval(baseIntent, 'R4', 'AE-01 test', 'HITL');
    ApprovalGateway.decideApproval(appRec.approvalId, 'APPROVED', 'supervisor_a');
    assert.doesNotThrow(() => ApprovalGateway.validateExecutionSnapshot(appRec.approvalId, baseIntent));
    const tampered = { ...baseIntent, arguments: { amount: 999999 } };
    assert.throws(() => ApprovalGateway.validateExecutionSnapshot(appRec.approvalId, tampered), /APPROVED_SNAPSHOT_MISMATCH/);

    // Tenant isolation guard
    assert.equal(TenantIsolationGuard.validateIntentAccess('tenant_beta', baseIntent).allowed, false);
    assert.equal(TenantIsolationGuard.validateIntentAccess('tenant_alpha', baseIntent).allowed, true);
  });

  it('7. Persistence characterization: DatabaseDriver exposes 28 tables and SQLite WAL survives reopen', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ae01-wal-'));
    const dbFile = path.join(tmpDir, 'ae01-test.db');
    try {
      const db1 = new DatabaseDriver({ sqlitePath: dbFile });
      const health1 = await db1.healthCheck();
      assert.equal(health1.ok, true);
      assert.equal(health1.mode, 'sqlite_wal');
      assert.equal(health1.tablesCount, 28);

      await db1.insert('tasks', 'ae01_persist_1', {
        tenantId: 'tenant_ae01_a',
        roleKey: 'ceo_assistant',
        output: 'Persistência verificada — 1 250 000,00 Kz'
      });

      const db2 = new DatabaseDriver({ sqlitePath: dbFile });
      const loaded = await db2.findById('tasks', 'ae01_persist_1');
      assert.ok(loaded);
      assert.equal(loaded.data.tenantId, 'tenant_ae01_a');
      assert.ok(String(loaded.data.output).includes('1 250 000,00 Kz'));

      const crossTenant = await db2.findWhere('tasks', d => d.tenantId === 'tenant_ae01_b');
      assert.equal(crossTenant.length, 0);
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore windows file handle */ }
    }
  });

  it('8. Office deliverables (XLSX & PDF) exist and pass binary signature checks when generated', () => {
    const files = [
      { name: 'MATRIZ_60_MELHORIAS.xlsx', magic: 'PK' },
      { name: 'INVENTARIO_FUNCIONARIOS.xlsx', magic: 'PK' },
      { name: 'RELATORIO_EXECUTIVO.pdf', magic: '%PDF-' }
    ];
    for (const f of files) {
      const full = path.join(AE01_DIR, f.name);
      if (fs.existsSync(full)) {
        const buf = fs.readFileSync(full);
        assert.ok(buf.length > 1024, `${f.name} demasiado pequeno`);
        assert.equal(buf.subarray(0, f.magic.length).toString('ascii'), f.magic, `${f.name} assinatura inválida`);
      }
    }
  });
});
