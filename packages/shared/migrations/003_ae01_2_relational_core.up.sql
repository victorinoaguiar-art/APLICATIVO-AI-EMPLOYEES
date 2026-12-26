-- AE-01.2 Relational Core Consolidation, Multi-Company Memberships, Documents, Backups & Reconciliation
-- Migration: 003_ae01_2_relational_core (UP)
-- Reversible via 003_ae01_2_relational_core.down.sql
-- Preserves 001_ae01_1_operational_security (13 tables) and 002_ae01_1_1_worker_queue (worker_queue_jobs).

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Tenants (Companies)
CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  company_id TEXT UNIQUE,
  legal_name TEXT NOT NULL,
  trade_name TEXT,
  nif TEXT,
  legal_form TEXT,
  country TEXT NOT NULL DEFAULT 'AO',
  city TEXT,
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  timezone TEXT NOT NULL DEFAULT 'Africa/Luanda',
  lifecycle_state TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (lifecycle_state IN ('DRAFT','ACTIVE','SUSPENDED','ARCHIVED')),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tenants_lifecycle ON tenants (lifecycle_state, created_at DESC);

-- 2. Global Users (Authentication identities — decoupled from company membership)
CREATE TABLE IF NOT EXISTS users_rel (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  password_hash TEXT,
  password_salt TEXT,
  global_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (global_status IN ('ACTIVE','SUSPENDED','REVOKED')),
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_rel_email ON users_rel (email);

-- 3. Multi-Company User Memberships (explicit per-company roles & permissions)
CREATE TABLE IF NOT EXISTS user_tenant_memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users_rel(id) ON DELETE RESTRICT,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  role TEXT NOT NULL
    CHECK (role IN ('ADMIN','APPROVER','OPERATOR','AUDITOR','MANAGER','ACCOUNTANT')),
  permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  department_scope TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  granted_by TEXT,
  revoked_by TEXT,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_utm_user_status ON user_tenant_memberships (user_id, status);
CREATE INDEX IF NOT EXISTS idx_utm_tenant_status ON user_tenant_memberships (tenant_id, status);

-- 4. Departments (per company)
CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);

-- 5. Hired Digital Employees (catalog remains global/shared; instances are isolated per tenant)
CREATE TABLE IF NOT EXISTS hired_employees (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  role_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  custom_name TEXT,
  department TEXT,
  risk_level TEXT,
  approval_policy TEXT,
  autonomy_level TEXT NOT NULL DEFAULT 'L2'
    CHECK (autonomy_level IN ('L0','L1','L2','L3','L4','L5')),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','PAUSED','SUSPENDED','ARCHIVED')),
  hired_by TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  hired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, role_key),
  UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_hired_emp_tenant_status ON hired_employees (tenant_id, status);

-- 6. Conversations (composite UNIQUE enables cross-tenant FK guard)
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  role_key TEXT NOT NULL,
  employee_id TEXT,
  created_by TEXT,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_role ON conversations (tenant_id, role_key, updated_at DESC);

