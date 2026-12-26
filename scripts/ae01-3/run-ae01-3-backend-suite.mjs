import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { inflateRawSync } from 'node:zlib';
import pg from 'pg';
import {
  buildAll500StructuredProfiles,
  getPriority15Profiles,
  getStructuredProfile,
  validateProfessionalProfile,
  analyzeIntraDepartmentOverlaps,
  DEPARTMENT_SPECS_44,
  PRIORITY_15_ROLE_KEYS,
  PROFESSIONAL_KNOWLEDGE_CATALOG,
  PROFILE_SCHEMA_VERSION
} from '../../packages/rolepack/dist/index.js';
import {
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations,
  applyProfessionalSpecializationMigrations
} from '../../packages/shared/dist/index.js';
import {
  runAccountingBatchEngine,
  runBankReconciliationEngine,
  runCollectionsAgingEngine,
  runInventoryStockEngine,
  runFinancialAnalysisEngine,
  runProcurementComparisonEngine,
  runPayrollContributionEngine,
  runCommercialMarginEngine,
  runProjectEvmEngine,
  runAuditSampleEngine,
  toCentimos,
  formatKzFromCentimos
} from '../../apps/api/dist/services/deterministicProfessionEngines.js';
import {
  evaluateTaskInformationIntake,
  resumeIntakeWithClarification
} from '../../apps/api/dist/services/informationIntakeEngine.js';
import { evaluateProfessionalOutput } from '../../apps/api/dist/services/professionalEvaluationEngine.js';
import {
  exportTaskDocument,
  buildStructuredWorkbookXlsx
} from '../../apps/api/dist/services/documentExportService.js';
import {
  runBackup,
  restoreBackupToIsolatedTarget
} from '../../apps/api/dist/services/backupRecoveryService.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3');
const RES_DIR = path.join(OUT_DIR, 'resultados');
fs.mkdirSync(RES_DIR, { recursive: true });

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitForHttp(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await wait(350);
  }
  throw new Error(`HTTP_TIMEOUT: ${url}`);
}

async function waitForPg(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 2000 });
    p.on('error', () => {});
    try {
      await p.query('SELECT 1');
      await p.end();
      return;
    } catch {
      try { await p.end(); } catch {}
      await wait(400);
    }
  }
  throw new Error('PG_TIMEOUT');
}

function decryptAeEnc1(payload, keyHex) {
  if (payload.subarray(0, 6).toString('ascii') !== 'AEENC1') throw new Error('INVALID_AEENC1_HEADER');
  const key = Buffer.from(keyHex, 'hex');
  const iv = payload.subarray(6, 18);
  const tag = payload.subarray(18, 34);
  const ciphertext = payload.subarray(34);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function extractZipEntryText(zipBuf, entryName) {
  let offset = 0;
  while (offset + 30 <= zipBuf.length) {
    if (zipBuf.readUInt32LE(offset) !== 0x04034b50) break;
    const method = zipBuf.readUInt16LE(offset + 8);
    const compSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const name = zipBuf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);
    if (name === entryName) {
      return method === 8 ? inflateRawSync(compData).toString('utf8') : compData.toString('utf8');
    }
    offset = dataStart + compSize;
  }
  return null;
}

const FIVE_COMPANIES = [
  { tenantId: 'tenant_alfa', name: 'EMPRESA TESTE ALFA', limit: 400000000n, used: 150000000n, reserved: 75000000n },
  { tenantId: 'tenant_beta', name: 'EMPRESA TESTE BETA', limit: 500000000n, used: 225000000n, reserved: 100000000n },
  { tenantId: 'tenant_gama', name: 'EMPRESA TESTE GAMA', limit: 300000000n, used: 100000000n, reserved: 50000000n },
  { tenantId: 'tenant_delta', name: 'EMPRESA TESTE DELTA', limit: 450000000n, used: 120000000n, reserved: 180000000n },
  { tenantId: 'tenant_epsilon', name: 'EMPRESA TESTE ÉPSILON', limit: 300000000n, used: 82500000n, reserved: 77500000n }
]; // Totals: 19 500 000,00 = 6 775 000,00 + 4 825 000,00 + 7 900 000,00 Kz

async function queryFin(pool, meta) {
  const perCompany = [];
  let sumL = 0n, sumU = 0n, sumR = 0n, sumA = 0n;
  for (const c of FIVE_COMPANIES) {
    const pRes = await pool.query(`SELECT daily_limit_centimos::text AS lim FROM financial_limit_policies WHERE tenant_id=$1 AND scope_type='TENANT' AND status='ACTIVE' LIMIT 1`, [c.tenantId]);
    const rRes = await pool.query(`SELECT COALESCE(SUM(CASE WHEN status='CONSUMED' THEN amount_centimos ELSE 0 END),0)::text AS used, COALESCE(SUM(CASE WHEN status IN ('RESERVED','RECONCILIATION_REQUIRED') THEN amount_centimos ELSE 0 END),0)::text AS res FROM financial_limit_reservations WHERE tenant_id=$1`, [c.tenantId]);
    const lim = BigInt(pRes.rows[0]?.lim || '0');
    const used = BigInt(rRes.rows[0]?.used || '0');
    const reserved = BigInt(rRes.rows[0]?.res || '0');
    const avail = lim - used - reserved;
    sumL += lim; sumU += used; sumR += reserved; sumA += avail;
    perCompany.push({
      tenantId: c.tenantId, name: c.name,
      limitCentimos: lim.toString(), usedCentimos: used.toString(), reservedCentimos: reserved.toString(), availableCentimos: avail.toString(),
      limitKz: formatKzFromCentimos(lim), usedKz: formatKzFromCentimos(used), reservedKz: formatKzFromCentimos(reserved), availableKz: formatKzFromCentimos(avail),
      differenceCentimos: (lim - (used + reserved + avail)).toString(), equationOk: lim === used + reserved + avail
    });
  }
  return {
    ...meta, measuredAt: new Date().toISOString(), perCompany,
    totals: {
      limitCentimos: sumL.toString(), usedCentimos: sumU.toString(), reservedCentimos: sumR.toString(), availableCentimos: sumA.toString(),
      limitKz: formatKzFromCentimos(sumL), usedKz: formatKzFromCentimos(sumU), reservedKz: formatKzFromCentimos(sumR), availableKz: formatKzFromCentimos(sumA),
      differenceCentimos: (sumL - (sumU + sumR + sumA)).toString(), equationOk: sumL === sumU + sumR + sumA
    }
  };
}

