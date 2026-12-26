# Manual de Restauro em Ambiente Isolado — Administrador

> **Atenção:** o restauro destrutivo em produção está bloqueado na interface web (`403 DESTRUCTIVE_RESTORE_FORBIDDEN`).

1. Preparar uma **segunda base de dados PostgreSQL isolada** (nome terminado em `_test` ou `_restore_verify`) e um directório de armazenamento separado.
2. Definir `RESTORE_BACKUP_DIR`, `RESTORE_DOCS_DIR`, `RESTORE_PG_DATABASE`, `BACKUP_ENCRYPTION_KEY` e `ALLOW_ISOLATED_TEST_RESTORE=true`.
3. Executar: `node scripts/ae01-2/run-restore.mjs`.
4. Iniciar uma instância da API apontada exclusivamente ao destino restaurado.
5. Confirmar empresas, utilizadores, documentos (SHA-256), saldos financeiros AOA, aprovações pendentes, suspensões activas e auditoria.
