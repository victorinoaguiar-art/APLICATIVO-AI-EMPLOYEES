import type { PgPoolLike } from '../dbDriver.js';

export const AE01_1_1_WORKER_MIGRATION_VERSION = '002_ae01_1_1_worker_queue';

export const AE01_1_1_WORKER_UP_SQL = `
CREATE TABLE IF NOT EXISTS worker_queue_jobs (
  id                TEXT PRIMARY KEY,
  tenant_id         TEXT NOT NULL,
  task_id           TEXT,
  approval_id       TEXT,
  correlation_id    TEXT,
  role_key          TEXT NOT NULL,
  department        TEXT,
  tool_key          TEXT,
  operation_type    TEXT NOT NULL,
  payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key   TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'QUEUED'
                    CHECK (status IN ('QUEUED', 'RUNNING', 'SUSPENDED', 'EXECUTED', 'FAILED', 'CANCELLED', 'RECONCILIATION_REQUIRED')),
  attempts          INTEGER NOT NULL DEFAULT 0,
  worker_pid        INTEGER,
  result            JSONB,
  last_error        TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  executed_at       TIMESTAMPTZ,
  CONSTRAINT uq_worker_queue_tenant_idem UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_worker_queue_status ON worker_queue_jobs (status, created_at);
CREATE INDEX IF NOT EXISTS idx_worker_queue_tenant ON worker_queue_jobs (tenant_id, status);
`;

export const AE01_1_1_WORKER_DOWN_SQL = `
DROP TABLE IF EXISTS worker_queue_jobs;
`;

export async function applyWorkerQueueMigrations(pool: PgPoolLike): Promise<{ applied: boolean; version: string }> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const existing = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
    AE01_1_1_WORKER_MIGRATION_VERSION
  ]);
  await pool.query(AE01_1_1_WORKER_UP_SQL);
  if (existing.rows.length === 0) {
    await pool.query(
      `INSERT INTO schema_migrations (version, description) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [AE01_1_1_WORKER_MIGRATION_VERSION, 'AE-01.1.1 independent background worker queue table (worker_queue_jobs)']
    );
    return { applied: true, version: AE01_1_1_WORKER_MIGRATION_VERSION };
  }
  return { applied: false, version: AE01_1_1_WORKER_MIGRATION_VERSION };
}

export async function rollbackWorkerQueueMigrations(pool: PgPoolLike): Promise<{ rolledBack: boolean; version: string }> {
  await pool.query(AE01_1_1_WORKER_DOWN_SQL);
  await pool.query(`DELETE FROM schema_migrations WHERE version = $1`, [AE01_1_1_WORKER_MIGRATION_VERSION]).catch(() => {});
  return { rolledBack: true, version: AE01_1_1_WORKER_MIGRATION_VERSION };
}
