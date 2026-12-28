-- AE-04: Integrações Empresariais, Produto Comercial, Marketplace, Voz, Móvel & Empresa Digital (M49–M60)
-- Migration: 010_ae04_integrations_commercial_marketplace_mobile (UP)
-- Reversible via 010_ae04_integrations_commercial_marketplace_mobile.down.sql

-- ============================================================
-- §3 — Integration Hub Empresarial (Cofre, Jobs & Conflitos Optimistas)
-- ============================================================
CREATE TABLE IF NOT EXISTS integration_connectors_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  connector_key TEXT NOT NULL,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0.0',
  environment TEXT NOT NULL DEFAULT 'TEST' CHECK (environment IN ('DEVELOPMENT','TEST','SANDBOX','STAGING','PRODUCTION')),
  auth_method TEXT NOT NULL DEFAULT 'OAUTH2' CHECK (auth_method IN ('OAUTH2','API_KEY','REST_TOKEN','FILE_IMPORT_EXPORT','WEBHOOK','SDK_LICENSED','LOCAL_AGENT','NONE')),
  classification TEXT NOT NULL DEFAULT 'ADAPTADOR_IMPLEMENTADO' CHECK (classification IN (
    'NAO_IMPLEMENTADA','INTERFACE_PREPARADA','ADAPTADOR_IMPLEMENTADO','SIMULADA','CONFIGURADA',
    'TESTADA_LOCALMENTE','VALIDADA_EM_SANDBOX_OFICIAL','VALIDADA_EM_HOMOLOGACAO',
    'VALIDADA_OPERACIONALMENTE','BLOQUEADA_POR_DEPENDENCIA_EXTERNA'
  )),
  permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  supported_operations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  operations_toggle_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  limits_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','REVOKED','ERROR','PENDING_CREDENTIALS')),
  last_sync_at TIMESTAMPTZ,
  next_sync_at TIMESTAMPTZ,
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  cost_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  error_handling_note TEXT,
  recovery_procedure TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, connector_key)
);
CREATE INDEX IF NOT EXISTS idx_ic_tenant_provider ON integration_connectors_rel (tenant_id, provider);

CREATE TABLE IF NOT EXISTS integration_credentials_vault_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  connector_key TEXT NOT NULL,
  auth_type TEXT NOT NULL,
  ciphertext_b64 TEXT NOT NULL,
  iv_b64 TEXT NOT NULL,
  auth_tag_b64 TEXT NOT NULL,
  key_version TEXT NOT NULL DEFAULT 'v1',
  secret_fingerprint TEXT NOT NULL,
  scopes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  plaintext_stored BOOLEAN NOT NULL DEFAULT FALSE CHECK (plaintext_stored = FALSE),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ROTATED','REVOKED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, connector_key)
);

CREATE TABLE IF NOT EXISTS integration_sync_jobs_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  connector_key TEXT NOT NULL,
  sync_mode TEXT NOT NULL CHECK (sync_mode IN ('INCREMENTAL','FULL_CONTROLLED','WEBHOOK','IMPORT','EXPORT','RECONCILIATION')),
  idempotency_key TEXT NOT NULL,
  items_processed INTEGER NOT NULL DEFAULT 0,
  reconciled_count INTEGER NOT NULL DEFAULT 0,
  conflict_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','RUNNING','COMPLETED','CONFLICT','FAILED','RECONCILED')),
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_detail TEXT,
  recovery_action TEXT,
  triggered_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_isj_tenant_conn ON integration_sync_jobs_rel (tenant_id, connector_key, created_at DESC);

CREATE TABLE IF NOT EXISTS integration_conflict_versions_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  connector_key TEXT NOT NULL,
  external_resource_id TEXT NOT NULL,
  resource_name TEXT NOT NULL,
  external_etag TEXT NOT NULL,
  human_version INTEGER NOT NULL DEFAULT 1,
  agent_base_version INTEGER NOT NULL DEFAULT 1,
  human_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  agent_proposed_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  conflict_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (conflict_status IN ('OPEN','RESOLVED_KEEP_HUMAN','RESOLVED_MERGE','RESOLVED_APPLY_AGENT')),
  resolved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_icv_tenant_res ON integration_conflict_versions_rel (tenant_id, connector_key, external_resource_id);

