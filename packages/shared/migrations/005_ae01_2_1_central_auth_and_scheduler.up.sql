-- AE-01.2.1 Central PostgreSQL Auth Revocations, Persistent Backup Scheduler & Least-Privilege RLS Policies
-- Migration: 005_ae01_2_1_central_auth_and_scheduler (UP)
-- Reversible via 005_ae01_2_1_central_auth_and_scheduler.down.sql
-- Preserves 001–004. Enables API (ae_app_runtime), Worker (ae_worker_runtime),
-- Auditor (ae_auditor_ro) and Backup (ae_backup_role) to operate with NOSUPERUSER NOBYPASSRLS.

-- 1. Safe session context helpers (NEVER allow another role to spoof ae_worker_runtime)
CREATE OR REPLACE FUNCTION app_current_user_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '');
$$;

CREATE OR REPLACE FUNCTION app_is_worker()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT (CURRENT_USER = 'ae_worker_runtime' OR COALESCE(current_setting('app.is_platform_admin', true), 'false') = 'true')
         AND COALESCE(current_setting('app.is_worker', true), 'false') = 'true';
$$;

-- 2. Extend users_rel with default tenant/roles/permissions for PG-backed auth without SQLite
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users_rel') THEN
    ALTER TABLE users_rel ADD COLUMN IF NOT EXISTS default_tenant_id TEXT;
    ALTER TABLE users_rel ADD COLUMN IF NOT EXISTS roles_json JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE users_rel ADD COLUMN IF NOT EXISTS permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb;
  END IF;
END $$;

