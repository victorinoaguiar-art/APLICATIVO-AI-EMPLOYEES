-- AE-03: Execução Empresarial, BI, Proactividade, Desempenho & Controlo (M17–M48)
-- Migration: 009_ae03_enterprise_execution_bi_performance (UP)
-- Reversible via 009_ae03_enterprise_execution_bi_performance.down.sql

-- ============================================================
-- §3 / M24 / M46 / M47 — Motor Central de Execução, Simulação & Reversão
-- ============================================================
CREATE TABLE IF NOT EXISTS work_processes_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  department TEXT,
  objective TEXT NOT NULL,
  execution_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (execution_mode IN (
    'MANUAL','AUTOMATIC','SCHEDULED','EVENT','BATCH','SEQUENTIAL','PARALLEL','SUPERVISED'
  )),
  environment_mode TEXT NOT NULL DEFAULT 'OPERATIONAL' CHECK (environment_mode IN ('OPERATIONAL','TEST','SIMULATION')),
  risk_level TEXT NOT NULL DEFAULT 'R2' CHECK (risk_level IN ('R0','R1','R2','R3','R4','R5')),
  idempotency_key TEXT NOT NULL,
  input_data_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  document_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  procedure_ref TEXT,
  tools_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_cost_centimos BIGINT NOT NULL DEFAULT 0,
  actual_cost_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  deadline_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'RECEBIDA' CHECK (status IN (
    'RECEBIDA','EM_EXECUCAO','AGUARDA_APROVACAO','INTERROMPIDA','SUSPENSA',
    'CONCLUIDA','CANCELADA','REVERTIDA','AGUARDA_RECONCILIACAO','FALHOU'
  )),
  approval_id TEXT,
  result_json JSONB,
  evidence_refs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_wp_tenant_status ON work_processes_rel (tenant_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS work_process_steps_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  process_id TEXT NOT NULL REFERENCES work_processes_rel(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  step_key TEXT NOT NULL,
  title TEXT NOT NULL,
  has_side_effect BOOLEAN NOT NULL DEFAULT FALSE,
  risk_level TEXT NOT NULL DEFAULT 'R1',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN (
    'PENDING','RUNNING','COMPLETED','SKIPPED','SUSPENDED','AGUARDA_APROVACAO','FAILED','UNCERTAIN_NEEDS_RECONCILIATION'
  )),
  output_json JSONB,
  error_message TEXT,
  executed_at TIMESTAMPTZ,
  UNIQUE (process_id, step_index)
);
CREATE INDEX IF NOT EXISTS idx_wps_tenant_proc ON work_process_steps_rel (tenant_id, process_id, step_index);

CREATE TABLE IF NOT EXISTS work_process_checkpoints_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  process_id TEXT NOT NULL REFERENCES work_processes_rel(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  step_key TEXT NOT NULL,
  state_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  side_effect_committed BOOLEAN NOT NULL DEFAULT FALSE,
  worker_pid INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wpc_tenant_proc ON work_process_checkpoints_rel (tenant_id, process_id, step_index DESC);

CREATE TABLE IF NOT EXISTS simulation_sandboxes_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  environment_label TEXT NOT NULL DEFAULT 'SIMULATION' CHECK (environment_label = 'SIMULATION'),
  synthetic_data_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  scenarios_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RESET','ARCHIVED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operation_reversals_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  compensation_type TEXT NOT NULL CHECK (compensation_type IN ('REVERSAL','COMPENSATING_ENTRY','ACCOUNTING_STORN')),
  original_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  new_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  original_preserved BOOLEAN NOT NULL DEFAULT TRUE CHECK (original_preserved = TRUE),
  reason TEXT NOT NULL,
  approval_id TEXT,
  executed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rev_tenant_target ON operation_reversals_rel (tenant_id, target_type, target_id);

-- ============================================================
-- M17 — Catálogo e Execução de Operações em Aplicações Empresariais
-- ============================================================
CREATE TABLE IF NOT EXISTS tool_operations_catalog_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  operation_key TEXT NOT NULL,
  name TEXT NOT NULL,
  purpose TEXT NOT NULL,
  application_name TEXT NOT NULL,
  access_type TEXT NOT NULL CHECK (access_type IN ('OFFICIAL_API','SDK','FILE_IMPORT','FILE_EXPORT','WEBHOOK','UI_AUTOMATION')),
  required_permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  input_schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  side_effects TEXT NOT NULL,
  risk_level TEXT NOT NULL DEFAULT 'R1' CHECK (risk_level IN ('R0','R1','R2','R3','R4','R5')),
  approval_policy TEXT NOT NULL DEFAULT 'AP.NONE',
  rate_limit_per_hour INTEGER NOT NULL DEFAULT 60,
  reversible BOOLEAN NOT NULL DEFAULT TRUE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, operation_key)
);

