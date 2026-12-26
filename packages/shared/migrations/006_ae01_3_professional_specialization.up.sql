-- AE-01.3 Professional Specialization, Structured Profiles, Knowledge Rules, Procedures, Scenarios, Evaluations & Tenant Customizations
-- Migration: 006_ae01_3_professional_specialization (UP)
-- Reversible via 006_ae01_3_professional_specialization.down.sql
-- Preserves 001–005 and enforces strict RLS separation between global catalog and tenant-owned customizations/evaluations.

-- 1. Global Catalog Tables (read-only for tenant operational roles; mutated only via migrations / platform admin)
CREATE TABLE IF NOT EXISTS professional_profiles_global (
  role_key TEXT PRIMARY KEY,
  employee_id INTEGER NOT NULL UNIQUE,
  display_name_pt TEXT NOT NULL,
  original_name TEXT NOT NULL,
  department TEXT NOT NULL,
  specialty TEXT NOT NULL,
  category TEXT NOT NULL,
  knowledge_area TEXT NOT NULL,
  maturity_level TEXT NOT NULL DEFAULT 'EP2'
    CHECK (maturity_level IN ('EP0','EP1','EP2','EP3','EP4','EP5')),
  initial_maturity_level TEXT NOT NULL DEFAULT 'EP1'
    CHECK (initial_maturity_level IN ('EP0','EP1','EP2','EP3','EP4','EP5')),
  current_version TEXT NOT NULL DEFAULT '1.0.0',
  is_priority_15 BOOLEAN NOT NULL DEFAULT FALSE,
  schema_valid BOOLEAN NOT NULL DEFAULT FALSE,
  profile_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_profiles_dept ON professional_profiles_global (department);
CREATE INDEX IF NOT EXISTS idx_prof_profiles_maturity ON professional_profiles_global (maturity_level);
CREATE INDEX IF NOT EXISTS idx_prof_profiles_priority ON professional_profiles_global (is_priority_15) WHERE is_priority_15 = TRUE;

CREATE TABLE IF NOT EXISTS professional_profile_versions (
  id TEXT PRIMARY KEY,
  role_key TEXT NOT NULL REFERENCES professional_profiles_global(role_key) ON DELETE RESTRICT,
  version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('DRAFT','ACTIVE','DEPRECATED','ROLLED_BACK')),
  change_summary TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  profile_snapshot JSONB NOT NULL,
  evidence_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_key, version)
);
CREATE INDEX IF NOT EXISTS idx_prof_versions_role ON professional_profile_versions (role_key, created_at DESC);

