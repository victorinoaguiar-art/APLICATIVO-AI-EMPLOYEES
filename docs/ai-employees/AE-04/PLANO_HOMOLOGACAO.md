# Plano de Homologação — Hetzner / Coolify / Caddy (§27)

1. Provisionar ambiente staging isolado com PostgreSQL 16 e roles mínimos (`ae_app_runtime`, `ae_worker_runtime`, `ae_auditor_ro`, `ae_backup_role`).
2. Aplicar migrações `001–010` via `run-migrations.mjs`.
3. Configurar HTTPS Caddy, backups remotos S3/WAL/PITR e credenciais sandbox oficiais (M365, Google, WhatsApp, EMIS/Stripe).
4. Validar smoke tests e carga controlada antes do piloto.