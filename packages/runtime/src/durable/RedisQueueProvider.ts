/**
 * AI Employee Platform — Distributed Queue Provider (Phase 4 / Multi-Server Ready)
 * Priority order:
 * 1. REDIS_URL / REDIS_HOST -> Redis RESP2 Distributed Queue (multi-server)
 * 2. DATABASE_URL (postgres:// / postgresql://, non-test) -> PostgreSQL Distributed Queue (FOR UPDATE SKIP LOCKED, multi-server)
 * 3. Fallback -> SQLite Durable Queue (WAL Disk / Memory, single-node)
 */

import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { TaskRecord } from '@ai-employee/shared';

export type QueueMode = 'redis' | 'postgresql_skip_locked' | 'sqlite_wal' | 'memory';

export interface RedisQueueConfig {
  redisUrl?: string;
  enableDistributedLock?: boolean;
  dlqMaxRetries?: number;
}

interface PgPoolLike {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, any>>; rowCount?: number | null }>;
  end?: () => Promise<void>;
}

function loadPgPoolCtor(): (new (config: Record<string, unknown>) => PgPoolLike) | null {
  try {
    const getBuiltin = (process as any).getBuiltinModule;
    if (typeof getBuiltin !== 'function') return null;
    const modHelper = getBuiltin('node:module');
    if (!modHelper?.createRequire) return null;
    const req = modHelper.createRequire(process.cwd() + '/package.json');
    const pgMod = req('pg');
    if (pgMod && typeof pgMod.Pool === 'function') return pgMod.Pool;
    return null;
  } catch {
    return null;
  }
}

export class RedisQueueProvider {
  private static instance: RedisQueueProvider;
  private isConnected: boolean = false;
  private mode: QueueMode = 'memory';
  private redisUrl: string | null = null;
  private redisHost: string = '127.0.0.1';
  private redisPort: number = 6379;
  private redisPassword: string | null = null;
  private pgPool: PgPoolLike | null = null;
  private pgSchemaReady: Promise<void> | null = null;
  private pgQueueDepth: number = 0;
  private pgDlqDepth: number = 0;
  private localQueue: TaskRecord[] = [];
  private dlq: { task: TaskRecord; reason: string; failedAt: string }[] = [];
  private sqliteDb: any = null;
  private providerLabel: string = 'In-Memory Priority Queue Fallback';

  private constructor() {
    this.redisUrl = process.env.REDIS_URL || process.env.REDIS_HOST || null;
    const dbUrl = process.env.DATABASE_URL || '';
    const isPgUrl = /^postgres(ql)?:\/\//i.test(dbUrl.trim());
    const isTest = process.env.NODE_ENV === 'test';

    if (this.redisUrl) {
      this.parseRedisUrl(this.redisUrl);
      this.isConnected = true;
      this.mode = 'redis';
      this.providerLabel = 'Redis RESP2 Distributed Queue';
      console.log(`[RedisQueueProvider] Configured Redis cluster at ${this.redisHost}:${this.redisPort}`);
    } else if (isPgUrl && !isTest) {
      const initialized = this.initPgQueue(dbUrl.trim());
      if (!initialized) {
        this.initSqliteQueue();
      }
    } else {
      this.initSqliteQueue();
    }
  }

  private initPgQueue(connectionString: string): boolean {
    const PoolCtor = loadPgPoolCtor();
    if (!PoolCtor) return false;
    try {
      this.pgPool = new PoolCtor({
        connectionString,
        max: Number(process.env.PG_QUEUE_MAX_CONNECTIONS || 4),
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000
      });
      this.mode = 'postgresql_skip_locked';
      this.isConnected = true;
      this.providerLabel = 'PostgreSQL Distributed Queue (SKIP LOCKED)';
      void this.ensurePgSchema()
        .then(() => this.refreshCountsFromPg())
        .catch(() => { /* retry lazily on next enqueue/dequeue */ });
      return true;
    } catch {
      this.pgPool = null;
      return false;
    }
  }

  private ensurePgSchema(): Promise<void> {
    if (!this.pgPool) return Promise.resolve();
    if (!this.pgSchemaReady) {
      const sql = `
        CREATE TABLE IF NOT EXISTS platform_task_queue (
          seq BIGSERIAL PRIMARY KEY,
          task_id TEXT NOT NULL,
          priority INTEGER NOT NULL DEFAULT 0,
          payload_json JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_platform_task_queue_priority
          ON platform_task_queue (priority DESC, seq ASC);
        CREATE TABLE IF NOT EXISTS platform_task_dlq (
          seq BIGSERIAL PRIMARY KEY,
          task_id TEXT NOT NULL,
          reason TEXT NOT NULL,
          payload_json JSONB NOT NULL,
          failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `;
      this.pgSchemaReady = this.pgPool
        .query(sql)
        .then(() => undefined)
        .catch(err => {
          this.pgSchemaReady = null;
          throw err;
        });
    }
    return this.pgSchemaReady;
  }