CREATE TABLE IF NOT EXISTS professional_procedures_global (
  id TEXT PRIMARY KEY,
  role_key TEXT NOT NULL REFERENCES professional_profiles_global(role_key) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  objective TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DEFINIDO'
    CHECK (status IN ('DEFINIDO','CONFIGURADO','EXECUTAVEL','TESTADO','DEPENDENTE_FERRAMENTA_EXTERNA','DEPENDENTE_REVISAO_HUMANA')),
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  human_owner TEXT,
  definition_json JSONB NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_proc_role ON professional_procedures_global (role_key);
CREATE INDEX IF NOT EXISTS idx_prof_proc_status ON professional_procedures_global (status);

CREATE TABLE IF NOT EXISTS professional_knowledge_rules (
  id TEXT PRIMARY KEY,
  country TEXT NOT NULL DEFAULT 'AO',
  jurisdiction TEXT NOT NULL DEFAULT 'Angola',
  sector TEXT,
  department TEXT,
  role_key TEXT,
  rule_type TEXT NOT NULL
    CHECK (rule_type IN (
      'REGRA_LEGAL_CONFIRMADA','REGRA_CONTABILISTICA','PROCEDIMENTO_INTERNO',
      'BOA_PRATICA','PRESSUPOSTO','ESTIMATIVA','PARAMETRO_SIMULACAO','POR_CONFIRMAR'
    )),
  description TEXT NOT NULL,
  source TEXT NOT NULL,
  document_ref TEXT,
  published_at TEXT,
  effective_date TEXT,
  expires_at TEXT,
  validation_status TEXT NOT NULL DEFAULT 'POR_CONFIRMAR'
    CHECK (validation_status IN ('CONFIRMADA','CONFIRMADA_REPOSITORIO','EXIGE_VALIDACAO_HUMANA','POR_CONFIRMAR','EXPIRADA','REVOGADA')),
  validated_by TEXT,
  version TEXT NOT NULL DEFAULT '1.0.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_rules_country_dept ON professional_knowledge_rules (country, department);

CREATE TABLE IF NOT EXISTS professional_scenarios_global (
  scenario_id TEXT PRIMARY KEY,
  legacy_scenario_id TEXT,
  role_key TEXT NOT NULL REFERENCES professional_profiles_global(role_key) ON DELETE RESTRICT,
  profile_version TEXT NOT NULL DEFAULT '1.0.0',
  category TEXT NOT NULL,
  sector TEXT NOT NULL,
  deterministic_capable BOOLEAN NOT NULL DEFAULT FALSE,
  requires_real_ai BOOLEAN NOT NULL DEFAULT TRUE,
  requires_human_review BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PREPARADO',
  scenario_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_scn_role ON professional_scenarios_global (role_key);
CREATE INDEX IF NOT EXISTS idx_prof_scn_cat ON professional_scenarios_global (category);

-- 2. Tenant-Isolated Tables (FORCE ROW LEVEL SECURITY)
CREATE TABLE IF NOT EXISTS tenant_profile_customizations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  base_version TEXT NOT NULL DEFAULT '1.0.0',
  custom_instructions TEXT,
  custom_procedures_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  custom_limits_note TEXT,
  sector_override TEXT,
  updated_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, role_key)
);
CREATE INDEX IF NOT EXISTS idx_tenant_prof_cust_tenant ON tenant_profile_customizations (tenant_id, active);

CREATE TABLE IF NOT EXISTS professional_evaluations_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  profile_version TEXT NOT NULL DEFAULT '1.0.0',
  scenario_id TEXT,
  evaluation_layer TEXT NOT NULL
    CHECK (evaluation_layer IN ('L1_ESTRUTURAL','L2_DETERMINISTICA','L3_FUNCIONAL','L4_IA_REAL','L5_REVISAO_HUMANA')),
  score_0_100 NUMERIC(5,2),
  classification TEXT NOT NULL DEFAULT 'NAO_AVALIADO',
  critical_veto BOOLEAN NOT NULL DEFAULT FALSE,
  veto_reasons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  criteria_breakdown_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_ref TEXT,
  evaluated_by TEXT NOT NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_eval_tenant_role ON professional_evaluations_rel (tenant_id, role_key, evaluated_at DESC);

CREATE TABLE IF NOT EXISTS professional_training_needs_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  gap_type TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'MEDIA'
    CHECK (priority IN ('CRITICA','ALTA','MEDIA','BAIXA')),
  recommendation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ABERTA'
    CHECK (status IN ('ABERTA','EM_CURSO','RESOLVIDA','ACEITE_COM_LIMITACAO')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prof_train_tenant_role ON professional_training_needs_rel (tenant_id, role_key);

CREATE TABLE IF NOT EXISTS task_intake_states_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  procedure_id TEXT,
  status TEXT NOT NULL DEFAULT 'COMPLETO'
    CHECK (status IN ('COMPLETO','AGUARDA_INFORMACAO','CONTRADITORIO','PARCIAL_EM_CURSO')),
  classified_inputs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_questions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  partial_results_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_task_intake_tenant_task ON task_intake_states_rel (tenant_id, task_id);

-- 3. Track exact profileVersion on tasks without altering historical rows
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tasks_rel') THEN
    ALTER TABLE tasks_rel ADD COLUMN IF NOT EXISTS profile_version TEXT;
  END IF;
END $$;

-- 4. FORCE ROW LEVEL SECURITY on all tenant-owned specialization tables
DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'tenant_profile_customizations',
    'professional_evaluations_rel',
    'professional_training_needs_rel',
    'task_intake_states_rel'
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

-- 5. Least-privilege grants (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON professional_profiles_global, professional_profile_versions, professional_procedures_global, professional_knowledge_rules, professional_scenarios_global FROM ae_app_runtime;
    GRANT SELECT ON professional_profiles_global, professional_profile_versions, professional_procedures_global, professional_knowledge_rules, professional_scenarios_global TO ae_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_profile_customizations, professional_evaluations_rel, professional_training_needs_rel, task_intake_states_rel TO ae_app_runtime;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON professional_profiles_global, professional_profile_versions, professional_procedures_global, professional_knowledge_rules, professional_scenarios_global FROM ae_worker_runtime;
    GRANT SELECT ON professional_profiles_global, professional_profile_versions, professional_procedures_global, professional_knowledge_rules, professional_scenarios_global TO ae_worker_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_profile_customizations, professional_evaluations_rel, professional_training_needs_rel, task_intake_states_rel TO ae_worker_runtime;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    GRANT SELECT ON professional_profiles_global, professional_profile_versions, professional_procedures_global, professional_knowledge_rules, professional_scenarios_global, tenant_profile_customizations, professional_evaluations_rel, professional_training_needs_rel, task_intake_states_rel TO ae_auditor_ro;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    GRANT SELECT ON professional_profiles_global, professional_profile_versions, professional_procedures_global, professional_knowledge_rules, professional_scenarios_global, tenant_profile_customizations, professional_evaluations_rel, professional_training_needs_rel, task_intake_states_rel TO ae_backup_role;
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES ('006_ae01_3_professional_specialization', 'AE-01.3 global versioned professional profiles, procedures, knowledge rules, scenarios, tenant-isolated customizations, evaluations, training needs, and intake state persistence with FORCE RLS')
ON CONFLICT (version) DO NOTHING;
