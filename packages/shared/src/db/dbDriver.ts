/**
 * AI Employee Platform — Relational Database Persistence Driver (PostgreSQL + SQLite WAL)
 * Supports real PostgreSQL (`pg.Pool` when `DATABASE_URL` is set) and durable local SQLite WAL
 * (`node:sqlite`), with seamless in-memory fallback for browser/isolated contexts.
 *
 * NOTE: `pg` is loaded dynamically only inside Node.js so Next.js/webpack browser bundles
 * that import `@ai-employee/shared` never pull in Node-only modules (`net`, `tls`, `dns`).
 */

import { getCurrentDbContext, wrapPoolWithRlsContext } from './rlsPoolProxy.js';

export interface DbConfig {
  connectionString?: string;
  maxConnections?: number;
  ssl?: boolean;
}

export interface PgQueryResult {
  rows: Array<Record<string, any>>;
  rowCount?: number | null;
}

export interface PgClientLike {
  query: (text: string, params?: unknown[]) => Promise<PgQueryResult>;
  release: (err?: Error) => void;
}

export interface PgPoolLike {
  query: (text: string, params?: unknown[]) => Promise<PgQueryResult>;
  connect?: () => Promise<PgClientLike>;
  end?: () => Promise<void>;
}

export interface StoredRecord {
  id: string;
  tableName: string;
  data: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export type DatabaseMode = 'postgresql' | 'sqlite_wal' | 'memory';

export interface DatabaseHealthStatus {
  ok: boolean;
  driver: string;
  mode: DatabaseMode;
  latencyMs: number;
  tablesCount: number;
  error?: string;
}

export interface DatabaseDriverOptions {
  pgPool?: PgPoolLike;
  connectionString?: string;
  sqlitePath?: string;
  disableAutoPersistence?: boolean;
}

const DEFAULT_TABLES = [
  'tasks',
  'approvals',
  'audit_events',
  'subscriptions',
  'ledger_events',
  'marketplace_installations',
  'companies',
  'company_instances',
  'knowledge_sources',
  'billing_invoices',
  'chat_messages',
  'task_deliveries',
  'task_feedback',
  'multimodal_intakes',
  'phone_calls',
  'uploaded_documents',
  'company_branding',
  'engineering_boqs',
  'regulatory_monitors',
  'fiscal_validations',
  'engineering_cpus',
  'engineering_schedules',
  'feasibility_studies',
  'scheduled_routines',
  'routine_runs',
  'users',
  'user_invites',
  'whitelabel_configs'
];

const PG_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS platform_records (
  table_name TEXT NOT NULL,
  id TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (table_name, id)
);
CREATE INDEX IF NOT EXISTS idx_platform_records_table ON platform_records (table_name);
`.trim();

function isNodeServerRuntime(): boolean {
  return (
    typeof process !== 'undefined' &&
    typeof (process as any).versions?.node === 'string' &&
    typeof (globalThis as any).window === 'undefined'
  );
}

function loadPgPoolConstructor(): (new (config: Record<string, unknown>) => PgPoolLike) | null {
  if (!isNodeServerRuntime()) return null;
  try {
    const getBuiltin = (process as any).getBuiltinModule;
    if (typeof getBuiltin !== 'function') return null;
    const modHelper = getBuiltin('node:module');
    if (!modHelper?.createRequire) return null;
    const req = modHelper.createRequire(process.cwd() + '/package.json');
    const pkgName = 'pg';
    const pgMod = req(pkgName);
    if (pgMod && typeof pgMod.Pool === 'function') {
      return pgMod.Pool;
    }
    return null;
  } catch {
    return null;
  }
}

export class DatabaseDriver {
  private static instance: DatabaseDriver;
  private isConnected: boolean = false;
  private connectionString: string | null = null;
  private inMemoryStore: Map<string, Map<string, StoredRecord>> = new Map();
  private sqliteDb: any = null;
  private pgPool: PgPoolLike | null = null;
  private pgSchemaReady: Promise<void> | null = null;
  private mode: DatabaseMode = 'memory';
  private driverLabel: string = 'In-Memory Relational Fallback';

  private constructor(options?: DatabaseDriverOptions) {
    this.connectionString = options?.connectionString
      ?? ((typeof process !== 'undefined' && (process.env?.DATABASE_RUNTIME_URL || process.env?.DATABASE_URL)) || null);
    this.initTables(options);
  }

  public static getInstance(): DatabaseDriver {
    if (!DatabaseDriver.instance) {
      DatabaseDriver.instance = new DatabaseDriver();
    }
    return DatabaseDriver.instance;
  }

  public static createInstanceForTesting(options: DatabaseDriverOptions): DatabaseDriver {
    return new DatabaseDriver(options);
  }

  private ensureTableBucket(tableName: string): Map<string, StoredRecord> {
    let bucket = this.inMemoryStore.get(tableName);
    if (!bucket) {
      bucket = new Map();
      this.inMemoryStore.set(tableName, bucket);
    }
    return bucket;
  }

  private mapPgRow(row: Record<string, any>): StoredRecord {
    const rawData = row.data_json;
    const parsedData = typeof rawData === 'string' ? JSON.parse(rawData) : (rawData || {});
    const createdAt = row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || new Date().toISOString());
    const updatedAt = row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at || createdAt);
    return {
      id: String(row.id),
      tableName: String(row.table_name),
      data: parsedData,
      createdAt,
      updatedAt
    };
  }

  private initTables(options?: DatabaseDriverOptions): void {
    for (const table of DEFAULT_TABLES) {
      this.inMemoryStore.set(table, new Map());
    }

    if (options?.pgPool) {
      this.pgPool = wrapPoolWithRlsContext(options.pgPool);
      this.mode = 'postgresql';
      this.isConnected = true;
      this.driverLabel = 'PostgreSQL (pg.Pool Injected)';
      return;
    }

    if (options?.disableAutoPersistence) {
      this.mode = 'memory';
      this.isConnected = true;
      this.driverLabel = 'In-Memory Relational Fallback';
      return;
    }

    // 1. Primary production mode: real PostgreSQL pool when DATABASE_URL is set
    if (this.connectionString && isNodeServerRuntime()) {
      const PgPool = loadPgPoolConstructor();
      if (PgPool) {
        const poolMax = Number((typeof process !== 'undefined' && process.env?.PG_POOL_MAX) || 10);
        const sslEnabled = typeof process !== 'undefined' && process.env?.PG_SSL === 'true';
        const rejectUnauthorized = typeof process !== 'undefined' ? process.env?.PG_SSL_REJECT_UNAUTHORIZED !== 'false' : true;
        const rawPool = new PgPool({
          connectionString: this.connectionString,
          max: Number.isFinite(poolMax) && poolMax > 0 ? poolMax : 10,
          ssl: sslEnabled ? { rejectUnauthorized } : undefined
        });
        if (typeof (rawPool as any).on === 'function') {
          (rawPool as any).on('error', () => {});
        }
        this.pgPool = wrapPoolWithRlsContext(rawPool);
        this.mode = 'postgresql';
        this.isConnected = true;
        this.driverLabel = 'PostgreSQL (pg.Pool)';
        return;
      }
      // Do not falsely claim PostgreSQL is connected when driver module is unavailable
      this.driverLabel = 'PostgreSQL Requested (pg driver unavailable) — Fallback';
    }

    // 2. Durable local Node.js 22+ built-in SQLite WAL persistence
    if (isNodeServerRuntime() && typeof (process as any).getBuiltinModule === 'function') {
      try {
        const sqliteMod = (process as any).getBuiltinModule('node:sqlite');
        const fsMod = (process as any).getBuiltinModule('node:fs');
        const pathMod = (process as any).getBuiltinModule('node:path');
        if (sqliteMod?.DatabaseSync && fsMod && pathMod) {
          const isTest = process.env?.NODE_ENV === 'test';
          const dbPath = options?.sqlitePath
            || process.env?.PLATFORM_DB_PATH
            || (isTest ? ':memory:' : pathMod.resolve(process.cwd(), 'data', 'platform-store.db'));
          if (dbPath !== ':memory:') {
            fsMod.mkdirSync(pathMod.dirname(dbPath), { recursive: true });
          }
          this.sqliteDb = new sqliteMod.DatabaseSync(dbPath);
          this.sqliteDb.exec(`
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS platform_records (
              table_name TEXT NOT NULL,
              id TEXT NOT NULL,
              data_json TEXT NOT NULL,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              PRIMARY KEY (table_name, id)
            );
            CREATE INDEX IF NOT EXISTS idx_platform_records_table ON platform_records (table_name);
          `);
          const rows = this.sqliteDb
            .prepare('SELECT table_name, id, data_json, created_at, updated_at FROM platform_records')
            .all();
          for (const row of rows) {
            const bucket = this.ensureTableBucket(String(row.table_name));
            bucket.set(String(row.id), {
              id: String(row.id),
              tableName: String(row.table_name),
              data: JSON.parse(String(row.data_json)),
              createdAt: String(row.created_at),
              updatedAt: String(row.updated_at)
            });
          }
          this.mode = 'sqlite_wal';
          this.isConnected = true;
          this.driverLabel = `SQLite Durable Store (${dbPath === ':memory:' ? 'Memory' : 'WAL Disk'})`;
          return;
        }
      } catch {
        // Fallback to pure in-memory store
      }
    }

    this.mode = 'memory';
    this.isConnected = false;
  }

  private async ensurePgSchema(): Promise<void> {
    if (!this.pgPool) return;
    if (!this.pgSchemaReady) {
      this.pgSchemaReady = (async () => {
        // Avoid running DDL when running under a least-privilege runtime role (ae_app_runtime)
        const existing = await this.pgPool!.query(
          `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'platform_records' LIMIT 1`
        ).catch(() => ({ rows: [] }));
        if (existing.rows && existing.rows.length > 0) {
          return;
        }
        await this.pgPool!.query(PG_SCHEMA_SQL);
      })().catch((err) => {
        this.pgSchemaReady = null;
        throw err;
      });
    }
    await this.pgSchemaReady;
  }

  public getStatus(): { isConnected: boolean; driver: string; mode: DatabaseMode; tablesCount: number } {
    return {
      isConnected: this.isConnected,
      driver: this.driverLabel,
      mode: this.mode,
      tablesCount: this.inMemoryStore.size
    };
  }

  public getPgPool(): PgPoolLike | null {
    return this.pgPool;
  }

  public getMode(): DatabaseMode {
    return this.mode;
  }

  public isPgConfigured(): boolean {
    return Boolean(this.pgPool || this.connectionString);
  }

  public async healthCheck(): Promise<DatabaseHealthStatus> {
    const start = Date.now();
    if (this.pgPool) {
      try {
        await this.ensurePgSchema();
        await this.pgPool.query('SELECT 1 AS ok');
        this.isConnected = true;
        return {
          ok: true,
          driver: this.driverLabel,
          mode: 'postgresql',
          latencyMs: Date.now() - start,
          tablesCount: this.inMemoryStore.size
        };
      } catch (err) {
        this.isConnected = false;
        return {
          ok: false,
          driver: this.driverLabel,
          mode: 'postgresql',
          latencyMs: Date.now() - start,
          tablesCount: this.inMemoryStore.size,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    }

    if (this.sqliteDb) {
      try {
        this.sqliteDb.prepare('SELECT 1 AS ok').get();
        this.isConnected = true;
        return {
          ok: true,
          driver: this.driverLabel,
          mode: 'sqlite_wal',
          latencyMs: Date.now() - start,
          tablesCount: this.inMemoryStore.size
        };
      } catch (err) {
        this.isConnected = false;
        return {
          ok: false,
          driver: this.driverLabel,
          mode: 'sqlite_wal',
          latencyMs: Date.now() - start,
          tablesCount: this.inMemoryStore.size,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    }

    return {
      ok: true,
      driver: this.driverLabel,
      mode: 'memory',
      latencyMs: Date.now() - start,
      tablesCount: this.inMemoryStore.size
    };
  }

  public async insert(tableName: string, id: string, data: Record<string, any>): Promise<StoredRecord> {
    const table = this.inMemoryStore.get(tableName);
    if (!table) {
      throw new Error(`Table '${tableName}' does not exist in schema.`);
    }

    const now = new Date().toISOString();
    const record: StoredRecord = {
      id,
      tableName,
      data,
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : now,
      updatedAt: now
    };

    if (this.pgPool) {
      await this.ensurePgSchema();
      const ctxTenant = getCurrentDbContext()?.tenantId ?? null;
      const extractedTenant = typeof data.tenantId === 'string'
        ? data.tenantId
        : (typeof data.tenant_id === 'string'
          ? data.tenant_id
          : (typeof data.organizationId === 'string' ? data.organizationId : ctxTenant));
      let result: PgQueryResult;
      try {
        result = await this.pgPool.query(
          `INSERT INTO platform_records (table_name, id, tenant_id, data_json, created_at, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, $5, $6)
           ON CONFLICT (table_name, id) DO UPDATE
             SET tenant_id = COALESCE(EXCLUDED.tenant_id, platform_records.tenant_id),
                 data_json = EXCLUDED.data_json,
                 updated_at = EXCLUDED.updated_at
           RETURNING table_name, id, data_json, created_at, updated_at`,
          [tableName, id, extractedTenant, JSON.stringify(data), record.createdAt, record.updatedAt]
        );
      } catch (err: any) {
        if (String(err?.message || '').includes('column "tenant_id"') && String(err?.message || '').includes('does not exist')) {
          result = await this.pgPool.query(
            `INSERT INTO platform_records (table_name, id, data_json, created_at, updated_at)
             VALUES ($1, $2, $3::jsonb, $4, $5)
             ON CONFLICT (table_name, id) DO UPDATE
               SET data_json = EXCLUDED.data_json,
                   updated_at = EXCLUDED.updated_at
             RETURNING table_name, id, data_json, created_at, updated_at`,
            [tableName, id, JSON.stringify(data), record.createdAt, record.updatedAt]
          );
        } else {
          throw err;
        }
      }
      const saved = result.rows?.[0] ? this.mapPgRow(result.rows[0]) : record;
      table.set(id, saved);
      return saved;
    }

    if (this.sqliteDb) {
      this.sqliteDb.prepare(
        `INSERT OR REPLACE INTO platform_records (table_name, id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`
      ).run(tableName, id, JSON.stringify(data), record.createdAt, record.updatedAt);
    }

    table.set(id, record);
    return record;
  }

  public async findById(tableName: string, id: string): Promise<StoredRecord | null> {
    const table = this.inMemoryStore.get(tableName);
    if (!table) return null;

    if (this.pgPool) {
      await this.ensurePgSchema();
      const result = await this.pgPool.query(
        `SELECT table_name, id, data_json, created_at, updated_at
         FROM platform_records
         WHERE table_name = $1 AND id = $2`,
        [tableName, id]
      );
      if (!result.rows?.length) {
        table.delete(id);
        return null;
      }
      const mapped = this.mapPgRow(result.rows[0]);
      table.set(id, mapped);
      return mapped;
    }

    return table.get(id) || null;
  }

  public async listAll(tableName: string): Promise<StoredRecord[]> {
    const table = this.inMemoryStore.get(tableName);
    if (!table) return [];

    if (this.pgPool) {
      await this.ensurePgSchema();
      const result = await this.pgPool.query(
        `SELECT table_name, id, data_json, created_at, updated_at
         FROM platform_records
         WHERE table_name = $1
         ORDER BY created_at DESC`,
        [tableName]
      );
      const mappedRows = (result.rows || []).map(row => this.mapPgRow(row));
      table.clear();
      for (const rec of mappedRows) {
        table.set(rec.id, rec);
      }
      return mappedRows;
    }

    if (this.sqliteDb) {
      const rows = this.sqliteDb
        .prepare('SELECT table_name, id, data_json, created_at, updated_at FROM platform_records WHERE table_name = ? ORDER BY created_at DESC')
        .all(tableName);
      const mappedRows = rows.map((row: Record<string, any>) => ({
        id: String(row.id),
        tableName: String(row.table_name),
        data: JSON.parse(String(row.data_json)),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      }));
      table.clear();
      for (const rec of mappedRows) {
        table.set(rec.id, rec);
      }
      return mappedRows;
    }

    return Array.from(table.values());
  }

  public async findWhere(tableName: string, predicate: (data: any) => boolean): Promise<StoredRecord[]> {
    const records = await this.listAll(tableName);
    return records.filter(record => predicate(record.data));
  }

  public async update(tableName: string, id: string, data: Record<string, any>): Promise<StoredRecord | null> {
    const table = this.inMemoryStore.get(tableName);
    if (!table) return null;

    const existing = await this.findById(tableName, id);
    if (!existing) return null;

    const updated: StoredRecord = {
      ...existing,
      data: { ...existing.data, ...data },
      updatedAt: new Date().toISOString()
    };

    if (this.pgPool) {
      await this.ensurePgSchema();
      const ctxTenant = getCurrentDbContext()?.tenantId ?? null;
      const extractedTenant = typeof updated.data.tenantId === 'string'
        ? updated.data.tenantId
        : (typeof updated.data.tenant_id === 'string'
          ? updated.data.tenant_id
          : (typeof updated.data.organizationId === 'string' ? updated.data.organizationId : ctxTenant));
      let result: PgQueryResult;
      try {
        result = await this.pgPool.query(
          `UPDATE platform_records
           SET tenant_id = COALESCE($1, tenant_id), data_json = $2::jsonb, updated_at = $3
           WHERE table_name = $4 AND id = $5
           RETURNING table_name, id, data_json, created_at, updated_at`,
          [extractedTenant, JSON.stringify(updated.data), updated.updatedAt, tableName, id]
        );
      } catch (err: any) {
        if (String(err?.message || '').includes('column "tenant_id"') && String(err?.message || '').includes('does not exist')) {
          result = await this.pgPool.query(
            `UPDATE platform_records
             SET data_json = $1::jsonb, updated_at = $2
             WHERE table_name = $3 AND id = $4
             RETURNING table_name, id, data_json, created_at, updated_at`,
            [JSON.stringify(updated.data), updated.updatedAt, tableName, id]
          );
        } else {
          throw err;
        }
      }
      if (!result.rows?.length) {
        table.delete(id);
        return null;
      }
      const mapped = this.mapPgRow(result.rows[0]);
      table.set(id, mapped);
      return mapped;
    }

    if (this.sqliteDb) {
      this.sqliteDb.prepare(
        `UPDATE platform_records SET data_json = ?, updated_at = ? WHERE table_name = ? AND id = ?`
      ).run(JSON.stringify(updated.data), updated.updatedAt, tableName, id);
    }

    table.set(id, updated);
    return updated;
  }

  public async delete(tableName: string, id: string): Promise<boolean> {
    const table = this.inMemoryStore.get(tableName);
    if (!table) return false;

    if (this.pgPool) {
      await this.ensurePgSchema();
      const result = await this.pgPool.query(
        `DELETE FROM platform_records WHERE table_name = $1 AND id = $2`,
        [tableName, id]
      );
      table.delete(id);
      return (result.rowCount ?? 0) > 0;
    }

    if (this.sqliteDb) {
      this.sqliteDb.prepare(`DELETE FROM platform_records WHERE table_name = ? AND id = ?`).run(tableName, id);
    }
    return table.delete(id);
  }

  public async close(): Promise<void> {
    if (this.pgPool && typeof this.pgPool.end === 'function') {
      await this.pgPool.end();
      this.pgPool = null;
    }
    if (this.sqliteDb && typeof this.sqliteDb.close === 'function') {
      this.sqliteDb.close();
      this.sqliteDb = null;
    }
    this.isConnected = false;
  }
}
