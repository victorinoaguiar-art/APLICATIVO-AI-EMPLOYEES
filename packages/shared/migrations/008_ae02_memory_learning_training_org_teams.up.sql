-- AE-02: Inteligência Profissional e Organização Digital (M01–M16)
-- Migration: 008_ae02_memory_learning_training_org_teams (UP)
-- Reversible via 008_ae02_memory_learning_training_org_teams.down.sql

-- ============================================================
-- M01 — Memória Profissional Permanente
-- ============================================================
CREATE TABLE IF NOT EXISTS memory_entries_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN (
    'ORGANIZATION','COMPANY','CLIENT','USER','DEPARTMENT',
    'HIRED_EMPLOYEE','PROJECT','CONVERSATION','TASK'
  )),
  scope_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'CONVERSATION_MEMORY','TASK_MEMORY','USER_PREFERENCES',
    'COMPANY_PROCEDURES','AUTHORIZED_KNOWLEDGE','PAST_DECISIONS',
    'APPROVED_CORRECTIONS','DOCUMENT_TEMPLATES','WORK_HISTORY',
    'BUSINESS_RULES'
  )),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_ref TEXT,
  evidence_refs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  permissions_json JSONB NOT NULL DEFAULT '["TENANT_READ"]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED','EXPIRED','DELETED','ARCHIVED')),
  retention_policy TEXT NOT NULL DEFAULT 'STANDARD_365D',
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mem_entries_tenant_scope ON memory_entries_rel (tenant_id, scope_type, scope_id, status);
CREATE INDEX IF NOT EXISTS idx_mem_entries_tenant_cat ON memory_entries_rel (tenant_id, category, status);

CREATE TABLE IF NOT EXISTS memory_entry_history_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  memory_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('CREATED','UPDATED','RECTIFIED','REVOKED','DELETED','RESTORED','EXPORTED')),
  previous_content TEXT,
  new_content TEXT,
  reason TEXT,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mem_hist_tenant_mem ON memory_entry_history_rel (tenant_id, memory_id, version DESC);

CREATE TABLE IF NOT EXISTS memory_usage_log_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  memory_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  task_id TEXT,
  conversation_id TEXT,
  retrieval_mode TEXT NOT NULL DEFAULT 'LEXICAL_LOCAL' CHECK (retrieval_mode IN ('LEXICAL_LOCAL','SEMANTIC_AUTHORIZED','HYBRID_FALLBACK_LEXICAL')),
  relevance_score NUMERIC(6,4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mem_usage_tenant_task ON memory_usage_log_rel (tenant_id, task_id);

-- ============================================================
-- M02 — Aprendizagem por Correcções Supervisionadas
-- ============================================================
CREATE TABLE IF NOT EXISTS learning_correction_proposals_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  task_id TEXT,
  conversation_id TEXT,
  application_scope TEXT NOT NULL CHECK (application_scope IN (
    'TASK_ONLY','CONVERSATION','CLIENT','PROJECT',
    'EMPLOYEE','DEPARTMENT','COMPANY'
  )),
  scope_ref TEXT,
  original_output_excerpt TEXT NOT NULL,
  corrected_content TEXT NOT NULL,
  rationale TEXT NOT NULL,
  domain_conditions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK (status IN (
    'PROPOSED','APPROVED','REJECTED','REVERTED','SUPERSEDED','CONFLICT_DETECTED'
  )),
  contradiction_with_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  applied_count INTEGER NOT NULL DEFAULT 0,
  positive_outcomes INTEGER NOT NULL DEFAULT 0,
  negative_outcomes INTEGER NOT NULL DEFAULT 0,
  effective_from TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  proposed_by TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  reverted_by TEXT,
  reverted_at TIMESTAMPTZ,
  revert_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_learn_prop_tenant_role ON learning_correction_proposals_rel (tenant_id, role_key, status);

-- ============================================================
-- M03 — Centro de Formação Personalizada
-- ============================================================
CREATE TABLE IF NOT EXISTS training_materials_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  title TEXT NOT NULL,
  material_type TEXT NOT NULL CHECK (material_type IN (
    'PDF','DOCX','XLSX','TXT','CSV','IMAGE','MANUAL','SOP','TEMPLATE','AUDIOVISUAL'
  )),
  file_name TEXT,
  mime_type TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL,
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  duplicate_of_id TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  chapters_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  extracted_text TEXT NOT NULL DEFAULT '',
  source_label TEXT,
  permissions_json JSONB NOT NULL DEFAULT '["TENANT_READ"]'::jsonb,
  security_flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  prompt_injection_sanitized BOOLEAN NOT NULL DEFAULT TRUE,
  ocr_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED' CHECK (ocr_status IN ('NOT_REQUIRED','COMPLETED','PENDING_OCR','UNSUPPORTED')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','EXPIRED','REVOKED','ARCHIVED')),
  effective_date DATE,
  expires_at DATE,
  uploaded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_train_mat_tenant_sha ON training_materials_rel (tenant_id, sha256);
