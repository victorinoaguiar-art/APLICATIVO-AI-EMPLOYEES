import assert from 'node:assert/strict';
import * as path from 'node:path';
import {
  resolveTestStatus,
  validateDeliverableDataset,
  evaluateReconciliationGate
} from './evidence-validator.mjs';

const repoRoot = process.cwd();
const results = [];

function runCase(id, name, fn) {
  try {
    fn();
    results.push({ id, name, passed: true });
    console.log(`[PASS] ${id} — ${name}`);
  } catch (err) {
    results.push({ id, name, passed: false, error: err?.message || String(err) });
    console.error(`[FAIL] ${id} — ${name}: ${err?.message || err}`);
  }
}

// 1. Unexecuted case stays strictly NAO_EXECUTADO (never hardcoded APROVADO)
runCase('GEN-01', 'Caso não executado permanece NAO_EXECUTADO', () => {
  assert.equal(resolveTestStatus(null), 'NAO_EXECUTADO');
  assert.equal(resolveTestStatus({ id: 'X1', executed: false }), 'NAO_EXECUTADO');
  assert.equal(resolveTestStatus({ id: 'X2', status: 'NAO_EXECUTADO' }), 'NAO_EXECUTADO');
});

// 2. Failed case produces REPROVADO (never masked as APROVADO)
runCase('GEN-02', 'Caso falhado produz REPROVADO', () => {
  assert.equal(resolveTestStatus({ id: 'X3', executed: true, passed: false, status: 'REPROVADO' }), 'REPROVADO');
  assert.equal(resolveTestStatus({ id: 'X4', executed: true, passed: false }), 'REPROVADO');
});

// 3. Missing evidence causes validator to fail explicitly
runCase('GEN-03', 'Evidência inexistente ou .log ignorado reprova o validador', () => {
  const out = validateDeliverableDataset({
    repoRoot,
    baseDir: null,
    manifest: {
      implementationCommit: 'abc123',
      files: [
        { path: 'docs/ai-employees/AE-01.2.1/NAO_EXISTE_XYZ.json', sha256: '0000' },
        { path: 'docs/ai-employees/AE-01.2.1/clean_build_web.log', sha256: '0000' }
      ]
    },
    matrix: {
      tests: [{ id: 'V99', status: 'APROVADO', passed: true, evidenceRef: null }]
    },
    expectedImplementationCommit: 'abc123'
  });
  assert.equal(out.valid, false);
  assert.ok(out.errors.some(e => e.includes('EVIDENCIA_INEXISTENTE')));
  assert.ok(out.errors.some(e => e.includes('EVIDENCIA_LOG_PROIBIDA')));
  assert.ok(out.errors.some(e => e.includes('APROVADO_SEM_EVIDENCIA')));
});

// 4. Contradictory result is rejected
runCase('GEN-04', 'Resultado contraditório (APROVADO com passed=false) é rejeitado', () => {
  assert.throws(
    () => resolveTestStatus({ id: 'X5', executed: true, passed: false, status: 'APROVADO', evidenceRef: 'foo.json' }),
    /CONTRADICTORY_RESULT/
  );
  const out = validateDeliverableDataset({
    repoRoot,
    baseDir: null,
    manifest: { implementationCommit: 'abc123', files: [] },
    matrix: {
      tests: [{ id: 'X6', status: 'APROVADO', passed: false, evidenceRef: 'package.json' }]
    },
    expectedImplementationCommit: 'abc123'
  });
  assert.equal(out.valid, false);
  assert.ok(out.errors.some(e => e.includes('RESULTADO_CONTRADITORIO')));
});

// 5. Reconciliation divergence blocks success
runCase('GEN-05', 'Divergência de reconciliação impede declaração de sucesso', () => {
  const bad = evaluateReconciliationGate([
    { entity: 'documents', initialCount: 150, finalCount: 149, divergence: 1 }
  ]);
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 'DIVERGENCIA_DETECTADA');
  assert.equal(bad.totalDivergence, 1);

  const good = evaluateReconciliationGate([
    { entity: 'documents', initialCount: 150, finalCount: 150, divergence: 0 }
  ]);
  assert.equal(good.ok, true);
  assert.equal(good.status, 'RECONCILIADO_SEM_DIVERGENCIA');
});

const failed = results.filter(r => !r.passed).length;
console.log(JSON.stringify({ total: results.length, passed: results.length - failed, failed, results }));
if (failed > 0) process.exit(1);
