import type { PgClientLike, PgPoolLike, PgQueryResult } from './dbDriver.js';

export interface DbRlsRequestContext {
  tenantId?: string | null;
  userId?: string | null;
  isPlatformAdmin?: boolean;
  isWorker?: boolean;
}

interface AsyncLocalStorageLike<T> {
  run<R>(store: T, callback: () => R): R;
  getStore(): T | undefined;
}

const RLS_STORAGE_GLOBAL_KEY = '__ai_employee_db_rls_als__';

function getAsyncLocalStorage(): AsyncLocalStorageLike<DbRlsRequestContext> | null {
  if (typeof process === 'undefined' || typeof (process as any).getBuiltinModule !== 'function') {
    return null;
  }
  const g = globalThis as Record<string, any>;
  if (!g[RLS_STORAGE_GLOBAL_KEY]) {
    try {
      const asyncHooks = (process as any).getBuiltinModule('node:async_hooks');
      if (asyncHooks?.AsyncLocalStorage) {
        g[RLS_STORAGE_GLOBAL_KEY] = new asyncHooks.AsyncLocalStorage();
      } else {
        return null;
      }
    } catch {
      return null;
    }
  }
  return g[RLS_STORAGE_GLOBAL_KEY] as AsyncLocalStorageLike<DbRlsRequestContext>;
}

/**
 * Runs a function within an AsyncLocalStorage PostgreSQL RLS context.
 * Every query executed on a wrapped pool inside `fn` runs in a transaction with
 * transaction-local `set_config(..., true)` so pooled connections NEVER leak context.
 */
export function runWithDbContext<T>(ctx: DbRlsRequestContext, fn: () => T): T {
  const als = getAsyncLocalStorage();
  if (!als) return fn();
  const prev = als.getStore();
  const merged: DbRlsRequestContext = {
    tenantId: ctx.tenantId !== undefined ? ctx.tenantId : (prev?.tenantId ?? null),
    userId: ctx.userId !== undefined ? ctx.userId : (prev?.userId ?? null),
    isPlatformAdmin: ctx.isPlatformAdmin !== undefined ? ctx.isPlatformAdmin : Boolean(prev?.isPlatformAdmin),
    isWorker: ctx.isWorker !== undefined ? ctx.isWorker : Boolean(prev?.isWorker)
  };
  return als.run(merged, fn);
}

export function getCurrentDbContext(): DbRlsRequestContext | undefined {
  return getAsyncLocalStorage()?.getStore();
}

function shouldSkipTransactionWrap(sql: string): boolean {
  const head = sql.trim().slice(0, 32).toUpperCase();
  if (!head) return true;
  return (
    head.startsWith('BEGIN') ||
    head.startsWith('COMMIT') ||
    head.startsWith('ROLLBACK') ||
    head.startsWith('SAVEPOINT') ||
    head.startsWith('RELEASE ') ||
    head.startsWith('LISTEN ') ||
    head.startsWith('UNLISTEN ') ||
    head.startsWith('NOTIFY ') ||
    head.startsWith('SET ') ||
    head.startsWith('DISCARD ') ||
    head.startsWith('VACUUM') ||
    head.startsWith('CREATE INDEX CONCURRENTLY')
  );
}

function hasActiveRlsContext(ctx?: DbRlsRequestContext): boolean {
  if (!ctx) return false;
  return Boolean(ctx.tenantId || ctx.userId || ctx.isPlatformAdmin || ctx.isWorker);
}

async function applyTxRlsConfig(client: { query: (sql: string, params?: unknown[]) => Promise<PgQueryResult> }, ctx: DbRlsRequestContext): Promise<void> {
  await client.query(
    `SELECT
       set_config('app.current_tenant_id', $1, true),
       set_config('app.current_user_id', $2, true),
       set_config('app.is_platform_admin', $3, true),
       set_config('app.is_worker', $4, true)`,
    [
      ctx.tenantId ? String(ctx.tenantId) : '',
      ctx.userId ? String(ctx.userId) : '',
      ctx.isPlatformAdmin ? 'true' : 'false',
      ctx.isWorker ? 'true' : 'false'
    ]
  );
}

/**
 * Wraps a pg.Pool so every `.query()` and `.connect()` transaction automatically enforces
 * transaction-scoped PostgreSQL RLS settings from the active AsyncLocalStorage context.
 */
export function wrapPoolWithRlsContext(rawPool: PgPoolLike): PgPoolLike {
  if ((rawPool as any).__rlsWrapped) {
    return rawPool;
  }

  const wrapped: PgPoolLike = {
    async query(text: string, params?: unknown[]): Promise<PgQueryResult> {
      const ctx = getCurrentDbContext();
      if (!hasActiveRlsContext(ctx) || shouldSkipTransactionWrap(text) || typeof rawPool.connect !== 'function') {
        return rawPool.query(text, params);
      }

      const client = await rawPool.connect();
      try {
        await client.query('BEGIN');
        await applyTxRlsConfig(client, ctx!);
        const result = await client.query(text, params);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback errors
        }
        throw err;
      } finally {
        client.release();
      }
    },

    async connect(): Promise<PgClientLike> {
      if (typeof rawPool.connect !== 'function') {
        throw new Error('POOL_CONNECT_UNAVAILABLE');
      }
      const rawClient = await rawPool.connect();
      let inTx = false;

      const proxyClient: PgClientLike = {
        async query(text: string, params?: unknown[]): Promise<PgQueryResult> {
          const upper = text.trim().slice(0, 16).toUpperCase();
          const ctx = getCurrentDbContext();

          if (upper.startsWith('BEGIN')) {
            const res = await rawClient.query(text, params);
            inTx = true;
            if (hasActiveRlsContext(ctx)) {
              await applyTxRlsConfig(rawClient, ctx!);
            }
            return res;
          }

          if (upper.startsWith('COMMIT') || upper.startsWith('ROLLBACK')) {
            inTx = false;
            return rawClient.query(text, params);
          }

          // For standalone queries executed directly on a checked-out client outside explicit BEGIN
          if (!inTx && hasActiveRlsContext(ctx) && !shouldSkipTransactionWrap(text)) {
            await rawClient.query('BEGIN');
            try {
              await applyTxRlsConfig(rawClient, ctx!);
              const res = await rawClient.query(text, params);
              await rawClient.query('COMMIT');
              return res;
            } catch (err) {
              try {
                await rawClient.query('ROLLBACK');
              } catch {
                // ignore
              }
              throw err;
            }
          }

          return rawClient.query(text, params);
        },
        release(err?: Error): void {
          inTx = false;
          rawClient.release(err);
        }
      };

      // Preserve EventEmitter helpers for LISTEN/NOTIFY clients
      for (const method of ['on', 'once', 'off', 'removeListener']) {
        if (typeof (rawClient as any)[method] === 'function') {
          (proxyClient as any)[method] = (...args: any[]) => (rawClient as any)[method](...args);
        }
      }

      return proxyClient;
    },

    async end(): Promise<void> {
      if (typeof rawPool.end === 'function') {
        await rawPool.end();
      }
    }
  };

  (wrapped as any).__rlsWrapped = true;
  (wrapped as any).__rawPool = rawPool;
  return wrapped;
}