CREATE INDEX IF NOT EXISTS idx_train_mat_tenant_status ON training_materials_rel (tenant_id, status);

CREATE TABLE IF NOT EXISTS training_programs_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  title TEXT NOT NULL,
  objectives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  material_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  expected_competencies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  exercises_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  initial_score NUMERIC(5,2),
  final_score NUMERIC(5,2),
  training_mechanism TEXT NOT NULL DEFAULT 'KNOWLEDGE_RETRIEVAL_RAG' CHECK (training_mechanism IN ('KNOWLEDGE_RETRIEVAL_RAG','PROMPT_RULE_REVISION','EVALUATION_DRILL')),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_PROGRESS','COMPLETED','NEEDS_REVIEW','ARCHIVED')),
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_due_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_train_prog_tenant_role ON training_programs_rel (tenant_id, role_key);

-- ============================================================
-- M04 — Agendamento de Avaliações Periódicas
-- ============================================================
CREATE TABLE IF NOT EXISTS evaluation_schedules_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  competency_focus TEXT,
  scenario_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  cadence TEXT NOT NULL CHECK (cadence IN ('WEEKLY','MONTHLY','QUARTERLY','ON_CHANGE')),
  next_run_at TIMESTAMPTZ NOT NULL,
  last_run_at TIMESTAMPTZ,
  last_score NUMERIC(5,2),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','COMPLETED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eval_sched_tenant ON evaluation_schedules_rel (tenant_id, role_key, status);

-- ============================================================
-- M05 — Especializações Progressivas Empresariais
-- ============================================================
CREATE TABLE IF NOT EXISTS progressive_specializations_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  base_role_key TEXT NOT NULL,
  base_profile_version TEXT NOT NULL,
  specialization_version INTEGER NOT NULL DEFAULT 1,
  label TEXT NOT NULL,
  sector TEXT,
  activity TEXT,
  country TEXT NOT NULL DEFAULT 'AO',
  company_type TEXT,
  complexity_level TEXT NOT NULL DEFAULT 'MEDIA' CHECK (complexity_level IN ('BASICA','MEDIA','ALTA','CRITICA')),
  procedures_focus_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  knowledge_area TEXT,
  evidence_refs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  permissions_elevated BOOLEAN NOT NULL DEFAULT FALSE CHECK (permissions_elevated = FALSE),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT','ACTIVE','NEEDS_REVIEW','ARCHIVED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prog_spec_tenant_role ON progressive_specializations_rel (tenant_id, base_role_key);

-- ============================================================
-- M07 — Fundamentação, Citações e Rastreabilidade de Fontes
-- ============================================================
CREATE TABLE IF NOT EXISTS result_citations_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT,
  role_key TEXT NOT NULL,
  statement_type TEXT NOT NULL CHECK (statement_type IN (
    'FACTO_DOCUMENTAL','CALCULO','ESTIMATIVA','PRESSUPOSTO','RECOMENDACAO','INFORMACAO_PENDENTE'
  )),
  claim_text TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT,
  source_title TEXT NOT NULL,
  location_ref TEXT,
  formula_or_rule TEXT,
  effective_date TEXT,
  verification_status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (verification_status IN ('CONFIRMED','NEEDS_HUMAN_REVIEW','PENDING_SOURCE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_res_cit_tenant_task ON result_citations_rel (tenant_id, task_id);

-- ============================================================
-- M08 — Perfis de Personalidade e Comunicação
-- ============================================================
CREATE TABLE IF NOT EXISTS communication_profiles_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  style TEXT NOT NULL DEFAULT 'EXECUTIVO' CHECK (style IN (
    'FORMAL','EXECUTIVO','TECNICO','DIDACTICO','SIMPLIFICADO','COMERCIAL','CONSULTIVO'
  )),
  language TEXT NOT NULL DEFAULT 'pt',
  variant TEXT NOT NULL DEFAULT 'pt-PT',
  formality TEXT NOT NULL DEFAULT 'FORMAL' CHECK (formality IN ('INFORMAL','NEUTRO','FORMAL','PROTOCOLAR')),
  response_length TEXT NOT NULL DEFAULT 'EQUILIBRADA' CHECK (response_length IN ('CONCISA','EQUILIBRADA','DETALHADA')),
  detail_level TEXT NOT NULL DEFAULT 'MEDIO' CHECK (detail_level IN ('ALTO_NIVEL','MEDIO','TECNICO_COMPLETO')),
  document_preferences_json JSONB NOT NULL DEFAULT '{"defaultFormat":"PDF"}'::jsonb,
  form_of_address TEXT NOT NULL DEFAULT 'Prezado(a) / Dr.(a)',
  notification_frequency TEXT NOT NULL DEFAULT 'NORMAL' CHECK (notification_frequency IN ('MINIMA','NORMAL','PROACTIVA')),
  initiative_level TEXT NOT NULL DEFAULT 'SUPERVISIONADA' CHECK (initiative_level IN ('REACTIVA','SUPERVISIONADA','SUGESTIVA')),
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, role_key)
);