  private async refreshCountsFromPg(): Promise<void> {
    if (!this.pgPool) return;
    try {
      await this.ensurePgSchema();
      const qRes = await this.pgPool.query('SELECT COUNT(*)::int AS cnt FROM platform_task_queue');
      const dRes = await this.pgPool.query('SELECT COUNT(*)::int AS cnt FROM platform_task_dlq');
      this.pgQueueDepth = Number(qRes.rows?.[0]?.cnt || 0);
      this.pgDlqDepth = Number(dRes.rows?.[0]?.cnt || 0);
      const dlqRows = await this.pgPool.query(
        'SELECT payload_json, reason, failed_at FROM platform_task_dlq ORDER BY seq DESC LIMIT 100'
      );
      this.dlq = (dlqRows.rows || []).map(r => ({
        task: (typeof r.payload_json === 'string' ? JSON.parse(r.payload_json) : r.payload_json) as TaskRecord,
        reason: String(r.reason || ''),
        failedAt: r.failed_at ? new Date(r.failed_at).toISOString() : new Date().toISOString()
      }));
    } catch {
      // keep cached counts if transient
    }
  }

  private parseRedisUrl(raw: string): void {
    try {
      const normalized = raw.includes('://') ? raw : `redis://${raw}`;
      const u = new URL(normalized);
      this.redisHost = u.hostname || '127.0.0.1';
      this.redisPort = Number(u.port || 6379);
      this.redisPassword = u.password || null;
    } catch {
      this.redisHost = '127.0.0.1';
      this.redisPort = 6379;
    }
  }

