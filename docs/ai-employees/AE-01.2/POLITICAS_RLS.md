# Políticas de Row-Level Security (RLS) do PostgreSQL — AE-01.2

- Aplicadas via `packages/shared/migrations/004_ae01_2_rls_and_roles.up.sql` com `ENABLE` e `FORCE ROW LEVEL SECURITY`.
- **Roles separadas:** `ae_app_runtime`, `ae_worker_runtime`, `ae_auditor_ro`, `ae_backup_role` (todas `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`).
- **Regra fail-closed:** `app_is_platform_admin() OR tenant_id = app_current_tenant_id()`. Sem contexto → **0 linhas em SELECT** e erro `42501` em escrita.
- **Imutabilidade:** `REVOKE DELETE, UPDATE, TRUNCATE` em `audit_events_rel`, `policy_decisions_audit`, `approval_events` e `approval_decisions` para roles runtime/worker.
- **Excepções documentadas:** `schema_migrations`, `users_rel` (identidade global de login), `emergency_suspensions` (leitura inclui `scope = 'PLATFORM'`), `backup_runs` (`PLATFORM` apenas para `app_is_platform_admin()`).
