import type { PgPoolLike } from '../dbDriver.js';

export const AE01_2_1_MIGRATION_VERSION = '005_ae01_2_1_central_auth_and_scheduler';
export const AE01_3_MIGRATION_VERSION = '006_ae01_3_professional_specialization';
export const AE01_3_1_MIGRATION_VERSION = '007_ae01_3_1_maturity_and_scenario_runs';
export const AE02_MIGRATION_VERSION = '008_ae02_memory_learning_training_org_teams';
export const AE03_MIGRATION_VERSION = '009_ae03_enterprise_execution_bi_performance';
export const AE04_MIGRATION_VERSION = '010_ae04_integrations_commercial_marketplace_mobile';
export const AE_C02_MIGRATION_VERSION = '011_ae_c02_universal_integrations';

export const REQUIRED_SCHEMA_MIGRATIONS = [
  '001_ae01_1_operational_security',
  '002_ae01_1_1_worker_queue',
  '003_ae01_2_relational_core',
  '004_ae01_2_rls_and_roles',
  '005_ae01_2_1_central_auth_and_scheduler',
  '006_ae01_3_professional_specialization',
  '007_ae01_3_1_maturity_and_scenario_runs',
  '008_ae02_memory_learning_training_org_teams',
  '009_ae03_enterprise_execution_bi_performance',
  '010_ae04_integrations_commercial_marketplace_mobile',
  '011_ae_c02_universal_integrations'
];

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

export async function getAppliedSchemaMigrations(pool: PgPoolLike): Promise<Set<string>> {
  try {
    const res = await pool.query(`SELECT version FROM schema_migrations`);
    return new Set((res.rows || []).map(r => String(r.version)));
  } catch {
    return new Set();
  }
}

export async function hasAllRequiredMigrations(pool: PgPoolLike): Promise<boolean> {
  const applied = await getAppliedSchemaMigrations(pool);
  return REQUIRED_SCHEMA_MIGRATIONS.every(v => applied.has(v));
}

export async function applyCentralAuthAndSchedulerMigrations(
  pool: PgPoolLike,
  options?: { skipIfUnprivileged?: boolean }
): Promise<{ applied: boolean; version: string; warning?: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-01.2.1 migration without PostgreSQL pool.');
  }

  try {
    const prev = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE01_2_1_MIGRATION_VERSION
    ]);
    const up005 = readMigrationSql('005_ae01_2_1_central_auth_and_scheduler.up.sql');
    await pool.query(up005);
    return { applied: prev.rows.length === 0, version: AE01_2_1_MIGRATION_VERSION };
  } catch (err) {
    if (options?.skipIfUnprivileged) {
      return {
        applied: false,
        version: AE01_2_1_MIGRATION_VERSION,
        warning: err instanceof Error ? err.message : String(err)
      };
    }
    throw err;
  }
}

export async function rollbackCentralAuthAndSchedulerMigrations(pool: PgPoolLike): Promise<void> {
  const down005 = readMigrationSql('005_ae01_2_1_central_auth_and_scheduler.down.sql');
  await pool.query(down005);
}

export async function applyProfessionalSpecializationMigrations(
  pool: PgPoolLike,
  options?: { skipIfUnprivileged?: boolean }
): Promise<{ applied: boolean; version: string; warning?: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-01.3 migration without PostgreSQL pool.');
  }

  try {
    const prev = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE01_3_MIGRATION_VERSION
    ]);
    const up006 = readMigrationSql('006_ae01_3_professional_specialization.up.sql');
    await pool.query(up006);
    return { applied: prev.rows.length === 0, version: AE01_3_MIGRATION_VERSION };
  } catch (err) {
    if (options?.skipIfUnprivileged) {
      return {
        applied: false,
        version: AE01_3_MIGRATION_VERSION,
        warning: err instanceof Error ? err.message : String(err)
      };
    }
    throw err;
  }
}

export async function rollbackProfessionalSpecializationMigrations(pool: PgPoolLike): Promise<void> {
  const down006 = readMigrationSql('006_ae01_3_professional_specialization.down.sql');
  await pool.query(down006);
}

export async function applyMaturityAndScenarioRunsMigrations(
  pool: PgPoolLike,
  options?: { skipIfUnprivileged?: boolean }
): Promise<{ applied: boolean; version: string; warning?: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-01.3.1 migration without PostgreSQL pool.');
  }

  try {
    const prev = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE01_3_1_MIGRATION_VERSION
    ]);
    const up007 = readMigrationSql('007_ae01_3_1_maturity_and_scenario_runs.up.sql');
    await pool.query(up007);
    return { applied: prev.rows.length === 0, version: AE01_3_1_MIGRATION_VERSION };
  } catch (err) {
    if (options?.skipIfUnprivileged) {
      return {
        applied: false,
        version: AE01_3_1_MIGRATION_VERSION,
        warning: err instanceof Error ? err.message : String(err)
      };
    }
    throw err;
  }
}