-- ============================================================
-- M09 — Organograma Empresarial Interactivo
-- ============================================================
CREATE TABLE IF NOT EXISTS org_nodes_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  parent_node_id TEXT CHECK (parent_node_id IS NULL OR parent_node_id <> id),
  node_type TEXT NOT NULL CHECK (node_type IN (
    'ADMINISTRATION','GENERAL_DIRECTION','DEPARTMENT','DIVISION','TEAM','HUMAN_WORKER','DIGITAL_EMPLOYEE'
  )),
  name TEXT NOT NULL,
  title TEXT,
  role_key TEXT,
  user_id TEXT,
  department TEXT,
  responsible_node_id TEXT,
  substitute_node_id TEXT,
  relation_type TEXT NOT NULL DEFAULT 'HIERARCHICAL' CHECK (relation_type IN ('HIERARCHICAL','FUNCTIONAL','ADVISORY')),
  workload_current INTEGER NOT NULL DEFAULT 0,
  workload_capacity INTEGER NOT NULL DEFAULT 10,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','SUSPENDED')),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_org_nodes_tenant_parent ON org_nodes_rel (tenant_id, parent_node_id);

-- ============================================================
-- M10–M16 — Equipas, Delegação, Reuniões, Revisão, Conflitos, Substituição
-- ============================================================
CREATE TABLE IF NOT EXISTS digital_teams_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  team_type TEXT NOT NULL DEFAULT 'TEMPORARY' CHECK (team_type IN ('PERMANENT','TEMPORARY')),
  objective TEXT NOT NULL,
  coordinator_role_key TEXT NOT NULL,
  participants_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  competencies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  execution_mode TEXT NOT NULL DEFAULT 'SEQUENTIAL' CHECK (execution_mode IN ('SEQUENTIAL','PARALLEL','HYBRID')),
  budget_centimos BIGINT NOT NULL DEFAULT 0,
  cost_accumulated_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  deadline_at TIMESTAMPTZ,
  authorized_documents_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tasks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  deliverables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','IN_PROGRESS','BLOCKED','COMPLETED','ARCHIVED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dig_teams_tenant ON digital_teams_rel (tenant_id, status);

CREATE TABLE IF NOT EXISTS delegation_chains_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  parent_delegation_id TEXT,
  depth INTEGER NOT NULL DEFAULT 1 CHECK (depth >= 1 AND depth <= 5),
  from_role_key TEXT NOT NULL,
  to_role_key TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('MANUAL','AUTOMATIC')),
  task_title TEXT NOT NULL,
  task_instruction TEXT NOT NULL,
  context_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  selection_reason TEXT NOT NULL,
  selection_score NUMERIC(6,2),
  max_autonomy_rank INTEGER NOT NULL DEFAULT 2,
  delegated_autonomy_rank INTEGER NOT NULL DEFAULT 2 CHECK (delegated_autonomy_rank <= max_autonomy_rank),
  budget_limit_centimos BIGINT NOT NULL DEFAULT 0,
  cost_incurred_centimos BIGINT NOT NULL DEFAULT 0,
  attempt_count INTEGER NOT NULL DEFAULT 1,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  timeout_seconds INTEGER NOT NULL DEFAULT 300,
  status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED','IN_PROGRESS','BLOCKED','COMPLETED','FAILED','CANCELLED','SUBSTITUTED')),
  result_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_deleg_tenant_corr ON delegation_chains_rel (tenant_id, correlation_id);

