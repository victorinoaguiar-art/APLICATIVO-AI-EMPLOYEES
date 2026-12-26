import type { PgClientLike, PgPoolLike } from './dbDriver.js';

export interface TenantExecutionContext {
  tenantId?: string | null;
  userId?: string | null;
  isPlatformAdmin?: boolean;
  runtimeRole?: 'ae_app_runtime' | 'ae_worker_runtime' | 'ae_auditor_ro' | 'ae_backup_role';
}

const ALLOWED_ROLES = new Set([
  'ae_app_runtime',
  'ae_worker_runtime',
  'ae_auditor_ro',
  'ae_backup_role'
]);

/**
 * Executes a callback inside a PostgreSQL transaction with transaction-scoped tenant RLS settings.
 * Using `set_config(..., true)` ensures pooled connections NEVER leak tenant context across requests.
 */
export async function withTenantContext<T>(
  pool: PgPoolLike,
  ctx: TenantExecutionContext,
  fn: (client: PgClientLike) => Promise<T>
): Promise<T> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: withTenantContext requires an active PostgreSQL pool.');
  }
  if (typeof pool.connect !== 'function') {
    throw new Error('POOL_CONNECT_UNAVAILABLE: Pool does not expose connect() for transactional RLS scoping.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (ctx.runtimeRole) {
      if (!ALLOWED_ROLES.has(ctx.runtimeRole)) {
        throw new Error(`INVALID_RUNTIME_ROLE: ${ctx.runtimeRole}`);
      }
      await client.query(`SET LOCAL ROLE ${ctx.runtimeRole}`);
    }

    await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [ctx.tenantId ?? '']);
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [ctx.userId ?? '']);
    await client.query(`SELECT set_config('app.is_platform_admin', $1, true)`, [ctx.isPlatformAdmin ? 'true' : 'false']);

    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback error after original failure
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Convenience helper strictly requiring a non-empty tenantId (fail-closed).
 */
export async function withStrictTenant<T>(
  pool: PgPoolLike,
  tenantId: string | null | undefined,
  fn: (client: PgClientLike) => Promise<T>,
  options?: Omit<TenantExecutionContext, 'tenantId'>
): Promise<T> {
  const clean = (tenantId || '').trim();
  if (!clean) {
    throw new Error('INSUFFICIENT_CONTEXT: tenant_id obrigatório para aceder a dados empresariais.');
  }
  return withTenantContext(pool, { ...options, tenantId: clean, isPlatformAdmin: false }, fn);
}