-- ============================================================
-- M51 / M52 / M53 / §9 — Modelo Comum ERP & Propostas em Staging
-- ============================================================
CREATE TABLE IF NOT EXISTS erp_entity_mappings_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  erp_key TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN (
    'COMPANY','FISCAL_YEAR','ACCOUNT_PLAN','CUSTOMER','SUPPLIER','ITEM','DOCUMENT',
    'JOURNAL','ENTRY','CURRENT_ACCOUNT','STOCK','TREASURY','BALANCE','TAX','HR'
  )),
  external_id TEXT NOT NULL,
  internal_id TEXT NOT NULL,
  account_code TEXT,
  fiscal_year TEXT,
  is_closed_period BOOLEAN NOT NULL DEFAULT FALSE,
  auto_posted_official_ledger BOOLEAN NOT NULL DEFAULT FALSE CHECK (auto_posted_official_ledger = FALSE),
  payload_hash TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, erp_key, entity_type, external_id)
);

CREATE TABLE IF NOT EXISTS erp_staging_proposals_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  erp_key TEXT NOT NULL,
  proposal_type TEXT NOT NULL,
  source_format TEXT NOT NULL CHECK (source_format IN ('OFFICIAL_API','SDK','EXCEL','CSV','XML_SAFT','MANUAL')),
  fiscal_year TEXT,
  period_label TEXT,
  is_closed_period BOOLEAN NOT NULL DEFAULT FALSE,
  dedup_hash TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'PREVIEWED' CHECK (status IN ('PREVIEWED','REVIEWED','APPROVED_STAGING','REJECTED','RECONCILED')),
  issued_official_fiscal_doc BOOLEAN NOT NULL DEFAULT FALSE CHECK (issued_official_fiscal_doc = FALSE),
  approval_id TEXT,
  created_by TEXT NOT NULL,
  reviewed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, erp_key, dedup_hash)
);

-- ============================================================
-- M54 — Bancos e Meios de Pagamento (Angola, Adaptador de Testes)
-- ============================================================
CREATE TABLE IF NOT EXISTS bank_statement_imports_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  bank_code TEXT NOT NULL,
  account_label TEXT NOT NULL,
  source_format TEXT NOT NULL CHECK (source_format IN ('CSV','EXCEL','OFX','MANUAL')),
  file_name TEXT NOT NULL,
  file_sha256 TEXT NOT NULL,
  total_movements INTEGER NOT NULL DEFAULT 0,
  reconciled_count INTEGER NOT NULL DEFAULT 0,
  total_credits_centimos BIGINT NOT NULL DEFAULT 0,
  total_debits_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  imported_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, file_sha256)
);

CREATE TABLE IF NOT EXISTS bank_statement_movements_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  import_id TEXT NOT NULL REFERENCES bank_statement_imports_rel(id) ON DELETE CASCADE,
  movement_date TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_centimos BIGINT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
  category TEXT NOT NULL DEFAULT 'OUTROS',
  external_ref TEXT,
  matched_document_ref TEXT,
  reconcile_status TEXT NOT NULL DEFAULT 'UNMATCHED' CHECK (reconcile_status IN ('UNMATCHED','MATCHED','DISCREPANCY','IGNORED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bank_payment_orders_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  beneficiary_name TEXT NOT NULL,
  beneficiary_iban_masked TEXT NOT NULL,
  amount_centimos BIGINT NOT NULL CHECK (amount_centimos > 0),
  currency TEXT NOT NULL DEFAULT 'AOA',
  purpose TEXT NOT NULL,
  document_ref TEXT,
  idempotency_key TEXT NOT NULL,
  adapter_mode TEXT NOT NULL DEFAULT 'TEST_FINANCIAL_ADAPTER' CHECK (adapter_mode = 'TEST_FINANCIAL_ADAPTER'),
  approval_id TEXT,
  reservation_id TEXT,
  status TEXT NOT NULL DEFAULT 'PREPARED' CHECK (status IN (
    'PREPARED','AGUARDA_APROVACAO','APROVADA','RESERVADA','EXECUTED_TEST','RECONCILED',
    'REJECTED','CANCELLED','UNCERTAIN_NEEDS_RECONCILIATION'
  )),
  executed_real_payment BOOLEAN NOT NULL DEFAULT FALSE CHECK (executed_real_payment = FALSE),
  personal_bank_creds_stored BOOLEAN NOT NULL DEFAULT FALSE CHECK (personal_bank_creds_stored = FALSE),
  external_tx_ref TEXT,
  worker_pid INTEGER,
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, idempotency_key)
);

