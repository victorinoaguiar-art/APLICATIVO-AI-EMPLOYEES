-- AE-01.2 Rollback migration: 004_ae01_2_rls_and_roles (DOWN)
-- Removes RLS policies & disables RLS cleanly. Preserves roles if owned elsewhere.

DO $$
DECLARE
  tbl TEXT;
  all_tables TEXT[] := ARRAY[
    'tenants',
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
    'emergency_suspensions',
    'operation_executions',
    'policy_decisions_audit',
    'employee_autonomy_configs',
    'worker_queue_jobs',
    'backup_runs',
    'platform_records'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_select ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_insert ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_update ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation_delete ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenants_select ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenants_insert ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenants_update ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_tenants_delete ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_em_susp_select ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_em_susp_insert ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_em_susp_update ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_em_susp_delete ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_backup_runs_select ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_backup_runs_insert ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_backup_runs_update ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_backup_runs_delete ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_platform_records_select ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_platform_records_insert ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_platform_records_update ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS rls_platform_records_delete ON %I', tbl);
      EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS app_current_tenant_id();
DROP FUNCTION IF EXISTS app_is_platform_admin();

DELETE FROM schema_migrations WHERE version = '004_ae01_2_rls_and_roles';
