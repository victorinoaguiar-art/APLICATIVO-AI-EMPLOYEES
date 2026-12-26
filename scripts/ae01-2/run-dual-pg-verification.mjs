import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.2');
const RES_DIR = path.join(OUT_DIR, 'resultados');
fs.mkdirSync(RES_DIR, { recursive: true });

const SRC = 'ae01-2-pg-src';
const DST = 'ae01-2-pg-dst';
const SRC_PORT = '55511';
const DST_PORT = '55512';
const PG_USER = 'ae_admin';
const PG_PASS = crypto.randomBytes(18).toString('hex');
const SRC_DB = 'ae_platform_test';
const DST_DB = 'ae_platform_restore_verify';

function docker(args, allowFail = false) {
  const res = spawnSync('docker', args, { encoding: 'utf8' });
  if (res.status !== 0 && !allowFail) {
    throw new Error(`docker ${args.join(' ')} failed: ${res.stderr || res.stdout}`);
  }
  return res;
}

function waitPgReady(container, user, db) {
  for (let i = 0; i < 40; i++) {
    const r = docker(['exec', container, 'pg_isready', '-U', user, '-d', db], true);
    if (r.status === 0) return;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  }
  throw new Error(`Timeout waiting for PostgreSQL container ${container}`);
}

function runNodeScript(scriptRel, envExtra) {
  console.log(`\n>>> Running ${scriptRel}`);
  const r = spawnSync(process.execPath, [path.join(ROOT, scriptRel)], {
    cwd: ROOT,
    env: { ...process.env, ...envExtra },
    stdio: 'inherit'
  });
  return r.status ?? 1;
}

const keepForBrowser = process.argv.includes('--keep-containers');
const onlyAe012 = process.argv.includes('--only-ae012');

try {
  // Clean any stale containers from prior aborted run
  docker(['rm', '-f', SRC, DST], true);

  console.log('Starting isolated PostgreSQL 16 containers (src:55511 & dst:55512)...');
  docker([
    'run', '-d', '--name', SRC,
    '-e', `POSTGRES_USER=${PG_USER}`,
    '-e', `POSTGRES_PASSWORD=${PG_PASS}`,
    '-e', `POSTGRES_DB=${SRC_DB}`,
    '-p', `127.0.0.1:${SRC_PORT}:5432`,
    'postgres:16-alpine'
  ]);
  docker([
    'run', '-d', '--name', DST,
    '-e', `POSTGRES_USER=${PG_USER}`,
    '-e', `POSTGRES_PASSWORD=${PG_PASS}`,
    '-e', `POSTGRES_DB=${DST_DB}`,
    '-p', `127.0.0.1:${DST_PORT}:5432`,
    'postgres:16-alpine'
  ]);

  waitPgReady(SRC, PG_USER, SRC_DB);
  waitPgReady(DST, PG_USER, DST_DB);
  console.log('Both PostgreSQL 16 containers are ready.');

  const srcUrl = `postgresql://${PG_USER}:${encodeURIComponent(PG_PASS)}@127.0.0.1:${SRC_PORT}/${SRC_DB}`;

  // 1. Run AE-01.2 dual-PG16 suite (D01-D55, F01-F15, 30 docs, 3-company financial proof, benchmark)
  const ae012Exit = runNodeScript('scripts/ae01-2/run-ae01-2-suite.mjs', {
    AE01_2_SRC_CONTAINER: SRC,
    AE01_2_DST_CONTAINER: DST,
    AE01_2_SRC_PORT: SRC_PORT,
    AE01_2_DST_PORT: DST_PORT,
    AE01_2_PG_USER: PG_USER,
    AE01_2_PG_PASS: PG_PASS
  });

  let t100Exit = 0;
  let i25Exit = 0;
  if (!onlyAe012) {
    // 2. Revalidate T01-T100 against fresh PG16 database inside SRC container
    docker(['exec', SRC, 'psql', '-U', PG_USER, '-d', SRC_DB, '-c', 'DROP DATABASE IF EXISTS ae01_1_reval_test;'], true);
    docker(['exec', SRC, 'psql', '-U', PG_USER, '-d', SRC_DB, '-c', 'CREATE DATABASE ae01_1_reval_test;']);
    const t100Url = `postgresql://${PG_USER}:${encodeURIComponent(PG_PASS)}@127.0.0.1:${SRC_PORT}/ae01_1_reval_test`;
    t100Exit = runNodeScript('scripts/ae01-1/run-100-tests-and-proof.mjs', {
      AE01_1_TEST_DB_URL: t100Url,
      NODE_ENV: 'test'
    });

    // 3. Revalidate I01-I25 against fresh PG16 database inside SRC container
    docker(['exec', SRC, 'psql', '-U', PG_USER, '-d', SRC_DB, '-c', 'DROP DATABASE IF EXISTS ae01_1_1_reval_test;'], true);
    docker(['exec', SRC, 'psql', '-U', PG_USER, '-d', SRC_DB, '-c', 'CREATE DATABASE ae01_1_1_reval_test;']);
    const i25Url = `postgresql://${PG_USER}:${encodeURIComponent(PG_PASS)}@127.0.0.1:${SRC_PORT}/ae01_1_1_reval_test`;
    i25Exit = runNodeScript('scripts/ae01-1-1/run-integrated-suite.mjs', {
      AE01_1_1_TEST_DB_URL: i25Url,
      NODE_ENV: 'test'
    });

    // Record exact runner exit codes
    fs.writeFileSync(path.join(RES_DIR, 'dual_pg_runner_summary.json'), JSON.stringify({
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      executed_at: new Date().toISOString(),
      pg_version: docker(['exec', SRC, 'psql', '-U', PG_USER, '-d', SRC_DB, '-tAc', 'SHOW server_version;']).stdout.trim(),
      ae01_2_suite_exit: ae012Exit,
      ae01_1_t100_exit: t100Exit,
      ae01_1_1_i25_exit: i25Exit
    }, null, 2));
  } else {
    const prevSummaryPath = path.join(RES_DIR, 'dual_pg_runner_summary.json');
    const prev = fs.existsSync(prevSummaryPath) ? JSON.parse(fs.readFileSync(prevSummaryPath, 'utf8')) : {};
    fs.writeFileSync(prevSummaryPath, JSON.stringify({
      ...prev,
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      executed_at: new Date().toISOString(),
      pg_version: docker(['exec', SRC, 'psql', '-U', PG_USER, '-d', SRC_DB, '-tAc', 'SHOW server_version;']).stdout.trim(),
      ae01_2_suite_exit: ae012Exit
    }, null, 2));
  }

  console.log(`\n=== ALL PG RUNNERS COMPLETE: AE01.2=${ae012Exit}, T100=${t100Exit}, I25=${i25Exit} ===`);
  if (ae012Exit !== 0) process.exitCode = 1;
} finally {
  if (!keepForBrowser) {
    console.log('Cleaning up temporary Docker PostgreSQL containers...');
    docker(['rm', '-f', SRC, DST], true);
  }
}
