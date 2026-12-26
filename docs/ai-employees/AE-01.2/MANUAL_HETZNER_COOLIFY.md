# Manual de Preparação para Hetzner Cloud / Coolify / Caddy (SEM EXECUÇÃO NESTE PROMPT)

1. **PostgreSQL 16** com volume persistente dedicado (`/var/lib/postgresql/data`).
2. **Roles:** provisionar credencial forte em `ae_app_runtime` (não-superuser) para a API e manter `ae_admin` apenas para migrações.
3. **Variáveis de ambiente:** `DATABASE_URL`, `BACKUP_ROOT_DIR`, `DOCUMENT_STORAGE_DIR`, `BACKUP_ENCRYPTION_KEY` (guardada fora do servidor em cofre seguro).
4. **Sequência futura controlada:** verificações prévias → backup integral → verificação de integridade → migração em staging → reconciliação → deploy controlado → verificação de `/api/v1/health` → rollback imediato se qualquer verificação falhar.
5. **RPO ≤ 15 min:** configurar WAL archiving (pgBackRest / WAL-G) para bucket externo S3/B2 antes de declarar objectivo atingido.
