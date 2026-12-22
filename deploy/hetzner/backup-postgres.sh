#!/usr/bin/env bash
set -euo pipefail

# Daily PostgreSQL backup script for Hetzner standalone Docker Compose deployment
# Suggested crontab (03:00 UTC daily):
#   0 3 * * * cd /opt/ai-employees && ./deploy/hetzner/backup-postgres.sh >> /var/log/ai-employees-backup.log 2>&1

BACKUP_DIR="${BACKUP_DIR:-/opt/backups/ai-employees}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
PG_USER="${POSTGRES_USER:-ai_employee}"
PG_DB="${POSTGRES_DB:-ai_employee_db}"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/ai_employee_db_${STAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

echo "[$(date -u +%FT%TZ)] Starting PostgreSQL backup -> ${OUT_FILE}"
docker compose -f "${COMPOSE_FILE}" exec -T postgres pg_dump -U "${PG_USER}" -d "${PG_DB}" --clean --if-exists | gzip > "${OUT_FILE}"
sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"

echo "[$(date -u +%FT%TZ)] Backup complete ($(du -h "${OUT_FILE}" | cut -f1)). Rotating backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f \( -name "*.sql.gz" -o -name "*.sha256" \) -mtime "+${RETENTION_DAYS}" -delete
echo "[$(date -u +%FT%TZ)] Done."