-- ============================================================
-- M55 — Contratação por Entrevista
-- ============================================================
CREATE TABLE IF NOT EXISTS hiring_interviews_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  department TEXT,
  business_context TEXT NOT NULL,
  questions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  answers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  trial_task_prompt TEXT,
  trial_task_output TEXT,
  trial_score_numeric INTEGER,
  maturity_snapshot TEXT NOT NULL DEFAULT 'EP1',
  estimated_monthly_cost_centimos BIGINT NOT NULL DEFAULT 0,
  is_simulated_interview BOOLEAN NOT NULL DEFAULT TRUE,
  certified_assessment_flag BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'INTERVIEWING' CHECK (status IN (
    'INTERVIEWING','TRIAL_ASSIGNED','EVALUATED','HIRED','SUSPENDED','REPLACED','TERMINATED'
  )),
  replaced_by_role_key TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_simulated_not_certified CHECK (NOT (is_simulated_interview = TRUE AND certified_assessment_flag = TRUE))
);

-- ============================================================
-- M56 — Funcionários Digitais Personalizados
-- ============================================================
CREATE TABLE IF NOT EXISTS custom_employees_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  custom_role_key TEXT NOT NULL,
  name TEXT NOT NULL,
  profession TEXT NOT NULL,
  specialty TEXT NOT NULL,
  department TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  origin_mode TEXT NOT NULL CHECK (origin_mode IN ('EXISTING_PROFILE','SECTOR_TEMPLATE','ROLE_DESCRIPTION','SOP_MANUAL','MANUAL_CONFIG')),
  mission TEXT NOT NULL,
  responsibilities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  competencies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  procedures_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  knowledge_sources_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tools_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  personality TEXT NOT NULL DEFAULT 'FORMAL_EXECUTIVO',
  language TEXT NOT NULL DEFAULT 'pt-PT',
  schedule_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  autonomy_level TEXT NOT NULL DEFAULT 'L1',
  financial_limit_centimos BIGINT NOT NULL DEFAULT 0,
  approval_policy TEXT NOT NULL DEFAULT 'AP.HUMAN_REQUIRED',
  kpis_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  training_refs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  grants_unauthorized_permissions BOOLEAN NOT NULL DEFAULT FALSE CHECK (grants_unauthorized_permissions = FALSE),
  validation_errors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  conflicts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  current_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','TESTING','PUBLISHED_INTERNAL','DISABLED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, custom_role_key)
);

CREATE TABLE IF NOT EXISTS custom_employee_versions_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  custom_employee_id TEXT NOT NULL REFERENCES custom_employees_rel(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot_json JSONB NOT NULL,
  change_note TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (custom_employee_id, version_number)
);

