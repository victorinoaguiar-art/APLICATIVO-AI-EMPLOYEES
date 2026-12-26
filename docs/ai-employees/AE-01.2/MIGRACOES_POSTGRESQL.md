# Migrações Versionadas PostgreSQL

1. `001_ae01_1_operational_security` — 13 tabelas de segurança operacional.
2. `002_ae01_1_1_worker_queue` — `worker_queue_jobs`.
3. `003_ae01_2_relational_core` — 16 tabelas relacionais + `platform_records.tenant_id`.
4. `004_ae01_2_rls_and_roles` — Funções RLS, 4 roles de privilégio mínimo e `FORCE ROW LEVEL SECURITY`.
- Idempotência verificada em `D02`. Rollback `004.down + 003.down` testado em BD descartável `ae_rollback_test`.
