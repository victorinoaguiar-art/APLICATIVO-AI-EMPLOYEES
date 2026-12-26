import type { PgPoolLike } from '../dbDriver.js';

export const AE01_2_RELATIONAL_MIGRATION_VERSION = '003_ae01_2_relational_core';
export const AE01_2_RLS_MIGRATION_VERSION = '004_ae01_2_rls_and_roles';

function readMigrationSql(filename: string): string {
  const getBuiltin = (process as any).getBuiltinModule;
  if (typeof getBuiltin !== 'function') {
    throw new Error('Node builtin modules unavailable to load SQL migrations.');
  }
  const fs = getBuiltin('node:fs');
  const path = getBuiltin('node:path');
  const candidates = [
    path.resolve(process.cwd(), 'packages', 'shared', 'migrations', filename),
    path.resolve(process.cwd(), '..', '..', 'packages', 'shared', 'migrations', filename),
    path.resolve(__dirname, '..', '..', '..', 'migrations', filename)
  ];
  for (const fp of candidates) {
    if (fs.existsSync(fp)) {
      return fs.readFileSync(fp, 'utf8');
    }
  }
  throw new Error(`Migration SQL file not found: ${filename} (searched ${candidates.join(', ')})`);
}

export async function applyDataConsolidationMigrations(
  pool: PgPoolLike,
  options?: { skipRlsIfUnprivileged?: boolean }
): Promise<{
  relationalApplied: boolean;
  rlsApplied: boolean;
  rlsWarning?: string;
  versions: string[];
}> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-01.2 migrations without PostgreSQL pool.');
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const up003 = readMigrationSql('003_ae01_2_relational_core.up.sql');
  const prev003 = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
    AE01_2_RELATIONAL_MIGRATION_VERSION
  ]);
  await pool.query(up003);
  const relationalApplied = prev003.rows.length === 0;

  let rlsApplied = false;
  let rlsWarning: string | undefined;
  try {
    const up004 = readMigrationSql('004_ae01_2_rls_and_roles.up.sql');
    const prev004 = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE01_2_RLS_MIGRATION_VERSION
    ]);
    await pool.query(up004);
    rlsApplied = prev004.rows.length === 0;
  } catch (err) {
    if (options?.skipRlsIfUnprivileged) {
      rlsWarning = err instanceof Error ? err.message : String(err);
    } else {
      throw err;
    }
  }

  return {
    relationalApplied,
    rlsApplied,
    ...(rlsWarning ? { rlsWarning } : {}),
    versions: [AE01_2_RELATIONAL_MIGRATION_VERSION, AE01_2_RLS_MIGRATION_VERSION]
  };
}

export async function rollbackDataConsolidationMigrations(pool: PgPoolLike): Promise<{ rolledBack: string[] }> {
  const down004 = readMigrationSql('004_ae01_2_rls_and_roles.down.sql');
  const down003 = readMigrationSql('003_ae01_2_relational_core.down.sql');
  await pool.query(down004);
  await pool.query(down003);
  return { rolledBack: [AE01_2_RLS_MIGRATION_VERSION, AE01_2_RELATIONAL_MIGRATION_VERSION] };
}
