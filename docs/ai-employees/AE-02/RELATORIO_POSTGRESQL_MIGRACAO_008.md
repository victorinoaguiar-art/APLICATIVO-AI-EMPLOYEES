# Relatório PostgreSQL — Migração 008 (AE-02)

- **Ficheiros:** `008_ae02_memory_learning_training_org_teams.{up,down}.sql`
- **Tabelas:** 18 tabelas relacionais com `FORCE ROW LEVEL SECURITY`.
- **Privilégios:** Testada ponta-a-ponta com `ae_app_runtime` (NOSUPERUSER, NOBYPASSRLS) e backup/restauro isolado com `ae_backup_role`.
- **Isolamento RLS:** Confirmado entre `marvine_teste_digital` e `empresa_isolada_beta` (0 fugas).
