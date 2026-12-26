import { createRequire } from 'node:module';
import * as path from 'node:path';

const require = createRequire(import.meta.url);
const { restoreBackupToIsolatedTarget } = require(path.resolve(process.cwd(), 'apps/api/dist/services/backupRecoveryService.js'));

async function main() {
  const backupDir = process.env.RESTORE_BACKUP_DIR;
  const targetDocumentStorageDir = process.env.RESTORE_DOCS_DIR;
  const targetPgDatabase = process.env.RESTORE_PG_DATABASE;

  if (!backupDir || !targetDocumentStorageDir || !targetPgDatabase) {
    console.error('[ERROR] RESTORE_BACKUP_DIR, RESTORE_DOCS_DIR e RESTORE_PG_DATABASE são obrigatórios.');
    process.exit(1);
  }

  const res = await restoreBackupToIsolatedTarget({
    backupDir,
    targetDocumentStorageDir,
    targetPgContainerName: process.env.RESTORE_PG_CONTAINER || undefined,
    targetPgHost: process.env.RESTORE_PG_HOST || '127.0.0.1',
    targetPgPort: Number(process.env.RESTORE_PG_PORT || 5432),
    targetPgUser: process.env.RESTORE_PG_USER || 'postgres',
    targetPgDatabase,
    targetPgPassword: process.env.RESTORE_PG_PASSWORD || undefined,
    encryptionKeyHex: process.env.BACKUP_ENCRYPTION_KEY || undefined,
    allowIsolatedRestore: process.env.ALLOW_ISOLATED_TEST_RESTORE === 'true',
    verifiedBy: process.env.RESTORE_VERIFIED_BY || 'cli'
  });

  console.log(JSON.stringify({
    backupId: res.backupId,
    targetDbName: res.targetDbName,
    recoveryDurationMs: res.recoveryDurationMs,
    documentsRestored: res.documentsRestored,
    documentsVerified: res.documentsVerified,
    status: res.integrityCheck.status
  }, null, 2));
}

main().catch(err => {
  console.error('[RESTORE_CLI_ERROR]', err?.message || err);
  process.exit(1);
});