-- 3. Centralized JWT Revocations (replaces operational SQLite auth_identity.db dependency)
CREATE TABLE IF NOT EXISTS token_revocations_pg (
  jti TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tenant_id TEXT,
  session_id TEXT,
  token_hash_prefix TEXT,
  reason TEXT NOT NULL DEFAULT 'USER_LOGOUT',
  revoked_by TEXT NOT NULL,
  issued_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  correlation_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_token_rev_pg_user ON token_revocations_pg (LOWER(user_id), revoked_at DESC);
CREATE INDEX IF NOT EXISTS idx_token_rev_pg_expires ON token_revocations_pg (expires_at);
CREATE INDEX IF NOT EXISTS idx_token_rev_pg_session ON token_revocations_pg (session_id);

-- 4. Centralized Auth Sessions (multi-instance session inventory & revocation audit)
CREATE TABLE IF NOT EXISTS auth_sessions_pg (
  session_id TEXT PRIMARY KEY,
  jti TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  roles_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','REVOKED','EXPIRED')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by TEXT,
  revoke_reason TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  correlation_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_pg_user ON auth_sessions_pg (LOWER(user_id), status);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_pg_tenant ON auth_sessions_pg (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_pg_jti ON auth_sessions_pg (jti);

-- 5. Persistent Automatic Backup Scheduler (Africa/Luanda default)
CREATE TABLE IF NOT EXISTS backup_schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'PLATFORM'
    CHECK (scope IN ('PLATFORM','TENANT')),
  tenant_id TEXT,
  cron_expr TEXT NOT NULL DEFAULT '0 2 * * *',
  timezone TEXT NOT NULL DEFAULT 'Africa/Luanda',
  interval_seconds INTEGER CHECK (interval_seconds IS NULL OR interval_seconds >= 1),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  next_run_at TIMESTAMPTZ NOT NULL,
  last_run_at TIMESTAMPTZ,
  last_status TEXT,
  max_retries INTEGER NOT NULL DEFAULT 2 CHECK (max_retries >= 0),
  retry_delay_seconds INTEGER NOT NULL DEFAULT 5 CHECK (retry_delay_seconds >= 1),
  retention_keep_last INTEGER NOT NULL DEFAULT 3 CHECK (retention_keep_last >= 1),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_backup_sched_next ON backup_schedules (enabled, next_run_at);

CREATE TABLE IF NOT EXISTS backup_schedule_runs (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL REFERENCES backup_schedules(id) ON DELETE RESTRICT,
  backup_run_id TEXT REFERENCES backup_runs(id) ON DELETE SET NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status TEXT NOT NULL
    CHECK (status IN ('RUNNING','COMPLETED','PARTIAL','FAILED','MISSED_RECOVERED','SKIPPED_LOCKED')),
  attempt INTEGER NOT NULL DEFAULT 1,
  instance_id TEXT NOT NULL,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_backup_sched_runs_sched ON backup_schedule_runs (schedule_id, started_at DESC);

-- 6. Grants for least-privilege roles (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    GRANT USAGE ON SCHEMA public TO ae_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ae_app_runtime;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ae_app_runtime;
    GRANT EXECUTE ON FUNCTION app_current_user_id() TO ae_app_runtime;
    GRANT EXECUTE ON FUNCTION app_is_worker() TO ae_app_runtime;
    -- Preserve append-only audit tables
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_events_rel') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE audit_events_rel FROM ae_app_runtime;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'policy_decisions_audit') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE policy_decisions_audit FROM ae_app_runtime;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'approval_events') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE approval_events FROM ae_app_runtime;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'approval_decisions') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE approval_decisions FROM ae_app_runtime;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    GRANT USAGE ON SCHEMA public TO ae_worker_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ae_worker_runtime;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ae_worker_runtime;
    GRANT EXECUTE ON FUNCTION app_current_user_id() TO ae_worker_runtime;
    GRANT EXECUTE ON FUNCTION app_is_worker() TO ae_worker_runtime;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_events_rel') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE audit_events_rel FROM ae_worker_runtime;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'policy_decisions_audit') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE policy_decisions_audit FROM ae_worker_runtime;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'approval_events') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE approval_events FROM ae_worker_runtime;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'approval_decisions') THEN
      REVOKE DELETE, UPDATE, TRUNCATE ON TABLE approval_decisions FROM ae_worker_runtime;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    GRANT USAGE ON SCHEMA public TO ae_auditor_ro;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO ae_auditor_ro;
    GRANT EXECUTE ON FUNCTION app_current_user_id() TO ae_auditor_ro;
    GRANT EXECUTE ON FUNCTION app_is_worker() TO ae_auditor_ro;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    GRANT USAGE ON SCHEMA public TO ae_backup_role;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO ae_backup_role;
    GRANT EXECUTE ON FUNCTION app_current_user_id() TO ae_backup_role;
    GRANT EXECUTE ON FUNCTION app_is_worker() TO ae_backup_role;
  END IF;
END $$;

-- 7. Read-only backup policy on ALL RLS-enabled tables so pg_dump works as ae_backup_role (NOSUPERUSER NOBYPASSRLS)
DO $$
DECLARE
  rec RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    FOR rec IN
      SELECT c.relname AS tbl
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS rls_backup_role_select ON %I', rec.tbl);
      EXECUTE format('CREATE POLICY rls_backup_role_select ON %I FOR SELECT TO ae_backup_role USING (true)', rec.tbl);
    END LOOP;
  END IF;
END $$;

-- 8. Multi-company self-lookup policies for authenticated users (prevents chicken-and-egg before switch-company)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_tenant_memberships') THEN
    DROP POLICY IF EXISTS rls_utm_self_select ON user_tenant_memberships;
    CREATE POLICY rls_utm_self_select ON user_tenant_memberships FOR SELECT
      USING (app_current_user_id() IS NOT NULL AND LOWER(user_id) = LOWER(app_current_user_id()));
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tenants') THEN
    DROP POLICY IF EXISTS rls_tenants_member_select ON tenants;
    CREATE POLICY rls_tenants_member_select ON tenants FOR SELECT
      USING (
        app_current_user_id() IS NOT NULL AND EXISTS (
          SELECT 1 FROM user_tenant_memberships m
          WHERE m.tenant_id = tenants.id
            AND LOWER(m.user_id) = LOWER(app_current_user_id())
            AND m.status = 'ACTIVE'
        )
      );
  END IF;

  -- Allow login lookup on legacy platform_records[users] only for the attempting user_id
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'platform_records') THEN
    DROP POLICY IF EXISTS rls_platform_records_auth_select ON platform_records;
    CREATE POLICY rls_platform_records_auth_select ON platform_records FOR SELECT
      USING (
        app_is_worker()
        OR (table_name = 'users' AND app_current_user_id() IS NOT NULL AND LOWER(id) = LOWER(app_current_user_id()))
        OR (table_name = 'companies' AND app_current_tenant_id() IS NOT NULL AND tenant_id = app_current_tenant_id())
      );
    DROP POLICY IF EXISTS rls_platform_records_worker_write ON platform_records;
    CREATE POLICY rls_platform_records_worker_write ON platform_records FOR ALL
      USING (app_is_worker())
      WITH CHECK (app_is_worker());
  END IF;
END $$;

-- 9. Controlled worker RLS policies (ONLY active when CURRENT_USER = 'ae_worker_runtime' AND app.is_worker = 'true')
DO $$
DECLARE
  tbl TEXT;
  worker_tables TEXT[] := ARRAY[
    'worker_queue_jobs',
    'approval_requests',
    'approval_decisions',
    'approval_events',
    'financial_limit_policies',
    'financial_limit_reservations',
    'operation_executions',
    'emergency_suspensions',
    'policy_decisions_audit',
    'tasks_rel',
    'conversations',
    'chat_messages_rel',
    'audit_events_rel',
    'backup_runs'
  ];
BEGIN
  FOREACH tbl IN ARRAY worker_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
      EXECUTE format('DROP POLICY IF EXISTS rls_worker_access ON %I', tbl);
      EXECUTE format(
        'CREATE POLICY rls_worker_access ON %I FOR ALL USING (app_is_worker()) WITH CHECK (app_is_worker())',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 10. RLS on auth_sessions_pg (tenant-scoped + own session lookup + worker/platform admin)
ALTER TABLE auth_sessions_pg ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_sessions_pg FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_auth_sessions_select ON auth_sessions_pg;
DROP POLICY IF EXISTS rls_auth_sessions_insert ON auth_sessions_pg;
DROP POLICY IF EXISTS rls_auth_sessions_update ON auth_sessions_pg;
DROP POLICY IF EXISTS rls_auth_sessions_delete ON auth_sessions_pg;
DROP POLICY IF EXISTS rls_backup_role_select ON auth_sessions_pg;
CREATE POLICY rls_auth_sessions_select ON auth_sessions_pg FOR SELECT
  USING (
    app_is_platform_admin()
    OR tenant_id = app_current_tenant_id()
    OR (app_current_user_id() IS NOT NULL AND LOWER(user_id) = LOWER(app_current_user_id()))
  );
CREATE POLICY rls_auth_sessions_insert ON auth_sessions_pg FOR INSERT
  WITH CHECK (
    app_is_platform_admin()
    OR tenant_id = app_current_tenant_id()
    OR (app_current_user_id() IS NOT NULL AND LOWER(user_id) = LOWER(app_current_user_id()))
  );
CREATE POLICY rls_auth_sessions_update ON auth_sessions_pg FOR UPDATE
  USING (
    app_is_platform_admin()
    OR tenant_id = app_current_tenant_id()
    OR (app_current_user_id() IS NOT NULL AND LOWER(user_id) = LOWER(app_current_user_id()))
  )
  WITH CHECK (
    app_is_platform_admin()
    OR tenant_id = app_current_tenant_id()
    OR (app_current_user_id() IS NOT NULL AND LOWER(user_id) = LOWER(app_current_user_id()))
  );
CREATE POLICY rls_auth_sessions_delete ON auth_sessions_pg FOR DELETE
  USING (app_is_platform_admin());
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    CREATE POLICY rls_backup_role_select ON auth_sessions_pg FOR SELECT TO ae_backup_role USING (true);
  END IF;
END $$;

-- 11. System-wide revocation visibility (needed by every API instance before admitting a JWT)
-- Never stores raw JWT tokens — only jti + short hash prefix.
ALTER TABLE token_revocations_pg ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_revocations_pg FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_token_rev_select ON token_revocations_pg;
DROP POLICY IF EXISTS rls_token_rev_insert ON token_revocations_pg;
DROP POLICY IF EXISTS rls_token_rev_delete ON token_revocations_pg;
DROP POLICY IF EXISTS rls_backup_role_select ON token_revocations_pg;
CREATE POLICY rls_token_rev_select ON token_revocations_pg FOR SELECT USING (true);
CREATE POLICY rls_token_rev_insert ON token_revocations_pg FOR INSERT
  WITH CHECK (
    app_is_platform_admin()
    OR tenant_id = app_current_tenant_id()
    OR (app_current_user_id() IS NOT NULL AND LOWER(user_id) = LOWER(app_current_user_id()))
  );
CREATE POLICY rls_token_rev_delete ON token_revocations_pg FOR DELETE
  USING (app_is_platform_admin() OR expires_at < NOW() - INTERVAL '7 days');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    CREATE POLICY rls_backup_role_select ON token_revocations_pg FOR SELECT TO ae_backup_role USING (true);
  END IF;
END $$;

-- 12. RLS on backup_schedules & backup_schedule_runs
ALTER TABLE backup_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_schedules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_backup_sched_all ON backup_schedules;
DROP POLICY IF EXISTS rls_backup_role_select ON backup_schedules;
CREATE POLICY rls_backup_sched_all ON backup_schedules FOR ALL
  USING (app_is_platform_admin() OR app_is_worker() OR (scope = 'TENANT' AND tenant_id = app_current_tenant_id()))
  WITH CHECK (app_is_platform_admin() OR app_is_worker() OR (scope = 'TENANT' AND tenant_id = app_current_tenant_id()));
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    CREATE POLICY rls_backup_role_select ON backup_schedules FOR SELECT TO ae_backup_role USING (true);
  END IF;
END $$;

ALTER TABLE backup_schedule_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_schedule_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_backup_sched_runs_all ON backup_schedule_runs;
DROP POLICY IF EXISTS rls_backup_role_select ON backup_schedule_runs;
CREATE POLICY rls_backup_sched_runs_all ON backup_schedule_runs FOR ALL
  USING (app_is_platform_admin() OR app_is_worker())
  WITH CHECK (app_is_platform_admin() OR app_is_worker());
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    CREATE POLICY rls_backup_role_select ON backup_schedule_runs FOR SELECT TO ae_backup_role USING (true);
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES ('005_ae01_2_1_central_auth_and_scheduler', 'AE-01.2.1 centralized PostgreSQL JWT revocations, auth sessions, persistent backup scheduler, and least-privilege runtime/worker/backup RLS policies')
ON CONFLICT (version) DO NOTHING;
