import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { PgPoolLike } from '@ai-employee/shared';

const execFileAsync = promisify(execFile);

export type BackupStatus =
  | 'BACKUP_COMPLETO'
  | 'BACKUP_PARCIAL'
  | 'BACKUP_FALHOU'
  | 'BACKUP_EM_EXECUCAO'
  | 'BACKUP_NAO_VERIFICADO'
  | 'BACKUP_RESTAURADO_E_VALIDADO';

export interface BackupDocumentEntry {
  documentId: string;
  tenantId: string;
  filename: string;
  relativePath: string;
  storageRef?: string;
  expectedSha256: string;
  backupSha256: string | null;
  sizeBytes: number;
  verified: boolean;
  missing: boolean;
}

export interface BackupManifest {
  backupId: string;
  createdAt: string;
  scope: 'PLATFORM' | 'TENANT';
  tenantId: string | null;
  backupType: string;
  encrypted: boolean;
  databaseFile: string;
  databaseSha256: string;
  databaseSizeBytes: number;
  configsFile: string;
  configsSha256: string;
  entityCounts: Record<string, number>;
  documentsExpected: number;
  documentsVerified: number;
  documentsMissing: string[];
  documents: BackupDocumentEntry[];
  status: BackupStatus;
  manifestSha256: string;
}

export interface RunBackupOptions {
  backupRootDir: string;
  documentStorageDir: string;
  pgContainerName?: string;
  pgHost?: string;
  pgPort?: number;
  pgUser?: string;
  pgDatabase?: string;
  pgPassword?: string;
  encryptionKeyHex?: string;
  triggerMode?: 'MANUAL' | 'SCHEDULED' | 'TEST';
  triggeredBy?: string;
  scope?: 'PLATFORM' | 'TENANT';
  tenantId?: string | null;
}

export interface RestoreOptions {
  backupDir: string;
  targetDocumentStorageDir: string;
  targetPgContainerName?: string;
  targetPgHost?: string;
  targetPgPort?: number;
  targetPgUser?: string;
  targetPgDatabase: string;
  targetPgPassword?: string;
  encryptionKeyHex?: string;
  allowIsolatedRestore: boolean;
  verifiedBy?: string;
}

const ADVISORY_LOCK_ID = 918273645;

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(filePath: string): string {
  return sha256Buffer(fs.readFileSync(filePath));
}

function deriveKey(hexKey: string): Buffer {
  const clean = hexKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, 'hex');
  }
  return crypto.createHash('sha256').update(clean, 'utf8').digest();
}

export function encryptBufferAes256Gcm(plain: Buffer, keyHex: string): Buffer {
  const key = deriveKey(keyHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from('AEENC1', 'ascii'), iv, tag, enc]);
}

export function decryptBufferAes256Gcm(payload: Buffer, keyHex: string): Buffer {
  const magic = payload.subarray(0, 6).toString('ascii');
  if (magic !== 'AEENC1') {
    throw new Error('INVALID_ENCRYPTED_BACKUP_HEADER');
  }
  const key = deriveKey(keyHex);
  const iv = payload.subarray(6, 18);
  const tag = payload.subarray(18, 34);
  const ciphertext = payload.subarray(34);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function assertSafeIsolatedRestoreTarget(opts: RestoreOptions): void {
  if (opts.allowIsolatedRestore !== true) {
    throw new Error('RESTORE_SAFETY_BLOCK: allowIsolatedRestore=true obrigatório para executar restauro automatizado.');
  }
  const dbName = (opts.targetPgDatabase || '').toLowerCase();
  if (!dbName.endsWith('_test') && !dbName.endsWith('_restore_verify') && !dbName.includes('restore_verify')) {
    throw new Error(`RESTORE_SAFETY_BLOCK: Base de destino '${opts.targetPgDatabase}' recusada. Apenas bases isoladas (*_test / *_restore_verify) são permitidas.`);
  }
  const host = (opts.targetPgHost || '127.0.0.1').toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`RESTORE_SAFETY_BLOCK: Host de destino '${host}' não é local isolado.`);
  }
}

