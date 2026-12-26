# Matriz de Identidades Operacionais PostgreSQL

| Identidade | Papel | `rolsuper` | `rolbypassrls` | Escrita | Políticas RLS |
| --- | --- | --- | --- | --- | --- |
| `ae_app_runtime` | API HTTP operacional | `false` | `false` | SELECT/INSERT/UPDATE/DELETE (append-only auditoria) | Aplicadas via AsyncLocalStorage (`SET LOCAL`) |
| `ae_worker_runtime` | Trabalhador em segundo plano | `false` | `false` | SELECT/INSERT/UPDATE/DELETE controlado | `app_is_worker()` + `tenant_id` do job |
| `ae_auditor_ro` | Auditoria apenas leitura | `false` | `false` | Bloqueada (READ-ONLY) | Fail-closed (0 linhas sem contexto) |
| `ae_backup_role` | Extracção `pg_dump` | `false` | `false` | Bloqueada (READ-ONLY) | `rls_backup_role_select` + `--enable-row-security` |
