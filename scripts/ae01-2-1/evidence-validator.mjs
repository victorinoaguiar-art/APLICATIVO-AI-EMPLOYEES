import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

function sha256File(fp) {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
}

function isGitIgnored(repoRoot, relPath) {
  try {
    execFileSync('git', ['check-ignore', '-q', relPath], { cwd: repoRoot, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Pure validation function exported for self-testing (test-generator-integrity.mjs).
 */
export function validateDeliverableDataset({ repoRoot, baseDir, manifest, matrix, expectedImplementationCommit }) {
  const errors = [];
  const warnings = [];
  const checkedPaths = [];

  if (!manifest || !Array.isArray(manifest.files)) {
    errors.push('MANIFESTO_INVALIDO: campo files ausente ou inválido.');
    return { valid: false, errors, warnings, checkedPathsCount: 0 };
  }

  for (const entry of manifest.files) {
    const rel = String(entry.path || '').replace(/\\/g, '/');
    if (!rel) {
      errors.push('MANIFESTO_ENTRADA_SEM_CAMINHO');
      continue;
    }
    if (/\.log$/i.test(rel)) {
      errors.push(`EVIDENCIA_LOG_PROIBIDA: '${rel}' termina em .log (ignorado por .gitignore).`);
    }
    const full = path.resolve(repoRoot, rel);
    if (!fs.existsSync(full)) {
      errors.push(`EVIDENCIA_INEXISTENTE: '${rel}' não existe no disco.`);
      continue;
    }
    if (isGitIgnored(repoRoot, rel)) {
      errors.push(`EVIDENCIA_IGNORADA_GIT: '${rel}' é ignorado pelo .gitignore.`);
    }
    const actualSha = sha256File(full);
    if (entry.sha256 && entry.sha256 !== actualSha) {
      errors.push(`SHA256_DIVERGENTE: '${rel}' esperado=${entry.sha256} actual=${actualSha}`);
    }
    checkedPaths.push(rel);
  }

  if (matrix && Array.isArray(matrix.tests)) {
    for (const t of matrix.tests) {
      // Detect contradictory status vs passed flag
      if (t.status === 'APROVADO' && t.passed === false) {
        errors.push(`RESULTADO_CONTRADITORIO: ${t.id} tem status=APROVADO mas passed=false.`);
      }
      if (t.status === 'REPROVADO' && t.passed === true) {
        errors.push(`RESULTADO_CONTRADITORIO: ${t.id} tem status=REPROVADO mas passed=true.`);
      }
      if (t.status === 'APROVADO') {
        if (!t.evidenceRef) {
          errors.push(`APROVADO_SEM_EVIDENCIA: ${t.id}`);
        } else {
          const evRel = String(t.evidenceRef).replace(/\\/g, '/').split('#')[0];
          const fullEv = path.resolve(repoRoot, evRel);
          if (!fs.existsSync(fullEv)) {
            errors.push(`EVIDENCIA_TESTE_AUSENTE: ${t.id} -> '${evRel}'`);
          } else if (isGitIgnored(repoRoot, evRel)) {
            errors.push(`EVIDENCIA_TESTE_IGNORADA: ${t.id} -> '${evRel}'`);
          }
          if (/\.log$/i.test(evRel)) {
            errors.push(`EVIDENCIA_TESTE_LOG: ${t.id} aponta para ficheiro .log '${evRel}'`);
          }
        }
        if (expectedImplementationCommit && t.executionCommit && t.executionCommit !== expectedImplementationCommit) {
          errors.push(`COMMIT_DIVERGENTE: ${t.id} executado em ${t.executionCommit}, esperado ${expectedImplementationCommit}`);
        }
      }

      // Specific AE-01.2.1 alignments (Correcção 08)
      if (t.id === 'T91' && /\/health/i.test(String(t.evidence || t.description || '')) && !/chat/i.test(String(t.description || ''))) {
        errors.push('ALINHAMENTO_T91_INVALIDO: T91 deve referenciar chat real no navegador, não /health.');
      }
      if (t.id === 'T100' && /SnapshotHasher/i.test(String(t.description || '')) && !/build/i.test(String(t.description || ''))) {
        errors.push('ALINHAMENTO_T100_INVALIDO: T100 deve referenciar build integrado e regressão.');
      }
      if (t.id === 'I25' && /\.log$/i.test(String(t.evidenceRef || ''))) {
        errors.push('ALINHAMENTO_I25_INVALIDO: I25 não pode apontar para ficheiro .log ignorado pelo Git.');
      }
    }
  }

  // Scan markdown files inside baseDir for references to missing `.log` or broken local AE-01.2.1 paths
  if (baseDir && fs.existsSync(baseDir)) {
    const mdFiles = fs.readdirSync(baseDir).filter(f => f.endsWith('.md'));
    const pathRe = /(docs\/ai-employees\/AE-01\.2\.1\/[A-Za-z0-9._\-\/]+\.(?:json|md|txt|png|xlsx|pdf|log))/g;
    for (const mf of mdFiles) {
      const content = fs.readFileSync(path.join(baseDir, mf), 'utf8');
      let m;
      while ((m = pathRe.exec(content)) !== null) {
        const ref = m[1];
        if (ref.endsWith('VALIDACAO_EVIDENCIAS.json')) continue;
        if (/\.log$/i.test(ref)) {
          errors.push(`MD_REFERENCIA_LOG: ${mf} referencia '${ref}'`);
        } else if (!fs.existsSync(path.resolve(repoRoot, ref))) {
          errors.push(`MD_LINK_QUEBRADO: ${mf} referencia '${ref}' inexistente`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    checkedPathsCount: checkedPaths.length
  };
}

/**
 * Pure status normalization helper used by the deliverable generator.
 * NEVER defaults to APROVADO; unexecuted cases stay NAO_EXECUTADO.
 */
export function resolveTestStatus(rawResult) {
  if (!rawResult) {
    return 'NAO_EXECUTADO';
  }
  if (rawResult.status === 'BLOQUEADO') return 'BLOQUEADO';
  if (rawResult.status === 'PARCIAL') return 'PARCIAL';
  if (rawResult.executed === false || rawResult.status === 'NAO_EXECUTADO') {
    return 'NAO_EXECUTADO';
  }
  if (rawResult.status === 'APROVADO' && rawResult.passed === false) {
    throw new Error(`CONTRADICTORY_RESULT: ${rawResult.id || 'unknown'} marked APROVADO with passed=false`);
  }
  if (rawResult.status === 'REPROVADO' && rawResult.passed === true) {
    throw new Error(`CONTRADICTORY_RESULT: ${rawResult.id || 'unknown'} marked REPROVADO with passed=true`);
  }
  if (rawResult.passed === true && rawResult.status !== 'REPROVADO') {
    if (!rawResult.evidenceRef) {
      throw new Error(`MISSING_EVIDENCE: ${rawResult.id || 'unknown'} cannot be APROVADO without evidenceRef`);
    }
    return 'APROVADO';
  }
  return 'REPROVADO';
}

export function evaluateReconciliationGate(rows) {
  let totalDivergence = 0;
  for (const r of rows || []) {
    const div = Number(r.divergence ?? (Number(r.finalCount || 0) - Number(r.initialCount || 0)));
    totalDivergence += Math.abs(div);
  }
  return {
    ok: totalDivergence === 0,
    status: totalDivergence === 0 ? 'RECONCILIADO_SEM_DIVERGENCIA' : 'DIVERGENCIA_DETECTADA',
    totalDivergence
  };
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/%20/g, ' ')).toLowerCase();
if (isMain) {
  const repoRoot = process.cwd();
  const baseDir = path.resolve(repoRoot, 'docs/ai-employees/AE-01.2.1');
  const manifestPath = path.join(baseDir, 'MANIFESTO_EVIDENCIAS.json');
  const matrixPath = path.join(baseDir, 'MATRIZ_235_TESTES.json');

  if (!fs.existsSync(manifestPath)) {
    console.error(`[VALIDATOR] Missing ${manifestPath}`);
    process.exit(1);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const matrix = fs.existsSync(matrixPath) ? JSON.parse(fs.readFileSync(matrixPath, 'utf8')) : null;
  const result = validateDeliverableDataset({
    repoRoot,
    baseDir,
    manifest,
    matrix,
    expectedImplementationCommit: manifest.implementationCommit || null
  });

  const outPath = path.join(baseDir, 'VALIDACAO_EVIDENCIAS.json');
  fs.writeFileSync(
    outPath,
    JSON.stringify({
      validatedAt: new Date().toISOString(),
      implementationCommit: manifest.implementationCommit || null,
      ...result
    }, null, 2),
    'utf8'
  );

  console.log(JSON.stringify({ valid: result.valid, checkedPathsCount: result.checkedPathsCount, errorsCount: result.errors.length, errors: result.errors.slice(0, 20) }));
  if (!result.valid) process.exit(1);
}