CREATE TABLE IF NOT EXISTS tool_operation_executions_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  operation_key TEXT NOT NULL,
  role_key TEXT NOT NULL,
  process_id TEXT,
  input_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_json JSONB,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED','BLOCKED','AWAITING_APPROVAL','FAILED','REVERSED')),
  evidence_sha256 TEXT,
  executed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- M18 — Gestão Inteligente de E-mails
-- ============================================================
CREATE TABLE IF NOT EXISTS smart_emails_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sender TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'COMERCIAL','FINANCEIRA','CONTABILISTICA','FISCAL','RH','JURIDICA','ADMINISTRATIVA','RECLAMACOES','COBRANCAS','OUTROS'
  )),
  client_ref TEXT,
  urgency TEXT NOT NULL DEFAULT 'NORMAL' CHECK (urgency IN ('BAIXA','NORMAL','ALTA','URGENTE')),
  deadline_detected TEXT,
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  sha256 TEXT NOT NULL,
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  untrusted_external_content BOOLEAN NOT NULL DEFAULT TRUE CHECK (untrusted_external_content = TRUE),
  security_flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_task_id TEXT,
  draft_reply TEXT,
  reply_status TEXT NOT NULL DEFAULT 'NONE' CHECK (reply_status IN ('NONE','DRAFT','AWAITING_APPROVAL','APPROVED_TEST_ONLY','SENT_TEST_ADAPTER','REJECTED')),
  adapter_mode TEXT NOT NULL DEFAULT 'TEST_ADAPTER' CHECK (adapter_mode IN ('TEST_ADAPTER','SANDBOX','LIVE_OFFICIAL')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_semail_tenant_cat ON smart_emails_rel (tenant_id, category, urgency);

-- ============================================================
-- M19 — WhatsApp Business Platform (adaptador oficial)
-- ============================================================
CREATE TABLE IF NOT EXISTS whatsapp_business_threads_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_name TEXT,
  department TEXT,
  assigned_role_key TEXT,
  linked_entity_type TEXT CHECK (linked_entity_type IN ('CLIENT','ORDER','QUOTE','COMPLAINT','COLLECTION','TASK','ADMIN_PROCESS')),
  linked_entity_id TEXT,
  consent_granted BOOLEAN NOT NULL DEFAULT TRUE,
  opted_out BOOLEAN NOT NULL DEFAULT FALSE,
  adapter_mode TEXT NOT NULL DEFAULT 'TEST_ADAPTER' CHECK (adapter_mode IN ('TEST_ADAPTER','SANDBOX','CONFIGURED_NOT_LIVE','LIVE_OFFICIAL')),
  messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  business_hours_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','TRANSFERRED_HUMAN','CLOSED','OPTED_OUT')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- M20 — Operação Avançada de Excel
-- ============================================================
CREATE TABLE IF NOT EXISTS spreadsheet_workbooks_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  title TEXT NOT NULL,
  template_key TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  original_sha256 TEXT NOT NULL,
  macros_detected BOOLEAN NOT NULL DEFAULT FALSE,
  sheets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  formulas_validated BOOLEAN NOT NULL DEFAULT TRUE,
  currency TEXT NOT NULL DEFAULT 'AOA',
  reconciliation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- M21 — Gestão Documental Automática (lote, metadados, versões)
-- ============================================================
CREATE TABLE IF NOT EXISTS enterprise_documents_v2_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  batch_id TEXT,
  filename TEXT NOT NULL,
  logical_folder TEXT NOT NULL DEFAULT 'GERAL',
  doc_type TEXT NOT NULL DEFAULT 'OUTROS',
  doc_number TEXT,
  doc_date TEXT,
  entity_name TEXT,
  nif TEXT,
  amount_centimos BIGINT,
  tax_centimos BIGINT,
  currency TEXT NOT NULL DEFAULT 'AOA',
  due_date TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  sha256 TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  retention_days INTEGER NOT NULL DEFAULT 1825,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED','INVALID','SUPERSEDED')),
  validation_error TEXT,
  linked_process_id TEXT,
  linked_role_key TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  previous_versions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_edoc_v2_tenant ON enterprise_documents_v2_rel (tenant_id, logical_folder, status);

-- ============================================================
-- M22 — Preenchimento de Formulários (separado da submissão)
-- ============================================================
CREATE TABLE IF NOT EXISTS enterprise_forms_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  form_type TEXT NOT NULL CHECK (form_type IN (
    'ADMINISTRATIVO','REQUISICAO','FICHA_CLIENTE','FICHA_FORNECEDOR','ADMISSAO_TRABALHADOR',
    'PEDIDO_INTERNO','PEDIDO_COMPRA','ORDEM_SERVICO','FINANCEIRO','MINUTA_FISCAL','REQUERIMENTO'
  )),
  title TEXT NOT NULL,
  fields_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  diff_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation_errors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  submission_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (submission_status IN (
    'DRAFT','PREVIEWED','AWAITING_APPROVAL','SUBMITTED_TEST','CANCELLED'
  )),
  approval_id TEXT,
  created_by TEXT NOT NULL,
  submitted_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- M23 — Monitorização de Portais Autorizados
-- ============================================================
CREATE TABLE IF NOT EXISTS portal_monitors_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  portal_type TEXT NOT NULL CHECK (portal_type IN ('FISCAL_AGT','INSS','FORNECEDOR','CLIENTE','BANCO','CONCURSO','ADMINISTRATIVO')),
  portal_name TEXT NOT NULL,
  access_mode TEXT NOT NULL DEFAULT 'MANUAL_IMPORT' CHECK (access_mode IN ('OFFICIAL_API','AUTHORIZED_READ_ONLY','MANUAL_IMPORT')),
  credentials_stored_plaintext BOOLEAN NOT NULL DEFAULT FALSE CHECK (credentials_stored_plaintext = FALSE),
  notifications_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  deadlines_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','MANUAL_ONLY')),
  last_checked_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- M25–M32 — Proactividade, BI, Tesouraria, Anomalias, Simulador, Relatório Diário
-- ============================================================
CREATE TABLE IF NOT EXISTS proactive_rules_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'DOC_RECEIVED','INVOICE_OVERDUE','DEADLINE_NEAR','ABNORMAL_BALANCE','DELAY',
    'LOW_STOCK','CONTRACT_EXPIRING','MISSING_DOC','GOAL_MISSED','STALLED_PROCESS'
  )),
  role_key TEXT NOT NULL,
  department TEXT,
  frequency TEXT NOT NULL DEFAULT 'DAILY',
  priority TEXT NOT NULL DEFAULT 'MEDIA',
  allowed_action TEXT NOT NULL DEFAULT 'NOTIFY_AND_PREPARE',
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  max_cost_centimos BIGINT NOT NULL DEFAULT 0,
  channel TEXT NOT NULL DEFAULT 'IN_APP',
  business_hours_json JSONB NOT NULL DEFAULT '{"start":"08:00","end":"18:00"}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proactive_events_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  rule_id TEXT,
  event_type TEXT NOT NULL,
  dedup_key TEXT NOT NULL,
  occurrences_count INTEGER NOT NULL DEFAULT 1,
  priority TEXT NOT NULL DEFAULT 'MEDIA',
  summary TEXT NOT NULL,
  linked_entity_ref TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED','SUPPRESSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, dedup_key)
);

