import { createRequire } from 'node:module';
import * as path from 'node:path';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');
const { runBackup } = require(path.resolve(process.cwd(), 'apps/api/dist/services/backupRecoveryService.js'));

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('[ERROR] DATABASE_URL obrigatório.');
    process.exit(1);
  }
  const pool = new Pool({ connectionString });
  try {
    const res = await runBackup(pool, {
      backupRootDir: process.env.BACKUP_ROOT_DIR || path.resolve(process.cwd(), 'data', 'backups'),
      documentStorageDir: process.env.DOCUMENT_STORAGE_DIR || path.resolve(process.cwd(), 'data', 'documents'),
      pgContainerName: process.env.BACKUP_PG_CONTAINER || undefined,
      pgHost: process.env.PGHOST || '127.0.0.1',
      pgPort: Number(process.env.PGPORT || 5432),
      pgUser: process.env.PGUSER || 'postgres',
      pgDatabase: process.env.PGDATABASE || 'postgres',
      pgPassword: process.env.PGPASSWORD || undefined,
      encryptionKeyHex: process.env.BACKUP_ENCRYPTION_KEY || undefined,
      triggerMode: 'MANUAL',
      triggeredBy: process.env.BACKUP_TRIGGERED_BY || 'cli'
    });
    console.log(JSON.stringify({
      backupId: res.backupId,
      status: res.status,
      durationMs: res.durationMs,
      sizeBytes: res.sizeBytes,
      documentsExpected: res.manifest.documentsExpected,
      documentsVerified: res.manifest.documentsVerified,
      manifestSha256: res.manifest.manifestSha256
    }, null, 2));
    if (res.status === 'BACKUP_FALHOU') process.exit(1);
  } finally {
    await pool.end();
  }
}

main().catch(err => {
  console.error('[BACKUP_CLI_ERROR]', err?.message || err);
  process.exit(1);
});
