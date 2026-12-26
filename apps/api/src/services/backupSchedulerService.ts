import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { PgPoolLike } from '@ai-employee/shared';
import {
  runBackup,
  recoverInterruptedBackups,
  type RunBackupOptions
} from './backupRecoveryService.js';

export interface BackupScheduleRow {
  id: string;
  name: string;
  scope: 'PLATFORM' | 'TENANT';
  tenant_id: string | null;
  cron_expr: string;
  timezone: string;
  interval_seconds: number | null;
  enabled: boolean;
  next_run_at: string;
  last_run_at: string | null;
  last_status: string | null;
  max_retries: number;
  retry_delay_seconds: number;
  retention_keep_last: number;
  created_by: string;
}

export interface CreateScheduleInput {
  id?: string;
  name: string;
  scope?: 'PLATFORM' | 'TENANT';
  tenantId?: string | null;
  cronExpr?: string;
  timezone?: string;
  intervalSeconds?: number | null;
  enabled?: boolean;
  nextRunAt?: string | Date;
  maxRetries?: number;
  retryDelaySeconds?: number;
  retentionKeepLast?: number;
  createdBy: string;
}

export interface SchedulerTickResult {
  scheduleId: string;
  scheduleRunId: string;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'MISSED_RECOVERED' | 'SKIPPED_LOCKED' | 'NOT_DUE';
  backupRunId?: string | null;
  backupStatus?: string | null;
  attempt: number;
  instanceId: string;
  error?: string;
  retention?: { deletedCount: number; keptCount: number; preservedLastRecoverable: boolean };
}

/**
 * Computes next run timestamp in Africa/Luanda (UTC+1) for standard daily schedules
 * or accelerated interval schedules used in automated verification tests.
 */
export function computeNextRunIso(schedule: {
  interval_seconds?: number | null;
  cron_expr?: string | null;
  fromDate?: Date;
}): string {
  const base = schedule.fromDate || new Date();
  if (schedule.interval_seconds && Number(schedule.interval_seconds) >= 1) {
    return new Date(base.getTime() + Number(schedule.interval_seconds) * 1000).toISOString();
  }
  // Default daily 02:00 Africa/Luanda (UTC+1) = 01:00 UTC
  const m = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$/.exec(String(schedule.cron_expr || '0 2 * * *').trim());
  const minute = m ? Number(m[1]) : 0;
  const hourLuanda = m ? Number(m[2]) : 2;
  const hourUtc = (hourLuanda + 23) % 24;
  const next = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hourUtc, minute, 0, 0));
  if (next.getTime() <= base.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString();
}

export async function upsertBackupSchedule(
  pool: PgPoolLike,
  input: CreateScheduleInput
): Promise<BackupScheduleRow> {
  const id = input.id || `bsched_${randomUUID().slice(0, 10)}`;
  const interval = input.intervalSeconds ?? null;
  const cronExpr = input.cronExpr || '0 2 * * *';
  const nextRunIso = input.nextRunAt
    ? (input.nextRunAt instanceof Date ? input.nextRunAt.toISOString() : new Date(input.nextRunAt).toISOString())
    : computeNextRunIso({ interval_seconds: interval, cron_expr: cronExpr });

  const res = await pool.query(
    `INSERT INTO backup_schedules (
       id, name, scope, tenant_id, cron_expr, timezone, interval_seconds, enabled,
       next_run_at, max_retries, retry_delay_seconds, retention_keep_last, created_by, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       cron_expr = EXCLUDED.cron_expr,
       timezone = EXCLUDED.timezone,
       interval_seconds = EXCLUDED.interval_seconds,
       enabled = EXCLUDED.enabled,
       next_run_at = EXCLUDED.next_run_at,
       max_retries = EXCLUDED.max_retries,
       retry_delay_seconds = EXCLUDED.retry_delay_seconds,
       retention_keep_last = EXCLUDED.retention_keep_last,
       updated_at = NOW()
     RETURNING *`,
    [
      id,
      input.name,
      input.scope || 'PLATFORM',
      input.tenantId ?? null,
      cronExpr,
      input.timezone || 'Africa/Luanda',
      interval,
      input.enabled ?? true,
      nextRunIso,
      input.maxRetries ?? 2,
      input.retryDelaySeconds ?? 5,
      input.retentionKeepLast ?? 3,
      input.createdBy
    ]
  );
  return res.rows[0] as BackupScheduleRow;
}

export async function listBackupSchedules(pool: PgPoolLike): Promise<BackupScheduleRow[]> {
  const res = await pool.query(`SELECT * FROM backup_schedules ORDER BY created_at DESC`);
  return res.rows as BackupScheduleRow[];
}