CREATE TABLE IF NOT EXISTS agent_meetings_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  agenda_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  participants_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  opinions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  conclusions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  decisions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  follow_up_tasks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_rounds INTEGER NOT NULL DEFAULT 3,
  rounds_used INTEGER NOT NULL DEFAULT 0,
  budget_centimos BIGINT NOT NULL DEFAULT 0,
  cost_centimos BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','IN_PROGRESS','CONCLUDED','CANCELLED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_meeting_minutes_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  meeting_id TEXT NOT NULL REFERENCES agent_meetings_rel(id) ON DELETE CASCADE,
  minutes_markdown TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS independent_reviews_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  correlation_id TEXT,
  task_id TEXT,
  preparer_role_key TEXT NOT NULL,
  reviewer_role_key TEXT NOT NULL CHECK (preparer_role_key <> reviewer_role_key),
  risk_level TEXT NOT NULL DEFAULT 'R3',
  cycle_number INTEGER NOT NULL DEFAULT 1,
  max_cycles INTEGER NOT NULL DEFAULT 3,
  work_summary TEXT NOT NULL,
  findings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  verdict TEXT NOT NULL CHECK (verdict IN (
    'APROVADO','APROVADO_COM_RESSALVAS','DEVOLVIDO_PARA_CORRECCAO','REJEITADO','AGUARDA_REVISAO_HUMANA'
  )),
  rationale TEXT NOT NULL,
  escalated_to_human BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ind_rev_tenant ON independent_reviews_rel (tenant_id, task_id);

CREATE TABLE IF NOT EXISTS conflict_resolutions_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  correlation_id TEXT,
  subject TEXT NOT NULL,
  positions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  comparison_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  probable_origin TEXT NOT NULL,
  alternatives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  requires_human_decision BOOLEAN NOT NULL DEFAULT TRUE,
  majority_auto_decision_blocked BOOLEAN NOT NULL DEFAULT TRUE CHECK (majority_auto_decision_blocked = TRUE),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','AWAITING_CLARIFICATION','AWAITING_HUMAN','RESOLVED')),
  human_resolution_note TEXT,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conflict_tenant ON conflict_resolutions_rel (tenant_id, status);

CREATE TABLE IF NOT EXISTS task_substitutions_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  original_role_key TEXT NOT NULL,
  substitute_role_key TEXT NOT NULL CHECK (original_role_key <> substitute_role_key),
  trigger_reason TEXT NOT NULL CHECK (trigger_reason IN (
    'UNAVAILABLE','TECHNICAL_FAILURE','OVERLOAD','SUSPENDED','MISSING_TOOL','INSUFFICIENT_COMPETENCY','TIMEOUT'
  )),
  suspension_bypass_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  preserved_context_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  cost_carried_centimos BIGINT NOT NULL DEFAULT 0,
  approvals_preserved_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('EXECUTED','BLOCKED_BY_SUSPENSION','BLOCKED_NO_COMPETENT_SUBSTITUTE','DUPLICATE_PREVENTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_task_sub_tenant ON task_substitutions_rel (tenant_id, task_id);

-- ============================================================
-- FORCE ROW LEVEL SECURITY (aligned with migrations 004/006/007)
-- ============================================================
DO $$
DECLARE
  tbl TEXT;
  ae02_tables TEXT[] := ARRAY[
    'memory_entries_rel',
    'memory_entry_history_rel',
    'memory_usage_log_rel',
    'learning_correction_proposals_rel',
    'training_materials_rel',
    'training_programs_rel',
    'evaluation_schedules_rel',
    'progressive_specializations_rel',
    'result_citations_rel',
    'communication_profiles_rel',
    'org_nodes_rel',
    'digital_teams_rel',
    'delegation_chains_rel',
    'agent_meetings_rel',
    'agent_meeting_minutes_rel',
    'independent_reviews_rel',
    'conflict_resolutions_rel',
    'task_substitutions_rel'
  ];
BEGIN
  FOREACH tbl IN ARRAY ae02_tables LOOP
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

-- ============================================================
-- Least-Privilege Role Grants (idempotent)
-- ============================================================
DO $$
DECLARE
  ae02_all TEXT := 'memory_entries_rel, memory_entry_history_rel, memory_usage_log_rel, learning_correction_proposals_rel, training_materials_rel, training_programs_rel, evaluation_schedules_rel, progressive_specializations_rel, result_citations_rel, communication_profiles_rel, org_nodes_rel, digital_teams_rel, delegation_chains_rel, agent_meetings_rel, agent_meeting_minutes_rel, independent_reviews_rel, conflict_resolutions_rel, task_substitutions_rel';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO ae_app_runtime', ae02_all);
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON memory_entry_history_rel, memory_usage_log_rel FROM ae_app_runtime';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO ae_worker_runtime', ae02_all);
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON memory_entry_history_rel, memory_usage_log_rel FROM ae_worker_runtime';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    EXECUTE format('GRANT SELECT ON %s TO ae_auditor_ro', ae02_all);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    EXECUTE format('GRANT SELECT ON %s TO ae_backup_role', ae02_all);
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES ('008_ae02_memory_learning_training_org_teams', 'AE-02 persistent memory, supervised learning, training center, evaluation schedules, progressive specializations, citations, communication profiles, interactive org chart, digital teams, delegation chains, meetings, independent reviews, conflict resolutions, and safe substitutions with FORCE RLS')
ON CONFLICT (version) DO NOTHING;
