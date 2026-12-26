-- AE-01.2.1 Rollback (DOWN)
-- Migration: 005_ae01_2_1_central_auth_and_scheduler

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT c.relname AS tbl
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS rls_backup_role_select ON %I', rec.tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_worker_access ON %I', rec.tbl);
  END LOOP;
END $$;

DROP POLICY IF EXISTS rls_utm_self_select ON user_tenant_memberships;
DROP POLICY IF EXISTS rls_tenants_member_select ON tenants;
DROP POLICY IF EXISTS rls_platform_records_auth_select ON platform_records;
DROP POLICY IF EXISTS rls_platform_records_worker_write ON platform_records;

DROP TABLE IF EXISTS backup_schedule_runs;
DROP TABLE IF EXISTS backup_schedules;
DROP TABLE IF EXISTS auth_sessions_pg;
DROP TABLE IF EXISTS token_revocations_pg;

DROP FUNCTION IF EXISTS app_is_worker();
DROP FUNCTION IF EXISTS app_current_user_id();

DELETE FROM schema_migrations WHERE version = '005_ae01_2_1_central_auth_and_scheduler';