async function runPgDumpSql(opts: RunBackupOptions): Promise<Buffer> {
  const db = opts.pgDatabase || 'postgres';
  const user = opts.pgUser || 'postgres';
  const dumpArgs = ['-U', user, '-d', db, '--clean', '--if-exists', '--no-owner', '--no-privileges', '--enable-row-security'];

  if (opts.pgContainerName) {
    const dockerArgs = opts.pgPassword
      ? ['exec', '-e', `PGPASSWORD=${opts.pgPassword}`, opts.pgContainerName, 'pg_dump', ...dumpArgs]
      : ['exec', opts.pgContainerName, 'pg_dump', ...dumpArgs];
    const res = await execFileAsync('docker', dockerArgs, {
      maxBuffer: 256 * 1024 * 1024,
      encoding: 'buffer'
    });
    return Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(String(res.stdout), 'utf8');
  }

  const hostArgs = ['-h', opts.pgHost || '127.0.0.1', '-p', String(opts.pgPort || 5432), ...dumpArgs];
  const res = await execFileAsync('pg_dump', hostArgs, {
    maxBuffer: 256 * 1024 * 1024,
    encoding: 'buffer',
    env: {
      ...process.env,
      ...(opts.pgPassword ? { PGPASSWORD: opts.pgPassword } : {})
    }
  });
  return Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(String(res.stdout), 'utf8');
}

async function runPsqlRestoreSql(opts: RestoreOptions, sqlFilePath: string): Promise<void> {
  const sqlContent = fs.readFileSync(sqlFilePath);
  const psqlArgs = ['-v', 'ON_ERROR_STOP=1', '-U', opts.targetPgUser || 'postgres', '-d', opts.targetPgDatabase];

  if (opts.targetPgContainerName) {
    await new Promise<void>((resolve, reject) => {
      const child = execFile(
        'docker',
        ['exec', '-i', opts.targetPgContainerName!, 'psql', ...psqlArgs],
        { maxBuffer: 64 * 1024 * 1024 },
        (err, _stdout, stderr) => {
          if (err) return reject(new Error(`PSQL_RESTORE_FAILED: ${stderr || err.message}`));
          resolve();
        }
      );
      child.stdin?.write(sqlContent);
      child.stdin?.end();
    });
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const child = execFile(
      'psql',
      ['-h', opts.targetPgHost || '127.0.0.1', '-p', String(opts.targetPgPort || 5432), ...psqlArgs],
      {
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, ...(opts.targetPgPassword ? { PGPASSWORD: opts.targetPgPassword } : {}) }
      },
      (err, _stdout, stderr) => {
        if (err) return reject(new Error(`PSQL_RESTORE_FAILED: ${stderr || err.message}`));
        resolve();
      }
    );
    child.stdin?.write(sqlContent);
    child.stdin?.end();
  });
}

