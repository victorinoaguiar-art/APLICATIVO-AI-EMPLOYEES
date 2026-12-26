import {
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations,
  hasAllRequiredMigrations,
  runWithDbContext,
  wrapPoolWithRlsContext,
  safeUUID
} from '@ai-employee/shared';
import {
  EmergencySuspensionService,
  FinancialLimitEngine,
  PersistentApprovalService
} from '@ai-employee/approvals';

export interface WorkerProcessOptions {
  databaseUrl: string;
  pollIntervalMs?: number;
  once?: boolean;
  skipMigrations?: boolean;
}

/**
 * Independent background worker process.
 * Connects directly to PostgreSQL (ideally via least-privilege ae_worker_runtime),
 * subscribes to LISTEN ae_emergency_suspension,
 * checks emergency suspension and approval validity BEFORE executing queued jobs,
 * and records process.pid and idempotent execution results.
 */
export async function startOperationalWorker(opts: WorkerProcessOptions): Promise<{
  stop: () => Promise<void>;
  processNextBatch: () => Promise<number>;
  identity: { currentUser: string; rolsuper: boolean; rolbypassrls: boolean };
}> {
  const pg = require('pg');
  const rawPool = new pg.Pool({ connectionString: opts.databaseUrl, max: 6 });
  if (typeof rawPool.on === 'function') {
    rawPool.on('error', () => {});
  }
  const pool = wrapPoolWithRlsContext(rawPool);

  // Confirm active PostgreSQL identity
  const idRes = await rawPool.query(
    `SELECT current_user AS usr, r.rolsuper, r.rolbypassrls
     FROM pg_roles r WHERE r.rolname = current_user`
  );
  const identity = {
    currentUser: String(idRes.rows[0]?.usr || 'unknown'),
    rolsuper: Boolean(idRes.rows[0]?.rolsuper),
    rolbypassrls: Boolean(idRes.rows[0]?.rolbypassrls)
  };

  // Only execute DDL if migrations are not yet applied AND not explicitly skipped
  const allApplied = await hasAllRequiredMigrations(rawPool);
  if (!allApplied && !opts.skipMigrations && process.env.SKIP_AUTO_MIGRATIONS !== 'true') {
    await applyOperationalSecurityMigrations(rawPool);
    await applyWorkerQueueMigrations(rawPool);
    await applyDataConsolidationMigrations(rawPool, { skipRlsIfUnprivileged: true });
    await applyCentralAuthAndSchedulerMigrations(rawPool, { skipIfUnprivileged: true });
  }

  const suspensions = new EmergencySuspensionService(pool);
  const approvals = new PersistentApprovalService(pool);
  const limits = new FinancialLimitEngine(pool);
  await suspensions.startListening();

  let stopping = false;

  async function processOneJob(): Promise<boolean> {
    return runWithDbContext({ isWorker: true, isPlatformAdmin: false }, async () => {
      const client = await pool.connect!();
      let job: Record<string, any> | null = null;
      try {
        await client.query('BEGIN');
        const pick = await client.query(
          `SELECT * FROM worker_queue_jobs
           WHERE status IN ('QUEUED', 'SUSPENDED')
           ORDER BY created_at ASC
           LIMIT 1
           FOR UPDATE SKIP LOCKED`
        );
        if (!pick.rows.length) {
          await client.query('COMMIT');
          return false;
        }
        const pickedJob = pick.rows[0];
        job = pickedJob;

        // Scope transaction to the picked job's tenant while preserving isWorker=true
        await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [String(pickedJob.tenant_id)]);

        // 1. Check emergency suspension BEFORE executing any queued job
        const suspCheck = await runWithDbContext(
          { tenantId: String(pickedJob.tenant_id), isWorker: true, isPlatformAdmin: false },
          () =>
            suspensions.checkBlocked({
              tenantId: pickedJob.tenant_id,
              roleKey: pickedJob.role_key,
              department: pickedJob.department,
              toolKey: pickedJob.tool_key,
              operationType: pickedJob.operation_type,
              automationId: pickedJob.id
            })
        );
        if (suspCheck.blocked) {
          await client.query(
            `UPDATE worker_queue_jobs
             SET status = 'SUSPENDED', worker_pid = $1, last_error = $2, updated_at = NOW()
             WHERE id = $3`,
            [process.pid, `SUSPENDED (${suspCheck.suspension?.scope}): ${suspCheck.suspension?.reason}`, pickedJob.id]
          );
          await client.query('COMMIT');
          return false;
        }

        // 2. If linked to an approval, revalidate APPROVED state before running
        if (pickedJob.approval_id) {
          const apprDetail = await runWithDbContext(
            { tenantId: String(pickedJob.tenant_id), isWorker: true, isPlatformAdmin: false },
            () => approvals.getRequestWithHistory(pickedJob.approval_id, pickedJob.tenant_id)
          );
          if (!apprDetail || apprDetail.request.status !== 'APPROVED') {
            const st = apprDetail?.request.status || 'MISSING';
            const nextStatus = st === 'PENDING' || st === 'PARTIALLY_APPROVED' ? 'QUEUED' : 'CANCELLED';
            await client.query(
              `UPDATE worker_queue_jobs
               SET status = $1, worker_pid = $2, last_error = $3, updated_at = NOW()
               WHERE id = $4`,
              [nextStatus, process.pid, `APPROVAL_${st}`, pickedJob.id]
            );
            await client.query('COMMIT');
            return false;
          }
        }

        // 3. Mark RUNNING and increment attempts atomically
        await client.query(
          `UPDATE worker_queue_jobs
           SET status = 'RUNNING', attempts = attempts + 1, worker_pid = $1, updated_at = NOW()
           WHERE id = $2`,
          [process.pid, pickedJob.id]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }

      if (!job) return false;
      const targetJob = job;

      // 4. Execute idempotently via operation_executions scoped strictly to targetJob.tenant_id
      return runWithDbContext(
        { tenantId: String(targetJob.tenant_id), isWorker: true, isPlatformAdmin: false },
        async () => {
          try {
            const payloadHash = `worker_${targetJob.id}_${targetJob.idempotency_key}`;
            const execClaim = await approvals.claimIdempotentExecution({
              tenantId: targetJob.tenant_id,
              idempotencyKey: targetJob.idempotency_key,
              payloadHash,
              approvalId: targetJob.approval_id || undefined,
              taskId: targetJob.task_id || undefined,
              roleKey: targetJob.role_key,
              operationType: targetJob.operation_type,
              startedBy: `worker:${process.pid}`
            });

            const resultObj = {
              workerPid: process.pid,
              workerDbRole: identity.currentUser,
              jobId: targetJob.id,
              replayed: execClaim.replayed,
              executedAt: new Date().toISOString(),
              mode: 'INTERNAL_WORKER_SAFE_TEST'
            };

            if (!execClaim.replayed) {
              await approvals.completeExecution({
                executionId: String(execClaim.execution.id),
                tenantId: targetJob.tenant_id,
                status: 'EXECUTED',
                result: resultObj,
                actorId: `worker:${process.pid}`
              });
              if (targetJob.approval_id) {
                await limits.transitionReservationByApproval(targetJob.tenant_id, targetJob.approval_id, 'CONSUMED');
              }
            }

            await pool.query(
              `UPDATE worker_queue_jobs
               SET status = 'EXECUTED', worker_pid = $1, result = $2::jsonb, last_error = NULL,
                   executed_at = NOW(), updated_at = NOW()
               WHERE id = $3`,
              [process.pid, JSON.stringify(resultObj), targetJob.id]
            );
            return true;
          } catch (err: any) {
            await pool.query(
              `UPDATE worker_queue_jobs
               SET status = 'FAILED', worker_pid = $1, last_error = $2, updated_at = NOW()
               WHERE id = $3`,
              [process.pid, err?.message || String(err), targetJob.id]
            );
            return false;
          }
        }
      );
    });
  }

  async function processNextBatch(): Promise<number> {
    let executed = 0;
    for (let i = 0; i < 10; i++) {
      const ok = await processOneJob();
      if (!ok) break;
      executed++;
    }
    return executed;
  }

  const timer = opts.once
    ? null
    : setInterval(() => {
        if (!stopping) {
          void processNextBatch().catch(err => {
            console.error(`[WORKER:${process.pid}] batch error:`, err?.message || err);
          });
        }
      }, opts.pollIntervalMs || 250);

  return {
    identity,
    processNextBatch,
    stop: async () => {
      stopping = true;
      if (timer) clearInterval(timer);
      await suspensions.stopListening().catch(() => {});
      await rawPool.end().catch(() => {});
    }
  };
}

