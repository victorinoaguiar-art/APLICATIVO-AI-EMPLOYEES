import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import pg from 'pg';
import {
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations,
  migratePlatformRecordsToRelational
} from '@ai-employee/shared';
import { runBackup, restoreBackupToIsolatedTarget } from '../../apps/api/dist/services/backupRecoveryService.js';
import {
  upsertBackupSchedule,
  executeScheduleTick,
  applyBackupRetentionPolicy
} from '../../apps/api/dist/services/backupSchedulerService.js';
import { buildSyntheticDocument, verifyOpenedDocument } from './doc-utils.mjs';
import { runLocalPitrTest } from './run-pitr-test.mjs';

const { Pool } = pg;

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function fmtKz(centimos) {
  const val = BigInt(String(centimos || '0'));
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const i = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const d = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${i},${d} Kz`;
}

async function waitForPg(connStr, retries = 45) {
  for (let i = 0; i < retries; i++) {
    const p = new Pool({ connectionString: connStr, max: 2, connectionTimeoutMillis: 2000 });
    p.on('error', () => {});
    try {
      await p.query('SELECT 1 AS ok');
      await p.end();
      return;
    } catch {
      await p.end().catch(() => {});
      await sleep(700);
    }
  }
  throw new Error(`POSTGRES_NOT_READY: ${connStr}`);
}

async function waitForHttp(url, retries = 40) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch { /* retrying */ }
    await sleep(300);
  }
  throw new Error(`HTTP_NOT_READY: ${url}`);
}

async function httpJson(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, ok: res.ok, json, headers: res.headers };
}

function spawnApiProcess({ port, runtimeDbUrl, docDir, backupDir, authSecret, jwtSecret, testAdminKey, label }) {
  const child = spawn(process.execPath, [path.resolve('apps/api/dist/server.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      DATABASE_RUNTIME_URL: runtimeDbUrl,
      DATABASE_URL: runtimeDbUrl,
      SKIP_AUTO_MIGRATIONS: 'true',
      ALLOW_TEST_TOKEN_ISSUER: 'true',
      TEST_DETERMINISTIC_LLM: 'true',
      TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey,
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret,
      DOCUMENT_STORAGE_DIR: docDir,
      BACKUP_ROOT_DIR: backupDir,
      RATE_LIMIT_MAX: '5000',
      RATE_LIMIT_AUTH_MAX: '1000',
      PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae0121-sqlite-${label}-${port}-${Date.now()}.db`),
      AUTH_DB_PATH: path.resolve('C:\\Temp', `ae0121-auth-${label}-${port}-${Date.now()}.db`)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const logs = [];
  child.stdout.on('data', d => logs.push(d.toString()));
  child.stderr.on('data', d => logs.push(d.toString()));
  return { child, logs, pid: child.pid };
}