async function collectEntityCounts(pool: PgPoolLike): Promise<Record<string, number>> {
  const tables = [
    'tenants',
    'users_rel',
    'user_tenant_memberships',
    'hired_employees',
    'conversations',
    'chat_messages_rel',
    'tasks_rel',
    'documents',
    'document_versions',
    'audit_events_rel',
    'approval_requests',
    'approval_decisions',
    'approval_events',
    'financial_limit_policies',
    'financial_limit_reservations',
    'emergency_suspensions',
    'operation_executions',
    'policy_decisions_audit',
    'worker_queue_jobs',
    'platform_records',
    'schema_migrations'
  ];
  const counts: Record<string, number> = {};
  for (const t of tables) {
    try {
      const r = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${t}`);
      counts[t] = Number(r.rows[0]?.cnt || 0);
    } catch {
      // table may not exist in older schemas
    }
  }
  return counts;
}

export async function recoverInterruptedBackups(pool: PgPoolLike): Promise<{ recoveredCount: number; recoveredIds: string[] }> {
  const res = await pool.query(
    `UPDATE backup_runs
     SET status = 'BACKUP_FALHOU',
         error_message = COALESCE(error_message, 'Execução interrompida inesperadamente; marcada como falha na recuperação.'),
         completed_at = COALESCE(completed_at, NOW())
     WHERE status = 'BACKUP_EM_EXECUCAO'
     RETURNING id`
  );
  const ids = res.rows.map(r => String(r.id));
  return { recoveredCount: ids.length, recoveredIds: ids };
}

export async function runBackup(pool: PgPoolLike, opts: RunBackupOptions): Promise<{
  backupId: string;
  backupDir: string;
  status: BackupStatus;
  manifest: BackupManifest;
  durationMs: number;
  sizeBytes: number;
}> {
  const start = Date.now();
  const lockRes = await pool.query(`SELECT pg_try_advisory_lock($1) AS locked`, [ADVISORY_LOCK_ID]);
  if (!lockRes.rows[0]?.locked) {
    throw new Error('BACKUP_ALREADY_RUNNING: Já existe uma execução de backup activa (advisory lock ocupado).');
  }

  const backupId = `bkp_${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}_${crypto.randomBytes(3).toString('hex')}`;
  const backupDir = path.join(opts.backupRootDir, backupId);
  const docsBackupDir = path.join(backupDir, 'documents');
  const scope = opts.scope || 'PLATFORM';
  const tenantId = scope === 'TENANT' ? (opts.tenantId || null) : null;

  try {
    const activeCheck = await pool.query(
      `SELECT id FROM backup_runs WHERE status = 'BACKUP_EM_EXECUCAO' LIMIT 1`
    );
    if (activeCheck.rows.length > 0) {
      throw new Error(`BACKUP_ALREADY_RUNNING: Backup ${activeCheck.rows[0].id} ainda está em execução.`);
    }

    await pool.query(
      `INSERT INTO backup_runs (id, scope, tenant_id, backup_type, status, trigger_mode, triggered_by, storage_location, encrypted)
       VALUES ($1,$2,$3,'FULL','BACKUP_EM_EXECUCAO',$4,$5,$6,$7)`,
      [backupId, scope, tenantId, opts.triggerMode || 'MANUAL', opts.triggeredBy || 'system', backupDir, Boolean(opts.encryptionKeyHex)]
    );

    fs.mkdirSync(docsBackupDir, { recursive: true });

    // 1. Dump PostgreSQL
    const rawSqlBuf = await runPgDumpSql(opts);
    const encrypted = Boolean(opts.encryptionKeyHex);
    const dbFileName = encrypted ? 'database.sql.enc' : 'database.sql';
    const dbDiskBuf = encrypted ? encryptBufferAes256Gcm(rawSqlBuf, opts.encryptionKeyHex!) : rawSqlBuf;
    const dbFilePath = path.join(backupDir, dbFileName);
    fs.writeFileSync(dbFilePath, dbDiskBuf);
    const dbSha256 = sha256Buffer(dbDiskBuf);

    // 2. Snapshot recoverable config & migrations metadata
    const migRows = await pool.query(`SELECT version, description, applied_at FROM schema_migrations ORDER BY version ASC`);
    const retRows = await pool.query(`SELECT * FROM backup_retention_policies ORDER BY id ASC`).catch(() => ({ rows: [] }));
    const configsObj = {
      exportedAt: new Date().toISOString(),
      timezone: 'Africa/Luanda',
      migrations: migRows.rows,
      retentionPolicies: retRows.rows
    };
    const configsBuf = Buffer.from(JSON.stringify(configsObj, null, 2), 'utf8');
    const configsFileName = 'configs_snapshot.json';
    fs.writeFileSync(path.join(backupDir, configsFileName), configsBuf);
    const configsSha256 = sha256Buffer(configsBuf);

    // 3. Copy & verify all expected documents from DB
    const docRows = tenantId
      ? await pool.query(
          `SELECT id, tenant_id, filename, storage_ref, sha256, size_bytes FROM documents WHERE status = 'ACTIVE' AND tenant_id = $1 ORDER BY tenant_id, id`,
          [tenantId]
        )
      : await pool.query(
          `SELECT id, tenant_id, filename, storage_ref, sha256, size_bytes FROM documents WHERE status = 'ACTIVE' ORDER BY tenant_id, id`
        );

    const docEntries: BackupDocumentEntry[] = [];
    const missingDocs: string[] = [];
    let verifiedDocs = 0;

    for (const row of docRows.rows) {
      const storageRef = String(row.storage_ref || '');
      const rel = storageRef.replace(/^file:\/\//i, '').replace(/^[\\/]+/, '');
      const srcPath = path.isAbsolute(storageRef)
        ? storageRef
        : path.join(opts.documentStorageDir, rel);
      const safeRel = path.join(String(row.tenant_id), `${String(row.id)}_${path.basename(String(row.filename || 'doc'))}`).replace(/\\/g, '/');
      const dstPath = path.join(docsBackupDir, safeRel);

      if (!fs.existsSync(srcPath)) {
        missingDocs.push(`${row.id}:${row.filename}`);
        docEntries.push({
          documentId: String(row.id),
          tenantId: String(row.tenant_id),
          filename: String(row.filename),
          relativePath: `documents/${safeRel}`,
          storageRef: rel.replace(/\\/g, '/'),
          expectedSha256: String(row.sha256 || ''),
          backupSha256: null,
          sizeBytes: Number(row.size_bytes || 0),
          verified: false,
          missing: true
        });
        continue;
      }

      fs.mkdirSync(path.dirname(dstPath), { recursive: true });
      const fileBuf = fs.readFileSync(srcPath);
      fs.writeFileSync(dstPath, fileBuf);
      const actualSha = sha256Buffer(fileBuf);
      const expectedSha = String(row.sha256 || '').replace(/^sha256:/i, '').trim();
      const ok = !expectedSha || expectedSha === 'pending_migration_hash' || actualSha === expectedSha;
      if (ok) verifiedDocs++;
      else missingDocs.push(`${row.id}:HASH_MISMATCH`);

      docEntries.push({
        documentId: String(row.id),
        tenantId: String(row.tenant_id),
        filename: String(row.filename),
        relativePath: `documents/${safeRel}`,
        storageRef: rel.replace(/\\/g, '/'),
        expectedSha256: expectedSha || actualSha,
        backupSha256: actualSha,
        sizeBytes: fileBuf.length,
        verified: ok,
        missing: false
      });
    }

    const entityCounts = await collectEntityCounts(pool);
    const totalEntities = Object.values(entityCounts).reduce((a, b) => a + b, 0);
    const status: BackupStatus = missingDocs.length > 0 ? 'BACKUP_PARCIAL' : 'BACKUP_COMPLETO';

    const manifestBody = {
      backupId,
      createdAt: new Date().toISOString(),
      scope,
      tenantId,
      backupType: 'FULL',
      encrypted,
      databaseFile: dbFileName,
      databaseSha256: dbSha256,
      databaseSizeBytes: dbDiskBuf.length,
      configsFile: configsFileName,
      configsSha256,
      entityCounts,
      documentsExpected: docEntries.length,
      documentsVerified: verifiedDocs,
      documentsMissing: missingDocs,
      documents: docEntries,
      status
    };
    const manifestSha256 = sha256Buffer(Buffer.from(JSON.stringify(manifestBody), 'utf8'));
    const manifest: BackupManifest = { ...manifestBody, manifestSha256 };
    fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    const docsSize = docEntries.reduce((a, d) => a + (d.missing ? 0 : d.sizeBytes), 0);
    const sizeBytes = dbDiskBuf.length + configsBuf.length + docsSize;
    const durationMs = Date.now() - start;

    await pool.query(
      `UPDATE backup_runs
       SET status = $2,
           completed_at = NOW(),
           duration_ms = $3,
           size_bytes = $4,
           entities_count = $5,
           documents_count = $6,
           documents_verified = $7,
           manifest_sha256 = $8,
           manifest_json = $9::jsonb,
           error_message = $10
       WHERE id = $1`,
      [
        backupId,
        status,
        durationMs,
        sizeBytes,
        totalEntities,
        docEntries.length,
        verifiedDocs,
        manifestSha256,
        JSON.stringify(manifest),
        missingDocs.length > 0 ? `Documentos em falta ou hash divergente: ${missingDocs.join(', ')}` : null
      ]
    );

    return { backupId, backupDir, status, manifest, durationMs, sizeBytes };
  } catch (err) {
    const durationMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    await pool.query(
      `UPDATE backup_runs SET status = 'BACKUP_FALHOU', completed_at = NOW(), duration_ms = $2, error_message = $3 WHERE id = $1`,
      [backupId, durationMs, msg]
    ).catch(() => {});
    throw err;
  } finally {
    await pool.query(`SELECT pg_advisory_unlock($1)`, [ADVISORY_LOCK_ID]).catch(() => {});
  }
}

export function verifyBackupDirectoryIntegrity(backupDir: string): {
  status: BackupStatus;
  databaseOk: boolean;
  configsOk: boolean;
  manifestHashOk: boolean;
  documentsExpected: number;
  documentsPresentAndValid: number;
  missingDocuments: string[];
  corruptedDocuments: string[];
  manifest: BackupManifest;
} {
  const manifestPath = path.join(backupDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`MANIFEST_MISSING: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as BackupManifest;
  const { manifestSha256, ...bodyWithoutHash } = manifest;
  const computedManifestHash = sha256Buffer(Buffer.from(JSON.stringify(bodyWithoutHash), 'utf8'));
  const manifestHashOk = computedManifestHash === manifestSha256;

  const dbPath = path.join(backupDir, manifest.databaseFile);
  const databaseOk = fs.existsSync(dbPath) && sha256File(dbPath) === manifest.databaseSha256;

  const cfgPath = path.join(backupDir, manifest.configsFile);
  const configsOk = fs.existsSync(cfgPath) && sha256File(cfgPath) === manifest.configsSha256;

  const missingDocuments: string[] = [];
  const corruptedDocuments: string[] = [];
  let validCount = 0;

  for (const doc of manifest.documents) {
    const fp = path.join(backupDir, doc.relativePath);
    if (!fs.existsSync(fp)) {
      missingDocuments.push(`${doc.documentId}:${doc.filename}`);
      continue;
    }
    const actualSha = sha256File(fp);
    if (doc.backupSha256 && actualSha !== doc.backupSha256) {
      corruptedDocuments.push(`${doc.documentId}:${doc.filename}`);
      continue;
    }
    validCount++;
  }

  let status: BackupStatus = 'BACKUP_COMPLETO';
  if (!databaseOk || !configsOk) status = 'BACKUP_FALHOU';
  else if (!manifestHashOk || missingDocuments.length > 0 || corruptedDocuments.length > 0) status = 'BACKUP_PARCIAL';

  return {
    status,
    databaseOk,
    configsOk,
    manifestHashOk,
    documentsExpected: manifest.documents.length,
    documentsPresentAndValid: validCount,
    missingDocuments,
    corruptedDocuments,
    manifest
  };
}

export async function verifyAndUpdateBackupRun(pool: PgPoolLike, backupId: string): Promise<ReturnType<typeof verifyBackupDirectoryIntegrity>> {
  const r = await pool.query(`SELECT storage_location FROM backup_runs WHERE id = $1`, [backupId]);
  if (r.rows.length === 0) throw new Error(`BACKUP_NOT_FOUND: ${backupId}`);
  const backupDir = String(r.rows[0].storage_location || '');
  const res = verifyBackupDirectoryIntegrity(backupDir);
  await pool.query(
    `UPDATE backup_runs
     SET status = $2,
         documents_verified = $3,
         error_message = $4
     WHERE id = $1`,
    [
      backupId,
      res.status,
      res.documentsPresentAndValid,
      res.missingDocuments.length || res.corruptedDocuments.length
        ? `Faltam: ${res.missingDocuments.join(', ') || 'nenhum'} | Corrompidos: ${res.corruptedDocuments.join(', ') || 'nenhum'}`
        : null
    ]
  );
  return res;
}

export async function restoreBackupToIsolatedTarget(opts: RestoreOptions): Promise<{
  backupId: string;
  targetDbName: string;
  targetDocumentStorageDir: string;
  recoveryDurationMs: number;
  documentsRestored: number;
  documentsVerified: number;
  integrityCheck: ReturnType<typeof verifyBackupDirectoryIntegrity>;
}> {
  assertSafeIsolatedRestoreTarget(opts);
  const start = Date.now();

  const integrity = verifyBackupDirectoryIntegrity(opts.backupDir);
  if (!integrity.databaseOk) {
    throw new Error('RESTORE_ABORTED: Dump da base de dados ausente ou corrompido.');
  }

  const dbSrcPath = path.join(opts.backupDir, integrity.manifest.databaseFile);
  let sqlTempPath = dbSrcPath;
  let cleanupTemp = false;

  if (integrity.manifest.encrypted) {
    if (!opts.encryptionKeyHex) {
      throw new Error('RESTORE_KEY_REQUIRED: Backup encriptado exige encryptionKeyHex para restauro.');
    }
    const encBuf = fs.readFileSync(dbSrcPath);
    const plainBuf = decryptBufferAes256Gcm(encBuf, opts.encryptionKeyHex);
    sqlTempPath = path.join(opts.backupDir, `_restore_decrypted_${Date.now()}.sql`);
    fs.writeFileSync(sqlTempPath, plainBuf);
    cleanupTemp = true;
  }

  try {
    await runPsqlRestoreSql(opts, sqlTempPath);
  } finally {
    if (cleanupTemp && fs.existsSync(sqlTempPath)) {
      fs.unlinkSync(sqlTempPath);
    }
  }

  fs.mkdirSync(opts.targetDocumentStorageDir, { recursive: true });
  let docsRestored = 0;
  let docsVerified = 0;

  for (const doc of integrity.manifest.documents) {
    const src = path.join(opts.backupDir, doc.relativePath);
    if (!fs.existsSync(src)) continue;
    const relNoPrefix = doc.relativePath.replace(/^documents\//, '');
    const targetRel = doc.storageRef ? doc.storageRef.replace(/^file:\/\//i, '').replace(/^[\\/]+/, '') : relNoPrefix;
    const dst = path.join(opts.targetDocumentStorageDir, targetRel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const buf = fs.readFileSync(src);
    fs.writeFileSync(dst, buf);
    docsRestored++;
    if (!doc.backupSha256 || sha256Buffer(buf) === doc.backupSha256) {
      docsVerified++;
    }
  }

  const recoveryDurationMs = Date.now() - start;
  return {
    backupId: integrity.manifest.backupId,
    targetDbName: opts.targetPgDatabase,
    targetDocumentStorageDir: opts.targetDocumentStorageDir,
    recoveryDurationMs,
    documentsRestored: docsRestored,
    documentsVerified: docsVerified,
    integrityCheck: integrity
  };
}

export function computeRetentionDecisions(
  backups: Array<{ id: string; startedAt: string; status: string }>,
  policy: { dailyRetentionDays: number; weeklyRetentionWeeks: number; monthlyRetentionMonths: number },
  referenceDateIso?: string
): { keep: string[]; prune: string[]; reasons: Record<string, string> } {
  const refTime = referenceDateIso ? Date.parse(referenceDateIso) : Date.now();
  const sorted = [...backups].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const keepSet = new Set<string>();
  const reasons: Record<string, string> = {};
  const seenWeeks = new Set<string>();
  const seenMonths = new Set<string>();

  for (const b of sorted) {
    const t = Date.parse(b.startedAt);
    const ageDays = (refTime - t) / 86_400_000;
    const d = new Date(t);
    const weekKey = `${d.getUTCFullYear()}-W${String(Math.ceil((d.getUTCDate() + 6 - d.getUTCDay()) / 7)).padStart(2, '0')}`;
    const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

    if (ageDays <= policy.dailyRetentionDays) {
      keepSet.add(b.id);
      reasons[b.id] = `Retenção diária (${policy.dailyRetentionDays} dias)`;
    } else if (ageDays <= policy.weeklyRetentionWeeks * 7 && !seenWeeks.has(weekKey)) {
      seenWeeks.add(weekKey);
      keepSet.add(b.id);
      reasons[b.id] = `Retenção semanal (${policy.weeklyRetentionWeeks} semanas)`;
    } else if (ageDays <= policy.monthlyRetentionMonths * 31 && !seenMonths.has(monthKey)) {
      seenMonths.add(monthKey);
      keepSet.add(b.id);
      reasons[b.id] = `Retenção mensal (${policy.monthlyRetentionMonths} meses)`;
    } else {
      reasons[b.id] = 'Excede janela de retenção configurada';
    }
  }

  return {
    keep: sorted.filter(b => keepSet.has(b.id)).map(b => b.id),
    prune: sorted.filter(b => !keepSet.has(b.id)).map(b => b.id),
    reasons
  };
}