export async function listScheduleRuns(pool: PgPoolLike, scheduleId?: string, limit = 50): Promise<Array<Record<string, any>>> {
  if (scheduleId) {
    const res = await pool.query(
      `SELECT * FROM backup_schedule_runs WHERE schedule_id = $1 ORDER BY started_at DESC LIMIT $2`,
      [scheduleId, Math.max(1, Math.min(200, limit))]
    );
    return res.rows;
  }
  const res = await pool.query(
    `SELECT * FROM backup_schedule_runs ORDER BY started_at DESC LIMIT $1`,
    [Math.max(1, Math.min(200, limit))]
  );
  return res.rows;
}

/**
 * Applies backup retention safely: NEVER deletes the last recoverable verified backup
 * (`BACKUP_COMPLETO` or `BACKUP_RESTAURADO_E_VALIDADO`), even if keepLast=1 or older copies fail.
 */
export async function applyBackupRetentionPolicy(
  pool: PgPoolLike,
  backupRootDir: string,
  keepLast: number
): Promise<{ deletedCount: number; keptCount: number; deletedIds: string[]; preservedLastRecoverable: boolean }> {
  const safeKeep = Math.max(1, Number(keepLast || 1));
  const res = await pool.query(
    `SELECT id, status, storage_location, completed_at
     FROM backup_runs
     WHERE status IN ('BACKUP_COMPLETO', 'BACKUP_RESTAURADO_E_VALIDADO')
     ORDER BY completed_at DESC NULLS LAST, started_at DESC`
  );
  const recoverable = res.rows;
  const kept = recoverable.slice(0, safeKeep);
  const candidates = recoverable.slice(safeKeep);
  const deletedIds: string[] = [];

  for (const row of candidates) {
    const loc = row.storage_location ? String(row.storage_location) : null;
    if (loc && fs.existsSync(loc)) {
      const resolvedRoot = path.resolve(backupRootDir);
      const resolvedLoc = path.resolve(loc);
      // Guard: only delete inside backupRootDir
      if (resolvedLoc.startsWith(resolvedRoot + path.sep)) {
        fs.rmSync(resolvedLoc, { recursive: true, force: true });
      }
    }
    await pool.query(
      `UPDATE backup_runs SET manifest_json = COALESCE(manifest_json, '{}'::jsonb) || '{"prunedByRetention":true}'::jsonb WHERE id = $1`,
      [row.id]
    ).catch(() => {});
    deletedIds.push(String(row.id));
  }

  return {
    deletedCount: deletedIds.length,
    keptCount: kept.length,
    deletedIds,
    preservedLastRecoverable: kept.length >= 1 || recoverable.length === 0
  };
}

/**
 * Executes a single due schedule tick using PostgreSQL advisory lock so two concurrent
 * scheduler instances NEVER overlap on the same schedule (scenario B08).
 */