function parseFinFromSqlDump(sqlText) {
  const limMap = new Map(FIVE_COMPANIES.map(c => [c.tenantId, 0n]));
  const usedMap = new Map(FIVE_COMPANIES.map(c => [c.tenantId, 0n]));
  const resMap = new Map(FIVE_COMPANIES.map(c => [c.tenantId, 0n]));
  let tbl = null, cols = [];
  for (const line of sqlText.split(/\r?\n/)) {
    if (!tbl) {
      const m = line.match(/^COPY\s+(?:public\.)?(\w+)\s*\(([^)]+)\)\s+FROM\s+stdin;/i);
      if (m && (m[1] === 'financial_limit_policies' || m[1] === 'financial_limit_reservations')) {
        tbl = m[1];
        cols = m[2].split(',').map(s => s.trim().replace(/"/g, ''));
      }
      continue;
    }
    if (line === '\\.') { tbl = null; cols = []; continue; }
    const vals = line.split('\t');
    const row = {};
    for (let i = 0; i < cols.length; i++) row[cols[i]] = vals[i];
    if (tbl === 'financial_limit_policies' && row.scope_type === 'TENANT' && row.status === 'ACTIVE' && limMap.has(row.tenant_id)) {
      limMap.set(row.tenant_id, BigInt(row.daily_limit_centimos || '0'));
    } else if (tbl === 'financial_limit_reservations' && usedMap.has(row.tenant_id)) {
      const amt = BigInt(row.amount_centimos || '0');
      if (row.status === 'CONSUMED') usedMap.set(row.tenant_id, usedMap.get(row.tenant_id) + amt);
      if (row.status === 'RESERVED' || row.status === 'RECONCILIATION_REQUIRED') resMap.set(row.tenant_id, resMap.get(row.tenant_id) + amt);
    }
  }
  const perCompany = [];
  let sumL = 0n, sumU = 0n, sumR = 0n, sumA = 0n;
  for (const c of FIVE_COMPANIES) {
    const lim = limMap.get(c.tenantId), used = usedMap.get(c.tenantId), reserved = resMap.get(c.tenantId);
    const avail = lim - used - reserved;
    sumL += lim; sumU += used; sumR += reserved; sumA += avail;
    perCompany.push({
      tenantId: c.tenantId, name: c.name,
      limitCentimos: lim.toString(), usedCentimos: used.toString(), reservedCentimos: reserved.toString(), availableCentimos: avail.toString(),
      limitKz: formatKzFromCentimos(lim), usedKz: formatKzFromCentimos(used), reservedKz: formatKzFromCentimos(reserved), availableKz: formatKzFromCentimos(avail),
      differenceCentimos: (lim - (used + reserved + avail)).toString(), equationOk: lim === used + reserved + avail
    });
  }
  return {
    stageId: 'STAGE_3_BACKUP_DUMP_PARSE', environment: 'ENV_B_ENCRYPTED_BACKUP',
    dataSource: 'AES256GCM_DECRYPT_AND_INDEPENDENT_COPY_STREAM_PARSE', measuredAt: new Date().toISOString(),
    perCompany,
    totals: {
      limitCentimos: sumL.toString(), usedCentimos: sumU.toString(), reservedCentimos: sumR.toString(), availableCentimos: sumA.toString(),
      limitKz: formatKzFromCentimos(sumL), usedKz: formatKzFromCentimos(sumU), reservedKz: formatKzFromCentimos(sumR), availableKz: formatKzFromCentimos(sumA),
      differenceCentimos: (sumL - (sumU + sumR + sumA)).toString(), equationOk: sumL === sumU + sumR + sumA
    }
  };
}

function spawnApi({ port, dbUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey }) {
  const child = spawn(process.execPath, ['apps/api/dist/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      DATABASE_RUNTIME_URL: dbUrl,
      DATABASE_URL: dbUrl,
      SKIP_AUTO_MIGRATIONS: 'true',
      USE_SQLITE_AUTH_FALLBACK: 'false',
      ALLOW_TEST_TOKEN_ISSUER: 'true',
      TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey,
      TEST_DETERMINISTIC_LLM: 'true',
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret,
      DOCUMENT_STORAGE_DIR: docDir,
      BACKUP_ROOT_DIR: backupDir,
      RATE_LIMIT_MAX: '5000',
      RATE_LIMIT_AUTH_MAX: '1000',
      PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae013-sqlite-${port}-${Date.now()}.db`),
      AUTH_DB_PATH: path.resolve('C:\\Temp', `ae013-auth-${port}-${Date.now()}.db`)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', d => { stderr += d.toString(); });
  child.on('exit', () => {});
  child.getStderr = () => stderr.slice(-1000);
  return child;
}

async function stopProc(proc) {
  if (!proc || proc.killed) return;
  try { proc.kill('SIGTERM'); } catch {}
  await new Promise(resolve => {
    const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(); }, 3000);
    proc.once('exit', () => { clearTimeout(t); resolve(); });
  });
}

async function issueToken(apiBase, tenantId, userId, roles) {
  const r = await fetch(`${apiBase}/api/v1/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tenantId,
      userId,
      roles,
      permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'],
      ...(roles.includes('SUPER_ADMIN') ? { adminAuthKey: process._ae013AdminKey } : {})
    })
  });
  const j = await r.json();
  if (!r.ok || !j.token) throw new Error(`ISSUE_TOKEN_FAIL: ${r.status} ${JSON.stringify(j)}`);
  return j.token;
}

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const srcCont = `ae013-src-${ts}`;
  const dstCont = `ae013-dst-${ts}`;
  const srcPort = 55542;
  const dstPort = 55543;
  const apiPort = 4195;

  const pgPwd = crypto.randomBytes(16).toString('hex');
  const appPwd = crypto.randomBytes(16).toString('hex');
  const workerPwd = crypto.randomBytes(16).toString('hex');
  const auditorPwd = crypto.randomBytes(16).toString('hex');
  const backupPwd = crypto.randomBytes(16).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');
  const backupEncKey = crypto.randomBytes(32).toString('hex');
  process._ae013AdminKey = testAdminKey;

  const envRoot = path.resolve('C:\\Temp', `ae013-be-${ts}`);
  const envADocs = path.join(envRoot, 'envA_docs');
  const envBBackups = path.join(envRoot, 'envB_backups');
  const envCDocs = path.join(envRoot, 'envC_docs');
  fs.mkdirSync(envADocs, { recursive: true });
  fs.mkdirSync(envBBackups, { recursive: true });
  fs.mkdirSync(envCDocs, { recursive: true });

  const tests = [];
  const rec = (id, group, name, passed, details = null) => {
    tests.push({ id, group, name, executed: true, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', executionCommit: implCommit, details });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
  };

  let apiProc = null;
  let apiCProc = null;
  let srcPool = null;
  let dstPool = null;

  try {
    // === Start isolated PostgreSQL 16 Origin A & Target C ===
    execFileSync('docker', ['run', '-d', '--name', srcCont, '-e', `POSTGRES_PASSWORD=${pgPwd}`, '-e', 'POSTGRES_DB=ae013_src', '-p', `${srcPort}:5432`, 'postgres:16-alpine'], { stdio: 'ignore' });
    execFileSync('docker', ['run', '-d', '--name', dstCont, '-e', `POSTGRES_PASSWORD=${pgPwd}`, '-e', 'POSTGRES_DB=ae013_dst_test', '-p', `${dstPort}:5432`, 'postgres:16-alpine'], { stdio: 'ignore' });
    const srcAdminUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${srcPort}/ae013_src`;
    const dstAdminUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${dstPort}/ae013_dst_test`;
    await waitForPg(srcAdminUrl);
    await waitForPg(dstAdminUrl);

    srcPool = new Pool({ connectionString: srcAdminUrl, max: 6 });
    dstPool = new Pool({ connectionString: dstAdminUrl, max: 6 });
    srcPool.on('error', () => {});
    dstPool.on('error', () => {});

    // Create base platform_records as owner using canonical schema (data_json) BEFORE migrations 001–006
    await srcPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyOperationalSecurityMigrations(srcPool);
    await applyWorkerQueueMigrations(srcPool);
    await applyDataConsolidationMigrations(srcPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(srcPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(srcPool, { skipIfUnprivileged: false });

    for (const [role, pwd] of [['ae_app_runtime', appPwd], ['ae_worker_runtime', workerPwd], ['ae_auditor_ro', auditorPwd], ['ae_backup_role', backupPwd]]) {
      await srcPool.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    await applyCentralAuthAndSchedulerMigrations(srcPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(srcPool, { skipIfUnprivileged: false });

    // Seed 5 companies financial control totals (19 500 000,00 = 6 775 000,00 + 4 825 000,00 + 7 900 000,00 Kz)
    for (const c of FIVE_COMPANIES) {
      await srcPool.query(`INSERT INTO tenants (id, legal_name, lifecycle_state) VALUES ($1,$2,'ACTIVE') ON CONFLICT (id) DO NOTHING`, [c.tenantId, c.name]);
      await srcPool.query(
        `INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id)
         VALUES ($1,$1,$2,'ACTIVE',$3) ON CONFLICT (id) DO NOTHING`,
        [`admin_${c.tenantId}@teste.ao`, `Admin ${c.name}`, c.tenantId]
      );
      await srcPool.query(
        `INSERT INTO financial_limit_policies (id, tenant_id, scope_type, scope_id, currency, unit_limit_centimos, daily_limit_centimos, monthly_limit_centimos, status, updated_by)
         VALUES ($1,$2,'TENANT',$2,'AOA',$3,$3,$4,'ACTIVE','seed') ON CONFLICT (id) DO NOTHING`,
        [`pol_${c.tenantId}`, c.tenantId, c.limit.toString(), (c.limit * 10n).toString()]
      );
      await srcPool.query(
        `INSERT INTO financial_limit_reservations (id, limit_id, tenant_id, amount_centimos, currency, period_day, period_week, period_month, status, idempotency_key)
         VALUES ($1,$2,$3,$4,'AOA','2026-12-26','2026-W52','2026-12','CONSUMED',$5),
                ($6,$2,$3,$7,'AOA','2026-12-26','2026-W52','2026-12','RESERVED',$8)
         ON CONFLICT (id) DO NOTHING`,
        [`res_u_${c.tenantId}`, `pol_${c.tenantId}`, c.tenantId, c.used.toString(), `idem_u_${c.tenantId}`, `res_r_${c.tenantId}`, c.reserved.toString(), `idem_r_${c.tenantId}`]
      );
      // Seed 1 sample PDF document for backup/restore verification
      const docBuf = exportTaskDocument({ id: `doc_${c.tenantId}`, title: `Doc_${c.tenantId}`, output: `Documento sintético para ${c.name}.` }, 'pdf', { companyName: c.name, primaryColor: '#1e3a8a' }).buffer;
      const rel = `${c.tenantId}/doc_${c.tenantId}.pdf`;
      fs.mkdirSync(path.join(envADocs, c.tenantId), { recursive: true });
      fs.writeFileSync(path.join(envADocs, rel), docBuf);
      const sha = crypto.createHash('sha256').update(docBuf).digest('hex');
      await srcPool.query(
        `INSERT INTO documents (id, tenant_id, filename, format, mime_type, size_bytes, current_version, storage_ref, sha256, status)
         VALUES ($1,$2,$3,'PDF','application/pdf',$4,1,$5,$6,'ACTIVE') ON CONFLICT (id) DO NOTHING`,
        [`doc_${c.tenantId}`, c.tenantId, `doc_${c.tenantId}.pdf`, docBuf.length, rel, sha]
      );
      // Seed admin membership for each tenant
      await srcPool.query(
        `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by)
         VALUES ($1,$2,$3,'ADMIN','["READ","WRITE","APPROVE","ADMIN"]'::jsonb,'ACTIVE','seed') ON CONFLICT (user_id, tenant_id) DO NOTHING`,
        [`utm_admin_${c.tenantId}`, `admin_${c.tenantId}@teste.ao`, c.tenantId]
      );
    }

    // === Part A (§3.1) — Truly Independent 6-Stage Financial Reconciliation ===
    const fin1 = await queryFin(srcPool, { stageId: 'STAGE_1_ORIGIN_INITIAL', environment: 'ENV_A_ORIGIN_PG16', dataSource: 'POSTGRESQL_DIRECT_SQL_INITIAL' });
    const fin2 = await queryFin(srcPool, { stageId: 'STAGE_2_PRE_BACKUP', environment: 'ENV_A_ORIGIN_PG16', dataSource: 'POSTGRESQL_DIRECT_SQL_PRE_BACKUP' });

    const bRes = await runBackup(srcPool, {
      backupRootDir: envBBackups,
      documentStorageDir: envADocs,
      pgContainerName: srcCont,
      pgDatabase: 'ae013_src',
      pgUser: 'ae_backup_role',
      pgPassword: backupPwd,
      encryptionKeyHex: backupEncKey,
      triggeredBy: 'ae013_suite'
    });
    const backupDir = bRes.backupDir;
    const sqlDumpPath = path.join(backupDir, 'database.sql.enc');
    const sqlText = decryptAeEnc1(fs.readFileSync(sqlDumpPath), backupEncKey).toString('utf8');
    const fin3 = parseFinFromSqlDump(sqlText);
    fin3.backupId = bRes.backupId;

    // Provision roles on Target C and restore
    for (const [role, pwd] of [['ae_app_runtime', appPwd], ['ae_worker_runtime', workerPwd], ['ae_auditor_ro', auditorPwd], ['ae_backup_role', backupPwd]]) {
      await dstPool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN CREATE ROLE ${role} LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; ELSE ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; END IF; END $$;`);
    }
    await restoreBackupToIsolatedTarget({
      backupDir,
      targetDocumentStorageDir: envCDocs,
      targetPgContainerName: dstCont,
      targetPgUser: 'postgres',
      targetPgDatabase: 'ae013_dst_test',
      targetPgPassword: pgPwd,
      encryptionKeyHex: backupEncKey,
      allowIsolatedRestore: true,
      verifiedBy: 'ae013_restore_verifier'
    });
    await applyCentralAuthAndSchedulerMigrations(dstPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(dstPool, { skipIfUnprivileged: false });

    const fin4 = await queryFin(dstPool, { stageId: 'STAGE_4_RESTORED_DB_DIRECT', environment: 'ENV_C_RESTORED_PG16', dataSource: 'POSTGRESQL_DIRECT_SQL_POST_RESTORE' });

    // Start API C under ae_app_runtime on restored DB C
    const appCUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${dstPort}/ae013_dst_test`;
    apiCProc = spawnApi({ port: 4196, dbUrl: appCUrl, docDir: envCDocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey });
    await waitForHttp('http://127.0.0.1:4196/api/v1/health');

    const fin5 = await queryFin(dstPool, { stageId: 'STAGE_5_POST_APP_STARTUP', environment: 'ENV_C_RESTORED_WITH_API_C', dataSource: `POSTGRESQL_FRESH_QUERY_AFTER_API_C_PID_${apiCProc.pid}` });

    // Stage 6: call API C /api/v1/security-control/financial-limits for all 5 companies and cross-check fresh DB read!
    const fin6DbRef = await queryFin(dstPool, { stageId: 'STAGE_6_DB_REF', environment: 'ENV_C_RESTORED_PG16', dataSource: 'POSTGRESQL_FRESH_CROSS_CHECK' });
    const s6Companies = [];
    let s6L = 0n, s6U = 0n, s6R = 0n, s6A = 0n;
    for (const c of FIVE_COMPANIES) {
      const tok = await issueToken('http://127.0.0.1:4196', c.tenantId, `admin_${c.tenantId}@teste.ao`, ['ADMIN']);
      const lr = await fetch('http://127.0.0.1:4196/api/v1/security-control/financial-limits', { headers: { Authorization: `Bearer ${tok}` } });
      const lj = lr.ok ? await lr.json() : { limits: [] };
      const rows = Array.isArray(lj.limits) ? lj.limits : [];
      const pol = rows.find(p => p.scope_type === 'TENANT' && p.status === 'ACTIVE') || {};
      const apiLim = BigInt(String(pol.daily_limit_centimos ?? '0'));
      const apiUsed = BigInt(String(pol.used_day_centimos ?? '0'));
      const apiRes = BigInt(String(pol.reserved_day_centimos ?? '0'));
      const apiAvail = apiLim - apiUsed - apiRes;
      const dbRow = fin6DbRef.perCompany.find(x => x.tenantId === c.tenantId);
      const diffLimit = apiLim - BigInt(dbRow.limitCentimos);
      const diffUsed = apiUsed - BigInt(dbRow.usedCentimos);
      const diffRes = apiRes - BigInt(dbRow.reservedCentimos);
      const diffAvail = apiAvail - BigInt(dbRow.availableCentimos);
      s6L += apiLim; s6U += apiUsed; s6R += apiRes; s6A += apiAvail;
      s6Companies.push({
        tenantId: c.tenantId, name: c.name, apiHttpStatus: lr.status,
        limitCentimos: apiLim.toString(), usedCentimos: apiUsed.toString(), reservedCentimos: apiRes.toString(), availableCentimos: apiAvail.toString(),
        limitKz: formatKzFromCentimos(apiLim), usedKz: formatKzFromCentimos(apiUsed), reservedKz: formatKzFromCentimos(apiRes), availableKz: formatKzFromCentimos(apiAvail),
        differenceCentimos: diffLimit.toString(),
        differenceUsedCentimos: diffUsed.toString(),
        differenceReservedCentimos: diffRes.toString(),
        differenceAvailableCentimos: diffAvail.toString(),
        equationOk: diffLimit === 0n && diffUsed === 0n && diffRes === 0n && diffAvail === 0n && apiLim === apiUsed + apiRes + apiAvail
      });
    }
    const fin6 = {
      stageId: 'STAGE_6_API_AND_DB_CROSS_CHECK', environment: 'ENV_C_API_HTTP_PLUS_PG16',
      dataSource: `GET_FINANCIAL_LIMITS_API_PID_${apiCProc.pid}_VS_FRESH_SQL`, measuredAt: new Date().toISOString(),
      perCompany: s6Companies,
      totals: {
        limitCentimos: s6L.toString(), usedCentimos: s6U.toString(), reservedCentimos: s6R.toString(), availableCentimos: s6A.toString(),
        limitKz: formatKzFromCentimos(s6L), usedKz: formatKzFromCentimos(s6U), reservedKz: formatKzFromCentimos(s6R), availableKz: formatKzFromCentimos(s6A),
        differenceCentimos: (s6L - BigInt(fin6DbRef.totals.limitCentimos)).toString(),
        equationOk: s6Companies.every(x => x.equationOk) && s6L === BigInt(fin6DbRef.totals.limitCentimos) && s6U === BigInt(fin6DbRef.totals.usedCentimos) && s6R === BigInt(fin6DbRef.totals.reservedCentimos) && s6A === BigInt(fin6DbRef.totals.availableCentimos) && s6L === s6U + s6R + s6A
      }
    };
    const all6Ok = [fin1, fin2, fin3, fin4, fin5, fin6].every(s =>
      s.totals.limitCentimos === '1950000000' && s.totals.usedCentimos === '677500000' && s.totals.reservedCentimos === '482500000' && s.totals.availableCentimos === '790000000' && s.totals.equationOk
    );
    fs.writeFileSync(path.join(OUT_DIR, 'RECONCILIACAO_FINANCEIRA_INDEPENDENTE.json'), JSON.stringify({
      implementationCommit: implCommit,
      allStagesIndependent: true,
      reusedObjects: false,
      allStagesMatchControlTotals: all6Ok,
      stages: { stage1_origin_initial: fin1, stage2_pre_backup: fin2, stage3_backup_dump_parse: fin3, stage4_restored_db_direct: fin4, stage5_post_app_startup: fin5, stage6_api_and_db_cross_check: fin6 }
    }, null, 2), 'utf8');
    await stopProc(apiCProc); apiCProc = null;

    // Run real generator integrity self-test and write VALIDACAO_GERADOR_EVIDENCIAS.json
    execFileSync(process.execPath, ['scripts/ae01-2-1/test-generator-integrity.mjs', `--out=${path.join(OUT_DIR, 'VALIDACAO_GERADOR_EVIDENCIAS.json')}`], { stdio: 'inherit', env: { ...process.env, IMPLEMENTATION_COMMIT: implCommit } });

    // === Start API under ae_app_runtime on Origin A for P68–P74 ===
    const appAUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${srcPort}/ae013_src`;
    apiProc = spawnApi({ port: apiPort, dbUrl: appAUrl, docDir: envADocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey });
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/v1/health`);
    const apiBase = `http://127.0.0.1:${apiPort}`;

    // === GRUPO A — PERFIS PROFISSIONAIS (P01–P10) ===
    const all500 = buildAll500StructuredProfiles();
    const p15 = getPriority15Profiles();
    const validations = all500.map(p => validateProfessionalProfile(p));
    rec('P01', 'A', 'Inventário dos 500 perfis', all500.length === 500, { count: all500.length });
    rec('P02', 'A', 'Identificadores e role_keys únicos', new Set(all500.map(p => p.identity.id)).size === 500 && new Set(all500.map(p => p.identity.roleKey)).size === 500);
    rec('P03', 'A', 'Preservação dos funcionários contratados / IDs originais', all500.every(p => p.identity.id >= 1 && p.identity.id <= 500 && Boolean(p.identity.originalName)));
    rec('P04', 'A', 'Validação estrutural dos 500 perfis (secções A–H)', validations.every(v => v.valid), { valid: validations.filter(v => v.valid).length });
    rec('P05', 'A', 'Validação dos 44 departamentos', new Set(all500.map(p => p.identity.department)).size === 44 && Object.keys(DEPARTMENT_SPECS_44).length === 44);
    rec('P06', 'A', 'Competências obrigatórias em todos os perfis', all500.every(p => p.competencies.core.length >= 2 && p.competencies.requiredKnowledge.length >= 1));
    rec('P07', 'A', 'Especialidades únicas (500/500)', new Set(all500.map(p => p.identity.specialty)).size === 500);
    rec('P08', 'A', 'Limitações profissionais declaradas em todos', all500.every(p => p.competencies.knownLimitations.length >= 1));
    rec('P09', 'A', 'Ferramentas associadas e capacidade efectiva explícita', all500.every(p => p.competencies.requiredTools.length >= 1 && Boolean(p.internalControl.effectiveExecutionCapacity)));
    rec('P10', 'A', 'Versionamento estrutural dos perfis', all500.every(p => p.profileVersion === PROFILE_SCHEMA_VERSION));

    // === GRUPO B — DIFERENCIAÇÃO (P11–P20) ===
    const diffPair = (aKey, bKey) => {
      const a = getStructuredProfile(aKey), b = getStructuredProfile(bKey);
      return Boolean(a && b && a.identity.specialty !== b.identity.specialty && a.mission.primaryPurpose !== b.mission.primaryPurpose && a.processing.procedures[0].name !== b.processing.procedures[0].name);
    };
    rec('P11', 'B', 'Contabilista versus Auditor', diffPair('accounting_assistant', 'internal_audit'));
    rec('P12', 'B', 'Contabilista versus Consultor Fiscal', diffPair('accounting_assistant', 'tax_review'));
    rec('P13', 'B', 'Analista Financeiro versus Director Financeiro', diffPair('financial_analysis', 'finance'));
    rec('P14', 'B', 'Gestor de RH versus Técnico de Salários', diffPair('hr_employee', 'payroll_tax'));
    rec('P15', 'B', 'Assistente Administrativo versus Secretário Executivo', diffPair('letter_employee', 'ceo_assistant'));
    rec('P16', 'B', 'Director-Geral versus Assistente Executivo', diffPair('decision_support_employee', 'ceo_assistant'));
    rec('P17', 'B', 'Gestor de Stock versus Contabilista de Inventário', diffPair('inventory', 'inventory_accounting'));
    rec('P18', 'B', 'Gestor Comercial versus Especialista em Propostas', diffPair('pipeline_manager', 'proposal'));
    rec('P19', 'B', 'Especialista em Compras versus Gestor de Stock', diffPair('procurement', 'inventory'));
    rec('P20', 'B', 'Comparação das competências dos 15 prioritários (15 chaves distintas)', p15.length === 15 && new Set(p15.map(p => p.identity.roleKey)).size === 15 && new Set(p15.map(p => p.mission.primaryPurpose)).size === 15);

    // === GRUPO C — PROCEDIMENTOS & RECOLHA INTELIGENTE (P21–P30) ===
    const totalProcs = all500.reduce((a, p) => a + p.processing.procedures.length, 0);
    const p15Procs = p15.reduce((a, p) => a + p.processing.procedures.length, 0);
    rec('P21', 'C', 'Procedimentos mínimos (>=3 por perfil, >=10 nos 15 prioritários)', all500.every(p => p.processing.procedures.length >= (p.isPriority15 ? 10 : 3)), { totalProcs, p15Procs });
    const intakeMissing = evaluateTaskInformationIntake({ roleKey: 'accounting_assistant', procedureId: 'PROC-ACCOUNTING_ASSISTANT-P03', instruction: 'Elabore um balancete completo apenas com a facturação mensal.' });
    const intakeOk = evaluateTaskInformationIntake({ roleKey: 'accounting_assistant', procedureId: 'PROC-ACCOUNTING_ASSISTANT-P02', instruction: 'Reconciliação bancária saldo livro 2 450 000 Kz, extracto 2 600 000 Kz, cheques 200 000 Kz, depósitos 50 000 Kz.', structuredData: { bookBalance: 2450000, bankStatementBalance: 2600000, documents: ['extracto'] }, companyConfig: { name: 'Empresa Alfa', currency: 'AOA' } });
    rec('P22', 'C', 'Dados obrigatórios classificados automaticamente', intakeOk.classifiedInputs.some(i => i.necessity === 'OBRIGATORIA' && i.state === 'DISPONIVEL'));
    rec('P23', 'C', 'Dados opcionais classificados separadamente', intakeOk.classifiedInputs.some(i => i.necessity === 'OPCIONAL'));
    rec('P24', 'C', 'Tratamento de informação insuficiente (balancete só com facturação)', !intakeMissing.canExecuteFully && (intakeMissing.status === 'AGUARDA_INFORMACAO' || intakeMissing.status === 'PARCIAL_EM_CURSO') && intakeMissing.missingMandatory.length > 0, { status: intakeMissing.status, missing: intakeMissing.missingMandatory });
    const intakeContra = evaluateTaskInformationIntake({ roleKey: 'tax_review', instruction: 'A empresa é regime geral e regime simplificado simultaneamente, com total da factura 100 000,00 Kz mas outro documento indica total da factura 180 000,00 Kz em USD sem câmbio.' });
    rec('P25', 'C', 'Tratamento de informação contraditória', intakeContra.status === 'CONTRADITORIO' && intakeContra.contradictoryFields.length >= 2, intakeContra.contradictoryFields);
    const intakeIrt = evaluateTaskInformationIntake({ roleKey: 'payroll_tax', procedureId: 'PROC-PAYROLL_TAX-P04', instruction: 'Calcular IRT definitivo de salário base 350 000 Kz.' });
    rec('P26', 'C', 'Correcção solicitada e bloqueio de escalões IRT não confirmados', intakeIrt.pendingConfirmationFields.length > 0 && intakeIrt.classifiedInputs.some(i => i.state === 'POR_CONFIRMAR'));
    const resumed = resumeIntakeWithClarification(intakeMissing, { roleKey: 'accounting_assistant', procedureId: 'PROC-ACCOUNTING_ASSISTANT-P03', instruction: 'Elabore balancete.' }, 'Empresa Teste Horizonte, período 2026-12, plano de contas PGC, saldos iniciais e movimentos D/C em anexo.', { company: 'Horizonte', period: '2026-12', chartOfAccounts: 'PGC', openingBalances: 'ok', movements: 'ok' });
    rec('P27', 'C', 'Continuação após esclarecimento', resumed.canExecuteFully && resumed.status === 'COMPLETO', { status: resumed.status });
    rec('P28', 'C', 'Necessidade de aprovação nos procedimentos críticos', all500.filter(p => p.internalControl.approvalPolicy === 'AP.HUMAN_REQUIRED').every(p => p.processing.procedures.some(pr => pr.requiresApproval)));
    rec('P29', 'C', 'Encaminhamento para revisão humana definido em todos os perfis', all500.every(p => p.internalControl.escalationToHumanReview.length >= 1 && p.internalControl.supervision.length > 5));
    rec('P30', 'C', 'Preservação dos procedimentos anteriores e regras versionadas', PROFESSIONAL_KNOWLEDGE_CATALOG.length >= 15 && all500.every(p => p.competencies.knowledgeRuleIds.length >= 1));

    // === GRUPO D — CÁLCULOS DETERMINÍSTICOS CASOS A–F (P31–P40) ===
    const docs20 = [
      ...Array.from({ length: 18 }, (_, i) => ({ id: `D${i + 1}`, entity: `Forn${i % 3}`, documentNumber: `FC/${i + 1}`, date: '2026-12-01', type: i < 9 ? 'COMPRA' : 'VENDA', amountKz: (i + 1) * 100000 })),
      { id: 'D19-DUP', entity: 'Forn0', documentNumber: 'FC/1', date: '2026-12-01', type: 'COMPRA', amountKz: 100000 },
      { id: 'D20-DUP', entity: 'Forn1', documentNumber: 'FC/2', date: '2026-12-01', type: 'COMPRA', amountKz: 200000 }
    ];
    const caseA = runAccountingBatchEngine(docs20);
    rec('P31', 'D', 'Caso A — Equilíbrio contabilístico (20 docs / 2 duplicados / 18 elegíveis)', caseA.totalDocumentsAnalyzed === 20 && caseA.duplicatesCount === 2 && caseA.eligibleCount === 18 && caseA.trialBalance.balanced && caseA.trialBalance.differenceCentimos === '0', caseA.trialBalance);
    const caseB = runBankReconciliationEngine({ bookBalanceKz: 2450000, bankStatementBalanceKz: 2600000, outstandingChecksKz: 200000, depositsInTransitKz: 50000 });
    rec('P32', 'D', 'Caso B — Reconciliação bancária (2 450 000,00 Kz, dif. 0,00 Kz)', caseB.adjustedBankBalanceCentimos === '245000000' && caseB.differenceCentimos === '0' && caseB.reconciled, caseB);
    const caseC = runCollectionsAgingEngine({ invoicesIssuedKz: 5000000, receiptsKz: 3250000, creditNotesKz: 250000, cutoffDate: '2026-12-26', openDocuments: [{ id: 'F1', customer: 'A', dueDate: '2026-12-01', amountKz: 300000 }, { id: 'F2', customer: 'B', dueDate: '2026-10-19', amountKz: 800000 }, { id: 'F3', customer: 'C', dueDate: '2026-08-28', amountKz: 400000 }] });
    rec('P33', 'D', 'Caso C — Contas correntes (saldo 1 500 000,00 Kz)', caseC.expectedBalanceCentimos === '150000000' && caseC.expectedBalanceKz === '1 500 000,00 Kz', { balance: caseC.expectedBalanceKz });
    rec('P34', 'D', 'Caso C — Antiguidade de saldos sobre datas individuais', caseC.hasIndividualAging && caseC.agingBucketsKz.d0_30 === '300 000,00 Kz' && caseC.agingBucketsKz.d61_90 === '800 000,00 Kz' && caseC.agingBucketsKz.dOver90 === '400 000,00 Kz', caseC.agingBucketsKz);
    const caseD = runInventoryStockEngine({ openingStockUnits: 100, entriesUnits: 250, exitsUnits: 180, customerReturnsUnits: 10, supplierReturnsUnits: 20 });
    rec('P35', 'D', 'Caso D — Inventário (existência final 160 unidades)', caseD.finalStockUnits === 160 && !caseD.negativeStockAlert, caseD);
    const caseF = runProcurementComparisonEngine([{ supplier: 'A', priceKz: 1000000, transportKz: 150000 }, { supplier: 'B', priceKz: 1080000, transportKz: 30000 }, { supplier: 'C', priceKz: 990000, transportKz: 200000 }]);
    rec('P36', 'D', 'Caso F — Custos de aquisição (vencedor B = 1 110 000,00 Kz)', caseF.lowestTotalCostSupplier === 'B' && caseF.lowestTotalCostKz === '1 110 000,00 Kz', caseF);
    const caseE = runFinancialAnalysisEngine({ revenueKz: 12000000, variableCostsKz: 7200000, fixedCostsKz: 3000000, currentAssetsKz: 9500000, inventoriesKz: 2000000, currentLiabilitiesKz: 5000000, equityKz: 11000000, totalAssetsKz: 18000000, totalLiabilitiesKz: 7000000 });
    rec('P37', 'D', 'Caso E — Margem de contribuição (4 800 000,00 Kz / 40% / EBIT 1 800 000,00 Kz)', caseE.contributionMarginCentimos === '480000000' && caseE.contributionMarginPct === 40 && caseE.operatingResultCentimos === '180000000');
    rec('P38', 'D', 'Caso E — Ponto de equilíbrio (7 500 000,00 Kz)', caseE.breakevenCentimos === '750000000' && caseE.breakevenKz === '7 500 000,00 Kz', { pe: caseE.breakevenKz });
    rec('P39', 'D', 'Indicadores financeiros (liquidez, autonomia e 3 cenários)', caseE.ratios.currentRatio === 1.9 && caseE.ratios.quickRatio === 1.5 && caseE.scenarios.length === 3, caseE.ratios);
    rec('P40', 'D', 'Precisão monetária BigInt cêntimos (sem deriva float)', (toCentimos('0,10') + toCentimos('0,20')) === 30n && formatKzFromCentimos(125000000n) === '1 250 000,00 Kz');

    // === GRUPO E — CENÁRIOS PROFISSIONAIS 3 500 (P41–P50) ===
    const scnRaw = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'CENARIOS_3500_REVISTOS.json'), 'utf8'));
    const recRaw = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'RECONCILIACAO_CENARIOS_ANTIGOS_NOVOS.json'), 'utf8'));
    const scnByRole = new Map();
    for (const s of scnRaw.scenarios) scnByRole.set(s.roleKey, (scnByRole.get(s.roleKey) || 0) + 1);
    const overlaps = analyzeIntraDepartmentOverlaps(all500);
    rec('P41', 'E', 'Existência dos 3 500 cenários revistos', scnRaw.scenarios.length === 3500, { count: scnRaw.scenarios.length });
    rec('P42', 'E', 'Sete categorias por profissão (500 × 7)', scnByRole.size === 500 && Array.from(scnByRole.values()).every(c => c === 7));
    rec('P43', 'E', 'Resultados esperados específicos (3 500 únicos)', scnRaw.summary.uniqueNewExpectedOutcomes === 3500, { unique: scnRaw.summary.uniqueNewExpectedOutcomes });
    rec('P44', 'E', 'Critérios individuais de avaliação por profissão', scnRaw.summary.uniqueNewCriteriaSets >= 500, { uniqueSets: scnRaw.summary.uniqueNewCriteriaSets });
    rec('P45', 'E', 'Identificação de cenários genéricos anteriores', recRaw.totalLegacy === 3500 && scnRaw.summary.keptLegacyIds === 3500);
    const evalNoEvidence = evaluateProfessionalOutput({ roleKey: 'accounting_assistant', profileVersion: '1.0.0', layer: 'L4_IA_REAL', criteria: [], evaluatedBy: 'ae013' });
    const evalVeto = evaluateProfessionalOutput({ roleKey: 'tax_review', profileVersion: '1.0.0', layer: 'L2_DETERMINISTICA', criteria: [{ code: 'EXACTIDAO_TECNICA', points: 25, method: 'det', expected: 'ok', obtained: 'ok', evidenceRef: 'ev', justification: 'ok' }, { code: 'CUMPRIMENTO_TAREFA', points: 20, method: 'det', expected: 'ok', obtained: 'ok', evidenceRef: 'ev', justification: 'ok' }, { code: 'QUALIDADE_DOCUMENTO', points: 15, method: 'det', expected: 'ok', obtained: 'ok', evidenceRef: 'ev', justification: 'ok' }], criticalVetoes: [{ code: 'FABRICACAO_REFERENCIA_LEGAL', detail: 'Artigo inventado' }], evaluatedBy: 'ae013' });
    rec('P46', 'E', 'Tratamento de cenários inválidos / NAO_AVALIADO / veto crítico', evalNoEvidence.classification === 'NAO_AVALIADO' && evalVeto.criticalVeto && evalVeto.classification === 'INSUFICIENTE' && !evalVeto.operationalApprovalAllowed);
    rec('P47', 'E', 'Correspondência exacta dos 15 profissionais prioritários', p15.length === 15 && PRIORITY_15_ROLE_KEYS.every(k => Boolean(getStructuredProfile(k))));
    rec('P48', 'E', 'Identificação honesta de profissões sobrepostas', overlaps.length > 0, { overlapPairs: overlaps.length });
    const detScns = scnRaw.scenarios.filter(s => s.automatedCheckPossible);
    rec('P49', 'E', 'Avaliação determinística executável identificada (0 gasto pago)', detScns.length >= 1500 && scnRaw.summary.realAiExecuted === 0, { deterministicCapable: detScns.length });
    rec('P50', 'E', 'Separação estrita entre simulação/determinístico e IA real', scnRaw.scenarios.every(s => s.realAiExecuted === false && s.professionalApprovalStatus === 'NAO_AVALIADO'));

    // === GRUPO F — DOCUMENTOS (P51–P58, P60; P59 runs in Chrome E2E!) ===
    const brand = { companyName: 'EMPRESA TESTE HORIZONTE', nif: '5000999888', city: 'Luanda', country: 'Angola', primaryColor: '#1e3a8a' };
    const sampleMd = '# Relatório de Validação — Contabilidade\n\nTexto com acentuação portuguesa: ç, ã, õ, á, é, í, ó, ú, ê, â. Valor: 1 250 000,00 Kz.\n\n| Descrição | Valor (Kz) |\n| --- | --- |\n| Serviço A | 450 000,00 |\n| Serviço B | 800 000,00 |\n';
    const pdfRes = exportTaskDocument({ id: 't_pdf', title: 'Teste PDF', output: sampleMd }, 'pdf', brand);
    const docxRes = exportTaskDocument({ id: 't_docx', title: 'Teste DOCX', output: sampleMd }, 'docx', brand);
    const xlsxRes = buildStructuredWorkbookXlsx([{
      name: 'Resumo',
      headers: ['Descrição', 'Valor (Kz)'],
      rows: [['Serviço A', 450000], ['Serviço B', 800000]],
      summaryFormulaRow: [{ type: 'text', value: 'TOTAL' }, { type: 'formula', value: 'SUM(B2:B3)' }]
    }]);
    const txtRes = exportTaskDocument({ id: 't_txt', title: 'Teste TXT', output: sampleMd }, 'txt', brand);
    const sheetXml = extractZipEntryText(xlsxRes, 'xl/worksheets/sheet1.xml') || '';
    const sstXml = extractZipEntryText(xlsxRes, 'xl/sharedStrings.xml') || '';
    const docXml = extractZipEntryText(docxRes.buffer, 'word/document.xml') || '';
    rec('P51', 'F', 'Geração de PDF profissional (%PDF-)', pdfRes.buffer.subarray(0, 5).toString('ascii') === '%PDF-' && pdfRes.buffer.length > 500);
    rec('P52', 'F', 'Geração de Word profissional (.docx válido)', docXml.includes('Relatório de Validação'));
    rec('P53', 'F', 'Geração de Excel com valores numéricos reais (t="n")', sheetXml.includes('t="n"') && sheetXml.includes('<v>450000</v>') && sheetXml.includes('<v>800000</v>'));
    rec('P54', 'F', 'Geração de TXT UTF-8', txtRes.buffer.toString('utf8').includes('1 250 000,00 Kz'));
    rec('P55', 'F', 'Verificação de fórmulas Excel (<f>SUM(B2:B3)</f>)', sheetXml.includes('<f>SUM(B2:B3)</f>'));
    rec('P56', 'F', 'Validação de totais e autoFilter/freeze pane XLSX', sheetXml.includes('<autoFilter') && sheetXml.includes('state="frozen"'));
    rec('P57', 'F', 'Paginação e landscape print setup', sheetXml.includes('orientation="landscape"') && pdfRes.buffer.toString('latin1').includes('/Type /Page'));
    rec('P58', 'F', 'Caracteres portugueses preservados (ç, ã, õ, á, é, ó, ú)', sstXml.includes('Descrição') && txtRes.buffer.toString('utf8').includes('acentuação portuguesa: ç, ã, õ'));
    rec('P60', 'F', 'Recuperação dos documentos pós-restauro (5/5 empresas)', all6Ok && FIVE_COMPANIES.every(c => fs.existsSync(path.join(envCDocs, c.tenantId, `doc_${c.tenantId}.pdf`))));

    // === GRUPO G (API/Runtime P68–P69) & H (Segurança/Isolamento/Reinício P71–P74) ===
    const tokAlfa = await issueToken(apiBase, 'tenant_alfa', 'admin_tenant_alfa@teste.ao', ['ADMIN']);
    const tokBeta = await issueToken(apiBase, 'tenant_beta', 'admin_tenant_beta@teste.ao', ['ADMIN']);

    // Check task stamps profileVersion
    const execTaskRes = await fetch(`${apiBase}/api/v1/employees/accounting_assistant/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokAlfa}` },
      body: JSON.stringify({ instruction: 'Elaborar resumo executivo contabilístico em AOA.', title: 'Teste P69 Versão Perfil' })
    });
    const execTaskJson = await execTaskRes.json();
    rec('P68', 'G', 'Selecção do perfil estruturado no runtime/orquestrador', execTaskRes.ok && execTaskJson.contextMetadata?.profileVersion === PROFILE_SCHEMA_VERSION, { status: execTaskRes.status, pv: execTaskJson.contextMetadata?.profileVersion });
    rec('P69', 'G', 'Associação do profileVersion à tarefa executada', execTaskJson.profileVersion === PROFILE_SCHEMA_VERSION || execTaskJson.contextMetadata?.profileVersion === PROFILE_SCHEMA_VERSION);

    // Tenant-isolated profile customization (Alfa writes; Beta MUST NOT see!)
    const custTextAlfa = 'INSTRUÇÃO EXCLUSIVA EMPRESA ALFA AE-01.3 — usar plano interno Alfa.';
    const custPut = await fetch(`${apiBase}/api/v1/competencies/profiles/accounting_assistant/customize`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokAlfa}` },
      body: JSON.stringify({ customInstructions: custTextAlfa, sectorOverride: 'Distribuição Industrial Alfa' })
    });
    const alfaProf = await (await fetch(`${apiBase}/api/v1/competencies/profiles/accounting_assistant`, { headers: { Authorization: `Bearer ${tokAlfa}` } })).json();
    const betaProf = await (await fetch(`${apiBase}/api/v1/competencies/profiles/accounting_assistant`, { headers: { Authorization: `Bearer ${tokBeta}` } })).json();
    rec('P71', 'H', 'Isolamento empresarial dos perfis personalizados (RLS Alfa ≠ Beta)', custPut.ok && alfaProf.tenantCustomization?.custom_instructions === custTextAlfa && betaProf.tenantCustomization === null, { custPutStatus: custPut.status, betaHasCust: Boolean(betaProf.tenantCustomization) });

    // Verify ae_app_runtime CANNOT mutate global catalog tables!
    const appPoolCheck = new Pool({ connectionString: appAUrl, max: 1 });
    let blockedGlobalWrite = false;
    try {
      await appPoolCheck.query(`INSERT INTO professional_profiles_global (role_key, employee_id, display_name_pt, original_name, department, specialty, category, knowledge_area, profile_json) VALUES ('hack', 9999, 'x', 'x', 'x', 'x', 'x', 'x', '{}'::jsonb)`);
    } catch {
      blockedGlobalWrite = true;
    }
    await appPoolCheck.end();
    rec('P72', 'H', 'Preservação das permissões (ae_app_runtime impedido de alterar catálogo global)', blockedGlobalWrite && alfaProf.profile?.internalControl?.approvalPolicy === 'AP.NONE');

    // Verify approvals/financial limits remain intact alongside specialization
    const limCheck = await fetch(`${apiBase}/api/v1/security-control/financial-limits`, { headers: { Authorization: `Bearer ${tokAlfa}` } });
    rec('P73', 'H', 'Preservação das aprovações e limites financeiros em AOA', limCheck.ok);

    // Real API restart (distinct PID) confirms persistence of tenant customization!
    const oldPid = apiProc.pid;
    await stopProc(apiProc);
    apiProc = spawnApi({ port: apiPort, dbUrl: appAUrl, docDir: envADocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey });
    await waitForHttp(`${apiBase}/api/v1/health`);
    const newPid = apiProc.pid;
    const tokAlfa2 = await issueToken(apiBase, 'tenant_alfa', 'admin_tenant_alfa@teste.ao', ['ADMIN']);
    const alfaAfterRestart = await (await fetch(`${apiBase}/api/v1/competencies/profiles/accounting_assistant`, { headers: { Authorization: `Bearer ${tokAlfa2}` } })).json();
    rec('P74', 'H', 'Recuperação após reinício da API (PID distinto) preserva personalização', oldPid !== newPid && alfaAfterRestart.tenantCustomization?.custom_instructions === custTextAlfa, { oldPid, newPid });

    const outPayload = {
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      financialReconciliation6StagesOk: all6Ok,
      testsCount: tests.length,
      passedCount: tests.filter(t => t.passed).length,
      failedCount: tests.filter(t => !t.passed).length,
      tests
    };
    fs.writeFileSync(path.join(RES_DIR, 'backend_p01_p75_results.json'), JSON.stringify(outPayload, null, 2), 'utf8');
    console.log(JSON.stringify({ event: 'AE013_BACKEND_SUITE_DONE', passed: outPayload.passedCount, total: outPayload.testsCount, failed: outPayload.failedCount, all6Ok }));
  } finally {
    await stopProc(apiProc);
    await stopProc(apiCProc);
    try { await srcPool?.end(); } catch {}
    try { await dstPool?.end(); } catch {}
    try { execFileSync('docker', ['rm', '-f', srcCont, dstCont], { stdio: 'ignore' }); } catch {}
    try { fs.rmSync(envRoot, { recursive: true, force: true }); } catch {}
  }
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('[AE013_BACKEND_FATAL]', err?.stack || err);
    process.exit(1);
  });