-- ============================================================
-- M57 — Comunicação por Voz
-- ============================================================
CREATE TABLE IF NOT EXISTS voice_sessions_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role_key TEXT,
  voice_locale TEXT NOT NULL DEFAULT 'pt-PT',
  voice_provider_mode TEXT NOT NULL DEFAULT 'TEST_ADAPTER' CHECK (voice_provider_mode IN ('TEST_ADAPTER','CONFIGURED_PROVIDER')),
  selected_voice_id TEXT NOT NULL DEFAULT 'pt-ao-executivo-neutro',
  transcript_text TEXT NOT NULL,
  transcript_confidence NUMERIC(5,4) NOT NULL DEFAULT 0.9000,
  response_text TEXT,
  sensitive_operation_detected BOOLEAN NOT NULL DEFAULT FALSE,
  visual_confirmation_required BOOLEAN NOT NULL DEFAULT FALSE,
  visual_confirmation_payload_json JSONB,
  visual_confirmed_by TEXT,
  visual_confirmed_at TIMESTAMPTZ,
  playback_state TEXT NOT NULL DEFAULT 'STOPPED' CHECK (playback_state IN ('STOPPED','PLAYING','PAUSED','INTERRUPTED')),
  status TEXT NOT NULL DEFAULT 'TRANSCRIBED' CHECK (status IN ('TRANSCRIBED','AWAITING_VISUAL_CONFIRMATION','CONFIRMED','EXECUTED_TEST','CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_voice_sensitive_visual_confirm CHECK (NOT (sensitive_operation_detected = TRUE AND visual_confirmation_required = FALSE))
);

-- ============================================================
-- M58 — Fila de Sincronização Offline Móvel
-- ============================================================
CREATE TABLE IF NOT EXISTS mobile_sync_queue_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('DRAFT_NOTE','DOCUMENT_CAPTURE','TASK_DRAFT','CACHE_REFRESH')),
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_sensitive_financial BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_sensitive_financial = FALSE),
  sync_status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (sync_status IN ('QUEUED','SYNCED','CONFLICT','REJECTED')),
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, idempotency_key)
);

-- ============================================================
-- M59 — Marketplace de Profissionais Digitais
-- ============================================================
CREATE TABLE IF NOT EXISTS marketplace_creators_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  creator_user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  bio TEXT,
  payout_share_pct NUMERIC(5,2) NOT NULL DEFAULT 70.00 CHECK (payout_share_pct >= 0 AND payout_share_pct <= 100),
  platform_commission_pct NUMERIC(5,2) NOT NULL DEFAULT 30.00 CHECK (platform_commission_pct >= 0 AND platform_commission_pct <= 100),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, creator_user_id)
);

CREATE TABLE IF NOT EXISTS marketplace_listings_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  creator_id TEXT NOT NULL REFERENCES marketplace_creators_rel(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL,
  role_spec_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  declared_tools_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  privacy_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
  permissions_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
  quality_score INTEGER NOT NULL DEFAULT 0,
  monthly_price_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  version TEXT NOT NULL DEFAULT '1.0.0',
  status TEXT NOT NULL DEFAULT 'RASCUNHO' CHECK (status IN (
    'RASCUNHO','EM_VALIDACAO','AGUARDA_CORRECCAO','APROVADO','PUBLICADO','SUSPENSO','DESCONTINUADO'
  )),
  review_notes TEXT,
  reviewed_by TEXT,
  install_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS marketplace_reviews_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  listing_id TEXT NOT NULL REFERENCES marketplace_listings_rel(id) ON DELETE CASCADE,
  reviewer_user_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marketplace_settlements_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  listing_id TEXT NOT NULL REFERENCES marketplace_listings_rel(id) ON DELETE CASCADE,
  creator_id TEXT NOT NULL REFERENCES marketplace_creators_rel(id) ON DELETE CASCADE,
  gross_centimos BIGINT NOT NULL,
  commission_centimos BIGINT NOT NULL,
  creator_net_centimos BIGINT NOT NULL,
  settlement_type TEXT NOT NULL CHECK (settlement_type IN ('SUBSCRIPTION','LICENSE','REFUND','PAYOUT')),
  currency TEXT NOT NULL DEFAULT 'AOA',
  reference_period TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'CALCULATED' CHECK (status IN ('CALCULATED','APPROVED','SETTLED_TEST')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- M60 — Criar a Minha Empresa Digital
-- ============================================================
CREATE TABLE IF NOT EXISTS digital_company_blueprints_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  company_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Angola',
  sector_key TEXT NOT NULL,
  activity TEXT NOT NULL,
  size_tier TEXT NOT NULL,
  employees_count INTEGER NOT NULL DEFAULT 1,
  annual_turnover_centimos BIGINT NOT NULL DEFAULT 0,
  selected_tier TEXT NOT NULL CHECK (selected_tier IN ('ESSENCIAL','PROFISSIONAL','EMPRESARIAL')),
  intake_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  tiers_comparison_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  selected_roles_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_entities_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  auto_purchased_paid_services BOOLEAN NOT NULL DEFAULT FALSE CHECK (auto_purchased_paid_services = FALSE),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','CONFIRMED_CREATED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- §18 / §19 — Modelo Comercial, Subscrições & Ledger de Uso
-- ============================================================
CREATE TABLE IF NOT EXISTS commercial_plans_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT '__PLATFORM__',
  plan_code TEXT NOT NULL,
  display_name TEXT NOT NULL,
  base_price_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  is_final_commercial_price BOOLEAN NOT NULL DEFAULT FALSE,
  limits_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  features_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, plan_code)
);

