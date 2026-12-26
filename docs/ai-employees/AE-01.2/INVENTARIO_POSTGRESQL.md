# Inventário da Estrutura PostgreSQL e Outras Camadas de Persistência — AE-01.2

## Tabelas PostgreSQL (Estado Final Pós-004)
- **Pré-existentes:** `platform_records` (28 tabelas lógicas JSONB), `001_ae01_1_operational_security` (13 tabelas), `002_ae01_1_1_worker_queue` (`worker_queue_jobs`).
- **Adicionadas em AE-01.2 (`003`):** 16 tabelas relacionais dedicadas + coluna `platform_records.tenant_id` indexada.
- **Funções & Roles (`004`):** `app_current_tenant_id()`, `app_is_platform_admin()`, `ae_app_runtime`, `ae_worker_runtime`, `ae_auditor_ro`, `ae_backup_role`.

## Outros Armazenamentos Identificados e Classificados (A–F)
| Componente | Tecnologia | Classificação | Observação |
|---|---|---|---|
| `packages/shared/src/db/dbDriver.ts` | PostgreSQL `pg.Pool` | A. Fonte oficial | Primário em produção |
| `packages/shared/src/db/dbDriver.ts` | SQLite WAL (`node:sqlite`) | E. Compatibilidade/dev | Fallback apenas sem `DATABASE_URL` |
| `packages/shared/src/server/tokenService.ts` | SQLite `auth_identity.db` | F. Dependência a consolidar | Migrar revogações/sessões para PG em AE-08 |
| `DatabaseDriver.inMemoryStore` | RAM `Map` | B. Cache local | Sincronizado a partir do PG |
| `ConnectorRegistry` / `WorkContractRegistry` | RAM `Map` | B. Registo estático | Definições de código |
| `apps/web/lib/apiClient.ts` | `localStorage` (`ai_employee_api_token`) | C. Estado temporário UI | Apenas token JWT de sessão |
