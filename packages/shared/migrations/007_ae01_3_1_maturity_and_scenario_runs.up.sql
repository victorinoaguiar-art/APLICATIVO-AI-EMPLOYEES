-- AE-01.3.1 Persistent Scenario Execution Runs, Official Maturity State,
-- Maturity History, Evaluation Evidence, and Human Validation Reviews
-- Migration: 007_ae01_3_1_maturity_and_scenario_runs (UP)
-- Reversible via 007_ae01_3_1_maturity_and_scenario_runs.down.sql

-- 1. Global Scenario Runs (catalog-level deterministic / structural / benchmark runs)
-- Strictly read-only for ae_app_runtime / ae_worker_runtime; mutated via controlled migration/evaluator jobs.
CREATE TABLE IF NOT EXISTS professional_scenario_runs_global (
  run_id TEXT PRIMARY KEY,
  scenario_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  profile_version TEXT NOT NULL,
  procedure_version TEXT NOT NULL DEFAULT '1.0.0',
  scenario_version TEXT NOT NULL DEFAULT '2.0.0',
  evaluator_version TEXT NOT NULL DEFAULT '1.0.0',
  commit_sha TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ NOT NULL,
  environment TEXT NOT NULL DEFAULT 'TEST_LOCAL_ISOLATED',
  execution_type TEXT NOT NULL
    CHECK (execution_type IN (
      'ESTRUTURAL','DETERMINISTICA','SIMULACAO_CONTROLADA',
      'RUNTIME_INTEGRADO','IA_REAL','REVISAO_HUMANA'
    )),
  input_ref TEXT,
  produced_output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  expected_ref_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  criteria_evaluated_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  assertions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  score_0_100 NUMERIC(5,2),
  final_status TEXT NOT NULL
    CHECK (final_status IN (
      'NAO_EXECUTADO','EM_EXECUCAO','APROVADO','REPROVADO',
      'PARCIAL','BLOQUEADO','INTERROMPIDO','AGUARDA_REVISAO_HUMANA'
    )),
  evidence_ref TEXT,
  cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  is_current_version BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_scn_runs_global_role ON professional_scenario_runs_global (role_key, scenario_id);
CREATE INDEX IF NOT EXISTS idx_prof_scn_runs_global_status ON professional_scenario_runs_global (final_status);
CREATE INDEX IF NOT EXISTS idx_prof_scn_runs_global_commit ON professional_scenario_runs_global (commit_sha);

-- 2. Official Unified Maturity State (single source of truth across DB, API, UI, JSON, XLSX, PDF)
CREATE TABLE IF NOT EXISTS professional_maturity_state_global (
  role_key TEXT PRIMARY KEY,
  employee_id INTEGER NOT NULL,
  profile_version TEXT NOT NULL,
  previous_maturity_level TEXT
    CHECK (previous_maturity_level IS NULL OR previous_maturity_level IN ('EP0','EP1','EP2','EP3','EP4','EP5')),
  maturity_level TEXT NOT NULL
    CHECK (maturity_level IN ('EP0','EP1','EP2','EP3','EP4','EP5')),
  differentiation_class TEXT NOT NULL,
  criteria_met_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  criteria_unmet_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  functional_scope_proven TEXT,
  scenarios_prepared INTEGER NOT NULL DEFAULT 7,
  scenarios_unique_executed INTEGER NOT NULL DEFAULT 0,
  scenarios_attempts_total INTEGER NOT NULL DEFAULT 0,
  scenarios_approved INTEGER NOT NULL DEFAULT 0,
  scenarios_failed INTEGER NOT NULL DEFAULT 0,
  scenarios_partial INTEGER NOT NULL DEFAULT 0,
  scenarios_blocked INTEGER NOT NULL DEFAULT 0,
  scenarios_pending INTEGER NOT NULL DEFAULT 7,
  structural_score NUMERIC(5,2),
  deterministic_score NUMERIC(5,2),
  functional_score NUMERIC(5,2),
  real_ai_score NUMERIC(5,2),
  human_score NUMERIC(5,2),
  final_classification TEXT NOT NULL DEFAULT 'NAO_AVALIADO',
  needs_revalidation BOOLEAN NOT NULL DEFAULT FALSE,
  next_requirement TEXT NOT NULL,
  evidence_ref TEXT,
  commit_sha TEXT NOT NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_mat_state_level ON professional_maturity_state_global (maturity_level);
CREATE INDEX IF NOT EXISTS idx_prof_mat_state_diff ON professional_maturity_state_global (differentiation_class);

-- 3. Maturity Change History (supports GLOBAL_CATALOG read-all and TENANT_PRIVATE strict RLS)
CREATE TABLE IF NOT EXISTS professional_maturity_history (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('GLOBAL_CATALOG','TENANT_PRIVATE')),
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  profile_version TEXT NOT NULL,
  previous_level TEXT,
  new_level TEXT NOT NULL CHECK (new_level IN ('EP0','EP1','EP2','EP3','EP4','EP5')),
  reason TEXT NOT NULL,
  criteria_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence_ref TEXT,
  commit_sha TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_mat_hist_role ON professional_maturity_history (role_key, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_prof_mat_hist_tenant ON professional_maturity_history (tenant_id, scope);

-- 4. Tenant-Isolated Scenario Runs (private enterprise evaluations NEVER leak into global catalog)
CREATE TABLE IF NOT EXISTS professional_scenario_runs_tenant (
  run_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  profile_version TEXT NOT NULL,
  procedure_version TEXT NOT NULL DEFAULT '1.0.0',
  scenario_version TEXT NOT NULL DEFAULT '2.0.0',
  evaluator_version TEXT NOT NULL DEFAULT '1.0.0',
  commit_sha TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ NOT NULL,
  environment TEXT NOT NULL DEFAULT 'TEST_LOCAL_ISOLATED',
  execution_type TEXT NOT NULL
    CHECK (execution_type IN (
      'ESTRUTURAL','DETERMINISTICA','SIMULACAO_CONTROLADA',
      'RUNTIME_INTEGRADO','IA_REAL','REVISAO_HUMANA'
    )),
  input_ref TEXT,
  produced_output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  expected_ref_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  criteria_evaluated_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  assertions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  score_0_100 NUMERIC(5,2),
  final_status TEXT NOT NULL
    CHECK (final_status IN (
      'NAO_EXECUTADO','EM_EXECUCAO','APROVADO','REPROVADO',
      'PARCIAL','BLOQUEADO','INTERROMPIDO','AGUARDA_REVISAO_HUMANA'
    )),
  evidence_ref TEXT,
  cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  is_current_version BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_scn_runs_tenant ON professional_scenario_runs_tenant (tenant_id, role_key);

-- 5. Evaluation Evidence References (tenant-isolated with FORCE RLS)
CREATE TABLE IF NOT EXISTS professional_evaluation_evidence_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  evaluation_id TEXT,
  run_id TEXT,
  role_key TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  storage_ref TEXT,
  sha256 TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_eval_ev_tenant ON professional_evaluation_evidence_rel (tenant_id, role_key);

-- 6. Human Professional Validation Reviews (tenant-isolated with FORCE RLS)
CREATE TABLE IF NOT EXISTS professional_validation_reviews_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  profile_version TEXT NOT NULL,
  reviewer_id TEXT NOT NULL,
  reviewer_role TEXT NOT NULL,
  review_type TEXT NOT NULL,
  score_0_100 NUMERIC(5,2),
  decision TEXT NOT NULL CHECK (decision IN ('APROVADO','REPROVADO','REVISAO_NECESSARIA','PENDENTE')),
  notes TEXT,
  evidence_ref TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_val_rev_tenant ON professional_validation_reviews_rel (tenant_id, role_key);

-- 7. FORCE ROW LEVEL SECURITY on all tenant-owned tables (aligned with migrations 004/006)
DO $$
BEGIN
  ALTER TABLE professional_maturity_history ENABLE ROW LEVEL SECURITY;
  ALTER TABLE professional_maturity_history FORCE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS rls_maturity_hist_select ON professional_maturity_history;
  DROP POLICY IF EXISTS rls_maturity_hist_insert ON professional_maturity_history;
  DROP POLICY IF EXISTS rls_backup_role_select ON professional_maturity_history;
  CREATE POLICY rls_maturity_hist_select ON professional_maturity_history
    FOR SELECT USING (
      scope = 'GLOBAL_CATALOG'
      OR app_is_platform_admin()
      OR tenant_id = app_current_tenant_id()
    );
  CREATE POLICY rls_maturity_hist_insert ON professional_maturity_history
    FOR INSERT WITH CHECK (
      app_is_platform_admin()
      OR (scope = 'TENANT_PRIVATE' AND tenant_id = app_current_tenant_id())
    );
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    CREATE POLICY rls_backup_role_select ON professional_maturity_history
      FOR SELECT TO ae_backup_role USING (true);
  END IF;
END $$;

DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'professional_scenario_runs_tenant',
    'professional_evaluation_evidence_rel',
    'professional_validation_reviews_rel'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_worker_access ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_backup_role_select ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY rls_tenant_isolation ON %I FOR ALL USING (app_is_platform_admin() OR tenant_id = app_current_tenant_id()) WITH CHECK (app_is_platform_admin() OR tenant_id = app_current_tenant_id())',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY rls_worker_access ON %I FOR ALL USING (app_is_worker()) WITH CHECK (app_is_worker())',
      tbl
    );
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
      EXECUTE format(
        'CREATE POLICY rls_backup_role_select ON %I FOR SELECT TO ae_backup_role USING (true)',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 8. Least-privilege grants (idempotent; global catalog stays strictly read-only for runtime roles!)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
      professional_profiles_global, professional_profile_versions,
      professional_procedures_global, professional_knowledge_rules,
      professional_scenarios_global,
      professional_scenario_runs_global, professional_maturity_state_global
    FROM ae_app_runtime;
    GRANT SELECT ON
      professional_profiles_global, professional_profile_versions,
      professional_procedures_global, professional_knowledge_rules,
      professional_scenarios_global,
      professional_scenario_runs_global, professional_maturity_state_global
    TO ae_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      professional_scenario_runs_tenant,
      professional_evaluation_evidence_rel,
      professional_validation_reviews_rel,
      professional_maturity_history
    TO ae_app_runtime;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
      professional_profiles_global, professional_profile_versions,
      professional_procedures_global, professional_knowledge_rules,
      professional_scenarios_global,
      professional_scenario_runs_global, professional_maturity_state_global
    FROM ae_worker_runtime;
    GRANT SELECT ON
      professional_profiles_global, professional_profile_versions,
      professional_procedures_global, professional_knowledge_rules,
      professional_scenarios_global,
      professional_scenario_runs_global, professional_maturity_state_global
    TO ae_worker_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      professional_scenario_runs_tenant,
      professional_evaluation_evidence_rel,
      professional_validation_reviews_rel,
      professional_maturity_history
    TO ae_worker_runtime;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    GRANT SELECT ON
      professional_scenario_runs_global,
      professional_maturity_state_global,
      professional_maturity_history,
      professional_scenario_runs_tenant,
      professional_evaluation_evidence_rel,
      professional_validation_reviews_rel
    TO ae_auditor_ro;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    GRANT SELECT ON
      professional_scenario_runs_global,
      professional_maturity_state_global,
      professional_maturity_history,
      professional_scenario_runs_tenant,
      professional_evaluation_evidence_rel,
      professional_validation_reviews_rel
    TO ae_backup_role;
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES ('007_ae01_3_1_maturity_and_scenario_runs', 'AE-01.3.1 individual scenario execution runs, official unified maturity state, maturity change history, evaluation evidence, and human validation reviews with FORCE RLS')
ON CONFLICT (version) DO NOTHING;