export async function enqueueWorkerJob(
  pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> },
  input: {
    id?: string;
    tenantId: string;
    taskId?: string;
    approvalId?: string;
    correlationId?: string;
    roleKey: string;
    department?: string;
    toolKey?: string;
    operationType: string;
    payload?: Record<string, unknown>;
    idempotencyKey?: string;
  }
): Promise<Record<string, any>> {
  const id = input.id || `wjob_${safeUUID()}`;
  const idem = input.idempotencyKey || `wjob_idem_${id}`;
  const res = await pool.query(
    `INSERT INTO worker_queue_jobs (
      id, tenant_id, task_id, approval_id, correlation_id, role_key, department,
      tool_key, operation_type, payload, idempotency_key, status
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,'QUEUED')
    ON CONFLICT (tenant_id, idempotency_key) DO UPDATE SET updated_at = NOW()
    RETURNING *`,
    [
      id,
      input.tenantId,
      input.taskId ?? null,
      input.approvalId ?? null,
      input.correlationId ?? null,
      input.roleKey,
      input.department ?? null,
      input.toolKey ?? null,
      input.operationType,
      JSON.stringify(input.payload || {}),
      idem
    ]
  );
  return res.rows[0];
}

// Standalone CLI execution when spawned as an independent child process
if (require.main === module) {
  const dbUrl = process.env.DATABASE_WORKER_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('[WORKER] Missing DATABASE_WORKER_URL / DATABASE_URL');
    process.exit(1);
  }
  const pollMs = Number(process.env.WORKER_POLL_MS || 200);
  startOperationalWorker({
    databaseUrl: dbUrl,
    pollIntervalMs: pollMs,
    skipMigrations: process.env.SKIP_AUTO_MIGRATIONS === 'true'
  })
    .then(worker => {
      console.log(JSON.stringify({ event: 'WORKER_STARTED', pid: process.pid, pollMs, dbRole: worker.identity.currentUser, rolsuper: worker.identity.rolsuper, rolbypassrls: worker.identity.rolbypassrls }));
      const shutdown = async () => {
        console.log(JSON.stringify({ event: 'WORKER_STOPPING', pid: process.pid }));
        await worker.stop();
        process.exit(0);
      };
      process.on('SIGTERM', () => { void shutdown(); });
      process.on('SIGINT', () => { void shutdown(); });
    })
    .catch(err => {
      console.error('[WORKER FATAL]', err);
      process.exit(1);
    });
}
