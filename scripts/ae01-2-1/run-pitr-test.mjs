import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const { Pool } = pg;

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function dockerExec(container, cmdArgs, options = {}) {
  return execFileSync('docker', ['exec', container, ...cmdArgs], {
    encoding: 'utf8',
    stdio: options.stdio || ['ignore', 'pipe', 'pipe'],
    timeout: options.timeout || 90000
  });
}

async function waitForPg(connStr, retries = 60) {
  for (let i = 0; i < retries; i++) {
    const p = new Pool({ connectionString: connStr, max: 2, connectionTimeoutMillis: 2000 });
    p.on('error', () => {});
    try {
      await p.query('SELECT 1 AS ok');
      await p.end();
      return;
    } catch {
      await p.end().catch(() => {});
      await sleep(750);
    }
  }
  throw new Error('POSTGRES_PITR_TIMEOUT: PG did not become ready');
}

/**
 * Executes a real local PostgreSQL 16 Point-In-Time Recovery (PITR) test using native
 * Linux-backed Docker volumes (fast & proper postgres:postgres ownership on Windows hosts):
 * - Moment A: Base backup via pg_basebackup (-Ft -z -X fetch) with archive_mode=on & WAL archiving.
 * - Moment B: Tasks, document metadata, pending approval, and 500 000,00 Kz reservation.
 * - Moment C: Approval granted & executed (used=500 000,00 Kz, reserved=0,00 Kz), WAL switched, timestamp T_C captured.
 * - Moment D: Controlled destructive mutation on disposable test DB, WAL switched.
 * - Recovery: Fresh PG16 container extracts basebackup tar + replays WAL archive up to recovery_target_time = T_C.
 * - Assertion: Moment C data/balances intact AND Moment D destructive mutation ABSENT!
 */
