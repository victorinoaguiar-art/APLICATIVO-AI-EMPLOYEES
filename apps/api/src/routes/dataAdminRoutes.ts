import * as path from 'node:path';
import { Router } from 'express';
import { DatabaseDriver, safeUUID } from '@ai-employee/shared';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { ensureSecurityControlReady, getSecurityControlServices } from './securityControlRoutes.js';
import { runBackup, verifyAndUpdateBackupRun, recoverInterruptedBackups } from '../services/backupRecoveryService.js';
import {
  listBackupSchedules,
  listScheduleRuns,
  upsertBackupSchedule,
  executeScheduleTick
} from '../services/backupSchedulerService.js';

function isPlatformAdminRole(roles: string[]): boolean {
  return roles.includes('SUPER_ADMIN') || roles.includes('PLATFORM_ADMIN');
}

function isTenantAdminRole(roles: string[]): boolean {
  return isPlatformAdminRole(roles) || roles.includes('ADMIN');
}

function computeNextDailyRunLuanda(): string {
  const now = new Date();
  // 02:00 Africa/Luanda (UTC+1) = 01:00 UTC
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 1, 0, 0));
  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString();
}

export function createDataAdminRouter(): Router {
  const router = Router();

  const requirePg = async (_req: any, res: any): Promise<boolean> => {
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) {
      res.status(503).json({
        error: 'POSTGRES_UNAVAILABLE: Administração de dados exige PostgreSQL activo.',
        code: 'OPERATIONAL_PERSISTENCE_REQUIRED'
      });
      return false;
    }
    try {
      await ensureSecurityControlReady();
      return true;
    } catch (err) {
      res.status(503).json({ error: err instanceof Error ? err.message : 'Falha PostgreSQL.' });
      return false;
    }
  };

  // A–K Overview (scoped by RBAC: local tenant admin sees ONLY own company readiness, never global dumps)
  router.get('/api/v1/data-admin/overview', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isTenantAdminRole(roles)) {
      return res.status(403).json({ error: 'FORBIDDEN: Requer perfil ADMIN ou SUPER_ADMIN.' });
    }
    const platformAdmin = isPlatformAdminRole(roles);
    const tenantId = getAuthenticatedTenantId(req);
    const { pool } = getSecurityControlServices();
    const dbHealth = await DatabaseDriver.getInstance().healthCheck();

    const pgVerRes = await pool!.query(`SELECT version() AS ver, current_database() AS db_name, pg_database_size(current_database())::bigint AS db_bytes`);
    const migRes = await pool!.query(`SELECT version, description, applied_at FROM schema_migrations ORDER BY version ASC`);
    const rlsRes = await pool!.query(
      `SELECT COUNT(*)::int AS cnt FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true`
    );
    const retRes = await pool!.query(`SELECT * FROM backup_retention_policies WHERE id = 'policy_platform_default' LIMIT 1`).catch(() => ({ rows: [] }));

    if (!platformAdmin) {
      // Strict isolation for local tenant admin: own tenant document storage & readiness ONLY
      const [docsRes, tasksRes, apprRes, latestBackup] = await Promise.all([
        pool!.query(`SELECT COUNT(*)::int AS cnt, COALESCE(SUM(size_bytes),0)::bigint AS bytes FROM documents WHERE tenant_id = $1`, [tenantId]).catch(() => ({ rows: [{ cnt: 0, bytes: '0' }] })),
        pool!.query(`SELECT COUNT(*)::int AS cnt FROM tasks_rel WHERE tenant_id = $1`, [tenantId]).catch(() => ({ rows: [{ cnt: 0 }] })),
        pool!.query(`SELECT COUNT(*)::int AS cnt FROM approval_requests WHERE tenant_id = $1`, [tenantId]).catch(() => ({ rows: [{ cnt: 0 }] })),
        pool!.query(`SELECT status, completed_at FROM backup_runs WHERE scope = 'TENANT' AND tenant_id = $1 ORDER BY started_at DESC LIMIT 1`, [tenantId]).catch(() => ({ rows: [] }))
      ]);

      return res.json({
        scope: 'TENANT',
        tenantId,
        database: {
          ok: dbHealth.ok,
          mode: dbHealth.mode,
          latencyMs: dbHealth.latencyMs,
          rlsEnabledTables: Number(rlsRes.rows[0]?.cnt || 0)
        },
        storage: {
          tenantDocumentsCount: Number(docsRes.rows[0]?.cnt || 0),
          tenantDocumentsBytes: Number(docsRes.rows[0]?.bytes || 0),
          tenantTasksCount: Number(tasksRes.rows[0]?.cnt || 0),
          tenantApprovalsCount: Number(apprRes.rows[0]?.cnt || 0)
        },
        lastBackup: latestBackup.rows[0] || null,
        nextScheduledBackupUtc: computeNextDailyRunLuanda(),
        retention: retRes.rows[0] || null,
        migrations: migRes.rows,
        rpoRto: {
          targetRpoMinutes: Number(retRes.rows[0]?.rpo_target_minutes || 15),
          targetRtoMinutes: Number(retRes.rows[0]?.rto_target_minutes || 60),
          implementedRpoNote: 'Backup completo diário agendável (sem WAL/PITR contínuo em produção; RPO de 15 min NÃO atingido sem arquivamento WAL).',
          destructiveRestoreDisabled: true
        },
        alerts: []
      });
    }

    const [backupsRes, restoresRes, docsAllRes] = await Promise.all([
      pool!.query(`SELECT * FROM backup_runs ORDER BY started_at DESC LIMIT 20`).catch(() => ({ rows: [] })),
      pool!.query(`SELECT * FROM restore_verifications ORDER BY verified_at DESC LIMIT 10`).catch(() => ({ rows: [] })),
      pool!.query(`SELECT COUNT(*)::int AS cnt, COALESCE(SUM(size_bytes),0)::bigint AS bytes FROM documents`).catch(() => ({ rows: [{ cnt: 0, bytes: '0' }] }))
    ]);

    const backups = backupsRes.rows;
    const lastBackup = backups[0] || null;
    const lastRestore = restoresRes.rows[0] || null;
    const alerts: Array<{ severity: 'HIGH' | 'MEDIUM' | 'INFO'; message: string }> = [];
    if (!lastBackup) {
      alerts.push({ severity: 'HIGH', message: 'Nenhum backup completo registado neste ambiente.' });
    } else if (lastBackup.status === 'BACKUP_PARCIAL' || lastBackup.status === 'BACKUP_FALHOU') {
      alerts.push({ severity: 'HIGH', message: `Último backup encontra-se em estado ${lastBackup.status}.` });
    }
    if (!retRes.rows[0]?.remote_copy_enabled) {
      alerts.push({ severity: 'MEDIUM', message: 'Cópia externa (regra 3-2-1) ainda não está activada neste ambiente.' });
    }
    if (Number(retRes.rows[0]?.rpo_target_minutes || 15) <= 15) {
      alerts.push({ severity: 'INFO', message: 'Meta RPO de 15 min requer arquivamento contínuo de WAL/PITR em produção.' });
    }

    return res.json({
      scope: 'PLATFORM',
      database: {
        ok: dbHealth.ok,
        mode: dbHealth.mode,
        latencyMs: dbHealth.latencyMs,
        version: String(pgVerRes.rows[0]?.ver || ''),
        databaseName: String(pgVerRes.rows[0]?.db_name || ''),
        sizeBytes: Number(pgVerRes.rows[0]?.db_bytes || 0),
        rlsEnabledTables: Number(rlsRes.rows[0]?.cnt || 0)
      },
      storage: {
        documentsCount: Number(docsAllRes.rows[0]?.cnt || 0),
        documentsBytes: Number(docsAllRes.rows[0]?.bytes || 0),
        databaseBytes: Number(pgVerRes.rows[0]?.db_bytes || 0)
      },
      lastBackup,
      nextScheduledBackupUtc: computeNextDailyRunLuanda(),
      backupsCount: backups.length,
      lastRestore,
      restoresCount: restoresRes.rows.length,
      retention: retRes.rows[0] || null,
      migrations: migRes.rows,
      rpoRto: {
        targetRpoMinutes: Number(retRes.rows[0]?.rpo_target_minutes || 15),
        targetRtoMinutes: Number(retRes.rows[0]?.rto_target_minutes || 60),
        measuredRtoSeconds: lastRestore ? Number((Number(lastRestore.recovery_duration_ms || 0) / 1000).toFixed(2)) : null,
        implementedRpoNote: 'Backup completo diário agendável (sem WAL/PITR contínuo em produção; RPO de 15 min NÃO atingido sem arquivamento WAL).',
        destructiveRestoreDisabled: true
      },
      alerts
    });
  });

  // Backups list (PLATFORM_ADMIN only for full list; tenant admin gets 403 on full platform dumps)
  router.get('/api/v1/data-admin/backups', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) {
      return res.status(403).json({
        error: 'FORBIDDEN: Backups integrais da plataforma são exclusivos de administradores globais (SUPER_ADMIN).'
      });
    }
    const { pool } = getSecurityControlServices();
    const rows = await pool!.query(`SELECT * FROM backup_runs ORDER BY started_at DESC LIMIT 50`);
    return res.json({ count: rows.rows.length, backups: rows.rows });
  });

  // Trigger manual backup (SUPER_ADMIN only; audited; never runs destructive restore)
  router.post('/api/v1/data-admin/backups/run', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas SUPER_ADMIN pode disparar backups da plataforma.' });
    }
    const auth = (req as any).auth;
    const { pool } = getSecurityControlServices();
    const backupRootDir = process.env.BACKUP_ROOT_DIR || path.resolve(process.cwd(), 'data', 'backups');
    const documentStorageDir = process.env.DOCUMENT_STORAGE_DIR || path.resolve(process.cwd(), 'data', 'documents');

    try {
      const result = await runBackup(pool!, {
        backupRootDir,
        documentStorageDir,
        pgContainerName: process.env.BACKUP_PG_CONTAINER || undefined,
        pgHost: process.env.PGHOST || '127.0.0.1',
        pgPort: Number(process.env.PGPORT || 5432),
        pgUser: process.env.PGUSER || 'postgres',
        pgDatabase: process.env.PGDATABASE || 'postgres',
        pgPassword: process.env.PGPASSWORD || undefined,
        encryptionKeyHex: process.env.BACKUP_ENCRYPTION_KEY || undefined,
        triggerMode: 'MANUAL',
        triggeredBy: auth?.user_id || 'super_admin'
      });
      return res.status(201).json(result);
    } catch (err: any) {
      const msg = err?.message || 'Falha ao executar backup.';
      const status = msg.includes('BACKUP_ALREADY_RUNNING') ? 409 : 500;
      return res.status(status).json({ error: msg });
    }
  });

  // Verify backup integrity (SUPER_ADMIN only)
  router.post('/api/v1/data-admin/backups/:id/verify', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) {
      return res.status(403).json({ error: 'FORBIDDEN' });
    }
    const { pool } = getSecurityControlServices();
    try {
      const result = await verifyAndUpdateBackupRun(pool!, req.params.id);
      return res.json(result);
    } catch (err: any) {
      return res.status(404).json({ error: err?.message || 'Backup não encontrado.' });
    }
  });

  // Recover interrupted backups
  router.post('/api/v1/data-admin/backups/recover-interrupted', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const { pool } = getSecurityControlServices();
    const out = await recoverInterruptedBackups(pool!);
    return res.json(out);
  });

  // Restore history (read-only; destructive production restore is strictly disabled in UI/API)
  router.get('/api/v1/data-admin/restores', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const { pool } = getSecurityControlServices();
    const rows = await pool!.query(`SELECT * FROM restore_verifications ORDER BY verified_at DESC LIMIT 50`);
    return res.json({ count: rows.rows.length, restores: rows.rows });
  });

  // Explicit fail-closed guard on production restore via HTTP
  router.post('/api/v1/data-admin/restores/execute', (_req, res) => {
    return res.status(403).json({
      error: 'RESTORE_VIA_UI_DISABLED: Restauro destrutivo em produção está bloqueado na interface. Utilize o procedimento controlado em ambiente isolado (scripts/ae01-2/run-restore.mjs).',
      code: 'DESTRUCTIVE_RESTORE_FORBIDDEN'
    });
  });

  // Retention policy get/update
  router.get('/api/v1/data-admin/retention', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isTenantAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const { pool } = getSecurityControlServices();
    const rows = await pool!.query(`SELECT * FROM backup_retention_policies WHERE id = 'policy_platform_default' LIMIT 1`);
    return res.json({ policy: rows.rows[0] || null });
  });

  router.put('/api/v1/data-admin/retention', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const auth = (req as any).auth;
    const b = req.body || {};
    const daily = Math.max(1, Math.min(365, Number(b.dailyRetentionDays || 14)));
    const weekly = Math.max(1, Math.min(104, Number(b.weeklyRetentionWeeks || 8)));
    const monthly = Math.max(1, Math.min(120, Number(b.monthlyRetentionMonths || 12)));
    const cron = String(b.scheduleCron || '0 2 * * *');
    const tz = String(b.timezone || 'Africa/Luanda');
    const rpo = Math.max(1, Number(b.rpoTargetMinutes || 15));
    const rto = Math.max(1, Number(b.rtoTargetMinutes || 60));

    const { pool } = getSecurityControlServices();
    const up = await pool!.query(
      `INSERT INTO backup_retention_policies (
         id, scope, daily_retention_days, weekly_retention_weeks, monthly_retention_months,
         schedule_cron, timezone, rpo_target_minutes, rto_target_minutes,
         encryption_enabled, remote_copy_enabled, updated_by, updated_at
       ) VALUES ('policy_platform_default','PLATFORM',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
       ON CONFLICT (id) DO UPDATE SET
         daily_retention_days = EXCLUDED.daily_retention_days,
         weekly_retention_weeks = EXCLUDED.weekly_retention_weeks,
         monthly_retention_months = EXCLUDED.monthly_retention_months,
         schedule_cron = EXCLUDED.schedule_cron,
         timezone = EXCLUDED.timezone,
         rpo_target_minutes = EXCLUDED.rpo_target_minutes,
         rto_target_minutes = EXCLUDED.rto_target_minutes,
         encryption_enabled = EXCLUDED.encryption_enabled,
         remote_copy_enabled = EXCLUDED.remote_copy_enabled,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING *`,
      [daily, weekly, monthly, cron, tz, rpo, rto, Boolean(b.encryptionEnabled ?? true), Boolean(b.remoteCopyEnabled ?? false), auth?.user_id || 'super_admin']
    );
    await pool!.query(
      `INSERT INTO policy_decisions_audit (
         decision_id, tenant_id, user_id, operation, risk_level, autonomy_level,
         policy_applied, policy_version, outcome, allowed, reason
       ) VALUES ($1,$2,$3,'UPDATE_BACKUP_RETENTION','R4','L5','DATA_ADMIN_POLICY','1.0.0','ALLOW',TRUE,$4)`,
      [`dec_${safeUUID()}`, getAuthenticatedTenantId(req) || 'platform', auth?.user_id || 'super_admin', `Retenção actualizada: ${daily}d / ${weekly}w / ${monthly}m (${tz})`]
    ).catch(() => {});

    return res.json({ policy: up.rows[0] });
  });

  // AE-01.2.1 Persistent Backup Schedules (SUPER_ADMIN only)
  router.get('/api/v1/data-admin/schedules', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const { pool } = getSecurityControlServices();
    const [schedules, runs] = await Promise.all([
      listBackupSchedules(pool!),
      listScheduleRuns(pool!, undefined, 50)
    ]);
    return res.json({ schedules, runs });
  });

  router.post('/api/v1/data-admin/schedules', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const auth = (req as any).auth;
    const b = req.body || {};
    const { pool } = getSecurityControlServices();
    const created = await upsertBackupSchedule(pool!, {
      id: b.id ? String(b.id) : undefined,
      name: String(b.name || 'Backup Automático Diário'),
      scope: b.scope === 'TENANT' ? 'TENANT' : 'PLATFORM',
      tenantId: b.tenantId ? String(b.tenantId) : null,
      cronExpr: b.cronExpr ? String(b.cronExpr) : '0 2 * * *',
      timezone: b.timezone ? String(b.timezone) : 'Africa/Luanda',
      intervalSeconds: b.intervalSeconds ? Number(b.intervalSeconds) : null,
      enabled: b.enabled ?? true,
      maxRetries: b.maxRetries !== undefined ? Number(b.maxRetries) : 2,
      retryDelaySeconds: b.retryDelaySeconds !== undefined ? Number(b.retryDelaySeconds) : 5,
      retentionKeepLast: b.retentionKeepLast !== undefined ? Number(b.retentionKeepLast) : 3,
      createdBy: auth?.user_id || 'super_admin'
    });
    return res.status(201).json(created);
  });

  router.post('/api/v1/data-admin/schedules/:id/tick', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isPlatformAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const { pool } = getSecurityControlServices();
    const backupRootDir = process.env.BACKUP_ROOT_DIR || path.resolve(process.cwd(), 'data', 'backups');
    const documentStorageDir = process.env.DOCUMENT_STORAGE_DIR || path.resolve(process.cwd(), 'data', 'documents');
    const result = await executeScheduleTick(
      pool!,
      req.params.id,
      {
        backupRootDir,
        documentStorageDir,
        pgContainerName: process.env.BACKUP_PG_CONTAINER || undefined,
        pgHost: process.env.PGHOST || '127.0.0.1',
        pgPort: Number(process.env.PGPORT || 5432),
        pgUser: process.env.PGUSER || 'postgres',
        pgDatabase: process.env.PGDATABASE || 'postgres',
        pgPassword: process.env.PGPASSWORD || undefined,
        encryptionKeyHex: process.env.BACKUP_ENCRYPTION_KEY || undefined
      },
      { force: Boolean(req.body?.force) }
    );
    return res.json(result);
  });

  // Migrations & reconciliations history
  router.get('/api/v1/data-admin/migrations', async (req, res) => {
    if (!(await requirePg(req, res))) return;
    const roles = getAuthenticatedRoles(req);
    if (!isTenantAdminRole(roles)) return res.status(403).json({ error: 'FORBIDDEN' });
    const { pool } = getSecurityControlServices();
    const [migs, recs] = await Promise.all([
      pool!.query(`SELECT version, description, applied_at FROM schema_migrations ORDER BY version ASC`),
      isPlatformAdminRole(roles)
        ? pool!.query(`SELECT id, migration_version, status, total_divergence, executed_by, executed_at FROM data_migration_reconciliations ORDER BY executed_at DESC LIMIT 20`).catch(() => ({ rows: [] }))
        : Promise.resolve({ rows: [] })
    ]);
    return res.json({ migrations: migs.rows, reconciliations: recs.rows });
  });

  return router;
}
