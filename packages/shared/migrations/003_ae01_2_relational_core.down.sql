-- AE-01.2 Rollback migration: 003_ae01_2_relational_core (DOWN)
-- Safely reverses 003 tables in dependency order without touching 001/002 or platform_records data.

DROP TABLE IF EXISTS data_migration_reconciliations;
DROP TABLE IF EXISTS restore_verifications;
DROP TABLE IF EXISTS backup_retention_policies;
DROP TABLE IF EXISTS backup_runs;
DROP TABLE IF EXISTS audit_events_rel;
DROP TABLE IF EXISTS document_versions;
DROP TABLE IF EXISTS documents;
DROP TABLE IF EXISTS task_steps;
DROP TABLE IF EXISTS tasks_rel;
DROP TABLE IF EXISTS chat_messages_rel;
DROP TABLE IF EXISTS conversations;
DROP TABLE IF EXISTS hired_employees;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS user_tenant_memberships;
DROP TABLE IF EXISTS users_rel;
DROP TABLE IF EXISTS tenants;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'platform_records') THEN
    DROP INDEX IF EXISTS idx_platform_records_table_tenant;
    ALTER TABLE platform_records DROP COLUMN IF EXISTS tenant_id;
  END IF;
END $$;

DELETE FROM schema_migrations WHERE version = '003_ae01_2_relational_core';