export async function runLocalPitrTest({ outDir, implementationCommit }) {
  const startedAt = new Date().toISOString();
  const suffix = Date.now().toString(36);
  const srcContainer = `ae0121-pitr-src-${suffix}`;
  const dstContainer = `ae0121-pitr-dst-${suffix}`;
  const walVol = `ae0121-pitr-wal-${suffix}`;
  const baseVol = `ae0121-pitr-base-${suffix}`;
  const srcPort = 55444;
  const dstPort = 55446;
  const pgPwd = crypto.randomBytes(16).toString('hex');

  const report = {
    executedAt: startedAt,
    implementationCommit,
    environment: 'LOCAL_DOCKER_POSTGRES_16_ISOLATED',
    productionWarning: 'Este teste comprova PITR local em contentor Docker isolado. NÃO comprova cópia geograficamente independente em produção (Hetzner + S3/B2).',
    moments: {},
    metrics: {},
    passed: false
  };

  const tTotalStart = Date.now();

  try {
    execFileSync('docker', ['volume', 'create', walVol], { stdio: 'pipe' });
    execFileSync('docker', ['volume', 'create', baseVol], { stdio: 'pipe' });

    // 1. Launch source PG16 with WAL archiving enabled into native Docker volume
    execFileSync('docker', [
      'run', '-d', '--name', srcContainer,
      '-e', `POSTGRES_PASSWORD=${pgPwd}`,
      '-e', 'POSTGRES_DB=pitr_test',
      '-p', `127.0.0.1:${srcPort}:5432`,
      '-v', `${walVol}:/wal_archive`,
      '-v', `${baseVol}:/basebackup`,
      'postgres:16-alpine',
      'sh', '-c',
      'mkdir -p /wal_archive /basebackup && chown -R postgres:postgres /wal_archive /basebackup && exec docker-entrypoint.sh postgres -c wal_level=replica -c archive_mode=on -c archive_timeout=2 -c max_wal_senders=4 -c archive_command=\'test ! -f /wal_archive/%f && cp %p /wal_archive/%f\''
    ], { stdio: 'pipe' });

    const srcUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${srcPort}/pitr_test`;
    await waitForPg(srcUrl);
    await sleep(1500);
    await waitForPg(srcUrl);

    const srcPool = new Pool({ connectionString: srcUrl, max: 4 });
    srcPool.on('error', () => {});

    // Setup Moment A base schema & baseline data
    await srcPool.query(`
      CREATE TABLE pitr_tasks (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
      CREATE TABLE pitr_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, filename TEXT NOT NULL, sha256 TEXT NOT NULL);
      CREATE TABLE pitr_approvals (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, task_id TEXT NOT NULL, amount_centimos BIGINT NOT NULL, status TEXT NOT NULL);
      CREATE TABLE pitr_ledger (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, limit_centimos BIGINT NOT NULL, reserved_centimos BIGINT NOT NULL, used_centimos BIGINT NOT NULL);
      INSERT INTO pitr_ledger VALUES ('led_alfa', 'tenant_pitr_alfa', 200000000, 0, 0);
      INSERT INTO pitr_tasks VALUES ('task_base_1', 'tenant_pitr_alfa', 'Configuração inicial da empresa', 'CONCLUIDA', NOW());
    `);

    // Moment A: Physical base backup in compressed tar format (-Ft -z)
    await srcPool.query('SELECT pg_switch_wal()');
    const tBaseStart = Date.now();
    dockerExec(srcContainer, [
      'su', '-', 'postgres', '-c',
      'pg_basebackup -D /basebackup -Ft -z -X fetch -U postgres'
    ], { timeout: 90000 });
    const baseBackupMs = Date.now() - tBaseStart;
    report.moments.A_basebackup = {
      completedAt: new Date().toISOString(),
      durationMs: baseBackupMs,
      format: 'tar.gz (pg_basebackup -Ft -z -X fetch)',
      initialLimitKz: '2 000 000,00 Kz',
      initialUsedKz: '0,00 Kz',
      initialReservedKz: '0,00 Kz'
    };

    // Moment B: Insert tasks, document, pending approval, and reserve 500 000,00 Kz
    await srcPool.query(`
      INSERT INTO pitr_tasks VALUES ('task_b_1', 'tenant_pitr_alfa', 'Ordem de pagamento FT-PITR-001', 'AGUARDA_APROVACAO', NOW());
      INSERT INTO pitr_documents VALUES ('doc_b_1', 'tenant_pitr_alfa', 'factura_pitr_001.pdf', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
      INSERT INTO pitr_approvals VALUES ('appr_b_1', 'tenant_pitr_alfa', 'task_b_1', 50000000, 'PENDING');
      UPDATE pitr_ledger SET reserved_centimos = 50000000 WHERE id = 'led_alfa';
    `);
    await srcPool.query('SELECT pg_switch_wal()');
    report.moments.B_pending_reservation = {
      timestamp: new Date().toISOString(),
      taskId: 'task_b_1',
      documentId: 'doc_b_1',
      approvalId: 'appr_b_1',
      reservedKz: '500 000,00 Kz'
    };

    // Moment C: Approve & execute (used=500 000,00 Kz, reserved=0,00 Kz, available=1 500 000,00 Kz)
    await srcPool.query(`
      UPDATE pitr_tasks SET status = 'CONCLUIDA' WHERE id = 'task_b_1';
      UPDATE pitr_approvals SET status = 'EXECUTED' WHERE id = 'appr_b_1';
      UPDATE pitr_ledger SET reserved_centimos = 0, used_centimos = 50000000 WHERE id = 'led_alfa';
    `);
    const tCRes = await srcPool.query(`SELECT NOW()::text AS tc, pg_current_wal_lsn()::text AS lsn`);
    const targetTimestamp = String(tCRes.rows[0].tc);
    const tArchStart = Date.now();
    await srcPool.query('SELECT pg_switch_wal()');
    await sleep(2500);
    const archiveWaitMs = Date.now() - tArchStart;
    report.moments.C_approved_executed = {
      recoveryTargetTime: targetTimestamp,
      walLsnAtC: String(tCRes.rows[0].lsn),
      usedKz: '500 000,00 Kz',
      reservedKz: '0,00 Kz',
      availableKz: '1 500 000,00 Kz'
    };

    await sleep(2000);

    // Moment D: Controlled destructive mutation on DISPOSABLE test DB
    await srcPool.query(`
      DELETE FROM pitr_tasks WHERE id = 'task_b_1';
      DELETE FROM pitr_documents WHERE id = 'doc_b_1';
      INSERT INTO pitr_tasks VALUES ('task_d_bad_delete_marker', 'tenant_pitr_alfa', 'MUTACAO_DESTRUTIVA_D', 'CORROMPIDA', NOW());
      UPDATE pitr_ledger SET used_centimos = 0, reserved_centimos = 0 WHERE id = 'led_alfa';
    `);
    const dTimeRes = await srcPool.query(`SELECT NOW()::text AS td`);
    await srcPool.query('SELECT pg_switch_wal()');
    await sleep(2500);
    report.moments.D_destructive_mutation = {
      timestamp: String(dTimeRes.rows[0].td),
      deletedTask: 'task_b_1',
      deletedDoc: 'doc_b_1',
      corruptedLedgerUsedKz: '0,00 Kz',
      markerTask: 'task_d_bad_delete_marker'
    };

    // Measure WAL archive count & total bytes directly inside container
    const walStats = dockerExec(srcContainer, ['sh', '-c', 'ls -1 /wal_archive | wc -l; du -sb /wal_archive | awk \'{print $1}\'']).trim().split(/\r?\n/);
    const walFilesCount = Number(walStats[0] || 0);
    const walBytes = Number(walStats[1] || 0);

    await srcPool.end();
    execFileSync('docker', ['stop', srcContainer], { stdio: 'pipe' });

    // Start fresh PG16 recovery instance: extract base.tar.gz + replay WAL archive to recovery_target_time = T_C
    const tRecStart = Date.now();
    const recScript = [
      'set -e',
      'rm -rf /var/lib/postgresql/data/*',
      'tar -xzf /basebackup/base.tar.gz -C /var/lib/postgresql/data',
      'mkdir -p /var/lib/postgresql/data/pg_wal',
      'if [ -f /basebackup/pg_wal.tar.gz ]; then tar -xzf /basebackup/pg_wal.tar.gz -C /var/lib/postgresql/data/pg_wal; fi',
      'rm -f /var/lib/postgresql/data/standby.signal',
      'touch /var/lib/postgresql/data/recovery.signal',
      `cat >> /var/lib/postgresql/data/postgresql.auto.conf << 'EOF'`,
      `restore_command = 'cp /wal_archive/%f %p'`,
      `recovery_target_time = '${targetTimestamp}'`,
      `recovery_target_inclusive = true`,
      `recovery_target_action = 'promote'`,
      `EOF`,
      'chown -R postgres:postgres /var/lib/postgresql/data',
      'chmod 700 /var/lib/postgresql/data',
      'exec su - postgres -c "/usr/local/bin/postgres -D /var/lib/postgresql/data -c listen_addresses=*"'
    ].join('\n');

    execFileSync('docker', [
      'run', '-d', '--name', dstContainer,
      '-e', `POSTGRES_PASSWORD=${pgPwd}`,
      '-p', `127.0.0.1:${dstPort}:5432`,
      '-v', `${walVol}:/wal_archive:ro`,
      '-v', `${baseVol}:/basebackup:ro`,
      'postgres:16-alpine',
      'sh', '-c', recScript
    ], { stdio: 'pipe' });

    const dstUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${dstPort}/pitr_test`;
    await waitForPg(dstUrl, 60);

    let promoted = false;
    for (let i = 0; i < 40; i++) {
      const p = new Pool({ connectionString: dstUrl, max: 2 });
      p.on('error', () => {});
      try {
        const r = await p.query('SELECT pg_is_in_recovery() AS in_rec');
        if (r.rows[0]?.in_rec === false) {
          promoted = true;
          await p.end();
          break;
        }
      } catch { /* still replaying */ }
      await p.end().catch(() => {});
      await sleep(500);
    }
    const recoveryDurationMs = Date.now() - tRecStart;

    const dstPool = new Pool({ connectionString: dstUrl, max: 4 });
    dstPool.on('error', () => {});
    const [tasksRes, docsRes, apprRes, ledRes] = await Promise.all([
      dstPool.query(`SELECT id, status FROM pitr_tasks ORDER BY id ASC`),
      dstPool.query(`SELECT id, filename FROM pitr_documents ORDER BY id ASC`),
      dstPool.query(`SELECT id, status, amount_centimos::text AS amt FROM pitr_approvals ORDER BY id ASC`),
      dstPool.query(`SELECT used_centimos::text AS used, reserved_centimos::text AS reserved, limit_centimos::text AS lim FROM pitr_ledger WHERE id = 'led_alfa'`)
    ]);
    await dstPool.end();

    const taskIds = tasksRes.rows.map(r => r.id);
    const hasMomentC =
      promoted &&
      tasksRes.rows.some(r => r.id === 'task_b_1' && r.status === 'CONCLUIDA') &&
      docsRes.rows.some(r => r.id === 'doc_b_1') &&
      apprRes.rows.some(r => r.id === 'appr_b_1' && r.status === 'EXECUTED' && r.amt === '50000000') &&
      ledRes.rows[0]?.used === '50000000' &&
      ledRes.rows[0]?.reserved === '0';
    const momentDAbsent = !taskIds.includes('task_d_bad_delete_marker');

    report.verification = {
      promotedOutOfRecovery: promoted,
      recoveredTasks: tasksRes.rows,
      recoveredDocuments: docsRes.rows,
      recoveredApprovals: apprRes.rows,
      recoveredLedger: ledRes.rows[0] || null,
      momentCIntact: hasMomentC,
      momentDAbsent
    };
    report.metrics = {
      walFilesArchived: walFilesCount,
      walVolumeBytes: walBytes,
      baseBackupDurationMs: baseBackupMs,
      archiveSyncWaitMs: archiveWaitMs,
      recoveryDurationMs,
      totalTestDurationMs: Date.now() - tTotalStart,
      effectiveDataLossAtTargetC: hasMomentC && momentDAbsent ? '0 registos perdidos até Momento C' : 'FALHA'
    };
    report.passed = hasMomentC && momentDAbsent;
  } catch (err) {
    report.error = err?.message || String(err);
    report.passed = false;
  } finally {
    try { execFileSync('docker', ['rm', '-f', srcContainer], { stdio: 'ignore' }); } catch {}
    try { execFileSync('docker', ['rm', '-f', dstContainer], { stdio: 'ignore' }); } catch {}
    try { execFileSync('docker', ['volume', 'rm', '-f', walVol], { stdio: 'ignore' }); } catch {}
    try { execFileSync('docker', ['volume', 'rm', '-f', baseVol], { stdio: 'ignore' }); } catch {}
  }

  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'RESULTADO_PITR.json'), JSON.stringify(report, null, 2), 'utf8');
  }
  return report;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/%20/g, ' ')).toLowerCase();
if (isMain) {
  runLocalPitrTest({
    outDir: path.resolve(process.cwd(), 'docs/ai-employees/AE-01.2.1'),
    implementationCommit: process.env.IMPLEMENTATION_COMMIT || 'local'
  }).then(r => {
    console.log(JSON.stringify({ passed: r.passed, metrics: r.metrics, error: r.error || null }));
    if (!r.passed) process.exit(1);
  });
}
