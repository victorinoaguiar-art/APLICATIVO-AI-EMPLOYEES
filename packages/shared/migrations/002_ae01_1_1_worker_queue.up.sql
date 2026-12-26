-- AE-01.1.1 Additive reversible migration: worker_queue_jobs for independent background worker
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
