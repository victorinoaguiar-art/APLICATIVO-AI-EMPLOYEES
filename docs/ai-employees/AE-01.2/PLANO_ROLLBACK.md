# Plano de Rollback (Ambiente Isolado / Futuro Deploy)

1. Em caso de falha na aplicação das migrações `003`/`004`: executar `004_ae01_2_rls_and_roles.down.sql` seguido de `003_ae01_2_relational_core.down.sql`.
2. `platform_records`, `001` e `002` permanecem integralmente preservadas durante o rollback.
3. Em caso de corrupção grave: restaurar o último `BACKUP_COMPLETO` verificado via `scripts/ae01-2/run-restore.mjs` num ambiente limpo e validar reconciliação antes de redireccionar tráfego.