CREATE TABLE IF NOT EXISTS tenant_subscriptions_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'TRIAL' CHECK (status IN ('TRIAL','ACTIVE','PAST_DUE','SUSPENDED','CANCELLED')),
  trial_ends_at TIMESTAMPTZ,
  period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  period_end TIMESTAMPTZ,
  credits_balance BIGINT NOT NULL DEFAULT 0,
  hired_employees_count INTEGER NOT NULL DEFAULT 0,
  monthly_fee_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  data_provenance TEXT NOT NULL DEFAULT 'REAL_DB' CHECK (data_provenance IN ('REAL_DB','SIMULATION','PROJECTION')),
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id)
);

CREATE TABLE IF NOT EXISTS commercial_usage_ledger_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  metric_key TEXT NOT NULL,
  quantity NUMERIC(18,4) NOT NULL,
  unit_cost_centimos BIGINT NOT NULL DEFAULT 0,
  total_cost_centimos BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AOA',
  data_provenance TEXT NOT NULL DEFAULT 'REAL_DB' CHECK (data_provenance IN ('REAL_DB','SIMULATION','PROJECTION')),
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed 6 editable platform-level configurable plan tiers (never final commercial prices!)
INSERT INTO commercial_plans_rel (id, tenant_id, plan_code, display_name, base_price_centimos, currency, is_final_commercial_price, limits_json, features_json)
VALUES
  ('plan_tpl_individual', '__PLATFORM__', 'INDIVIDUAL', 'Individual (Parametrizável)', 2500000, 'AOA', FALSE, '{"maxEmployees":2,"maxUsers":1,"maxCompanies":1,"storageGb":5,"aiCredits":50000,"voiceMinutes":30}', '["Chat","Documentos","Excel"]'),
  ('plan_tpl_essencial', '__PLATFORM__', 'ESSENCIAL', 'Essencial (Parametrizável)', 7500000, 'AOA', FALSE, '{"maxEmployees":6,"maxUsers":5,"maxCompanies":1,"storageGb":25,"aiCredits":200000,"voiceMinutes":120}', '["Pacote Sectorial","Aprovações HITL","Relatório Diário"]'),
  ('plan_tpl_profissional', '__PLATFORM__', 'PROFISSIONAL', 'Profissional (Parametrizável)', 18500000, 'AOA', FALSE, '{"maxEmployees":20,"maxUsers":15,"maxCompanies":3,"storageGb":100,"aiCredits":600000,"voiceMinutes":360}', '["Equipas Multiagente","BI & Tesouraria","Integration Hub"]'),
  ('plan_tpl_empresarial', '__PLATFORM__', 'EMPRESARIAL', 'Empresarial (Parametrizável)', 42000000, 'AOA', FALSE, '{"maxEmployees":60,"maxUsers":50,"maxCompanies":10,"storageGb":500,"aiCredits":2000000,"voiceMinutes":1200}', '["Custom Employees","ERP/Bancos Adapters","ROI & Desempenho"]'),
  ('plan_tpl_enterprise', '__PLATFORM__', 'ENTERPRISE', 'Enterprise (Parametrizável)', 95000000, 'AOA', FALSE, '{"maxEmployees":500,"maxUsers":250,"maxCompanies":50,"storageGb":2000,"aiCredits":8000000,"voiceMinutes":4000}', '["Catálogo Completo 500","SLA Dedicado","Multi-Tenant Avançado"]'),
  ('plan_tpl_whitelabel', '__PLATFORM__', 'PARCEIROS_WHITELABEL', 'Parceiros & White-label (Parametrizável)', 140000000, 'AOA', FALSE, '{"maxEmployees":500,"maxUsers":500,"maxCompanies":100,"storageGb":5000,"aiCredits":15000000,"voiceMinutes":6000}', '["Marca Própria","Marketplace","Partilha de Receita"]')
