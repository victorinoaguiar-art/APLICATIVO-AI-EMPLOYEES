# Manual de Backup — Administrador

1. Verificar variáveis de ambiente: `DATABASE_URL`, `BACKUP_ROOT_DIR`, `DOCUMENT_STORAGE_DIR`, `BACKUP_ENCRYPTION_KEY`.
2. Executar manualmente via CLI: `node scripts/ae01-2/run-backup.mjs` ou pela interface **Dados, Backups & Recuperação** (`SUPER_ADMIN`).
3. Confirmar estado **`BACKUP_COMPLETO`** e contagem de documentos verificados `X/X`.
4. Se o estado for **`BACKUP_PARCIAL`**, consultar `error_message` e repor o documento ausente antes de considerar o backup válido.
5. O lock `pg_try_advisory_lock(918273645)` impede backups simultâneos acidentais.
