import { randomBytes } from 'node:crypto';
import pg from 'pg';
import {
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations,
  applyProfessionalSpecializationMigrations,
  applyMaturityAndScenarioRunsMigrations,
  applyAe02IntelligenceAndOrgMigrations,
  applyAe03EnterpriseExecutionMigrations,
  applyAe04IntegrationsAndCommercialMigrations,
  getAppliedSchemaMigrations
} from '@ai-employee/shared';

const { Pool } = pg;

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      out[k] = v === undefined ? true : v;
    }
  }
  return out;
}

/**
 * Controlled PostgreSQL migration runner (separated from API/Worker runtime).
 * Must be executed with DATABASE_MIGRATION_URL (owner role) prior to starting
 * least-privilege API (ae_app_runtime) and Worker (ae_worker_runtime).
 *
 * Optionally provisions login passwords for runtime roles in isolated TEST environments
 * when `--provision-test-roles` is passed (passwords come from env or CSPRNG, never hardcoded).
 */
async function main() {
  const args = parseArgs(process.argv);
  const dbUrl = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_MIGRATION_URL ou DATABASE_URL é obrigatório para executar migrações.');
  }

  const pool = new Pool({ connectionString: dbUrl, max: 4 });
  pool.on('error', () => {});

  try {
    const idRes = await pool.query(`SELECT current_user AS usr, current_database() AS db`);
    console.log(JSON.stringify({ event: 'MIGRATION_START', user: idRes.rows[0]?.usr, database: idRes.rows[0]?.db }));

    const r1 = await applyOperationalSecurityMigrations(pool);
    const r2 = await applyWorkerQueueMigrations(pool);
    const r3 = await applyDataConsolidationMigrations(pool, { skipRlsIfUnprivileged: false });
    const r5 = await applyCentralAuthAndSchedulerMigrations(pool, { skipIfUnprivileged: false });
    const r6 = await applyProfessionalSpecializationMigrations(pool, { skipIfUnprivileged: false });
    const r7 = await applyMaturityAndScenarioRunsMigrations(pool, { skipIfUnprivileged: false });
    const r8 = await applyAe02IntelligenceAndOrgMigrations(pool, { skipIfUnprivileged: false });
    const r9 = await applyAe03EnterpriseExecutionMigrations(pool, { skipIfUnprivileged: false });
    const r10 = await applyAe04IntegrationsAndCommercialMigrations(pool, { skipIfUnprivileged: false });

    const generatedCreds = {};
    if (args['provision-test-roles']) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('REFUSING --provision-test-roles in NODE_ENV=production');
      }
      const roleSpecs = [
        { role: 'ae_app_runtime', envVar: 'AE_APP_RUNTIME_PASSWORD' },
        { role: 'ae_worker_runtime', envVar: 'AE_WORKER_RUNTIME_PASSWORD' },
        { role: 'ae_auditor_ro', envVar: 'AE_AUDITOR_RO_PASSWORD' },
        { role: 'ae_backup_role', envVar: 'AE_BACKUP_ROLE_PASSWORD' }
      ];
      for (const spec of roleSpecs) {
        const pwd = process.env[spec.envVar] || randomBytes(20).toString('hex');
        const safePwd = pwd.replace(/'/g, "''");
        await pool.query(`ALTER ROLE ${spec.role} WITH LOGIN PASSWORD '${safePwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
        generatedCreds[spec.role] = pwd;
      }
      // Re-run 005, 006 & 007 grants/policies idempotently now that roles exist with LOGIN
      await applyCentralAuthAndSchedulerMigrations(pool, { skipIfUnprivileged: false });
      await applyProfessionalSpecializationMigrations(pool, { skipIfUnprivileged: false });
      await applyMaturityAndScenarioRunsMigrations(pool, { skipIfUnprivileged: false });
      await applyAe02IntelligenceAndOrgMigrations(pool, { skipIfUnprivileged: false });
      await applyAe03EnterpriseExecutionMigrations(pool, { skipIfUnprivileged: false });
      await applyAe04IntegrationsAndCommercialMigrations(pool, { skipIfUnprivileged: false });
    }

    const applied = Array.from(await getAppliedSchemaMigrations(pool)).sort();
    console.log(JSON.stringify({
      event: 'MIGRATION_DONE',
      r1,
      r2,
      r3,
      r5,
      r6,
      r7,
      r8,
      r9,
      r10,
      appliedVersions: applied,
      ...(args['emit-role-creds'] ? { roleCredentials: generatedCreds } : {})
    }));
  } finally {
    await pool.end();
  }
}

main().catch(err => {
  console.error('[MIGRATION_FATAL]', err?.message || err);
  process.exit(1);
});
