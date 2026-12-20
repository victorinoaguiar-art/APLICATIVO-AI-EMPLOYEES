import { describe, it } from 'node:test';
import assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { DatabaseDriver, PgPoolLike, PgQueryResult } from '../db/dbDriver.js';

describe('Phase 1 — Database Persistence Driver', () => {
  it('Initializes driver and inserts record into table', async () => {
    const db = DatabaseDriver.getInstance();
    const status = db.getStatus();
    assert.strictEqual(status.tablesCount >= 11, true);

    const inserted = await db.insert('tasks', 'task_test_1', {
      title: 'Database Test Task',
      status: 'COMPLETED'
    });

    assert.strictEqual(inserted.id, 'task_test_1');

    const found = await db.findById('tasks', 'task_test_1');
    assert.ok(found);
    assert.strictEqual(found?.data.title, 'Database Test Task');

    const health = await db.healthCheck();
    assert.strictEqual(health.ok, true);
  });

  it('Executes real PostgreSQL parameterized SQL against pg.Pool interface', async () => {
    const store = new Map<string, Record<string, any>>();
    const executedSql: string[] = [];

    const mockPool: PgPoolLike = {
      async query(text: string, params: unknown[] = []): Promise<PgQueryResult> {
        executedSql.push(text.trim());
        const normalized = text.replace(/\s+/g, ' ').trim().toUpperCase();

        if (normalized.startsWith('CREATE TABLE') || normalized.startsWith('CREATE INDEX')) {
          return { rows: [], rowCount: 0 };
        }
        if (normalized.startsWith('SELECT 1')) {
          return { rows: [{ ok: 1 }], rowCount: 1 };
        }
        if (normalized.startsWith('INSERT INTO PLATFORM_RECORDS')) {
          const [tableName, id, dataJson, createdAt, updatedAt] = params;
          const row = {
            table_name: tableName,
            id,
            data_json: JSON.parse(String(dataJson)),
            created_at: createdAt,
            updated_at: updatedAt
          };
          store.set(`${tableName}::${id}`, row);
          return { rows: [row], rowCount: 1 };
        }
        if (normalized.includes('WHERE TABLE_NAME = $1 AND ID = $2') && normalized.startsWith('SELECT')) {
          const [tableName, id] = params;
          const row = store.get(`${tableName}::${id}`);
          return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
        }
        if (normalized.includes('WHERE TABLE_NAME = $1') && normalized.startsWith('SELECT')) {
          const [tableName] = params;
          const rows = Array.from(store.values()).filter(r => r.table_name === tableName);
          return { rows, rowCount: rows.length };
        }
        if (normalized.startsWith('UPDATE PLATFORM_RECORDS')) {
          const [dataJson, updatedAt, tableName, id] = params;
          const key = `${tableName}::${id}`;
          const existing = store.get(key);
          if (!existing) return { rows: [], rowCount: 0 };
          const updated = { ...existing, data_json: JSON.parse(String(dataJson)), updated_at: updatedAt };
          store.set(key, updated);
          return { rows: [updated], rowCount: 1 };
        }
        if (normalized.startsWith('DELETE FROM PLATFORM_RECORDS')) {
          const [tableName, id] = params;
          const deleted = store.delete(`${tableName}::${id}`);
          return { rows: [], rowCount: deleted ? 1 : 0 };
        }
        return { rows: [], rowCount: 0 };
      },
      async end() {
        store.clear();
      }
    };

    const pgDb = DatabaseDriver.createInstanceForTesting({ pgPool: mockPool });
    const health = await pgDb.healthCheck();
    assert.strictEqual(health.ok, true);
    assert.strictEqual(health.mode, 'postgresql');

    await pgDb.insert('companies', 'comp_pg_1', { name: 'Empresa PG', tenantId: 't_pg' });
    const fetched = await pgDb.findById('companies', 'comp_pg_1');
    assert.strictEqual(fetched?.data.name, 'Empresa PG');

    const updated = await pgDb.update('companies', 'comp_pg_1', { active: true });
    assert.strictEqual(updated?.data.active, true);
    assert.strictEqual(updated?.data.name, 'Empresa PG');

    const list = await pgDb.findWhere('companies', d => d.tenantId === 't_pg');
    assert.strictEqual(list.length, 1);

    const removed = await pgDb.delete('companies', 'comp_pg_1');
    assert.strictEqual(removed, true);
    assert.strictEqual(await pgDb.findById('companies', 'comp_pg_1'), null);

    assert.ok(executedSql.some(s => s.includes('CREATE TABLE IF NOT EXISTS platform_records')));
    assert.ok(executedSql.some(s => s.includes('ON CONFLICT (table_name, id) DO UPDATE')));
    assert.ok(executedSql.some(s => s.includes('SELECT 1')));
    await pgDb.close();
  });

  it('Persists records across SQLite WAL restarts on disk', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-emp-db-'));
    const dbFile = path.join(tmpDir, 'restart-test.db');
    try {
      const db1 = DatabaseDriver.createInstanceForTesting({ sqlitePath: dbFile });
      await db1.insert('billing_invoices', 'inv_restart_1', { tenantId: 'tenant_a', total: 50000, status: 'PENDING' });
      await db1.close();

      const db2 = DatabaseDriver.createInstanceForTesting({ sqlitePath: dbFile });
      const reloaded = await db2.findById('billing_invoices', 'inv_restart_1');
      assert.ok(reloaded);
      assert.strictEqual(reloaded?.data.total, 50000);
      const list = await db2.listAll('billing_invoices');
      assert.strictEqual(list.length, 1);
      await db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