ON CONFLICT (tenant_id, plan_code) DO NOTHING;

-- ============================================================
-- FORCE ROW LEVEL SECURITY (aligned with 004/006/007/008/009)
-- ============================================================
DO $$
DECLARE
  tbl TEXT;
  ae04_tables TEXT[] := ARRAY[
    'integration_connectors_rel',
    'integration_credentials_vault_rel',
    'integration_sync_jobs_rel',
    'integration_conflict_versions_rel',
    'erp_entity_mappings_rel',
    'erp_staging_proposals_rel',
    'bank_statement_imports_rel',
    'bank_statement_movements_rel',
    'bank_payment_orders_rel',
    'hiring_interviews_rel',
    'custom_employees_rel',
    'custom_employee_versions_rel',
    'voice_sessions_rel',
    'mobile_sync_queue_rel',
    'marketplace_creators_rel',
    'marketplace_listings_rel',
    'marketplace_reviews_rel',
    'marketplace_settlements_rel',
    'digital_company_blueprints_rel',
    'commercial_plans_rel',
    'tenant_subscriptions_rel',
    'commercial_usage_ledger_rel'
  ];
BEGIN
  FOREACH tbl IN ARRAY ae04_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_public_catalog_read ON %I', tbl);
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

  -- Allow reading platform-seeded commercial plan templates across tenants (write remains platform-admin/owner-tenant only)
  CREATE POLICY rls_public_catalog_read ON commercial_plans_rel FOR SELECT USING (tenant_id = '__PLATFORM__');
  -- Allow reading strictly PUBLISHED marketplace listings across tenants (creator private drafts & customer data stay isolated!)
  CREATE POLICY rls_public_catalog_read ON marketplace_listings_rel FOR SELECT USING (status = 'PUBLICADO');
END $$;

-- Least-privilege grants & append-only invariants
DO $$
DECLARE
  ae04_all TEXT := 'integration_connectors_rel, integration_credentials_vault_rel, integration_sync_jobs_rel, integration_conflict_versions_rel, erp_entity_mappings_rel, erp_staging_proposals_rel, bank_statement_imports_rel, bank_statement_movements_rel, bank_payment_orders_rel, hiring_interviews_rel, custom_employees_rel, custom_employee_versions_rel, voice_sessions_rel, mobile_sync_queue_rel, marketplace_creators_rel, marketplace_listings_rel, marketplace_reviews_rel, marketplace_settlements_rel, digital_company_blueprints_rel, commercial_plans_rel, tenant_subscriptions_rel, commercial_usage_ledger_rel';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO ae_app_runtime', ae04_all);
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON custom_employee_versions_rel, marketplace_settlements_rel, commercial_usage_ledger_rel FROM ae_app_runtime';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO ae_worker_runtime', ae04_all);
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON custom_employee_versions_rel, marketplace_settlements_rel, commercial_usage_ledger_rel FROM ae_worker_runtime';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    EXECUTE format('GRANT SELECT ON %s TO ae_auditor_ro', ae04_all);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    EXECUTE format('GRANT SELECT ON %s TO ae_backup_role', ae04_all);
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES ('010_ae04_integrations_commercial_marketplace_mobile', 'AE-04 Integration Hub, encrypted credential vault, conflict control, ERP mappings/staging (Primavera, Marvine, KwanzaControl, 6 future apps), banking CSV/OFX/test payment orders, hiring interviews, custom employees/versions, voice visual confirmation gate, mobile offline sync queue, marketplace (7 states + settlements), digital company blueprints & commercial plans/subscriptions/ledger (M49-M60) with FORCE RLS')
ON CONFLICT (version) DO NOTHING;
