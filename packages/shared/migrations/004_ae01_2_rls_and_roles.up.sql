-- AE-01.2 Native PostgreSQL Row-Level Security (RLS) & Least-Privilege Runtime Roles
-- Migration: 004_ae01_2_rls_and_roles (UP)
-- Reversible via 004_ae01_2_rls_and_roles.down.sql
-- No hardcoded passwords in SQL: runtime login credentials are provisioned externally by environment secrets.

CREATE OR REPLACE FUNCTION app_current_tenant_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '');
$$;

CREATE OR REPLACE FUNCTION app_is_platform_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT COALESCE(current_setting('app.is_platform_admin', true), 'false') = 'true';
$$;

-- Create dedicated least-privilege roles (idempotent; NOLOGIN by default until env configures credentials)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    CREATE ROLE ae_app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    CREATE ROLE ae_worker_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    CREATE ROLE ae_auditor_ro NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    CREATE ROLE ae_backup_role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

-- Schema & table privileges
GRANT USAGE ON SCHEMA public TO ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ae_app_runtime, ae_worker_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ae_auditor_ro, ae_backup_role;
GRANT EXECUTE ON FUNCTION app_current_tenant_id() TO ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role;
GRANT EXECUTE ON FUNCTION app_is_platform_admin() TO ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role;

-- Append-only enforcement on audit tables for runtime & worker roles
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_events_rel') THEN
    REVOKE DELETE, UPDATE, TRUNCATE ON TABLE audit_events_rel FROM ae_app_runtime, ae_worker_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'policy_decisions_audit') THEN
    REVOKE DELETE, UPDATE, TRUNCATE ON TABLE policy_decisions_audit FROM ae_app_runtime, ae_worker_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'approval_events') THEN
    REVOKE DELETE, UPDATE, TRUNCATE ON TABLE approval_events FROM ae_app_runtime, ae_worker_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'approval_decisions') THEN
    REVOKE DELETE, UPDATE, TRUNCATE ON TABLE approval_decisions FROM ae_app_runtime, ae_worker_runtime;
  END IF;
END $$;