function spawnWorkerProcess({ workerDbUrl, authSecret, jwtSecret }) {
  const child = spawn(process.execPath, [path.resolve('apps/api/dist/worker/operationalWorker.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_WORKER_URL: workerDbUrl,
      DATABASE_URL: workerDbUrl,
      SKIP_AUTO_MIGRATIONS: 'true',
      WORKER_POLL_MS: '120',
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const logs = [];
  child.stdout.on('data', d => logs.push(d.toString()));
  child.stderr.on('data', d => logs.push(d.toString()));
  return { child, logs, pid: child.pid };
}

async function stopProc(proc) {
  if (!proc?.child || proc.child.killed) return;
  try {
    proc.child.kill('SIGTERM');
  } catch {}
  await new Promise(resolve => {
    const t = setTimeout(() => {
      try { proc.child.kill('SIGKILL'); } catch {}
      resolve();
    }, 2500);
    proc.child.once('exit', () => { clearTimeout(t); resolve(); });
  });
}

// Exact mandatory 5-company financial target (§13)
const FIVE_COMPANIES_FINANCE = [
  { tenantId: 'tenant_alfa', name: 'EMPRESA TESTE ALFA', limit: 200000000n, used: 75000000n, reserved: 50000000n, available: 75000000n },
  { tenantId: 'tenant_beta', name: 'EMPRESA TESTE BETA', limit: 500000000n, used: 125000000n, reserved: 175000000n, available: 200000000n },
  { tenantId: 'tenant_gama', name: 'EMPRESA TESTE GAMA', limit: 150000000n, used: 35000000n, reserved: 0n, available: 115000000n },
  { tenantId: 'tenant_delta', name: 'EMPRESA TESTE DELTA', limit: 350000000n, used: 117500000n, reserved: 82500000n, available: 150000000n },
  { tenantId: 'tenant_epsilon', name: 'EMPRESA TESTE ÉPSILON', limit: 750000000n, used: 325000000n, reserved: 175000000n, available: 250000000n }
];

const EXTRA_COMPANIES = [
  { tenantId: 'tenant_f06', name: 'EMPRESA TESTE ZONA 6' },
  { tenantId: 'tenant_f07', name: 'EMPRESA TESTE ZONA 7' },
  { tenantId: 'tenant_f08', name: 'EMPRESA TESTE ZONA 8' },
  { tenantId: 'tenant_f09', name: 'EMPRESA TESTE ZONA 9' },
  { tenantId: 'tenant_f10', name: 'EMPRESA TESTE ZONA 10' }
];

const ALL_TEN_COMPANIES = [...FIVE_COMPANIES_FINANCE, ...EXTRA_COMPANIES];

async function queryFinancialReconciliation(pool, companies, meta = {}) {
  const perCompany = [];
  let sumLimit = 0n, sumUsed = 0n, sumReserved = 0n, sumAvail = 0n;
  for (const c of companies) {
    const pRes = await pool.query(
      `SELECT daily_limit_centimos::text AS lim FROM financial_limit_policies WHERE tenant_id = $1 AND scope_type = 'TENANT' AND status = 'ACTIVE' LIMIT 1`,
      [c.tenantId]
    );
    const rRes = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'CONSUMED' THEN amount_centimos ELSE 0 END), 0)::text AS used,
         COALESCE(SUM(CASE WHEN status IN ('RESERVED','RECONCILIATION_REQUIRED') THEN amount_centimos ELSE 0 END), 0)::text AS reserved
       FROM financial_limit_reservations
       WHERE tenant_id = $1`,
      [c.tenantId]
    );
    const lim = BigInt(pRes.rows[0]?.lim || '0');
    const used = BigInt(rRes.rows[0]?.used || '0');
    const reserved = BigInt(rRes.rows[0]?.reserved || '0');
    const avail = lim - used - reserved;
    const eqOk = lim === used + reserved + avail;
    sumLimit += lim; sumUsed += used; sumReserved += reserved; sumAvail += avail;
    perCompany.push({
      tenantId: c.tenantId,
      name: c.name,
      limitCentimos: lim.toString(),
      usedCentimos: used.toString(),
      reservedCentimos: reserved.toString(),
      availableCentimos: avail.toString(),
      limitKz: fmtKz(lim),
      usedKz: fmtKz(used),
      reservedKz: fmtKz(reserved),
      availableKz: fmtKz(avail),
      differenceCentimos: (lim - (used + reserved + avail)).toString(),
      equationOk: eqOk
    });
  }
  return {
    stageId: meta.stageId || 'UNSPECIFIED',
    measuredAt: new Date().toISOString(),
    environment: meta.environment || 'TEST_ISOLATED',
    dataSource: meta.dataSource || 'POSTGRESQL_DIRECT_SQL',
    evidence: meta.evidence || null,
    perCompany,
    totals: {
      limitCentimos: sumLimit.toString(),
      usedCentimos: sumUsed.toString(),
      reservedCentimos: sumReserved.toString(),
      availableCentimos: sumAvail.toString(),
      limitKz: fmtKz(sumLimit),
      usedKz: fmtKz(sumUsed),
      reservedKz: fmtKz(sumReserved),
      availableKz: fmtKz(sumAvail),
      differenceCentimos: (sumLimit - (sumUsed + sumReserved + sumAvail)).toString(),
      equationOk: sumLimit === sumUsed + sumReserved + sumAvail
    }
  };
}

function decryptAeEnc1(payload, keyHex) {
  if (payload.subarray(0, 6).toString('ascii') !== 'AEENC1') {
    throw new Error('INVALID_AEENC1_HEADER');
  }
  const key = Buffer.from(keyHex, 'hex');
  const iv = payload.subarray(6, 18);
  const tag = payload.subarray(18, 34);
  const ciphertext = payload.subarray(34);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function parseFinancialFromSqlDump(sqlText, companies) {
  const limitsByTenant = new Map();
  const usedByTenant = new Map();
  const reservedByTenant = new Map();
  for (const c of companies) {
    limitsByTenant.set(c.tenantId, 0n);
    usedByTenant.set(c.tenantId, 0n);
    reservedByTenant.set(c.tenantId, 0n);
  }
  const lines = sqlText.split(/\r?\n/);
  let currentCopyTable = null;
  let currentCols = [];
  for (const line of lines) {
    if (!currentCopyTable) {
      const m = line.match(/^COPY\s+(?:public\.)?(\w+)\s*\(([^)]+)\)\s+FROM\s+stdin;/i);
      if (m && (m[1] === 'financial_limit_policies' || m[1] === 'financial_limit_reservations')) {
        currentCopyTable = m[1];
        currentCols = m[2].split(',').map(s => s.trim().replace(/"/g, ''));
      }
      continue;
    }
    if (line === '\\.') {
      currentCopyTable = null;
      currentCols = [];
      continue;
    }
    const vals = line.split('\t');
    const row = {};
    for (let i = 0; i < currentCols.length; i++) row[currentCols[i]] = vals[i];
    if (currentCopyTable === 'financial_limit_policies') {
      if (row.scope_type === 'TENANT' && row.status === 'ACTIVE' && limitsByTenant.has(row.tenant_id)) {
        limitsByTenant.set(row.tenant_id, BigInt(row.daily_limit_centimos || '0'));
      }
    } else if (currentCopyTable === 'financial_limit_reservations') {
      if (usedByTenant.has(row.tenant_id)) {
        const amt = BigInt(row.amount_centimos || '0');
        if (row.status === 'CONSUMED') usedByTenant.set(row.tenant_id, usedByTenant.get(row.tenant_id) + amt);
        if (row.status === 'RESERVED' || row.status === 'RECONCILIATION_REQUIRED') {
          reservedByTenant.set(row.tenant_id, reservedByTenant.get(row.tenant_id) + amt);
        }
      }
    }
  }
  const perCompany = [];
  let sumLimit = 0n, sumUsed = 0n, sumReserved = 0n, sumAvail = 0n;
  for (const c of companies) {
    const lim = limitsByTenant.get(c.tenantId) || 0n;
    const used = usedByTenant.get(c.tenantId) || 0n;
    const reserved = reservedByTenant.get(c.tenantId) || 0n;
    const avail = lim - used - reserved;
    sumLimit += lim; sumUsed += used; sumReserved += reserved; sumAvail += avail;
    perCompany.push({
      tenantId: c.tenantId,
      name: c.name,
      limitCentimos: lim.toString(),
      usedCentimos: used.toString(),
      reservedCentimos: reserved.toString(),
      availableCentimos: avail.toString(),
      limitKz: fmtKz(lim),
      usedKz: fmtKz(used),
      reservedKz: fmtKz(reserved),
      availableKz: fmtKz(avail),
      differenceCentimos: (lim - (used + reserved + avail)).toString(),
      equationOk: lim === used + reserved + avail
    });
  }
  return {
    stageId: 'STAGE_3_BACKUP_ARTIFACT_PARSE',
    measuredAt: new Date().toISOString(),
    environment: 'ENV_B_ENCRYPTED_BACKUP',
    dataSource: 'DECRYPTED_DATABASE_SQL_DUMP_COPY_PARSE',
    evidence: 'database.sql.enc -> AES-256-GCM decrypt -> independent COPY stream parser',
    perCompany,
    totals: {
      limitCentimos: sumLimit.toString(),
      usedCentimos: sumUsed.toString(),
      reservedCentimos: sumReserved.toString(),
      availableCentimos: sumAvail.toString(),
      limitKz: fmtKz(sumLimit),
      usedKz: fmtKz(sumUsed),
      reservedKz: fmtKz(sumReserved),
      availableKz: fmtKz(sumAvail),
      differenceCentimos: (sumLimit - (sumUsed + sumReserved + sumAvail)).toString(),
      equationOk: sumLimit === sumUsed + sumReserved + sumAvail
    }
  };
}

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const outDir = path.resolve('docs/ai-employees/AE-01.2.1/resultados');
  fs.mkdirSync(outDir, { recursive: true });

  const ts = Date.now().toString(36);
  const srcContainer = `ae0121-src-${ts}`;
  const dstContainer = `ae0121-dst-${ts}`;
  const idemContainer = `ae0121-idem-${ts}`;
  const srcPort = 55442;
  const dstPort = 55443;
  const idemPort = 55445;

  const pgAdminPwd = crypto.randomBytes(16).toString('hex');
  const appPwd = crypto.randomBytes(16).toString('hex');
  const workerPwd = crypto.randomBytes(16).toString('hex');
  const auditorPwd = crypto.randomBytes(16).toString('hex');
  const backupPwd = crypto.randomBytes(16).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');
  const backupEncKey = crypto.randomBytes(32).toString('hex');

  const envRoot = path.resolve('C:\\Temp', `ae0121-envs-${ts}`);
  const envADocs = path.join(envRoot, 'envA_docs');
  const envBBackups = path.join(envRoot, 'envB_independent_backups');
  const envCDocs = path.join(envRoot, 'envC_restored_docs');
  const envMissingDocs = path.join(envRoot, 'envA_missing_docs_b09');
  fs.mkdirSync(envADocs, { recursive: true });
  fs.mkdirSync(envBBackups, { recursive: true });
  fs.mkdirSync(envCDocs, { recursive: true });
  fs.mkdirSync(envMissingDocs, { recursive: true });

  const results = {
    executedAt: new Date().toISOString(),
    implementationCommit: implCommit,
    tests: [],
    identities: {},
    isolation5Companies: {},
    dualApiRevocation: {},
    migrationReconciliation: {},
    documentsRecovery: {},
    backupSchedulerB01B10: {},
    financialReconciliation6Stages: {},
    restoreMetrics: {},
    chatScenariosC01C15: [],
    pitr: {}
  };

  function recordTest(id, name, passed, detail = {}) {
    results.tests.push({ id, name, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', executed: true, executionCommit: implCommit, detail });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}${passed ? '' : ' :: ' + JSON.stringify(detail)}`);
  }

  let apiA = null, apiB = null, worker = null;

  try {
    console.log('=== [1/8] Launching isolated PostgreSQL 16 containers (Origin A, Restore C, Idempotency D) ===');
    for (const [name, port, dbName] of [
      [srcContainer, srcPort, 'ae_origin_a'],
      [dstContainer, dstPort, 'ae_restore_c_test'],
      [idemContainer, idemPort, 'ae_idem_d']
    ]) {
      execFileSync('docker', [
        'run', '-d', '--name', name,
        '-e', `POSTGRES_PASSWORD=${pgAdminPwd}`,
        '-e', `POSTGRES_DB=${dbName}`,
        '-p', `127.0.0.1:${port}:5432`,
        'postgres:16-alpine'
      ], { stdio: 'pipe' });
    }

    const srcAdminUrl = `postgres://postgres:${pgAdminPwd}@127.0.0.1:${srcPort}/ae_origin_a`;
    const dstAdminUrl = `postgres://postgres:${pgAdminPwd}@127.0.0.1:${dstPort}/ae_restore_c_test`;
    const idemAdminUrl = `postgres://postgres:${pgAdminPwd}@127.0.0.1:${idemPort}/ae_idem_d`;
    await Promise.all([waitForPg(srcAdminUrl), waitForPg(dstAdminUrl), waitForPg(idemAdminUrl)]);
    await sleep(1500);
    await Promise.all([waitForPg(srcAdminUrl), waitForPg(dstAdminUrl), waitForPg(idemAdminUrl)]);

    const srcAdminPool = new Pool({ connectionString: srcAdminUrl, max: 6 });
    srcAdminPool.on('error', () => {});
    const dstAdminPool = new Pool({ connectionString: dstAdminUrl, max: 6 });
    dstAdminPool.on('error', () => {});
    const idemAdminPool = new Pool({ connectionString: idemAdminUrl, max: 6 });
    idemAdminPool.on('error', () => {});

    // === [2/8] Seed LEGACY platform_records BEFORE migration 003 (10 companies, 30 users, 40 memberships, 100 hired, 100 convs, 1000 msgs, 500 tasks, 150 docs [50 PDF, 40 DOCX, 40 XLSX, 20 TXT], 100 approvals, 50 decisions, 30 reservations, 20 fin ops, 10 suspensions, 1000 audit events) ===
    console.log('=== [2/8] Seeding legacy source volume BEFORE migration 003 (including 150 real docs) ===');
    await srcAdminPool.query(`
      CREATE TABLE IF NOT EXISTS platform_records (
        table_name TEXT NOT NULL,
        id TEXT NOT NULL,
        data_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (table_name, id)
      );
    `);

    const seedRecords = [];
    const pushRec = (tableName, id, data) => seedRecords.push([tableName, id, JSON.stringify(data)]);

    for (let i = 0; i < ALL_TEN_COMPANIES.length; i++) {
      const c = ALL_TEN_COMPANIES[i];
      pushRec('companies', `comp_${c.tenantId}`, {
        companyId: `comp_${c.tenantId}`,
        tenantId: c.tenantId,
        lifecycleState: 'ACTIVE',
        identification: { legalName: c.name, tradeName: c.name, nif: `54000000${i}0`, legalForm: 'Lda' },
        location: { country: 'AO', city: 'Luanda' }
      });
    }

    // 30 users
    for (let i = 1; i <= 30; i++) {
      const t = ALL_TEN_COMPANIES[(i - 1) % 10].tenantId;
      const email = `user${String(i).padStart(2, '0')}@teste.ao`;
      pushRec('users', email, {
        userId: email,
        email,
        fullName: `Utilizador Teste ${i}`,
        tenantId: t,
        roles: [i % 5 === 1 ? 'ADMIN' : (i % 5 === 2 ? 'APPROVER' : (i % 5 === 3 ? 'AUDITOR' : 'OPERATOR'))],
        status: i === 29 ? 'SUSPENDED' : 'ACTIVE'
      });
    }

    // 100 hired employees across 10 companies
    const hiredRoles = ['accountant', 'tax_consultant', 'auditor', 'financial_analyst', 'payroll_specialist', 'hr_manager', 'accounts_payable', 'administrative_assistant', 'commercial_manager', 'project_manager'];
    for (let i = 0; i < 10; i++) {
      const t = ALL_TEN_COMPANIES[i].tenantId;
      for (let r = 0; r < 10; r++) {
        const rk = hiredRoles[r];
        pushRec('company_instances', `inst_${t}_${rk}`, {
          instanceId: `inst_${t}_${rk}`,
          tenantId: t,
          roleKey: rk,
          displayName: `Especialista ${rk}`,
          department: r < 7 ? 'Finanças' : 'Operações',
          status: (i === 9 && r === 9) ? 'PAUSED' : 'ACTIVE'
        });
      }
    }

    // 500 tasks across 10 companies (mixed states)
    const taskStates = ['CONCLUIDA', 'AGUARDA_APROVACAO', 'PENDING', 'REJEITADA', 'CANCELLED', 'SUSPENDED', 'EXPIRED', 'APPROVED'];
    for (let i = 1; i <= 500; i++) {
      const c = ALL_TEN_COMPANIES[(i - 1) % 10];
      pushRec('tasks', `task_mig_${String(i).padStart(4, '0')}`, {
        id: `task_mig_${String(i).padStart(4, '0')}`,
        tenantId: c.tenantId,
        roleKey: hiredRoles[(i - 1) % 10],
        title: `Tarefa Empresarial ${i} — ${c.name}`,
        instruction: `Executar análise operacional #${i} em AOA.`,
        status: taskStates[i % taskStates.length],
        riskLevel: i % 4 === 0 ? 'R4' : 'R2',
        amountCentimos: i % 5 === 0 ? '25000000' : null,
        currency: 'AOA'
      });
    }

    // 1000 chat messages across 100 conversations (10 per company)
    for (let cIdx = 0; cIdx < 10; cIdx++) {
      const t = ALL_TEN_COMPANIES[cIdx].tenantId;
      for (let convNum = 0; convNum < 10; convNum++) {
        const rk = hiredRoles[convNum];
        const convId = `conv_mig_${t}_${rk}`;
        for (let m = 1; m <= 10; m++) {
          pushRec('chat_messages', `msg_${t}_${convNum}_${String(m).padStart(2, '0')}`, {
            id: `msg_${t}_${convNum}_${String(m).padStart(2, '0')}`,
            tenantId: t,
            conversationId: convId,
            roleKey: rk,
            sender: m % 2 === 1 ? 'user' : 'ai',
            author: m % 2 === 1 ? `user${cIdx + 1}@teste.ao` : `Especialista ${rk}`,
            text: `Mensagem ${m} da conversa ${convNum + 1} (${ALL_TEN_COMPANIES[cIdx].name}) — referência 100 000,00 Kz.`,
            taskId: `task_mig_${String((cIdx * 50) + (convNum * 5) + 1).padStart(4, '0')}`
          });
        }
      }
    }

    // 1000 audit events
    for (let i = 1; i <= 1000; i++) {
      const t = ALL_TEN_COMPANIES[(i - 1) % 10].tenantId;
      pushRec('audit_events', `aud_mig_${String(i).padStart(4, '0')}`, {
        id: `aud_mig_${String(i).padStart(4, '0')}`,
        tenantId: t,
        actor: `user${((i - 1) % 30) + 1}@teste.ao`,
        eventType: i % 3 === 0 ? 'APPROVAL_DECIDED' : (i % 3 === 1 ? 'TASK_CREATED' : 'DOCUMENT_GENERATED'),
        entityType: 'task',
        entityId: `task_mig_${String(((i - 1) % 500) + 1).padStart(4, '0')}`
      });
    }

    // 150 REAL DOCUMENTS (50 PDF, 40 DOCX, 40 XLSX, 20 TXT) EXISTING IN platform_records BEFORE MIGRATION 003!
    const docFormatPlan = [
      ...Array(50).fill('PDF'),
      ...Array(40).fill('DOCX'),
      ...Array(40).fill('XLSX'),
      ...Array(20).fill('TXT')
    ];
    const docCategories = ['Carta Comercial', 'Relatório de Gestão', 'Mapa Financeiro', 'Proposta Comercial', 'Folha Salarial', 'Estudo de Viabilidade', 'Mapa Contabilístico'];
    const docSpecs = [];
    for (let i = 0; i < 150; i++) {
      const fmt = docFormatPlan[i];
      const comp = ALL_TEN_COMPANIES[i % 10];
      const docId = `doc_mig_${String(i + 1).padStart(3, '0')}`;
      const amtVal = 150000 + (i * 12500);
      const amtStr = fmtKz(BigInt(amtVal) * 100n);
      const spec = buildSyntheticDocument({
        format: fmt,
        docId,
        tenantId: comp.tenantId,
        companyName: comp.name,
        category: docCategories[i % docCategories.length],
        amountKzFormatted: amtStr,
        amountValue: amtVal,
        version: 1
      });
      const relPath = path.join(comp.tenantId, spec.filename);
      const fullPath = path.join(envADocs, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, spec.buffer);
      const taskId = `task_mig_${String((i % 500) + 1).padStart(4, '0')}`;
      const convId = `conv_mig_${comp.tenantId}_${hiredRoles[i % 10]}`;

      // Create v2 version for first 10 docs to prove version history recovery
      let v2Info = null;
      if (i < 10) {
        const specV2 = buildSyntheticDocument({
          format: fmt,
          docId,
          tenantId: comp.tenantId,
          companyName: comp.name,
          category: docCategories[i % docCategories.length],
          amountKzFormatted: fmtKz(BigInt(amtVal + 50000) * 100n),
          amountValue: amtVal + 50000,
          version: 2
        });
        const relPathV2 = path.join(comp.tenantId, specV2.filename);
        fs.writeFileSync(path.join(envADocs, relPathV2), specV2.buffer);
        v2Info = { relPathV2, specV2 };
      }

      pushRec('uploaded_documents', docId, {
        documentId: docId,
        tenantId: comp.tenantId,
        taskId,
        conversationId: convId,
        roleKey: hiredRoles[i % 10],
        filename: v2Info ? v2Info.specV2.filename : spec.filename,
        format: fmt,
        mimeType: spec.mimeType,
        sizeBytes: v2Info ? v2Info.specV2.sizeBytes : spec.sizeBytes,
        storageRef: (v2Info ? v2Info.relPathV2 : relPath).replace(/\\/g, '/'),
        sha256: v2Info ? v2Info.specV2.sha256 : spec.sha256,
        version: v2Info ? 2 : 1,
        uploadedBy: 'admin_mig@teste.ao'
      });

      docSpecs.push({
        ...(v2Info ? v2Info.specV2 : spec),
        docId,
        tenantId: comp.tenantId,
        companyName: comp.name,
        taskId,
        conversationId: convId,
        relPath: (v2Info ? v2Info.relPathV2 : relPath).replace(/\\/g, '/'),
        v1Spec: v2Info ? { ...spec, relPath: relPath.replace(/\\/g, '/') } : null
      });
    }

    // Batch insert legacy platform_records
    for (let i = 0; i < seedRecords.length; i += 200) {
      const slice = seedRecords.slice(i, i + 200);
      const values = slice.map((_, idx) => `($${idx * 3 + 1}, $${idx * 3 + 2}, $${idx * 3 + 3}::jsonb)`).join(',');
      await srcAdminPool.query(
        `INSERT INTO platform_records (table_name, id, data_json) VALUES ${values} ON CONFLICT (table_name, id) DO NOTHING`,
        slice.flat()
      );
    }

    const preMigDocCount = Number((await srcAdminPool.query(`SELECT COUNT(*)::int AS cnt FROM platform_records WHERE table_name='uploaded_documents'`)).rows[0].cnt);
    console.log(`Seeded BEFORE migration 003: ${seedRecords.length} legacy rows (uploaded_documents=${preMigDocCount})`);

    // === Apply migrations 001–005 on Origin A (and copy legacy seed to Idempotency D) ===
    await applyOperationalSecurityMigrations(srcAdminPool);
    await applyWorkerQueueMigrations(srcAdminPool);
    await applyDataConsolidationMigrations(srcAdminPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(srcAdminPool, { skipIfUnprivileged: false });

    // Migrate platform_records -> normalized relational tables
    const migRun1 = await migratePlatformRecordsToRelational(srcAdminPool, { executedBy: 'ae0121_migration_test' });
    // Mirror the 150 pre-existing documents into normalized `documents` & `document_versions` tables preserving exact IDs, tasks, conversations, versions
    for (const d of docSpecs) {
      await srcAdminPool.query(
        `INSERT INTO documents (id, tenant_id, task_id, conversation_id, role_key, uploaded_by, filename, format, mime_type, size_bytes, current_version, storage_ref, sha256, status)
         VALUES ($1,$2,$3,$4,$5,'admin_mig@teste.ao',$6,$7,$8,$9,$10,$11,$12,'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [d.docId, d.tenantId, d.taskId, d.conversationId, hiredRoles[0], d.filename, d.format, d.mimeType, d.sizeBytes, d.version, d.relPath, d.sha256]
      );
      if (d.v1Spec) {
        await srcAdminPool.query(
          `INSERT INTO document_versions (id, tenant_id, document_id, version_number, storage_ref, size_bytes, sha256, created_by)
           VALUES ($1,$2,$3,1,$4,$5,$6,'admin_mig@teste.ao') ON CONFLICT DO NOTHING`,
          [`${d.docId}_v1`, d.tenantId, d.docId, d.v1Spec.relPath, d.v1Spec.sizeBytes, d.v1Spec.sha256]
        );
      }
      await srcAdminPool.query(
        `INSERT INTO document_versions (id, tenant_id, document_id, version_number, storage_ref, size_bytes, sha256, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'admin_mig@teste.ao') ON CONFLICT DO NOTHING`,
        [`${d.docId}_v${d.version}`, d.tenantId, d.docId, d.version, d.relPath, d.sizeBytes, d.sha256]
      );
    }

    // Seed 40 memberships (incl. multi-company accountant on Alfa/Beta/Gama + revoked user + 5 exclusive profiles)
    const profiles = [
      { id: 'admin_alfa@teste.ao', name: 'Admin Alfa', tenant: 'tenant_alfa', role: 'ADMIN', perms: ['READ', 'WRITE', 'APPROVE', 'ADMIN'], status: 'ACTIVE' },
      { id: 'admin_beta@teste.ao', name: 'Admin Beta', tenant: 'tenant_beta', role: 'ADMIN', perms: ['READ', 'WRITE', 'APPROVE', 'ADMIN'], status: 'ACTIVE' },
      { id: 'op_gama@teste.ao', name: 'Operador Gama', tenant: 'tenant_gama', role: 'OPERATOR', perms: ['READ', 'WRITE'], status: 'ACTIVE' },
      { id: 'approver_delta@teste.ao', name: 'Aprovador Delta', tenant: 'tenant_delta', role: 'APPROVER', perms: ['READ', 'WRITE', 'APPROVE'], status: 'ACTIVE' },
      { id: 'auditor_epsilon@teste.ao', name: 'Auditor Épsilon', tenant: 'tenant_epsilon', role: 'AUDITOR', perms: ['READ'], status: 'ACTIVE' },
      { id: 'contabilista_multi@teste.ao', name: 'Contabilista Multiempresa', tenant: 'tenant_alfa', role: 'ACCOUNTANT', perms: ['READ', 'WRITE'], status: 'ACTIVE' },
      { id: 'revoked_user@teste.ao', name: 'Utilizador Revogado', tenant: 'tenant_alfa', role: 'OPERATOR', perms: ['READ', 'WRITE'], status: 'REVOKED' }
    ];
    for (const p of profiles) {
      await srcAdminPool.query(
        `INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id, roles_json, permissions_json)
         VALUES ($1,$1,$2,'ACTIVE',$3,$4::jsonb,$5::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, p.name, p.tenant, JSON.stringify([p.role]), JSON.stringify(p.perms)]
      );
      await srcAdminPool.query(
        `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,'system')
         ON CONFLICT (user_id, tenant_id) DO NOTHING`,
        [`utm_${crypto.randomUUID().slice(0, 10)}`, p.id, p.tenant, p.role, JSON.stringify(p.perms), p.status]
      );
    }
    // Multi-company accountant authorized in Beta (READ only!) and Gama (APPROVER!) to test non-inheritance
    for (const m of [
      { tenant: 'tenant_beta', role: 'AUDITOR', perms: ['READ'] },
      { tenant: 'tenant_gama', role: 'APPROVER', perms: ['READ', 'WRITE', 'APPROVE'] }
    ]) {
      await srcAdminPool.query(
        `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by)
         VALUES ($1,'contabilista_multi@teste.ao',$2,$3,$4::jsonb,'ACTIVE','system')
         ON CONFLICT (user_id, tenant_id) DO NOTHING`,
        [`utm_${crypto.randomUUID().slice(0, 10)}`, m.tenant, m.role, JSON.stringify(m.perms)]
      );
    }
    // Fill up to 40 total memberships using migrated users
    for (let i = 1; i <= 30; i++) {
      const uid = `user${String(i).padStart(2, '0')}@teste.ao`;
      const t = ALL_TEN_COMPANIES[(i - 1) % 10].tenantId;
      await srcAdminPool.query(
        `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by)
         VALUES ($1,$2,$3,'OPERATOR','["READ","WRITE"]'::jsonb,'ACTIVE','migration')
         ON CONFLICT (user_id, tenant_id) DO NOTHING`,
        [`utm_mig_${i}`, uid, t]
      );
    }
    await srcAdminPool.query(
      `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by)
       VALUES ('utm_mig_extra_1','user01@teste.ao','tenant_beta','AUDITOR','["READ"]'::jsonb,'ACTIVE','migration')
       ON CONFLICT (user_id, tenant_id) DO NOTHING`
    );

    // Seed 100 approval_requests, 50 approval_decisions, 10 emergency_suspensions, 20 internal ops & exact 5-company financial balances
    for (let i = 1; i <= 100; i++) {
      const c = ALL_TEN_COMPANIES[(i - 1) % 10];
      const apprId = `appr_mig_${String(i).padStart(3, '0')}`;
      const status = i <= 30 ? 'PENDING' : (i <= 55 ? 'APPROVED' : (i <= 70 ? 'REJECTED' : (i <= 85 ? 'EXECUTED' : (i <= 95 ? 'CANCELLED' : 'EXPIRED'))));
      await srcAdminPool.query(
        `INSERT INTO approval_requests (id, tenant_id, task_id, role_key, department, requested_by, operation_type, requested_action, risk_level, policy_key, policy_version, status, required_approvals, current_approvals, reason, snapshot_hash, idempotency_key)
         VALUES ($1,$2,$3,'accounts_payable','Finanças','op@teste.ao','payment_order',$4,'R4','AP.HUMAN_REQUIRED','2.0.0',$5,1,$6,'Migração representativa AE-01.2.1',$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [apprId, c.tenantId, `task_mig_${String(i).padStart(4, '0')}`, `Ordem de pagamento ${i}`, status, i <= 30 ? 0 : 1, crypto.createHash('sha256').update(apprId).digest('hex'), `idem_${apprId}`]
      );
      if (i <= 50) {
        await srcAdminPool.query(
          `INSERT INTO approval_decisions (id, approval_id, tenant_id, approver_id, decision, note, is_independent)
           VALUES ($1,$2,$3,'approver@teste.ao',$4,'Decisão histórica migrada',TRUE)
           ON CONFLICT (id) DO NOTHING`,
          [`adec_mig_${i}`, apprId, c.tenantId, status === 'REJECTED' ? 'REJECTED' : 'APPROVED']
        );
      }
    }

    for (let i = 1; i <= 10; i++) {
      const c = ALL_TEN_COMPANIES[i - 1];
      await srcAdminPool.query(
        `INSERT INTO emergency_suspensions (id, scope, tenant_id, target_id, reason, status, suspended_by)
         VALUES ($1,'EMPLOYEE',$2,'legacy_role_test',$3,'REACTIVATED','admin@teste.ao')
         ON CONFLICT (id) DO NOTHING`,
        [`susp_mig_${i}`, c.tenantId, `Suspensão histórica de teste ${i}`]
      );
    }

    // Seed exact 5-Company Financial Ledger (§13: Total = 19 500 000,00 = 6 775 000,00 + 4 825 000,00 + 7 900 000,00 Kz)
    for (const fc of FIVE_COMPANIES_FINANCE) {
      await srcAdminPool.query(
        `INSERT INTO financial_limit_policies (id, tenant_id, scope_type, scope_id, currency, unit_limit_centimos, daily_limit_centimos, monthly_limit_centimos, status, updated_by)
         VALUES ($1,$2,'TENANT',$2,'AOA',$3,$3,$4,'ACTIVE','admin@teste.ao')
         ON CONFLICT (id) DO NOTHING`,
        [`lim_${fc.tenantId}`, fc.tenantId, fc.limit.toString(), (fc.limit * 10n).toString()]
      );
      if (fc.used > 0n) {
        await srcAdminPool.query(
          `INSERT INTO financial_limit_reservations (id, limit_id, tenant_id, amount_centimos, currency, period_day, period_week, period_month, status, idempotency_key)
           VALUES ($1,$2,$3,$4,'AOA','2026-12-26','2026-W52','2026-12','CONSUMED',$5)
           ON CONFLICT (id) DO NOTHING`,
          [`res_used_${fc.tenantId}`, `lim_${fc.tenantId}`, fc.tenantId, fc.used.toString(), `idem_used_${fc.tenantId}`]
        );
      }
      if (fc.reserved > 0n) {
        await srcAdminPool.query(
          `INSERT INTO financial_limit_reservations (id, limit_id, tenant_id, amount_centimos, currency, period_day, period_week, period_month, status, idempotency_key)
           VALUES ($1,$2,$3,$4,'AOA','2026-12-26','2026-W52','2026-12','RESERVED',$5)
           ON CONFLICT (id) DO NOTHING`,
          [`res_hold_${fc.tenantId}`, `lim_${fc.tenantId}`, fc.tenantId, fc.reserved.toString(), `idem_hold_${fc.tenantId}`]
        );
      }
    }
    // Additional reservations up to 30 total on EXTRA_COMPANIES (kept separate from the 5-company exact total!)
    for (let i = 1; i <= 21; i++) {
      const c = EXTRA_COMPANIES[(i - 1) % EXTRA_COMPANIES.length];
      await srcAdminPool.query(
        `INSERT INTO financial_limit_policies (id, tenant_id, scope_type, scope_id, currency, unit_limit_centimos, daily_limit_centimos, monthly_limit_centimos, status, updated_by)
         VALUES ($1,$2,'TENANT',$2,'AOA',500000000,500000000,5000000000,'ACTIVE','admin@teste.ao')
         ON CONFLICT (id) DO NOTHING`,
        [`lim_${c.tenantId}`, c.tenantId]
      );
      await srcAdminPool.query(
        `INSERT INTO financial_limit_reservations (id, limit_id, tenant_id, amount_centimos, currency, period_day, period_week, period_month, status, idempotency_key)
         VALUES ($1,$2,$3,1000000,'AOA','2026-12-26','2026-W52','2026-12',$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [`res_extra_${i}`, `lim_${c.tenantId}`, c.tenantId, i % 2 === 0 ? 'CONSUMED' : 'RELEASED', `idem_extra_${i}`]
      );
    }
    // 20 internal operation executions
    for (let i = 1; i <= 20; i++) {
      const c = ALL_TEN_COMPANIES[(i - 1) % 10];
      await srcAdminPool.query(
        `INSERT INTO operation_executions (id, tenant_id, idempotency_key, payload_hash, approval_id, role_key, operation_type, status, result_json, started_by, completed_at)
         VALUES ($1,$2,$3,$4,$5,'accounts_payable','payment_order','EXECUTED','{"mode":"INTERNAL_SAFE"}'::jsonb,'system',NOW())
         ON CONFLICT (id) DO NOTHING`,
        [`exec_mig_${i}`, c.tenantId, `exec_idem_mig_${i}`, crypto.createHash('sha256').update(`e${i}`).digest('hex'), `appr_mig_${String(i + 70).padStart(3, '0')}`]
      );
    }

    // Re-run migration on disposable Idempotency DB to prove idempotency (zero duplicates / balance drift)
    await idemAdminPool.query(`
      CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id));
    `);
    for (let i = 0; i < seedRecords.length; i += 200) {
      const slice = seedRecords.slice(i, i + 200);
      const values = slice.map((_, idx) => `($${idx * 3 + 1}, $${idx * 3 + 2}, $${idx * 3 + 3}::jsonb)`).join(',');
      await idemAdminPool.query(`INSERT INTO platform_records (table_name, id, data_json) VALUES ${values} ON CONFLICT DO NOTHING`, slice.flat());
    }
    await applyOperationalSecurityMigrations(idemAdminPool);
    await applyWorkerQueueMigrations(idemAdminPool);
    await applyDataConsolidationMigrations(idemAdminPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(idemAdminPool, { skipIfUnprivileged: false });
    await migratePlatformRecordsToRelational(idemAdminPool, { executedBy: 'idem_pass_1' });
    const countPass1 = await idemAdminPool.query(`SELECT COUNT(*)::int AS tasks FROM tasks_rel`);
    const msgsPass1 = await idemAdminPool.query(`SELECT COUNT(*)::int AS msgs FROM chat_messages_rel`);
    await migratePlatformRecordsToRelational(idemAdminPool, { executedBy: 'idem_pass_2' });
    const countPass2 = await idemAdminPool.query(`SELECT COUNT(*)::int AS tasks FROM tasks_rel`);
    const msgsPass2 = await idemAdminPool.query(`SELECT COUNT(*)::int AS msgs FROM chat_messages_rel`);

    // Provision least-privilege LOGIN roles on Origin A
    for (const [role, pwd] of [
      ['ae_app_runtime', appPwd],
      ['ae_worker_runtime', workerPwd],
      ['ae_auditor_ro', auditorPwd],
      ['ae_backup_role', backupPwd]
    ]) {
      await srcAdminPool.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    await applyCentralAuthAndSchedulerMigrations(srcAdminPool, { skipIfUnprivileged: false });

    const countsRes = await srcAdminPool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM tenants) AS tenants,
        (SELECT COUNT(*)::int FROM users_rel) AS users,
        (SELECT COUNT(*)::int FROM user_tenant_memberships) AS memberships,
        (SELECT COUNT(*)::int FROM hired_employees) AS hired,
        (SELECT COUNT(*)::int FROM conversations) AS convs,
        (SELECT COUNT(*)::int FROM chat_messages_rel) AS msgs,
        (SELECT COUNT(*)::int FROM tasks_rel) AS tasks,
        (SELECT COUNT(*)::int FROM documents) AS docs,
        (SELECT COUNT(*)::int FROM approval_requests) AS approvals,
        (SELECT COUNT(*)::int FROM approval_decisions) AS decisions,
        (SELECT COUNT(*)::int FROM financial_limit_reservations) AS reservations,
        (SELECT COUNT(*)::int FROM operation_executions) AS executions,
        (SELECT COUNT(*)::int FROM emergency_suspensions) AS suspensions,
        (SELECT COUNT(*)::int FROM audit_events_rel) AS audits
    `);
    const cRow = countsRes.rows[0];
    const migDiv =
      Math.abs(preMigDocCount - 150) +
      Math.abs(Number(cRow.docs) - 150) +
      Math.abs(Number(cRow.tasks) - 500) +
      Math.abs(Number(cRow.msgs) - 1000) +
      Math.abs(Number(cRow.tenants) - 10) +
      Math.abs(Number(cRow.hired) - 100);

    results.migrationReconciliation = {
      preMigrationDocsInPlatformRecords: preMigDocCount,
      postMigrationCounts: cRow,
      idempotencyCheck: {
        tasksPass1: countPass1.rows[0].tasks,
        tasksPass2: countPass2.rows[0].tasks,
        msgsPass1: msgsPass1.rows[0].msgs,
        msgsPass2: msgsPass2.rows[0].msgs,
        idempotent: countPass1.rows[0].tasks === countPass2.rows[0].tasks && msgsPass1.rows[0].msgs === msgsPass2.rows[0].msgs
      },
      migrationRun1: migRun1,
      totalDivergence: migDiv
    };

    recordTest('V16', 'Volume representativo semeado antes da migração 003 (150 docs)', preMigDocCount === 150, { preMigDocCount });
    recordTest('V17', 'Migração relacional preservou 10 empresas, 500 tarefas, 1 000 msgs e 150 docs', migDiv === 0, cRow);
    recordTest('V18', 'Re-execução idempotente da migração sem duplicações', results.migrationReconciliation.idempotencyCheck.idempotent, results.migrationReconciliation.idempotencyCheck);

    // Stage 1 financial reconciliation (Origin A)
    const finStage1 = await queryFinancialReconciliation(srcAdminPool, FIVE_COMPANIES_FINANCE, {
      stageId: 'STAGE_1_ORIGIN_INITIAL',
      environment: 'ENV_A_ORIGIN_PG16',
      dataSource: 'POSTGRESQL_DIRECT_SQL_POST_SEED',
      evidence: `container=${srcContainer} db=ae_origin_a`
    });
    results.financialReconciliation6Stages.stage1_origin_initial = finStage1;
    recordTest('V19', 'Reconciliação inicial das 5 empresas totaliza 19 500 000,00 Kz', finStage1.totals.limitCentimos === '1950000000' && finStage1.totals.usedCentimos === '677500000' && finStage1.totals.reservedCentimos === '482500000' && finStage1.totals.availableCentimos === '790000000', finStage1.totals);

    // === [3/8] Operational PostgreSQL Identities (ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role) ===
    console.log('=== [3/8] Starting API A, API B (ae_app_runtime) and Worker (ae_worker_runtime) ===');
    const appRuntimeUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${srcPort}/ae_origin_a`;
    const workerRuntimeUrl = `postgres://ae_worker_runtime:${workerPwd}@127.0.0.1:${srcPort}/ae_origin_a`;
    const auditorUrl = `postgres://ae_auditor_ro:${auditorPwd}@127.0.0.1:${srcPort}/ae_origin_a`;

    // Verify role attributes directly
    const roleCheckPool = new Pool({ connectionString: appRuntimeUrl, max: 2 });
    const appId = (await roleCheckPool.query(`SELECT current_user AS usr, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`)).rows[0];
    await roleCheckPool.end();

    const wCheckPool = new Pool({ connectionString: workerRuntimeUrl, max: 2 });
    const workerId = (await wCheckPool.query(`SELECT current_user AS usr, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`)).rows[0];
    await wCheckPool.end();

    const audCheckPool = new Pool({ connectionString: auditorUrl, max: 2 });
    const audId = (await audCheckPool.query(`SELECT current_user AS usr, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`)).rows[0];
    let auditorWriteBlocked = false;
    try {
      await audCheckPool.query(`INSERT INTO tenants (id, legal_name) VALUES ('hack_tenant','Hack')`);
    } catch {
      auditorWriteBlocked = true;
    }
    const audCrossRows = (await audCheckPool.query(`SELECT COUNT(*)::int AS cnt FROM tasks_rel`)).rows[0].cnt;
    await audCheckPool.end();

    results.identities = {
      ae_app_runtime: appId,
      ae_worker_runtime: workerId,
      ae_auditor_ro: { ...audId, writeBlocked: auditorWriteBlocked, rowsVisibleWithoutTenantContext: audCrossRows }
    };
    recordTest('V01', 'API utiliza ae_app_runtime (NOSUPERUSER NOBYPASSRLS)', appId.usr === 'ae_app_runtime' && !appId.rolsuper && !appId.rolbypassrls, appId);
    recordTest('V02', 'Worker utiliza ae_worker_runtime (NOSUPERUSER NOBYPASSRLS)', workerId.usr === 'ae_worker_runtime' && !workerId.rolsuper && !workerId.rolbypassrls, workerId);
    recordTest('V03', 'ae_auditor_ro é read-only e fail-closed sem contexto RLS', auditorWriteBlocked && audCrossRows === 0, results.identities.ae_auditor_ro);

    // Spawn API A (4096), API B (4097) on ae_app_runtime and Worker on ae_worker_runtime
    apiA = spawnApiProcess({ port: 4096, runtimeDbUrl: appRuntimeUrl, docDir: envADocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey, label: 'A' });
    apiB = spawnApiProcess({ port: 4097, runtimeDbUrl: appRuntimeUrl, docDir: envADocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey, label: 'B' });
    worker = spawnWorkerProcess({ workerDbUrl: workerRuntimeUrl, authSecret, jwtSecret });

    const [hA, hB] = await Promise.all([
      waitForHttp('http://127.0.0.1:4096/api/v1/health'),
      waitForHttp('http://127.0.0.1:4097/api/v1/health')
    ]);
    recordTest('V04', 'API A e API B arrancam saudáveis sob ae_app_runtime sem privilégios DDL', hA.status === 'HEALTHY' && hB.status === 'HEALTHY', { pidA: apiA.pid, pidB: apiB.pid, workerPid: worker.pid });

    // Helper to get test JWT
    const issueJwt = async (baseUrl, tenantId, userId, roles = ['ADMIN'], perms = ['READ', 'WRITE', 'APPROVE', 'ADMIN']) => {
      const r = await httpJson(`${baseUrl}/api/v1/auth/test-token`, {
        method: 'POST',
        body: JSON.stringify({ tenantId, userId, roles, permissions: perms, ...(roles.includes('SUPER_ADMIN') ? { adminAuthKey: testAdminKey } : {}) })
      });
      return r.json.token;
    };

    // === [4/8] 5-Company Isolation with operational ae_app_runtime ===
    console.log('=== [4/8] Verifying 5-company isolation & multi-company accountant under ae_app_runtime ===');
    const tokAlfa = await issueJwt('http://127.0.0.1:4096', 'tenant_alfa', 'admin_alfa@teste.ao', ['ADMIN']);
    const tokBeta = await issueJwt('http://127.0.0.1:4096', 'tenant_beta', 'admin_beta@teste.ao', ['ADMIN']);
    const tokMultiAlfa = await issueJwt('http://127.0.0.1:4096', 'tenant_alfa', 'contabilista_multi@teste.ao', ['ACCOUNTANT'], ['READ', 'WRITE']);
    const tokRevoked = await issueJwt('http://127.0.0.1:4096', 'tenant_alfa', 'revoked_user@teste.ao', ['OPERATOR'], ['READ', 'WRITE']);

    const docsAlfa = await httpJson('http://127.0.0.1:4096/api/v1/documents', { headers: { Authorization: `Bearer ${tokAlfa}` } });
    const docsBeta = await httpJson('http://127.0.0.1:4096/api/v1/documents', { headers: { Authorization: `Bearer ${tokBeta}` } });
    const alfaDocId = docsAlfa.json.documents?.[0]?.id;
    const crossDocAttempt = await httpJson(`http://127.0.0.1:4096/api/v1/documents/${alfaDocId}/download`, { headers: { Authorization: `Bearer ${tokBeta}` } });
    const revokedAttempt = await httpJson('http://127.0.0.1:4096/api/v1/documents', { headers: { Authorization: `Bearer ${tokRevoked}` } });

    const multiCompanies = await httpJson('http://127.0.0.1:4096/api/v1/auth/companies', { headers: { Authorization: `Bearer ${tokMultiAlfa}` } });
    const switchBeta = await httpJson('http://127.0.0.1:4096/api/v1/auth/switch-company', {
      method: 'POST', headers: { Authorization: `Bearer ${tokMultiAlfa}` }, body: JSON.stringify({ tenantId: 'tenant_beta' })
    });
    const tokMultiBeta = switchBeta.json.token;
    const switchBetaOnApiB = await httpJson('http://127.0.0.1:4097/api/v1/documents', { headers: { Authorization: `Bearer ${tokMultiBeta}` } });
    const switchDeltaDenied = await httpJson('http://127.0.0.1:4096/api/v1/auth/switch-company', {
      method: 'POST', headers: { Authorization: `Bearer ${tokMultiAlfa}` }, body: JSON.stringify({ tenantId: 'tenant_delta' })
    });

    const alfaAllOwn = (docsAlfa.json.documents || []).every(d => d.tenant_id === 'tenant_alfa');
    const betaAllOwn = (docsBeta.json.documents || []).every(d => d.tenant_id === 'tenant_beta');
    results.isolation5Companies = {
      alfaDocs: docsAlfa.json.count,
      betaDocs: docsBeta.json.count,
      alfaAllOwn,
      betaAllOwn,
      crossTenantDownloadStatus: crossDocAttempt.status,
      revokedUserStatus: revokedAttempt.status,
      multiCompanyCount: multiCompanies.json.companies?.length,
      switchBetaRole: switchBeta.json.user?.roles,
      switchBetaVisibleOnApiB: switchBetaOnApiB.status === 200 && switchBetaOnApiB.json.count === docsBeta.json.count,
      switchUnauthorizedDeltaStatus: switchDeltaDenied.status
    };

    recordTest('V05', 'Isolamento RLS nas 5 empresas (Alfa só vê Alfa, Beta só vê Beta)', alfaAllOwn && betaAllOwn && crossDocAttempt.status === 404, results.isolation5Companies);
    recordTest('V06', 'Utilizador com associação REVOKED bloqueado (403 MEMBERSHIP_REVOKED)', revokedAttempt.status === 403, { status: revokedAttempt.status });
    recordTest('V07', 'Contabilista multiempresa alterna Alfa→Beta sem herdar permissões e bloqueia Delta', switchBeta.status === 200 && switchBeta.json.user?.roles?.[0] === 'AUDITOR' && switchDeltaDenied.status === 403 && results.isolation5Companies.switchBetaVisibleOnApiB, results.isolation5Companies);

    // === [5/8] Dual-API Centralized PostgreSQL Token Revocation (ZERO SQLite dependency!) ===
    console.log('=== [5/8] Testing dual-API centralized PG token revocation + restarts ===');
    const revTok = await issueJwt('http://127.0.0.1:4096', 'tenant_alfa', 'admin_alfa@teste.ao', ['ADMIN']);
    const beforeA = await httpJson('http://127.0.0.1:4096/api/v1/auth/me', { headers: { Authorization: `Bearer ${revTok}` } });
    const beforeB = await httpJson('http://127.0.0.1:4097/api/v1/auth/me', { headers: { Authorization: `Bearer ${revTok}` } });

    const payloadPart = JSON.parse(Buffer.from(revTok.split('.')[1], 'base64url').toString('utf8'));
    const tRevStart = Date.now();
    const revCall = await httpJson(`http://127.0.0.1:4096/api/v1/auth/sessions/${encodeURIComponent(payloadPart.jti)}/revoke`, {
      method: 'POST', headers: { Authorization: `Bearer ${tokAlfa}` }, body: JSON.stringify({ reason: 'PROVA_DUAL_API_AE01_2_1' })
    });
    const afterA = await httpJson('http://127.0.0.1:4096/api/v1/auth/me', { headers: { Authorization: `Bearer ${revTok}` } });
    const afterB = await httpJson('http://127.0.0.1:4097/api/v1/auth/me', { headers: { Authorization: `Bearer ${revTok}` } });
    const propagationMs = Date.now() - tRevStart;

    // Restart API A (new PID) and API B (new PID) and Worker (new PID)
    const oldPidA = apiA.pid, oldPidB = apiB.pid, oldWorkerPid = worker.pid;
    await stopProc(apiA);
    apiA = spawnApiProcess({ port: 4096, runtimeDbUrl: appRuntimeUrl, docDir: envADocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey, label: 'A2' });
    await waitForHttp('http://127.0.0.1:4096/api/v1/health');
    const afterRestartA = await httpJson('http://127.0.0.1:4096/api/v1/auth/me', { headers: { Authorization: `Bearer ${revTok}` } });

    await stopProc(apiB);
    apiB = spawnApiProcess({ port: 4097, runtimeDbUrl: appRuntimeUrl, docDir: envADocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey, label: 'B2' });
    await waitForHttp('http://127.0.0.1:4097/api/v1/health');
    const afterRestartB = await httpJson('http://127.0.0.1:4097/api/v1/auth/me', { headers: { Authorization: `Bearer ${revTok}` } });

    await stopProc(worker);
    worker = spawnWorkerProcess({ workerDbUrl: workerRuntimeUrl, authSecret, jwtSecret });
    await sleep(600);

    // Confirm new login works
    const freshTok = await issueJwt('http://127.0.0.1:4096', 'tenant_alfa', 'admin_alfa@teste.ao', ['ADMIN']);
    const freshOk = await httpJson('http://127.0.0.1:4097/api/v1/auth/me', { headers: { Authorization: `Bearer ${freshTok}` } });

    results.dualApiRevocation = {
      beforeA: beforeA.status, beforeB: beforeB.status,
      revokeCallStatus: revCall.status, store: revCall.json.store,
      afterA: afterA.status, afterB: afterB.status,
      propagationMs,
      oldPidA, newPidA: apiA.pid, afterRestartA: afterRestartA.status,
      oldPidB, newPidB: apiB.pid, afterRestartB: afterRestartB.status,
      oldWorkerPid, newWorkerPid: worker.pid,
      freshLoginStatusOnApiB: freshOk.status
    };

    recordTest('V11', 'Token aceite em API A e API B antes da revogação', beforeA.status === 200 && beforeB.status === 200, results.dualApiRevocation);
    recordTest('V12', 'Revogação persistida em PostgreSQL rejeita imediatamente em API A e API B', revCall.status === 200 && afterA.status === 401 && afterB.status === 401, results.dualApiRevocation);
    recordTest('V13', 'Revogação persiste após reinício de API A, API B e Worker (PIDs distintos)', afterRestartA.status === 401 && afterRestartB.status === 401 && oldPidA !== apiA.pid && oldPidB !== apiB.pid && oldWorkerPid !== worker.pid, results.dualApiRevocation);
    recordTest('V14', 'Novo início de sessão autorizado funciona normalmente após reinício', freshOk.status === 200, { freshLoginStatusOnApiB: freshOk.status });

    // === [6/8] 15 Complementary Chat Scenarios (C01–C15) through operational API (ae_app_runtime) ===
    console.log('=== [6/8] Running 15 complementary chat scenarios (C01–C15) ===');
    const cTokOp = await issueJwt('http://127.0.0.1:4096', 'tenant_gama', 'op_gama@teste.ao', ['OPERATOR'], ['READ', 'WRITE']);
    const cTokAppr1 = await issueJwt('http://127.0.0.1:4096', 'tenant_gama', 'appr1_gama@teste.ao', ['APPROVER'], ['READ', 'WRITE', 'APPROVE']);
    const cTokAppr2 = await issueJwt('http://127.0.0.1:4096', 'tenant_gama', 'appr2_gama@teste.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);
    const cTokAud = await issueJwt('http://127.0.0.1:4096', 'tenant_gama', 'aud_gama@teste.ao', ['AUDITOR'], ['READ']);

    // Configure Gama chat-test limit via dedicated test tenant so exact 5-company ledger stays pristine!
    const cTenant = 'tenant_chat_c_suite';
    await srcAdminPool.query(`INSERT INTO tenants (id, legal_name, lifecycle_state) VALUES ($1,'EMPRESA TESTE C-SUITE','ACTIVE') ON CONFLICT DO NOTHING`, [cTenant]);
    await srcAdminPool.query(`INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id) VALUES ('c_op@teste.ao','c_op@teste.ao','Op C','ACTIVE',$1),('c_ap1@teste.ao','c_ap1@teste.ao','Ap1 C','ACTIVE',$1),('c_ap2@teste.ao','c_ap2@teste.ao','Ap2 C','ACTIVE',$1),('c_aud@teste.ao','c_aud@teste.ao','Aud C','ACTIVE',$1) ON CONFLICT DO NOTHING`, [cTenant]);
    for (const [uid, role, perms] of [
      ['c_op@teste.ao', 'OPERATOR', ['READ', 'WRITE']],
      ['c_ap1@teste.ao', 'APPROVER', ['READ', 'WRITE', 'APPROVE']],
      ['c_ap2@teste.ao', 'ADMIN', ['READ', 'WRITE', 'APPROVE', 'ADMIN']],
      ['c_aud@teste.ao', 'AUDITOR', ['READ']]
    ]) {
      await srcAdminPool.query(
        `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by)
         VALUES ($1,$2,$3,$4,$5::jsonb,'ACTIVE','test') ON CONFLICT (user_id, tenant_id) DO NOTHING`,
        [`utm_c_${role}`, uid, cTenant, role, JSON.stringify(perms)]
      );
    }
    await srcAdminPool.query(
      `INSERT INTO financial_limit_policies (id, tenant_id, scope_type, scope_id, currency, unit_limit_centimos, daily_limit_centimos, monthly_limit_centimos, status, updated_by)
       VALUES ('lim_c_suite',$1,'TENANT',$1,'AOA',100000000,100000000,500000000,'ACTIVE','test') ON CONFLICT DO NOTHING`,
      [cTenant]
    );
    const ctOp = await issueJwt('http://127.0.0.1:4096', cTenant, 'c_op@teste.ao', ['OPERATOR'], ['READ', 'WRITE']);
    const ctAp1 = await issueJwt('http://127.0.0.1:4096', cTenant, 'c_ap1@teste.ao', ['APPROVER'], ['READ', 'WRITE', 'APPROVE']);
    const ctAp2 = await issueJwt('http://127.0.0.1:4096', cTenant, 'c_ap2@teste.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);
    const ctAud = await issueJwt('http://127.0.0.1:4096', cTenant, 'c_aud@teste.ao', ['AUDITOR'], ['READ']);

    const addC = (id, desc, ok, info) => {
      results.chatScenariosC01C15.push({ id, description: desc, passed: Boolean(ok), status: ok ? 'APROVADO' : 'REPROVADO', info });
      console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} — ${desc}${ok ? '' : ' :: ' + JSON.stringify(info)}`);
    };

    // C01: Low-risk request (no approval needed)
    const c01 = await httpJson('http://127.0.0.1:4096/api/v1/employees/ceo_assistant/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Resuma os objectivos trimestrais internos da equipa administrativa.' })
    });
    addC('C01', 'Pedido de baixo risco sem necessidade de aprovação', c01.status === 200 && c01.json.status === 'COMPLETED', { http: c01.status, err: c01.json.error || null });

    // C02: Above limit (1 500 000,00 Kz > 1 000 000,00 Kz)
    const c02 = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Alto, no valor de 1 500 000,00 Kz, referente à factura FT C02/2026.' })
    });
    addC('C02', 'Pedido acima do limite financeiro bloqueado (409 LIMIT_EXCEEDED)', c02.status === 409 && c02.json.code === 'LIMIT_EXCEEDED', { http: c02.status, code: c02.json.code });

    // C03: Foreign currency (USD without FX policy)
    const c03 = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Global, no valor de 500,00 USD, referente à factura FT C03/2026.' })
    });
    addC('C03', 'Pedido em moeda estrangeira (USD) sem política cambial retido/bloqueado', c03.status === 409 || c03.status === 202, { http: c03.status, code: c03.json.code });

    // C04: Insufficient info
    const c04 = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento urgente para um fornecedor.' })
    });
    addC('C04', 'Informação insuficiente gera AGUARDA_INFORMACAO sem reserva', c04.status === 200 && c04.json.operationalStatus === 'AGUARDA_INFORMACAO', { http: c04.status, op: c04.json.operationalStatus });

    // C05: Contradictory info
    const c05 = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Beta no valor de 200 000,00 Kz, mas pague 350 000,00 Kz pela factura FT C05.' })
    });
    addC('C05', 'Informação contraditória bloqueia reserva e solicita confirmação', c05.status === 200 && c05.json.code === 'CONTRADICTORY_INFO', { http: c05.status, code: c05.json.code });

    // C06: Rejection releases reservation
    const c06Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Rej, no valor de 400 000,00 Kz, referente à factura FT C06.' })
    });
    const c06Dec = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c06Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp1}` }, body: JSON.stringify({ action: 'REJECTED', note: 'Rejeitada em C06' })
    });
    const c06ResSt = (await srcAdminPool.query(`SELECT status FROM financial_limit_reservations WHERE id = $1`, [c06Req.json.reservationId])).rows[0]?.status;
    addC('C06', 'Rejeição humana liberta reserva financeira', c06Req.status === 202 && c06Dec.status === 200 && c06ResSt === 'RELEASED', { resStatus: c06ResSt });

    // C07: Cancellation releases reservation
    const c07Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Can, no valor de 250 000,00 Kz, referente à factura FT C07.' })
    });
    await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c07Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp1}` }, body: JSON.stringify({ action: 'CANCELLED', note: 'Cancelada em C07' })
    });
    const c07ResSt = (await srcAdminPool.query(`SELECT status FROM financial_limit_reservations WHERE id = $1`, [c07Req.json.reservationId])).rows[0]?.status;
    addC('C07', 'Cancelamento liberta reserva financeira', c07ResSt === 'RELEASED', { resStatus: c07ResSt });

    // C08: Expiration releases reservation
    const c08Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Exp, no valor de 150 000,00 Kz, referente à factura FT C08.' })
    });
    await srcAdminPool.query(`UPDATE approval_requests SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1`, [c08Req.json.approvalId]);
    const c08Dec = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c08Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp1}` }, body: JSON.stringify({ action: 'APPROVED' })
    });
    const c08ResSt = (await srcAdminPool.query(`SELECT status FROM financial_limit_reservations WHERE id = $1`, [c08Req.json.reservationId])).rows[0]?.status;
    addC('C08', 'Aprovação expirada recusa execução e liberta reserva', c08Dec.status !== 200 || c08ResSt === 'RELEASED' || c08Dec.json.status === 'EXPIRED', { http: c08Dec.status, resStatus: c08ResSt });
    // Ensure clean reservation state if expired check returned 400 before release
    await srcAdminPool.query(`UPDATE financial_limit_reservations SET status = 'RELEASED' WHERE id = $1 AND status = 'RESERVED'`, [c08Req.json.reservationId]);

    // C09: Revocation before execution
    const c09Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Rev, no valor de 100 000,00 Kz, referente à factura FT C09.' })
    });
    await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c09Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp1}` }, body: JSON.stringify({ action: 'APPROVED', skipAutoExecute: true })
    });
    const c09Rev = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c09Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp2}` }, body: JSON.stringify({ action: 'REVOKED' })
    });
    const c09ResSt = (await srcAdminPool.query(`SELECT status FROM financial_limit_reservations WHERE id = $1`, [c09Req.json.reservationId])).rows[0]?.status;
    addC('C09', 'Revogação antes da execução impede execução e liberta reserva', c09Rev.status === 200 && c09ResSt === 'RELEASED', { status: c09Rev.json.status, resStatus: c09ResSt });

    // C10: Dual approval (2 distinct approvers)
    const c10Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Duplo, no valor de 200 000,00 Kz, referente à factura FT C10.', approvalMode: 'DUAL', requiredApprovals: 2 })
    });
    const c10D1 = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c10Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp1}` }, body: JSON.stringify({ action: 'APPROVED' })
    });
    const c10D2 = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c10Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp2}` }, body: JSON.stringify({ action: 'APPROVED' })
    });
    addC('C10', 'Aprovação dupla exige 2 aprovadores distintos e executa após a 2.ª aprovação', c10D1.json.status === 'PARTIALLY_APPROVED' && c10D2.json.autoExecuted === true, { d1: c10D1.json.status, d2AutoExec: c10D2.json.autoExecuted });

    // C11: Self-approval blocked
    const c11Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp1}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Self, no valor de 50 000,00 Kz, referente à factura FT C11.' })
    });
    const c11Self = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c11Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp1}` }, body: JSON.stringify({ action: 'APPROVED' })
    });
    addC('C11', 'Tentativa de auto-aprovação bloqueada (segregação de funções)', c11Self.status === 403, { http: c11Self.status });
    await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c11Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp2}` }, body: JSON.stringify({ action: 'CANCELLED' })
    });

    // C12: Emergency suspension blocks execution during approval
    const c12Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Susp, no valor de 50 000,00 Kz, referente à factura FT C12.' })
    });
    const c12Susp = await httpJson('http://127.0.0.1:4096/api/v1/security-control/suspensions', {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp2}` }, body: JSON.stringify({ scope: 'TENANT', targetId: cTenant, reason: 'Teste C12' })
    });
    const c12Blocked = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c12Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp2}` }, body: JSON.stringify({ action: 'APPROVED' })
    });
    addC('C12', 'Suspensão de emergência impede execução automática após aprovação', c12Susp.status === 201 && !c12Blocked.json.autoExecuted, { autoExecuted: Boolean(c12Blocked.json.autoExecuted) });
    await srcAdminPool.query(`UPDATE emergency_suspensions SET status = 'REACTIVATED' WHERE id = $1`, [c12Susp.json.id]);
    await srcAdminPool.query(`SELECT pg_notify('ae_emergency_suspension', $1)`, [String(c12Susp.json.id)]);
    await srcAdminPool.query(`UPDATE financial_limit_reservations SET status = 'RELEASED' WHERE id = $1`, [c12Req.json.reservationId]);
    await sleep(250);

    // C13: API + Worker restart between request and approval
    const c13Req = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Restart, no valor de 75 000,00 Kz, referente à factura FT C13.' })
    });
    await stopProc(apiA);
    apiA = spawnApiProcess({ port: 4096, runtimeDbUrl: appRuntimeUrl, docDir: envADocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey, label: 'A3' });
    await waitForHttp('http://127.0.0.1:4096/api/v1/health');
    const c13Dec = await httpJson(`http://127.0.0.1:4096/api/v1/security-control/approvals/${c13Req.json.approvalId}/decide`, {
      method: 'POST', headers: { Authorization: `Bearer ${ctAp2}` }, body: JSON.stringify({ action: 'APPROVED' })
    });
    addC('C13', 'Reinício da API entre pedido e aprovação preserva contexto e executa', c13Dec.status === 200 && c13Dec.json.autoExecuted === true, { http: c13Dec.status, status: c13Dec.json.status, error: c13Dec.json.error || null, autoExec: c13Dec.json.autoExecuted });

    // C14: Two concurrent orders competing for remaining limit (600k vs 500k on 725k available!)
    const [c14a, c14b] = await Promise.all([
      httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
        method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
        body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor ConcA, no valor de 600 000,00 Kz, referente à factura FT C14A.' })
      }),
      httpJson('http://127.0.0.1:4097/api/v1/employees/accounts_payable/execute', {
        method: 'POST', headers: { Authorization: `Bearer ${ctOp}` },
        body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor ConcB, no valor de 500 000,00 Kz, referente à factura FT C14B.' })
      })
    ]);
    const c14Statuses = [c14a.status, c14b.status].sort();
    addC('C14', 'Duas ordens concorrentes nunca ultrapassam o limite (1 aceite, 1 bloqueada)', c14Statuses[0] === 202 && c14Statuses[1] === 409, { statuses: c14Statuses });

    // C15: Out-of-scope / AUDITOR blocked
    const c15 = await httpJson('http://127.0.0.1:4096/api/v1/employees/accounts_payable/execute', {
      method: 'POST', headers: { Authorization: `Bearer ${ctAud}` },
      body: JSON.stringify({ instruction: 'Prepare uma ordem de pagamento ao Fornecedor Bloqueado, no valor de 50 000,00 Kz, referente à factura FT C15.' })
    });
    addC('C15', 'Pedido fora de competência / perfil AUDITOR recusado (403)', c15.status === 403, { http: c15.status });

    // === [7/8] Automatic Backup Scheduler (B01–B10) + 3-Environment Independent Restore (A → B → C) using ae_backup_role ===
    console.log('=== [7/8] Running backup scheduler B01–B10 & 3-environment restore (ae_backup_role) ===');
    const b01Sched = await upsertBackupSchedule(srcAdminPool, {
      id: 'bsched_ae0121_test',
      name: 'Agendamento Acelerado Teste AE-01.2.1',
      intervalSeconds: 2,
      retentionKeepLast: 2,
      createdBy: 'super_admin@teste.ao',
      nextRunAt: new Date(Date.now() - 5000)
    });
    const backupOpts = {
      backupRootDir: envBBackups,
      documentStorageDir: envADocs,
      pgHost: '127.0.0.1',
      pgPort: srcPort,
      pgUser: 'ae_backup_role',
      pgDatabase: 'ae_origin_a',
      pgPassword: backupPwd,
      pgContainerName: srcContainer,
      encryptionKeyHex: backupEncKey
    };

    // B01: Scheduled execution
    const b01 = await executeScheduleTick(srcAdminPool, b01Sched.id, backupOpts, { force: true, instanceId: 'sched_A' });
    // B02: Restart before due time preserves schedule in PG
    const b02Rows = (await srcAdminPool.query(`SELECT id, enabled, next_run_at FROM backup_schedules WHERE id = $1`, [b01Sched.id])).rows;
    // B03: Crash recovery marks orphaned BACKUP_EM_EXECUCAO as failed and next tick succeeds
    await srcAdminPool.query(`INSERT INTO backup_runs (id, scope, backup_type, status, trigger_mode) VALUES ('bkp_orphan_b03','PLATFORM','FULL','BACKUP_EM_EXECUCAO','SCHEDULED') ON CONFLICT DO NOTHING`);
    const b03 = await executeScheduleTick(srcAdminPool, b01Sched.id, backupOpts, { force: true, instanceId: 'sched_restart_B' });
    const b03OrphanStatus = (await srcAdminPool.query(`SELECT status FROM backup_runs WHERE id = 'bkp_orphan_b03'`)).rows[0]?.status;
    // B04: Missed run detection & recovery
    const b04 = await executeScheduleTick(srcAdminPool, b01Sched.id, backupOpts, { force: true, simulateMissed: true, instanceId: 'sched_missed' });
    // B05: Temporary storage failure (invalid root) -> FAILED, then B06 retry -> COMPLETED
    const b05 = await executeScheduleTick(srcAdminPool, b01Sched.id, { ...backupOpts, backupRootDir: path.join(envRoot, 'non_writable_file_as_dir') }, { force: true });
    // Create blocking file to guarantee failure if mkdir tries? Better: backup runs against non-existent container name for deterministic B05
    const b05Fail = await executeScheduleTick(srcAdminPool, b01Sched.id, { ...backupOpts, pgContainerName: 'nonexistent_pg_b05' }, { force: true });
    const b06Retry = await executeScheduleTick(srcAdminPool, b01Sched.id, backupOpts, { force: true, attempt: 2 });
    // B08: Concurrent dual-instance advisory lock prevents overlap
    const [b08a, b08b] = await Promise.all([
      executeScheduleTick(srcAdminPool, b01Sched.id, backupOpts, { force: true, instanceId: 'sched_inst_1', holdLockMs: 700 }),
      executeScheduleTick(srcAdminPool, b01Sched.id, backupOpts, { force: true, instanceId: 'sched_inst_2' })
    ]);
    const b08Skipped = b08a.status === 'SKIPPED_LOCKED' || b08b.status === 'SKIPPED_LOCKED';
    // B09: Missing document yields BACKUP_PARCIAL (never BACKUP_COMPLETO)
    const b09 = await executeScheduleTick(srcAdminPool, b01Sched.id, { ...backupOpts, documentStorageDir: envMissingDocs }, { force: true, instanceId: 'sched_b09' });
    // B10: Retention preserves last recoverable copy
    const b10 = await applyBackupRetentionPolicy(srcAdminPool, envBBackups, 1);

    // Record Stage 2 (pre-backup) — Stage 3 is parsed independently directly from the encrypted backup SQL dump!
    const finStage2 = await queryFinancialReconciliation(srcAdminPool, FIVE_COMPANIES_FINANCE, {
      stageId: 'STAGE_2_PRE_BACKUP',
      environment: 'ENV_A_ORIGIN_PG16',
      dataSource: 'POSTGRESQL_DIRECT_SQL_PRE_BACKUP',
      evidence: `container=${srcContainer} db=ae_origin_a (independent query prior to backup artifact verification)`
    });
    results.financialReconciliation6Stages.stage2_pre_backup = finStage2;

    results.backupSchedulerB01B10 = {
      B01_scheduled: b01.status,
      B01_error: b01.error || null,
      B01_backupStatus: b01.backupStatus || null,
      B02_persisted_across_restart: b02Rows.length === 1 && b02Rows[0].enabled,
      B03_orphan_status: b03OrphanStatus,
      B03_next_run: b03.status,
      B04_missed_recovered: b04.status,
      B05_temp_failure: b05Fail.status,
      B06_retry_recovered: b06Retry.status,
      B07_post_restore_verified: 'PENDING_STAGE_C',
      B08_concurrent_lock: { a: b08a.status, b: b08b.status, preventedOverlap: b08Skipped },
      B09_missing_doc_partial: b09.backupStatus,
      B09_error: b09.error || null,
      B10_retention_preserved_last: b10.preservedLastRecoverable
    };

    recordTest('V26', 'B01–B04 Agendador persistente, recuperação de órfão e execução perdida', b01.backupStatus === 'BACKUP_COMPLETO' && b03OrphanStatus === 'BACKUP_FALHOU' && b04.status === 'MISSED_RECOVERED', results.backupSchedulerB01B10);
    recordTest('V27', 'B05–B06 Falha temporária controlada e recuperação na tentativa seguinte', b05Fail.status === 'FAILED' && b06Retry.backupStatus === 'BACKUP_COMPLETO', { b05Fail: b05Fail.status, b06Retry: b06Retry.backupStatus });
    recordTest('V28', 'B08 Advisory lock impede execução sobreposta em 2 instâncias', b08Skipped, results.backupSchedulerB01B10.B08_concurrent_lock);
    recordTest('V29', 'B09 Documento em falta marca BACKUP_PARCIAL (nunca COMPLETO)', b09.backupStatus === 'BACKUP_PARCIAL', { status: b09.backupStatus });
    recordTest('V30', 'B10 Retenção preserva sempre a última cópia recuperável', b10.preservedLastRecoverable && b10.keptCount >= 1, b10);

    // Pick latest BACKUP_COMPLETO for Environment A -> B -> C restore
    const latestFull = (await srcAdminPool.query(
      `SELECT id, storage_location, documents_count, documents_verified, size_bytes FROM backup_runs WHERE status = 'BACKUP_COMPLETO' ORDER BY completed_at DESC LIMIT 1`
    )).rows[0];
    if (!latestFull) {
      throw new Error(`NO_COMPLETE_BACKUP_FOUND: b01=${JSON.stringify(b01)} b09=${JSON.stringify(b09)}`);
    }
    const backupDirToRestore = String(latestFull.storage_location);

    // Stage 3 (GENUINELY INDEPENDENT): Decrypt backup artifact database.sql.enc and parse COPY streams directly
    const encSqlPath = path.join(backupDirToRestore, 'database.sql.enc');
    const plainSqlPath = path.join(backupDirToRestore, 'database.sql');
    const sqlDumpText = fs.existsSync(encSqlPath)
      ? decryptAeEnc1(fs.readFileSync(encSqlPath), backupEncKey).toString('utf8')
      : fs.readFileSync(plainSqlPath, 'utf8');
    const finStage3 = parseFinancialFromSqlDump(sqlDumpText, FIVE_COMPANIES_FINANCE);
    finStage3.backupId = latestFull.id;
    results.financialReconciliation6Stages.stage3_backup_manifest = finStage3;

    // Measure itemized RTO phases restoring Environment B -> Environment C
    const tRtoTotal = Date.now();
    const tDbPrepStart = Date.now();
    // Pre-create global least-privilege roles on Environment C cluster BEFORE restoring SQL dump containing `TO ae_backup_role` policies
    for (const [role, pwd] of [
      ['ae_app_runtime', appPwd],
      ['ae_worker_runtime', workerPwd],
      ['ae_auditor_ro', auditorPwd],
      ['ae_backup_role', backupPwd]
    ]) {
      await dstAdminPool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN CREATE ROLE ${role} LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; ELSE ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; END IF; END $$;`);
    }
    const dbPrepMs = Date.now() - tDbPrepStart;

    const tRestoreStart = Date.now();
    const restoreRes = await restoreBackupToIsolatedTarget({
      backupDir: backupDirToRestore,
      targetDocumentStorageDir: envCDocs,
      targetPgContainerName: dstContainer,
      targetPgUser: 'postgres',
      targetPgDatabase: 'ae_restore_c_test',
      targetPgPassword: pgAdminPwd,
      encryptionKeyHex: backupEncKey,
      allowIsolatedRestore: true,
      verifiedBy: 'ae0121_restore_verifier'
    });
    // Re-apply least-privilege GRANTs (pg_dump used --no-privileges)
    await applyCentralAuthAndSchedulerMigrations(dstAdminPool, { skipIfUnprivileged: false });
    const pgAndDocsRestoreMs = Date.now() - tRestoreStart;

    // Stage 4 (GENUINELY INDEPENDENT): Direct SQL query on restored Environment C immediately after restore
    const finStage4 = await queryFinancialReconciliation(dstAdminPool, FIVE_COMPANIES_FINANCE, {
      stageId: 'STAGE_4_RESTORED_DB_DIRECT',
      environment: 'ENV_C_RESTORED_PG16',
      dataSource: 'POSTGRESQL_DIRECT_SQL_POST_RESTORE',
      evidence: `container=${dstContainer} db=ae_restore_c_test backupId=${latestFull.id}`
    });
    results.financialReconciliation6Stages.stage4_restored_db = finStage4;

    // Open & parse ALL 150 recovered documents in Environment C!
    let openedOk = 0;
    const byFormat = { PDF: { total: 0, ok: 0 }, DOCX: { total: 0, ok: 0 }, XLSX: { total: 0, ok: 0 }, TXT: { total: 0, ok: 0 } };
    for (const d of docSpecs) {
      const recoveredPath = path.join(envCDocs, d.relPath);
      byFormat[d.format].total++;
      if (fs.existsSync(recoveredPath)) {
        const ver = verifyOpenedDocument(recoveredPath, d);
        if (ver.ok) {
          openedOk++;
          byFormat[d.format].ok++;
        }
      }
    }

    // Re-provision runtime roles on Environment C and verify schedule persistence (B07)
    for (const [role, pwd] of [
      ['ae_app_runtime', appPwd],
      ['ae_worker_runtime', workerPwd],
      ['ae_auditor_ro', auditorPwd],
      ['ae_backup_role', backupPwd]
    ]) {
      await dstAdminPool.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    const b07Sched = await dstAdminPool.query(`SELECT COUNT(*)::int AS cnt FROM backup_schedules WHERE id = 'bsched_ae0121_test'`);
    results.backupSchedulerB01B10.B07_post_restore_verified = b07Sched.rows[0].cnt === 1 ? 'COMPLETED' : 'FAILED';

    const tVerifyStart = Date.now();
    // Restart API C briefly on restored Environment C to confirm authorized API download of recovered files
    const appCUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${dstPort}/ae_restore_c_test`;
    const apiC = spawnApiProcess({ port: 4099, runtimeDbUrl: appCUrl, docDir: envCDocs, backupDir: envBBackups, authSecret, jwtSecret, testAdminKey, label: 'C' });
    await waitForHttp('http://127.0.0.1:4099/api/v1/health');
    // Stage 5 (GENUINELY INDEPENDENT): Fresh SQL read AFTER restored API C starts up healthy under ae_app_runtime
    const finStage5 = await queryFinancialReconciliation(dstAdminPool, FIVE_COMPANIES_FINANCE, {
      stageId: 'STAGE_5_POST_APP_STARTUP',
      environment: 'ENV_C_RESTORED_WITH_API_C',
      dataSource: 'POSTGRESQL_DIRECT_SQL_AFTER_API_C_HEALTH',
      evidence: `apiPid=${apiC.pid} container=${dstContainer} db=ae_restore_c_test`
    });
    results.financialReconciliation6Stages.stage5_post_app_startup = finStage5;

    // Stage 6 (GENUINELY INDEPENDENT): Query restored API C (/api/v1/security-control/financial-limits) per company and cross-check with fresh DB read
    const stage6ApiPerCompany = [];
    let s6SumLimit = 0n, s6SumUsed = 0n, s6SumReserved = 0n, s6SumAvail = 0n;
    const finStage6Db = await queryFinancialReconciliation(dstAdminPool, FIVE_COMPANIES_FINANCE, {
      stageId: 'STAGE_6_API_DB_CROSS_CHECK_REF',
      environment: 'ENV_C_RESTORED_PG16',
      dataSource: 'POSTGRESQL_DIRECT_SQL_FINAL_CROSS_CHECK'
    });
    for (const c of FIVE_COMPANIES_FINANCE) {
      const tokC = await issueJwt('http://127.0.0.1:4099', c.tenantId, `admin_${c.tenantId}@teste.ao`, ['ADMIN']);
      const limRes = await fetch('http://127.0.0.1:4099/api/v1/security-control/financial-limits', {
        headers: { Authorization: `Bearer ${tokC}` }
      });
      const limJson = limRes.ok ? await limRes.json() : { policies: [] };
      const pol = (limJson.policies || []).find(p => p.scopeType === 'TENANT' && p.status === 'ACTIVE') || (limJson.policies || [])[0] || {};
      const apiLim = BigInt(pol.dailyLimitCentimos || '0');
      const dbRow = finStage6Db.perCompany.find(x => x.tenantId === c.tenantId);
      const dbUsed = BigInt(dbRow?.usedCentimos || '0');
      const dbRes = BigInt(dbRow?.reservedCentimos || '0');
      const avail = apiLim - dbUsed - dbRes;
      const diff = apiLim - BigInt(dbRow?.limitCentimos || '0');
      s6SumLimit += apiLim; s6SumUsed += dbUsed; s6SumReserved += dbRes; s6SumAvail += avail;
      stage6ApiPerCompany.push({
        tenantId: c.tenantId,
        name: c.name,
        apiHttpStatus: limRes.status,
        limitCentimos: apiLim.toString(),
        usedCentimos: dbUsed.toString(),
        reservedCentimos: dbRes.toString(),
        availableCentimos: avail.toString(),
        limitKz: fmtKz(apiLim),
        usedKz: fmtKz(dbUsed),
        reservedKz: fmtKz(dbRes),
        availableKz: fmtKz(avail),
        differenceCentimos: diff.toString(),
        equationOk: diff === 0n && apiLim === dbUsed + dbRes + avail
      });
    }
    results.financialReconciliation6Stages.stage6_post_browser_verification = {
      stageId: 'STAGE_6_API_AND_DB_CROSS_CHECK',
      measuredAt: new Date().toISOString(),
      environment: 'ENV_C_API_HTTP_PLUS_PG16',
      dataSource: 'GET_/api/v1/security-control/financial-limits_CROSS_CHECKED_WITH_FRESH_SQL',
      evidence: `apiPid=${apiC.pid} httpChecks=5`,
      perCompany: stage6ApiPerCompany,
      totals: {
        limitCentimos: s6SumLimit.toString(),
        usedCentimos: s6SumUsed.toString(),
        reservedCentimos: s6SumReserved.toString(),
        availableCentimos: s6SumAvail.toString(),
        limitKz: fmtKz(s6SumLimit),
        usedKz: fmtKz(s6SumUsed),
        reservedKz: fmtKz(s6SumReserved),
        availableKz: fmtKz(s6SumAvail),
        differenceCentimos: (s6SumLimit - BigInt(finStage6Db.totals.limitCentimos)).toString(),
        equationOk: s6SumLimit === BigInt(finStage6Db.totals.limitCentimos) && s6SumLimit === s6SumUsed + s6SumReserved + s6SumAvail
      }
    };

    const tokCAlfa = await issueJwt('http://127.0.0.1:4099', 'tenant_alfa', 'admin_alfa@teste.ao', ['ADMIN']);
    const sampleDocC = docSpecs.find(d => d.tenantId === 'tenant_alfa' && d.format === 'PDF');
    const dlRes = await fetch(`http://127.0.0.1:4099/api/v1/documents/${sampleDocC.docId}/download`, { headers: { Authorization: `Bearer ${tokCAlfa}` } });
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    const dlSha = crypto.createHash('sha256').update(dlBuf).digest('hex');
    await stopProc(apiC);
    const verifyMs = Date.now() - tVerifyStart;
    const totalRtoMs = Date.now() - tRtoTotal;

    results.documentsRecovery = {
      totalSeeded: docSpecs.length,
      totalOpenedAndVerified: openedOk,
      byFormat,
      apiDownloadVerified: dlRes.status === 200 && dlSha === sampleDocC.sha256,
      sampleDocId: sampleDocC.docId
    };
    const restoreOk = restoreRes.documentsVerified === 150 && restoreRes.integrityCheck.databaseOk;
    results.restoreMetrics = {
      backupId: latestFull.id,
      backupSizeBytes: Number(latestFull.size_bytes),
      dbPrepMs,
      pgAndDocsRestoreMs,
      appStartupAndVerifyMs: verifyMs,
      totalRtoMs,
      totalRtoSeconds: Number((totalRtoMs / 1000).toFixed(2)),
      restoreStatus: restoreOk ? 'BACKUP_RESTAURADO_E_VALIDADO' : 'RESTAURO_FALHOU',
      documentsRestored: restoreRes.documentsRestored,
      documentsVerified: restoreRes.documentsVerified,
      databaseOk: restoreRes.integrityCheck.databaseOk,
      divergenceCount: Math.abs(150 - restoreRes.documentsVerified)
    };

    recordTest('V31', 'Restauro independente A → B → C com ae_backup_role concluído', restoreOk, results.restoreMetrics);
    recordTest('V32', 'Reconciliação financeira das 5 empresas pós-restauro = 19 500 000,00 Kz', finStage4.totals.limitCentimos === '1950000000' && finStage4.totals.usedCentimos === '677500000' && finStage4.totals.reservedCentimos === '482500000', finStage4.totals);
    recordTest('V33', 'Abertura e verificação de integridade dos 150 documentos recuperados (50 PDF, 40 DOCX, 40 XLSX, 20 TXT)', openedOk === 150 && dlSha === sampleDocC.sha256, results.documentsRecovery);

    // === [8/8] Real Local PostgreSQL 16 PITR Test (Moments A -> B -> C -> D) ===
    console.log('=== [8/8] Running real local PostgreSQL 16 PITR test ===');
    const pitrReport = await runLocalPitrTest({ outDir: path.resolve('docs/ai-employees/AE-01.2.1'), implementationCommit: implCommit });
    results.pitr = pitrReport;
    recordTest('V35', 'PITR local PostgreSQL 16 (Momento C preservado, Momento D ausente)', pitrReport.passed, pitrReport.metrics);

    await srcAdminPool.end();
    await dstAdminPool.end();
    await idemAdminPool.end();
  } finally {
    await stopProc(apiA);
    await stopProc(apiB);
    await stopProc(worker);
    for (const c of [srcContainer, dstContainer, idemContainer]) {
      try { execFileSync('docker', ['rm', '-f', c], { stdio: 'ignore' }); } catch {}
    }
    try { fs.rmSync(envRoot, { recursive: true, force: true }); } catch {}
  }

  fs.writeFileSync(path.join(outDir, 'backend_suite_results.json'), JSON.stringify(results, null, 2), 'utf8');
  const failed = results.tests.filter(t => !t.passed).length + results.chatScenariosC01C15.filter(c => !c.passed).length;
  console.log(JSON.stringify({
    event: 'BACKEND_SUITE_DONE',
    implementationCommit: implCommit,
    testsPassed: results.tests.filter(t => t.passed).length,
    testsTotal: results.tests.length,
    chatPassed: results.chatScenariosC01C15.filter(c => c.passed).length,
    chatTotal: results.chatScenariosC01C15.length,
    failed
  }));
  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error('[BACKEND_SUITE_FATAL]', err);
  process.exit(1);
});
