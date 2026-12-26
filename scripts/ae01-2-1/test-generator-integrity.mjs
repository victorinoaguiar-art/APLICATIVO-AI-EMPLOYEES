import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  resolveTestStatus,
  validateDeliverableDataset,
  evaluateReconciliationGate
} from './evidence-validator.mjs';

const repoRoot = process.cwd();
const results = [];

function runCase(id, name, mappedVId, fn) {
  const startedAt = new Date().toISOString();
  try {
    fn();
    results.push({ id, mappedVId, name, executed: true, passed: true, status: 'APROVADO', executedAt: startedAt });
    console.log(`[PASS] ${id} (${mappedVId}) — ${name}`);
  } catch (err) {
    results.push({ id, mappedVId, name, executed: true, passed: false, status: 'REPROVADO', error: err?.message || String(err), executedAt: startedAt });
    console.error(`[FAIL] ${id} (${mappedVId}) — ${name}: ${err?.message || err}`);
  }
}

// 1. Unexecuted case stays strictly NAO_EXECUTADO (never hardcoded APROVADO)
runCase('GEN-01', 'Caso não executado permanece NAO_EXECUTADO', 'V46', () => {
  assert.equal(resolveTestStatus(null), 'NAO_EXECUTADO');
  assert.equal(resolveTestStatus({ id: 'X1', executed: false }), 'NAO_EXECUTADO');
  assert.equal(resolveTestStatus({ id: 'X2', status: 'NAO_EXECUTADO' }), 'NAO_EXECUTADO');
});

// 2. Failed case produces REPROVADO (never masked as APROVADO)
runCase('GEN-02', 'Caso falhado produz REPROVADO', 'V47', () => {
  assert.equal(resolveTestStatus({ id: 'X3', executed: true, passed: false, status: 'REPROVADO' }), 'REPROVADO');
  assert.equal(resolveTestStatus({ id: 'X4', executed: true, passed: false }), 'REPROVADO');
});

// 3. Missing evidence causes validator to fail explicitly
runCase('GEN-03', 'Evidência inexistente ou .log ignorado reprova o validador', 'V48', () => {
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
runCase('GEN-04', 'Resultado contraditório (APROVADO com passed=false) é rejeitado', 'V49', () => {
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
runCase('GEN-05', 'Divergência de reconciliação impede declaração de sucesso', 'V50', () => {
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

// 6. Partial / interrupted synthetic statuses stay PARCIAL / BLOQUEADO (never promoted to APROVADO)
runCase('GEN-06', 'Execução parcial ou interrompida permanece PARCIAL ou BLOQUEADO', 'VA01', () => {
  assert.equal(resolveTestStatus({ id: 'X7', executed: true, status: 'PARCIAL' }), 'PARCIAL');
  assert.equal(resolveTestStatus({ id: 'X8', executed: false, status: 'BLOQUEADO' }), 'BLOQUEADO');
  assert.equal(resolveTestStatus({ id: 'X9', executed: true, passed: true, status: 'APROVADO', evidenceRef: 'package.json' }), 'APROVADO');
});

// 7. Missing generator result leaves V46-V50 strictly NAO_EXECUTADO
runCase('GEN-07', 'Ausência de resultado do executor impede marcação automática de aprovação', 'VA02', () => {
  const lookup = new Map();
  const missing = lookup.get('GEN-01');
  assert.equal(resolveTestStatus(missing || null), 'NAO_EXECUTADO');
});

const failed = results.filter(r => !r.passed).length;
let headCommit = 'unknown';
try {
  headCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
} catch {}

const payload = {
  generatorScript: 'scripts/ae01-2-1/test-generator-integrity.mjs',
  validatorScript: 'scripts/ae01-2-1/evidence-validator.mjs',
  executedAt: new Date().toISOString(),
  commitRef: process.env.IMPLEMENTATION_COMMIT || headCommit,
  total: results.length,
  passed: results.length - failed,
  failed,
  overallStatus: failed === 0 ? 'APROVADO' : 'REPROVADO',
  results
};

const outFlag = process.argv.find(a => a.startsWith('--out='));
const defaultOut = path.resolve(repoRoot, 'docs', 'ai-employees', 'AE-01.2.1', 'resultados', 'generator_integrity_results.json');
const targets = outFlag ? [path.resolve(outFlag.slice(6))] : [defaultOut];
for (const tp of targets) {
  fs.mkdirSync(path.dirname(tp), { recursive: true });
  fs.writeFileSync(tp, JSON.stringify(payload, null, 2), 'utf8');
}

console.log(JSON.stringify({ event: 'GENERATOR_INTEGRITY_DONE', targets, total: payload.total, passed: payload.passed, failed: payload.failed }));
if (failed > 0) process.exit(1);
