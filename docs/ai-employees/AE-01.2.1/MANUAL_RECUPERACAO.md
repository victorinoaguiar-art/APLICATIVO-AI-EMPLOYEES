# Manual Operacional de Backup e Recuperação (AE-01.2.1)

1. Confirmar integridade do backup via `POST /api/v1/data-admin/backups/:id/verify` ou script local.
2. Nunca executar restauro destrutivo sobre a base de dados de produção.
3. Preparar contentor/base isolada `*_test` ou `*_restore_verify`.
4. Provisionar os 4 perfis globais (`ae_app_runtime`, `ae_worker_runtime`, `ae_auditor_ro`, `ae_backup_role`).
5. Restaurar via `restoreBackupToIsolatedTarget` e reaplicar grants da migração `005`.
6. Validar contagens, SHA-256 dos documentos e reconciliação financeira AOA antes de promover qualquer serviço.