export async function rollbackMaturityAndScenarioRunsMigrations(pool: PgPoolLike): Promise<void> {
  const down007 = readMigrationSql('007_ae01_3_1_maturity_and_scenario_runs.down.sql');
  await pool.query(down007);
}

export async function applyAe02IntelligenceAndOrgMigrations(
  pool: PgPoolLike,
  options?: { skipIfUnprivileged?: boolean }
): Promise<{ applied: boolean; version: string; warning?: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-02 migration without PostgreSQL pool.');
  }
  try {
    const prev = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE02_MIGRATION_VERSION
    ]);
    const up008 = readMigrationSql('008_ae02_memory_learning_training_org_teams.up.sql');
    await pool.query(up008);
    return { applied: prev.rows.length === 0, version: AE02_MIGRATION_VERSION };
  } catch (err) {
    if (options?.skipIfUnprivileged) {
      return {
        applied: false,
        version: AE02_MIGRATION_VERSION,
        warning: err instanceof Error ? err.message : String(err)
      };
    }
    throw err;
  }
}

export async function rollbackAe02IntelligenceAndOrgMigrations(pool: PgPoolLike): Promise<void> {
  const down008 = readMigrationSql('008_ae02_memory_learning_training_org_teams.down.sql');
  await pool.query(down008);
}

export async function applyAe03EnterpriseExecutionMigrations(
  pool: PgPoolLike,
  options?: { skipIfUnprivileged?: boolean }
): Promise<{ applied: boolean; version: string; warning?: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-03 migration without PostgreSQL pool.');
  }
  try {
    const prev = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE03_MIGRATION_VERSION
    ]);
    const up009 = readMigrationSql('009_ae03_enterprise_execution_bi_performance.up.sql');
    await pool.query(up009);
    return { applied: prev.rows.length === 0, version: AE03_MIGRATION_VERSION };
  } catch (err) {
    if (options?.skipIfUnprivileged) {
      return {
        applied: false,
        version: AE03_MIGRATION_VERSION,
        warning: err instanceof Error ? err.message : String(err)
      };
    }
    throw err;
  }
}

export async function rollbackAe03EnterpriseExecutionMigrations(pool: PgPoolLike): Promise<void> {
  const down009 = readMigrationSql('009_ae03_enterprise_execution_bi_performance.down.sql');
  await pool.query(down009);
}

export async function applyAe04IntegrationsAndCommercialMigrations(
  pool: PgPoolLike,
  options?: { skipIfUnprivileged?: boolean }
): Promise<{ applied: boolean; version: string; warning?: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-04 migration without PostgreSQL pool.');
  }
  try {
    const prev = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE04_MIGRATION_VERSION
    ]);
    const up010 = readMigrationSql('010_ae04_integrations_commercial_marketplace_mobile.up.sql');
    await pool.query(up010);
    return { applied: prev.rows.length === 0, version: AE04_MIGRATION_VERSION };
  } catch (err) {
    if (options?.skipIfUnprivileged) {
      return {
        applied: false,
        version: AE04_MIGRATION_VERSION,
        warning: err instanceof Error ? err.message : String(err)
      };
    }
    throw err;
  }
}

export async function rollbackAe04IntegrationsAndCommercialMigrations(pool: PgPoolLike): Promise<void> {
  const down010 = readMigrationSql('010_ae04_integrations_commercial_marketplace_mobile.down.sql');
  await pool.query(down010);
}

export async function applyAeC02UniversalIntegrationsMigrations(
  pool: PgPoolLike,
  options?: { skipIfUnprivileged?: boolean }
): Promise<{ applied: boolean; version: string; warning?: string }> {
  if (!pool) {
    throw new Error('POSTGRES_REQUIRED: Cannot apply AE-C02 migration without PostgreSQL pool.');
  }
  try {
    const prev = await pool.query(`SELECT version FROM schema_migrations WHERE version = $1`, [
      AE_C02_MIGRATION_VERSION
    ]);
    const up011 = readMigrationSql('011_ae_c02_universal_integrations_contaai_local_agent_marketplace.up.sql');
    await pool.query(up011);
    return { applied: prev.rows.length === 0, version: AE_C02_MIGRATION_VERSION };
  } catch (err) {
    if (options?.skipIfUnprivileged) {
      return {
        applied: false,
        version: AE_C02_MIGRATION_VERSION,
        warning: err instanceof Error ? err.message : String(err)
      };
    }
    throw err;
  }
}

export async function rollbackAeC02UniversalIntegrationsMigrations(pool: PgPoolLike): Promise<void> {
  const down011 = readMigrationSql('011_ae_c02_universal_integrations_contaai_local_agent_marketplace.down.sql');
  await pool.query(down011);
}