-- 7. Chat Messages (composite FK guarantees message and conversation share tenant_id)
CREATE TABLE IF NOT EXISTS chat_messages_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  conversation_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('user','ai','system','approval')),
  author TEXT,
  body TEXT NOT NULL,
  task_id TEXT,
  provider TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations(tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_chat_msg_rel_tenant_conv ON chat_messages_rel (tenant_id, conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_msg_rel_tenant_role ON chat_messages_rel (tenant_id, role_key, created_at DESC);

-- 8. Tasks (composite UNIQUE enables cross-tenant FK guard for steps & documents)
CREATE TABLE IF NOT EXISTS tasks_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  conversation_id TEXT,
  role_key TEXT NOT NULL,
  title TEXT NOT NULL,
  instruction TEXT,
  status TEXT NOT NULL DEFAULT 'RECEBIDA',
  risk_level TEXT,
  approval_id TEXT,
  correlation_id TEXT,
  amount_centimos BIGINT CHECK (amount_centimos IS NULL OR amount_centimos >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'AOA',
  output_text TEXT,
  created_by TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_tasks_rel_tenant_status ON tasks_rel (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_rel_tenant_role ON tasks_rel (tenant_id, role_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_rel_tenant_corr ON tasks_rel (tenant_id, correlation_id);

-- 9. Task Steps
CREATE TABLE IF NOT EXISTS task_steps (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  step_order INTEGER NOT NULL CHECK (step_order >= 1),
  step_name TEXT NOT NULL,
  status TEXT NOT NULL,
  output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, task_id, step_order),
  FOREIGN KEY (tenant_id, task_id) REFERENCES tasks_rel(tenant_id, id) ON DELETE RESTRICT
);

-- 10. Documents (metadata & integrity SHA-256; binary resides in durable object/file store)
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  task_id TEXT,
  conversation_id TEXT,
  role_key TEXT,
  uploaded_by TEXT,
  filename TEXT NOT NULL,
  format TEXT NOT NULL
    CHECK (format IN ('PDF','DOCX','XLSX','TXT','CSV','JSON','XML','OTHER')),
  mime_type TEXT,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  storage_ref TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','ARCHIVED','MISSING')),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES tasks_rel(tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_documents_tenant_created ON documents (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_tenant_task ON documents (tenant_id, task_id);

-- 11. Document Versions
CREATE TABLE IF NOT EXISTS document_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  storage_ref TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  sha256 TEXT NOT NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, document_id, version_number),
  FOREIGN KEY (tenant_id, document_id) REFERENCES documents(tenant_id, id) ON DELETE RESTRICT
);

-- 12. Audit Events (append-only; NO cascade deletion)
CREATE TABLE IF NOT EXISTS audit_events_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  actor_id TEXT,
  event_type TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  correlation_id TEXT,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_events_rel_tenant_time ON audit_events_rel (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_rel_type ON audit_events_rel (tenant_id, event_type);

-- 13. Backup Runs Registry
CREATE TABLE IF NOT EXISTS backup_runs (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('PLATFORM','TENANT')),
  tenant_id TEXT,
  backup_type TEXT NOT NULL DEFAULT 'FULL',
  status TEXT NOT NULL CHECK (status IN (
    'BACKUP_COMPLETO',
    'BACKUP_PARCIAL',
    'BACKUP_FALHOU',
    'BACKUP_EM_EXECUCAO',
    'BACKUP_NAO_VERIFICADO',
    'BACKUP_RESTAURADO_E_VALIDADO'
  )),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER,
  size_bytes BIGINT,
  entities_count INTEGER,
  documents_count INTEGER,
  documents_verified INTEGER,
  manifest_sha256 TEXT,
  encrypted BOOLEAN NOT NULL DEFAULT FALSE,
  storage_location TEXT,
  remote_target TEXT,
  trigger_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (trigger_mode IN ('MANUAL','SCHEDULED','TEST')),
  triggered_by TEXT,
  error_message TEXT,
  manifest_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_backup_runs_status_time ON backup_runs (status, started_at DESC);

-- 14. Backup Retention Policies (default proposed policy — NOT auto-activated on production)
CREATE TABLE IF NOT EXISTS backup_retention_policies (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'PLATFORM' CHECK (scope IN ('PLATFORM','TENANT')),
  tenant_id TEXT,
  daily_retention_days INTEGER NOT NULL DEFAULT 14 CHECK (daily_retention_days >= 1),
  weekly_retention_weeks INTEGER NOT NULL DEFAULT 8 CHECK (weekly_retention_weeks >= 1),
  monthly_retention_months INTEGER NOT NULL DEFAULT 12 CHECK (monthly_retention_months >= 1),
  schedule_cron TEXT NOT NULL DEFAULT '0 2 * * *',
  timezone TEXT NOT NULL DEFAULT 'Africa/Luanda',
  rpo_target_minutes INTEGER NOT NULL DEFAULT 15 CHECK (rpo_target_minutes >= 1),
  rto_target_minutes INTEGER NOT NULL DEFAULT 60 CHECK (rto_target_minutes >= 1),
  encryption_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  remote_copy_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Restore Verifications (audit proof of isolated restore tests)
CREATE TABLE IF NOT EXISTS restore_verifications (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_runs(id) ON DELETE RESTRICT,
  source_env TEXT NOT NULL,
  target_env TEXT NOT NULL,
  target_db_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('VERIFIED','PARTIAL','FAILED')),
  recovery_duration_ms INTEGER NOT NULL DEFAULT 0,
  reconciliation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  divergence_count INTEGER NOT NULL DEFAULT 0,
  verified_by TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_restore_verif_backup ON restore_verifications (backup_id, verified_at DESC);

-- 16. Data Migration Reconciliations
CREATE TABLE IF NOT EXISTS data_migration_reconciliations (
  id TEXT PRIMARY KEY,
  migration_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RECONCILED','DIVERGENCE_DETECTED','FAILED')),
  total_divergence INTEGER NOT NULL DEFAULT 0,
  report_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  executed_by TEXT NOT NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Additive tenant_id column on legacy platform_records for RLS enforcement & fast filtering
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'platform_records') THEN
    ALTER TABLE platform_records ADD COLUMN IF NOT EXISTS tenant_id TEXT;
    UPDATE platform_records
      SET tenant_id = COALESCE(NULLIF(data_json->>'tenantId', ''), NULLIF(data_json->>'tenant_id', ''))
      WHERE tenant_id IS NULL
        AND (data_json ? 'tenantId' OR data_json ? 'tenant_id');
    CREATE INDEX IF NOT EXISTS idx_platform_records_table_tenant ON platform_records (table_name, tenant_id);
  END IF;
END $$;

INSERT INTO backup_retention_policies (
  id, scope, tenant_id, daily_retention_days, weekly_retention_weeks, monthly_retention_months,
  schedule_cron, timezone, rpo_target_minutes, rto_target_minutes, encryption_enabled, remote_copy_enabled, updated_by
) VALUES (
  'policy_platform_default', 'PLATFORM', NULL, 14, 8, 12,
  '0 2 * * *', 'Africa/Luanda', 15, 60, TRUE, FALSE, 'migration_003'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_migrations (version, description)
VALUES ('003_ae01_2_relational_core', 'AE-01.2 relational core tables, multi-company memberships, composite tenant FKs, documents, backups and reconciliation')
ON CONFLICT (version) DO NOTHING;