CREATE TABLE IF NOT EXISTS business_diagnostics_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  area TEXT NOT NULL,
  period_label TEXT NOT NULL,
  comparison_mode TEXT NOT NULL DEFAULT 'MENSAL' CHECK (comparison_mode IN ('MENSAL','TRIMESTRAL','ANUAL')),
  indicators_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  limitations_pt TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS waste_opportunities_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  dedup_fingerprint TEXT NOT NULL,
  amount_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  savings_stage TEXT NOT NULL DEFAULT 'ESTIMATED' CHECK (savings_stage IN ('ESTIMATED','POTENTIAL','APPROVED','REALIZED')),
  evidence_ref TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','APPROVED','REALIZED','DISMISSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, dedup_fingerprint)
);

CREATE TABLE IF NOT EXISTS treasury_forecasts_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  horizon_days INTEGER NOT NULL,
  scenario TEXT NOT NULL CHECK (scenario IN ('CONSERVADOR','BASE','FAVORAVEL')),
  opening_balance_centimos BIGINT NOT NULL,
  projected_series_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  shortfall_date TEXT,
  deficit_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  causes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS anomaly_alerts_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  anomaly_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('BAIXA','MEDIA','ALTA','CRITICA')),
  entity_ref TEXT,
  amount_centimos BIGINT,
  currency TEXT NOT NULL DEFAULT 'AOA',
  reason TEXT NOT NULL,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_confirmed_fraud BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_confirmed_fraud = FALSE),
  owner_role_key TEXT,
  investigation_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (investigation_status IN ('OPEN','INVESTIGATING','JUSTIFIED','CLOSED')),
  resolution_note TEXT,
  resolved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_opportunities_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  economic_potential_centimos BIGINT NOT NULL DEFAULT 0,
  investment_centimos BIGINT NOT NULL DEFAULT 0,
  risk_level TEXT NOT NULL DEFAULT 'MEDIO',
  timeframe TEXT NOT NULL,
  grounded_source_ref TEXT NOT NULL,
  dependencies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'IDENTIFIED' CHECK (status IN ('IDENTIFIED','EVALUATING','APPROVED','DISCARDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS decision_simulations_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  parameters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  impact_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  mutates_official_books BOOLEAN NOT NULL DEFAULT FALSE CHECK (mutates_official_books = FALSE),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_admin_reports_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  report_date TEXT NOT NULL,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence_links_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  real_financial_data_only BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- M33–M40 — Desempenho, Produtividade, Custos, ROI & Planos de Melhoria
-- ============================================================
CREATE TABLE IF NOT EXISTS employee_performance_snapshots_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  period_label TEXT NOT NULL,
  metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  formulas_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  benefit_classification TEXT NOT NULL DEFAULT 'ESTIMATED' CHECK (benefit_classification IN ('ESTIMATED','PROVEN','NO_DATA')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_improvement_plans_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  gaps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  actions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_training_program_id TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- FORCE ROW LEVEL SECURITY (aligned with 004/006/007/008)
-- ============================================================
DO $$
DECLARE
  tbl TEXT;
  ae03_tables TEXT[] := ARRAY[
    'work_processes_rel',
    'work_process_steps_rel',
    'work_process_checkpoints_rel',
    'simulation_sandboxes_rel',
    'operation_reversals_rel',
    'tool_operations_catalog_rel',
    'tool_operation_executions_rel',
    'smart_emails_rel',
    'whatsapp_business_threads_rel',
    'spreadsheet_workbooks_rel',
    'enterprise_documents_v2_rel',
    'enterprise_forms_rel',
    'portal_monitors_rel',
    'proactive_rules_rel',
    'proactive_events_rel',
    'business_diagnostics_rel',
    'waste_opportunities_rel',
    'treasury_forecasts_rel',
    'anomaly_alerts_rel',
    'business_opportunities_rel',
    'decision_simulations_rel',
    'daily_admin_reports_rel',
    'employee_performance_snapshots_rel',
    'employee_improvement_plans_rel'
  ];
BEGIN
  FOREACH tbl IN ARRAY ae03_tables LOOP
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

-- Least-privilege grants & append-only invariants
DO $$
DECLARE
  ae03_all TEXT := 'work_processes_rel, work_process_steps_rel, work_process_checkpoints_rel, simulation_sandboxes_rel, operation_reversals_rel, tool_operations_catalog_rel, tool_operation_executions_rel, smart_emails_rel, whatsapp_business_threads_rel, spreadsheet_workbooks_rel, enterprise_documents_v2_rel, enterprise_forms_rel, portal_monitors_rel, proactive_rules_rel, proactive_events_rel, business_diagnostics_rel, waste_opportunities_rel, treasury_forecasts_rel, anomaly_alerts_rel, business_opportunities_rel, decision_simulations_rel, daily_admin_reports_rel, employee_performance_snapshots_rel, employee_improvement_plans_rel';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO ae_app_runtime', ae03_all);
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON operation_reversals_rel, work_process_checkpoints_rel FROM ae_app_runtime';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO ae_worker_runtime', ae03_all);
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON operation_reversals_rel, work_process_checkpoints_rel FROM ae_worker_runtime';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    EXECUTE format('GRANT SELECT ON %s TO ae_auditor_ro', ae03_all);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    EXECUTE format('GRANT SELECT ON %s TO ae_backup_role', ae03_all);
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES ('009_ae03_enterprise_execution_bi_performance', 'AE-03 central execution engine, checkpoints, simulation sandboxes, reversals/storno, tool catalog, smart email, WhatsApp Business adapter, Excel, batch docs, forms, portals, proactivity, BI, waste, treasury, anomalies, opportunities, simulator, daily admin report, performance/ROI & improvement plans (M17-M48) with FORCE RLS')
ON CONFLICT (version) DO NOTHING;