export async function executeScheduleTick(
  pool: PgPoolLike,
  scheduleId: string,
  backupOpts: Omit<RunBackupOptions, 'triggerMode' | 'triggeredBy' | 'scope' | 'tenantId'>,
  options?: {
    instanceId?: string;
    force?: boolean;
    attempt?: number;
    simulateMissed?: boolean;
    holdLockMs?: number;
  }
): Promise<SchedulerTickResult> {
  const instanceId = options?.instanceId || `sched_${process.pid}_${randomUUID().slice(0, 6)}`;
  const attempt = Math.max(1, Number(options?.attempt || 1));

  // Recover any crashed runs before ticking (scenario B03)
  await recoverInterruptedBackups(pool).catch(() => {});

  const schedRes = await pool.query(`SELECT * FROM backup_schedules WHERE id = $1 LIMIT 1`, [scheduleId]);
  if (!schedRes.rows.length) {
    throw new Error(`SCHEDULE_NOT_FOUND: ${scheduleId}`);
  }
  const sched = schedRes.rows[0] as BackupScheduleRow;
  const scheduledFor = new Date(sched.next_run_at);
  const now = new Date();
  const isDue = options?.force || (sched.enabled && scheduledFor.getTime() <= now.getTime());

  if (!isDue) {
    return {
      scheduleId,
      scheduleRunId: 'not_due',
      status: 'NOT_DUE',
      attempt,
      instanceId
    };
  }

  const isMissed = Boolean(options?.simulateMissed) || (now.getTime() - scheduledFor.getTime() > Math.max(2000, (sched.interval_seconds || 60) * 1500));

  // Acquire session-level PostgreSQL advisory lock on a dedicated client (prevents dual-instance overlap)
  const lockKeySql = `SELECT pg_try_advisory_lock(hashtext($1)) AS locked`;
  const unlockKeySql = `SELECT pg_advisory_unlock(hashtext($1))`;
  const lockName = `ae_backup_sched_${scheduleId}`;

  const client = typeof pool.connect === 'function' ? await pool.connect() : null;
  let locked = false;
  const runId = `bsrun_${randomUUID().slice(0, 12)}`;

  try {
    if (client) {
      const lRes = await client.query(lockKeySql, [lockName]);
      locked = Boolean(lRes.rows[0]?.locked);
    } else {
      const lRes = await pool.query(lockKeySql, [lockName]);
      locked = Boolean(lRes.rows[0]?.locked);
    }

    if (!locked) {
      await pool.query(
        `INSERT INTO backup_schedule_runs (id, schedule_id, scheduled_for, status, attempt, instance_id, completed_at, error_message)
         VALUES ($1,$2,$3,'SKIPPED_LOCKED',$4,$5,NOW(),'Outra instância já detém o lock deste agendamento.')`,
        [runId, scheduleId, scheduledFor.toISOString(), attempt, instanceId]
      );
      return {
        scheduleId,
        scheduleRunId: runId,
        status: 'SKIPPED_LOCKED',
        attempt,
        instanceId
      };
    }

    await pool.query(
      `INSERT INTO backup_schedule_runs (id, schedule_id, scheduled_for, status, attempt, instance_id)
       VALUES ($1,$2,$3,'RUNNING',$4,$5)`,
      [runId, scheduleId, scheduledFor.toISOString(), attempt, instanceId]
    );

    if (options?.holdLockMs && options.holdLockMs > 0) {
      await new Promise(r => setTimeout(r, options.holdLockMs));
    }

    let backupRes;
    try {
      backupRes = await runBackup(pool, {
        ...backupOpts,
        scope: sched.scope,
        tenantId: sched.tenant_id,
        triggerMode: 'SCHEDULED',
        triggeredBy: `scheduler:${instanceId}`
      });
    } catch (err: any) {
      const msg = err?.message || String(err);
      await pool.query(
        `UPDATE backup_schedule_runs SET status = 'FAILED', completed_at = NOW(), error_message = $2 WHERE id = $1`,
        [runId, msg]
      );
      const retryAt = new Date(Date.now() + Number(sched.retry_delay_seconds || 5) * 1000).toISOString();
      await pool.query(
        `UPDATE backup_schedules SET last_run_at = NOW(), last_status = 'FAILED', next_run_at = $2, updated_at = NOW() WHERE id = $1`,
        [scheduleId, retryAt]
      );
      return {
        scheduleId,
        scheduleRunId: runId,
        status: 'FAILED',
        attempt,
        instanceId,
        error: msg
      };
    }

    const finalRunStatus: SchedulerTickResult['status'] =
      backupRes.status === 'BACKUP_PARCIAL'
        ? 'PARTIAL'
        : backupRes.status === 'BACKUP_FALHOU'
          ? 'FAILED'
          : isMissed
            ? 'MISSED_RECOVERED'
            : 'COMPLETED';

    await pool.query(
      `UPDATE backup_schedule_runs
       SET backup_run_id = $2, status = $3, completed_at = NOW()
       WHERE id = $1`,
      [runId, backupRes.backupId, finalRunStatus]
    );

    const nextIso = computeNextRunIso({
      interval_seconds: sched.interval_seconds,
      cron_expr: sched.cron_expr,
      fromDate: new Date()
    });
    await pool.query(
      `UPDATE backup_schedules
       SET last_run_at = NOW(), last_status = $2, next_run_at = $3, updated_at = NOW()
       WHERE id = $1`,
      [scheduleId, finalRunStatus, nextIso]
    );

    let retention: SchedulerTickResult['retention'];
    if (backupRes.status === 'BACKUP_COMPLETO') {
      retention = await applyBackupRetentionPolicy(pool, backupOpts.backupRootDir, sched.retention_keep_last);
    }

    return {
      scheduleId,
      scheduleRunId: runId,
      status: finalRunStatus,
      backupRunId: backupRes.backupId,
      backupStatus: backupRes.status,
      attempt,
      instanceId,
      ...(retention ? { retention } : {})
    };
  } finally {
    if (locked) {
      if (client) {
        await client.query(unlockKeySql, [lockName]).catch(() => {});
      } else {
        await pool.query(unlockKeySql, [lockName]).catch(() => {});
      }
    }
    if (client) client.release();
  }
}

export async function runDueSchedules(
  pool: PgPoolLike,
  backupOpts: Omit<RunBackupOptions, 'triggerMode' | 'triggeredBy' | 'scope' | 'tenantId'>,
  instanceId?: string
): Promise<SchedulerTickResult[]> {
  const due = await pool.query(
    `SELECT id FROM backup_schedules WHERE enabled = TRUE AND next_run_at <= NOW() ORDER BY next_run_at ASC`
  );
  const results: SchedulerTickResult[] = [];
  for (const row of due.rows) {
    results.push(await executeScheduleTick(pool, String(row.id), backupOpts, { instanceId }));
  }
  return results;
}
