# Changelog — AE-01.2.1

- Migração `005_ae01_2_1_central_auth_and_scheduler` (revogações centralizadas, sessões, agendador de backups e políticas RLS para `ae_worker_runtime` e `ae_backup_role`).
- Proxy transaccional RLS `AsyncLocalStorage` (`rlsPoolProxy.ts`).
- `pgAuthRevocationService.ts` eliminando dependência operacional de SQLite para revogações.
- `backupSchedulerService.ts` (B01–B10) e `documentRoutes.ts` (download autorizado).
- `financialOrderParser.ts` + execução automática única pós-aprovação na UI.
- Workflow CI alargado a PRs encadeados (`audit/**`, `fix/**`, `feat/**`).
- Suite `evidence-validator.mjs` e `test-generator-integrity.mjs`.
