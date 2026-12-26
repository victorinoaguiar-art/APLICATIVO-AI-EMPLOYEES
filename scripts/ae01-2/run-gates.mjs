import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.2', 'resultados', 'gates_summary.json');
fs.mkdirSync(path.dirname(OUT), { recursive: true });

const GATES = [
  ['build:packages', 'npm', ['run', 'build:packages']],
  ['typecheck', 'npm', ['run', 'typecheck']],
  ['lint', 'npm', ['run', 'lint']],
  ['npm test', 'npm', ['test']],
  ['validate:manifests', 'npm', ['run', 'validate:manifests']],
  ['verify:hashes', 'npm', ['run', 'verify:hashes']],
  ['verify:security', 'npm', ['run', 'verify:security']],
  ['verify:payments', 'npm', ['run', 'verify:payments']],
  ['verify:auth', 'npm', ['run', 'verify:auth']],
  ['build-matrix-60', process.execPath, ['scripts/ae01/build-matrix-60.mjs']],
  ['validate-matrix-60', process.execPath, ['scripts/ae01/validate-matrix-60.mjs']],
  ['ae01-characterization', process.execPath, ['--test', 'scripts/ae01/ae01-characterization.test.mjs']],
  ['validate-100-tests-matrix', process.execPath, ['scripts/ae01-1-1/validate-100-tests-matrix.mjs']]
];

const results = [];
for (const [name, bin, args] of GATES) {
  const t0 = Date.now();
  const res = spawnSync(bin, args, {
    cwd: ROOT,
    shell: process.platform === 'win32' && bin === 'npm',
    encoding: 'utf8'
  });
  const exitCode = res.status ?? 1;
  results.push({ name, exitCode, durationMs: Date.now() - t0 });
  console.log(`[${exitCode === 0 ? 'PASS' : 'FAIL'}] ${name} (${Date.now() - t0}ms)`);
  if (exitCode !== 0) {
    console.error((res.stderr || res.stdout || '').slice(-600));
  }
}

fs.writeFileSync(OUT, JSON.stringify({
  executedAt: new Date().toISOString(),
  total: results.length,
  passed: results.filter(r => r.exitCode === 0).length,
  failed: results.filter(r => r.exitCode !== 0).length,
  gates: results
}, null, 2));

if (results.some(r => r.exitCode !== 0)) process.exit(1);
