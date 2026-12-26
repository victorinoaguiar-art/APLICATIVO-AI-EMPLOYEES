import type { PgPoolLike } from '../dbDriver.js';

export const AE01_1_MIGRATION_VERSION = '001_ae01_1_operational_security';

export const AE01_1_MIGRATION_UP_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_policies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  policy_key TEXT NOT NULL,
  name TEXT NOT NULL,
  department TEXT,
  operation_type TEXT NOT NULL,
  min_amount_centimos BIGINT NOT NULL DEFAULT 0 CHECK (min_amount_centimos >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  required_approvals INTEGER NOT NULL DEFAULT 1 CHECK (required_approvals >= 0 AND required_approvals <= 5),
  mode TEXT NOT NULL DEFAULT 'SIMPLE' CHECK (mode IN ('NONE', 'SIMPLE', 'DUAL', 'SEQUENTIAL', 'SINGLE_OWNER_CONFIRMED')),
  allow_self_approval BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED', 'EXPIRED')),
  expires_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, policy_key, version)
);
CREATE INDEX IF NOT EXISTS idx_approval_policies_tenant_status ON approval_policies (tenant_id, status);

CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT,
  employee_id TEXT,
  role_key TEXT NOT NULL,
  department TEXT,
  requested_by TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  tool_key TEXT,
  requested_action TEXT NOT NULL,
  resource_ref TEXT,
  beneficiary TEXT,
  recipient TEXT,
  source_account TEXT,
  destination_account TEXT,
  document_id TEXT,
  document_version TEXT,
  purpose TEXT,
  conditions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  amount_centimos BIGINT CHECK (amount_centimos IS NULL OR amount_centimos >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  risk_level TEXT NOT NULL,
  autonomy_level TEXT,
  policy_key TEXT NOT NULL,
  policy_version TEXT NOT NULL DEFAULT '1.0.0',
  approval_mode TEXT NOT NULL DEFAULT 'SIMPLE' CHECK (approval_mode IN ('SIMPLE', 'DUAL', 'SEQUENTIAL', 'SINGLE_OWNER_CONFIRMED')),
  required_approvals INTEGER NOT NULL DEFAULT 1 CHECK (required_approvals >= 1 AND required_approvals <= 5),
  current_approvals INTEGER NOT NULL DEFAULT 0 CHECK (current_approvals >= 0),
  snapshot_hash TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT NOT NULL,
  consequences TEXT,
  status TEXT NOT NULL CHECK (status IN (
    'DRAFT','PENDING','PARTIALLY_APPROVED','APPROVED','REJECTED','MODIFIED',
    'EXPIRED','CANCELLED','REVOKED','EXECUTING','EXECUTED','FAILED',
    'SUSPENDED','RECONCILIATION_REQUIRED'
  )),
  idempotency_key TEXT,
  reservation_id TEXT,
  expires_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  executed_at TIMESTAMPTZ,
  forwarded_to TEXT,
  clarification_note TEXT,
  correlation_id TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_requests_tenant_idem
  ON approval_requests (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_approval_requests_tenant_status ON approval_requests (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_approval_requests_tenant_dept ON approval_requests (tenant_id, department, status);
CREATE INDEX IF NOT EXISTS idx_approval_requests_tenant_role ON approval_requests (tenant_id, role_key, status);

CREATE TABLE IF NOT EXISTS approval_decisions (
  id TEXT PRIMARY KEY,
  approval_id TEXT NOT NULL REFERENCES approval_requests(id) ON DELETE RESTRICT,
  tenant_id TEXT NOT NULL,
  approver_id TEXT NOT NULL,
  approver_role TEXT,
  delegation_id TEXT,
  step_order INTEGER NOT NULL DEFAULT 1,
  decision TEXT NOT NULL CHECK (decision IN (
    'APPROVED','REJECTED','CLARIFICATION_REQUESTED','RETURNED_FOR_CORRECTION',
    'FORWARDED','CANCELLED','REVOKED','SELF_CONFIRMED_NOT_INDEPENDENT'
  )),
  note TEXT,
  is_independent BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_decisions_unique_vote
  ON approval_decisions (approval_id, approver_id, decision)
  WHERE decision IN ('APPROVED', 'REJECTED', 'SELF_CONFIRMED_NOT_INDEPENDENT');
CREATE INDEX IF NOT EXISTS idx_approval_decisions_approval ON approval_decisions (approval_id, created_at ASC);

CREATE TABLE IF NOT EXISTS approval_events (
  id TEXT PRIMARY KEY,
  approval_id TEXT NOT NULL REFERENCES approval_requests(id) ON DELETE RESTRICT,
  tenant_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  actor_id TEXT NOT NULL,
  reason TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_approval_events_approval ON approval_events (approval_id, created_at ASC);

CREATE TABLE IF NOT EXISTS approval_delegations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  delegator_id TEXT NOT NULL,
  delegate_id TEXT NOT NULL,
  department TEXT,
  scopes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_amount_centimos BIGINT NOT NULL DEFAULT 0 CHECK (max_amount_centimos >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED')),
  revoked_by TEXT,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at),
  CHECK (delegator_id <> delegate_id)
);
CREATE INDEX IF NOT EXISTS idx_approval_delegations_tenant_status ON approval_delegations (tenant_id, status, ends_at);

CREATE TABLE IF NOT EXISTS financial_limit_policies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('TENANT','DEPARTMENT','EMPLOYEE','USER','OPERATION','BENEFICIARY')),
  scope_id TEXT NOT NULL,
  operation_type TEXT,
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  unit_limit_centimos BIGINT CHECK (unit_limit_centimos IS NULL OR unit_limit_centimos >= 0),
  daily_limit_centimos BIGINT CHECK (daily_limit_centimos IS NULL OR daily_limit_centimos >= 0),
  weekly_limit_centimos BIGINT CHECK (weekly_limit_centimos IS NULL OR weekly_limit_centimos >= 0),
  monthly_limit_centimos BIGINT CHECK (monthly_limit_centimos IS NULL OR monthly_limit_centimos >= 0),
  timezone TEXT NOT NULL DEFAULT 'Africa/Luanda',
  require_approval_above_centimos BIGINT CHECK (require_approval_above_centimos IS NULL OR require_approval_above_centimos >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'EXPIRED')),
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  owner_id TEXT,
  updated_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  previous_values_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fin_limits_tenant_scope ON financial_limit_policies (tenant_id, scope_type, scope_id, status);

CREATE TABLE IF NOT EXISTS financial_limit_reservations (
  id TEXT PRIMARY KEY,
  limit_id TEXT NOT NULL REFERENCES financial_limit_policies(id) ON DELETE RESTRICT,
  tenant_id TEXT NOT NULL,
  approval_id TEXT,
  task_id TEXT,
  role_key TEXT,
  department TEXT,
  user_id TEXT,
  operation_type TEXT,
  beneficiary TEXT,
  amount_centimos BIGINT NOT NULL CHECK (amount_centimos > 0),
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  period_day TEXT NOT NULL,
  period_week TEXT NOT NULL,
  period_month TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RESERVED','CONSUMED','RELEASED','RECONCILIATION_REQUIRED')),
  idempotency_key TEXT,
  payload_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fin_res_tenant_idem
  ON financial_limit_reservations (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_res_lookup
  ON financial_limit_reservations (tenant_id, limit_id, status, period_month);

CREATE TABLE IF NOT EXISTS fx_conversion_policies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  from_currency CHAR(3) NOT NULL,
  to_currency CHAR(3) NOT NULL,
  rate NUMERIC(18, 6) NOT NULL CHECK (rate > 0),
  source TEXT NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED', 'EXPIRED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fx_policies_tenant_pair ON fx_conversion_policies (tenant_id, from_currency, to_currency, status);

CREATE TABLE IF NOT EXISTS emergency_suspensions (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('EMPLOYEE','DEPARTMENT','TENANT','TOOL','INTEGRATION','OPERATION_TYPE','AUTOMATION','PLATFORM')),
  tenant_id TEXT,
  target_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','REACTIVATION_REQUESTED','REACTIVATED')),
  reason TEXT NOT NULL,
  incident_ref TEXT,
  notes TEXT,
  suspended_by TEXT NOT NULL,
  suspended_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reactivation_requested_by TEXT,
  reactivation_requested_at TIMESTAMPTZ,
  reactivation_reason TEXT,
  reactivated_by TEXT,
  reactivated_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_emergency_susp_active ON emergency_suspensions (status, scope, tenant_id, target_id);

CREATE TABLE IF NOT EXISTS operation_executions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  approval_id TEXT,
  task_id TEXT,
  role_key TEXT,
  operation_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('EXECUTING','EXECUTED','FAILED','SUSPENDED','RECONCILIATION_REQUIRED')),
  external_ref TEXT,
  result_json JSONB,
  error_message TEXT,
  started_by TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_op_exec_tenant_status ON operation_executions (tenant_id, status, started_at DESC);

CREATE TABLE IF NOT EXISTS policy_decisions_audit (
  decision_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT,
  employee_id TEXT,
  role_key TEXT,
  department TEXT,
  operation TEXT NOT NULL,
  resource_ref TEXT,
  risk_level TEXT NOT NULL,
  autonomy_level TEXT NOT NULL,
  amount_centimos BIGINT,
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  policy_applied TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  outcome TEXT NOT NULL,
  allowed BOOLEAN NOT NULL,
  reason TEXT NOT NULL,
  task_id TEXT,
  correlation_id TEXT,
  approval_reference TEXT,
  evidence_ref TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_policy_audit_tenant_time ON policy_decisions_audit (tenant_id, decided_at DESC);

CREATE TABLE IF NOT EXISTS employee_autonomy_configs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  department TEXT,
  autonomy_level TEXT NOT NULL CHECK (autonomy_level IN ('L0','L1','L2','L3','L4','L5')),
  previous_level TEXT,
  updated_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, role_key)
);
CREATE INDEX IF NOT EXISTS idx_emp_autonomy_tenant ON employee_autonomy_configs (tenant_id, role_key);

INSERT INTO schema_migrations (version, description)
VALUES ('001_ae01_1_operational_security', 'AE-01.1 fail-closed policy audit, persistent approvals, AOA financial limits, idempotency and emergency suspensions')
ON CONFLICT (version) DO NOTHING;
`;

export const AE01_1_MIGRATION_DOWN_SQL = `
DROP TABLE IF EXISTS employee_autonomy_configs;
DROP TABLE IF EXISTS policy_decisions_audit;
DROP TABLE IF EXISTS operation_executions;
DROP TABLE IF EXISTS emergency_suspensions;
DROP TABLE IF EXISTS fx_conversion_policies;
DROP TABLE IF EXISTS financial_limit_reservations;
DROP TABLE IF EXISTS financial_limit_policies;
DROP TABLE IF EXISTS approval_delegations;
DROP TABLE IF EXISTS approval_events;
DROP TABLE IF EXISTS approval_decisions;
DROP TABLE IF EXISTS approval_requests;
DROP TABLE IF EXISTS approval_policies;
DELETE FROM schema_migrations WHERE version = '001_ae01_1_operational_security';
`;

export async function applyOperationalSecurityMigrations(pool: PgPoolLike): Promise<{ applied: boolean; version: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot run AE-01.1 migrations without a PostgreSQL pool.');
  }
  await pool.query(AE01_1_MIGRATION_UP_SQL);
  return { applied: true, version: AE01_1_MIGRATION_VERSION };
}

export async function rollbackOperationalSecurityMigrations(pool: PgPoolLike): Promise<{ rolledBack: boolean; version: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot rollback AE-01.1 migrations without a PostgreSQL pool.');
  }
  await pool.query(AE01_1_MIGRATION_DOWN_SQL);
  return { rolledBack: true, version: AE01_1_MIGRATION_VERSION };
}