-- Helper procedure to apply strict fail-closed tenant RLS policy on a table with tenant_id column
DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'user_tenant_memberships',
    'departments',
    'hired_employees',
    'conversations',
    'chat_messages_rel',
    'tasks_rel',
    'task_steps',
    'documents',
    'document_versions',
    'audit_events_rel',
    'approval_policies',
    'approval_requests',
    'approval_decisions',
    'approval_events',
    'approval_delegations',
    'financial_limit_policies',
    'financial_limit_reservations',
    'fx_conversion_policies',
    'operation_executions',
    'policy_decisions_audit',
    'employee_autonomy_configs',
    'worker_queue_jobs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_select ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_insert ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_update ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_delete ON %I', tbl);

      EXECUTE format(
        'CREATE POLICY rls_tenant_isolation_select ON %I FOR SELECT USING (app_is_platform_admin() OR tenant_id = app_current_tenant_id())',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY rls_tenant_isolation_insert ON %I FOR INSERT WITH CHECK (app_is_platform_admin() OR tenant_id = app_current_tenant_id())',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY rls_tenant_isolation_update ON %I FOR UPDATE USING (app_is_platform_admin() OR tenant_id = app_current_tenant_id()) WITH CHECK (app_is_platform_admin() OR tenant_id = app_current_tenant_id())',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY rls_tenant_isolation_delete ON %I FOR DELETE USING (app_is_platform_admin() OR tenant_id = app_current_tenant_id())',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- tenants table uses column `id` instead of `tenant_id`
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenants_select ON tenants;
DROP POLICY IF EXISTS rls_tenants_insert ON tenants;
DROP POLICY IF EXISTS rls_tenants_update ON tenants;
DROP POLICY IF EXISTS rls_tenants_delete ON tenants;
CREATE POLICY rls_tenants_select ON tenants FOR SELECT USING (app_is_platform_admin() OR id = app_current_tenant_id());
CREATE POLICY rls_tenants_insert ON tenants FOR INSERT WITH CHECK (app_is_platform_admin() OR id = app_current_tenant_id());
CREATE POLICY rls_tenants_update ON tenants FOR UPDATE USING (app_is_platform_admin() OR id = app_current_tenant_id()) WITH CHECK (app_is_platform_admin() OR id = app_current_tenant_id());
CREATE POLICY rls_tenants_delete ON tenants FOR DELETE USING (app_is_platform_admin());

-- emergency_suspensions: tenant sees own suspensions + PLATFORM global suspensions (read-only for non-platform admins)
ALTER TABLE emergency_suspensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_suspensions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_em_susp_select ON emergency_suspensions;
DROP POLICY IF EXISTS rls_em_susp_insert ON emergency_suspensions;
DROP POLICY IF EXISTS rls_em_susp_update ON emergency_suspensions;
DROP POLICY IF EXISTS rls_em_susp_delete ON emergency_suspensions;
CREATE POLICY rls_em_susp_select ON emergency_suspensions FOR SELECT
  USING (app_is_platform_admin() OR scope = 'PLATFORM' OR tenant_id = app_current_tenant_id());
CREATE POLICY rls_em_susp_insert ON emergency_suspensions FOR INSERT
  WITH CHECK (app_is_platform_admin() OR (scope <> 'PLATFORM' AND tenant_id = app_current_tenant_id()));
CREATE POLICY rls_em_susp_update ON emergency_suspensions FOR UPDATE
  USING (app_is_platform_admin() OR (scope <> 'PLATFORM' AND tenant_id = app_current_tenant_id()))
  WITH CHECK (app_is_platform_admin() OR (scope <> 'PLATFORM' AND tenant_id = app_current_tenant_id()));
CREATE POLICY rls_em_susp_delete ON emergency_suspensions FOR DELETE
  USING (app_is_platform_admin());

-- backup_runs: PLATFORM backups restricted to platform admins only; TENANT backups restricted to owning tenant
ALTER TABLE backup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_backup_runs_select ON backup_runs;
DROP POLICY IF EXISTS rls_backup_runs_insert ON backup_runs;
DROP POLICY IF EXISTS rls_backup_runs_update ON backup_runs;
DROP POLICY IF EXISTS rls_backup_runs_delete ON backup_runs;
CREATE POLICY rls_backup_runs_select ON backup_runs FOR SELECT
  USING (app_is_platform_admin() OR (scope = 'TENANT' AND tenant_id = app_current_tenant_id()));
CREATE POLICY rls_backup_runs_insert ON backup_runs FOR INSERT
  WITH CHECK (app_is_platform_admin() OR (scope = 'TENANT' AND tenant_id = app_current_tenant_id()));
CREATE POLICY rls_backup_runs_update ON backup_runs FOR UPDATE
  USING (app_is_platform_admin() OR (scope = 'TENANT' AND tenant_id = app_current_tenant_id()))
  WITH CHECK (app_is_platform_admin() OR (scope = 'TENANT' AND tenant_id = app_current_tenant_id()));
CREATE POLICY rls_backup_runs_delete ON backup_runs FOR DELETE
  USING (app_is_platform_admin());

-- platform_records legacy JSONB table: fail-closed RLS by tenant_id column
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'platform_records') THEN
    ALTER TABLE platform_records ENABLE ROW LEVEL SECURITY;
    ALTER TABLE platform_records FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS rls_platform_records_select ON platform_records;
    DROP POLICY IF EXISTS rls_platform_records_insert ON platform_records;
    DROP POLICY IF EXISTS rls_platform_records_update ON platform_records;
    DROP POLICY IF EXISTS rls_platform_records_delete ON platform_records;
    CREATE POLICY rls_platform_records_select ON platform_records FOR SELECT
      USING (app_is_platform_admin() OR tenant_id = app_current_tenant_id());
    CREATE POLICY rls_platform_records_insert ON platform_records FOR INSERT
      WITH CHECK (app_is_platform_admin() OR tenant_id = app_current_tenant_id());
    CREATE POLICY rls_platform_records_update ON platform_records FOR UPDATE
      USING (app_is_platform_admin() OR tenant_id = app_current_tenant_id())
      WITH CHECK (app_is_platform_admin() OR tenant_id = app_current_tenant_id());
    CREATE POLICY rls_platform_records_delete ON platform_records FOR DELETE
      USING (app_is_platform_admin() OR tenant_id = app_current_tenant_id());
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES ('004_ae01_2_rls_and_roles', 'AE-01.2 native PostgreSQL RLS (FORCE) and least-privilege roles (ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role)')
ON CONFLICT (version) DO NOTHING;