  private initSqliteQueue(): void {
    try {
      const sqliteMod = (process as any).getBuiltinModule?.('node:sqlite');
      if (!sqliteMod?.DatabaseSync) return;
      const isTest = process.env.NODE_ENV === 'test';
      const dbPath = process.env.PLATFORM_QUEUE_DB_PATH || (isTest ? ':memory:' : path.resolve(process.cwd(), 'data', 'platform-queue.db'));
      if (dbPath !== ':memory:') {
        fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      }
      this.sqliteDb = new sqliteMod.DatabaseSync(dbPath);
      this.sqliteDb.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS queue_items (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL,
          priority INTEGER NOT NULL,
          payload_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS queue_dlq (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL,
          reason TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          failed_at TEXT NOT NULL
        );
      `);
      const rows = this.sqliteDb.prepare('SELECT payload_json, priority FROM queue_items ORDER BY priority DESC, seq ASC').all();
      this.localQueue = rows.map((r: any) => ({ ...JSON.parse(r.payload_json), _priority: r.priority }));
      const dlqRows = this.sqliteDb.prepare('SELECT payload_json, reason, failed_at FROM queue_dlq ORDER BY seq ASC').all();
      this.dlq = dlqRows.map((r: any) => ({ task: JSON.parse(r.payload_json), reason: r.reason, failedAt: r.failed_at }));
      this.isConnected = true;
      this.mode = 'sqlite_wal';
      this.providerLabel = `SQLite Durable Queue (${dbPath === ':memory:' ? 'Memory' : 'WAL Disk'})`;
    } catch {
      this.mode = 'memory';
      this.providerLabel = 'In-Memory Priority Queue Fallback';
    }
  }

  private sendRedisCommand(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.redisHost, port: this.redisPort, timeout: 2500 });
      let buffer = '';
      const encode = (cmd: string[]) =>
        `*${cmd.length}\r\n` + cmd.map(a => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join('');

      socket.on('connect', () => {
        const payload = this.redisPassword
          ? encode(['AUTH', this.redisPassword]) + encode(args)
          : encode(args);
        socket.write(payload);
      });
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (buffer.includes('\r\n')) {
          socket.end();
          resolve(buffer);
        }
      });
      socket.on('timeout', () => {
        socket.destroy();
        reject(new Error('Redis TCP timeout'));
      });
      socket.on('error', (err) => {
        socket.destroy();
        reject(err);
      });
    });
  }

  public static getInstance(): RedisQueueProvider {
    if (!RedisQueueProvider.instance) {
      RedisQueueProvider.instance = new RedisQueueProvider();
    }
    return RedisQueueProvider.instance;
  }

  public getStatus(): {
    isConnected: boolean;
    provider: string;
    mode: QueueMode;
    multiServerReady: boolean;
    queueDepth: number;
    dlqDepth: number;
  } {
    const isPg = this.mode === 'postgresql_skip_locked';
    return {
      isConnected: this.isConnected,
      provider: this.providerLabel,
      mode: this.mode,
      multiServerReady: this.mode === 'redis' || isPg,
      queueDepth: isPg ? this.pgQueueDepth : this.localQueue.length,
      dlqDepth: isPg ? this.pgDlqDepth : this.dlq.length
    };
  }

  public async enqueueTask(task: TaskRecord, priorityNumber: number = 0): Promise<void> {
    const taskWithPriority = { ...task, _priority: priorityNumber };
    if (this.redisUrl) {
      try {
        await this.sendRedisCommand(['ZADD', 'ai_employee:tasks', String(-priorityNumber), JSON.stringify(taskWithPriority)]);
      } catch {
        // Maintain local buffer if Redis temporarily unreachable
      }
      this.localQueue.push(taskWithPriority as any);
      this.localQueue.sort((a: any, b: any) => (b._priority || 0) - (a._priority || 0));
      return;
    }

    if (this.pgPool && this.mode === 'postgresql_skip_locked') {
      await this.ensurePgSchema();
      await this.pgPool.query(
        'INSERT INTO platform_task_queue (task_id, priority, payload_json) VALUES ($1, $2, $3::jsonb)',
        [task.id, Math.round(priorityNumber), JSON.stringify(taskWithPriority)]
      );
      await this.refreshCountsFromPg();
      return;
    }

    if (this.sqliteDb) {
      this.sqliteDb.prepare(
        'INSERT INTO queue_items (task_id, priority, payload_json, created_at) VALUES (?, ?, ?, ?)'
      ).run(task.id, priorityNumber, JSON.stringify(taskWithPriority), new Date().toISOString());
    }
    this.localQueue.push(taskWithPriority as any);
    this.localQueue.sort((a: any, b: any) => (b._priority || 0) - (a._priority || 0));
  }

  public async dequeueNextTask(): Promise<TaskRecord | null> {
    if (this.redisUrl) {
      try {
        const raw = await this.sendRedisCommand(['ZPOPMIN', 'ai_employee:tasks', '1']);
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          const idx = this.localQueue.findIndex(t => t.id === parsed.id);
          if (idx >= 0) this.localQueue.splice(idx, 1);
          return parsed;
        }
      } catch {
        // Fallback to local queue
      }
    }

    if (this.pgPool && this.mode === 'postgresql_skip_locked') {
      await this.ensurePgSchema();
      const res = await this.pgPool.query(`
        DELETE FROM platform_task_queue
        WHERE seq = (
          SELECT seq FROM platform_task_queue
          ORDER BY priority DESC, seq ASC
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        RETURNING payload_json
      `);
      await this.refreshCountsFromPg();
      const row = res.rows?.[0];
      if (!row) return null;
      return (typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json) as TaskRecord;
    }

    if (this.localQueue.length === 0) return null;
    const next = this.localQueue.shift() || null;
    if (next && this.sqliteDb) {
      this.sqliteDb.prepare('DELETE FROM queue_items WHERE seq = (SELECT seq FROM queue_items WHERE task_id = ? ORDER BY priority DESC, seq ASC LIMIT 1)').run(next.id);
    }
    return next;
  }

  public async moveToDLQ(task: TaskRecord, reason: string): Promise<void> {
    const failedAt = new Date().toISOString();
    const failedTask = { ...task, status: 'FAILED' as const };
    if (this.redisUrl) {
      try {
        await this.sendRedisCommand(['RPUSH', 'ai_employee:dlq', JSON.stringify({ task: failedTask, reason, failedAt })]);
      } catch {
        // Ignore transient Redis error
      }
    } else if (this.pgPool && this.mode === 'postgresql_skip_locked') {
      await this.ensurePgSchema();
      await this.pgPool.query(
        'INSERT INTO platform_task_dlq (task_id, reason, payload_json, failed_at) VALUES ($1, $2, $3::jsonb, $4)',
        [task.id, reason, JSON.stringify(failedTask), failedAt]
      );
      await this.refreshCountsFromPg();
      return;
    } else if (this.sqliteDb) {
      this.sqliteDb.prepare(
        'INSERT INTO queue_dlq (task_id, reason, payload_json, failed_at) VALUES (?, ?, ?, ?)'
      ).run(task.id, reason, JSON.stringify(failedTask), failedAt);
    }
    this.dlq.push({
      task: failedTask,
      reason,
      failedAt
    });
  }

  public getDLQItems(): { task: TaskRecord; reason: string; failedAt: string }[] {
    return [...this.dlq];
  }
}
