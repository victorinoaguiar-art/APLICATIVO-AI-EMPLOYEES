-- AE-C02: Centro Universal de Integrações, ContaAI (P0), Agente Local Seguro, Marketplace Completo
-- All tables enforce tenant isolation via PostgreSQL RLS + FORCE ROW LEVEL SECURITY.

CREATE TABLE IF NOT EXISTS universal_connector_installations_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  product_key TEXT NOT NULL,
  selected_version TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'LOCAL_TEST',
  validation_level TEXT NOT NULL CHECK (validation_level IN ('N0','N1','N2','N3','N4','N5')),
  status TEXT NOT NULL DEFAULT 'INSTALLED',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  mapping_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  cost_aoa_centimos BIGINT NOT NULL DEFAULT 0,
  sync_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  last_tested_at TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, product_key)
);

CREATE TABLE IF NOT EXISTS contaai_accounts_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL,
  account_class TEXT NOT NULL,
  parent_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, account_code)
);

CREATE TABLE IF NOT EXISTS contaai_entries_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  source_doc_ref TEXT NOT NULL,
  journal_code TEXT NOT NULL,
  period_label TEXT NOT NULL,
  description TEXT NOT NULL,
  lines_json JSONB NOT NULL,
  total_debit_centimos BIGINT NOT NULL,
  total_credit_centimos BIGINT NOT NULL,
  dedup_sha256 TEXT NOT NULL,
  approval_id TEXT,
  status TEXT NOT NULL DEFAULT 'PROPOSED',
  prepared_by TEXT NOT NULL,
  approved_by TEXT,
  posted_at TIMESTAMPTZ,
  audit_trail_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (total_debit_centimos = total_credit_centimos),
  UNIQUE (tenant_id, dedup_sha256)
);

CREATE TABLE IF NOT EXISTS local_agents_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  host_label TEXT NOT NULL,
  target_product_key TEXT NOT NULL,
  target_version TEXT NOT NULL,
  token_hash_sha256 TEXT NOT NULL,
  allowed_operations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  last_heartbeat_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS local_agent_jobs_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  agent_id TEXT NOT NULL REFERENCES local_agents_rel(id) ON DELETE CASCADE,
  operation TEXT NOT NULL,
  payload_encrypted_json JSONB NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  result_json JSONB,
  error_message TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS marketplace_reviews_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  reviewer_user_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_type TEXT NOT NULL DEFAULT 'RATING',
  comment TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marketplace_licenses_rel (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  buyer_user_id TEXT NOT NULL,
  license_mode TEXT NOT NULL DEFAULT 'TEST_CHECKOUT',
  granted_tools_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  monthly_price_centimos BIGINT NOT NULL DEFAULT 0,
  checkout_ref TEXT NOT NULL,
  reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_univ_inst_tenant ON universal_connector_installations_rel(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_contaai_entries_tenant_period ON contaai_entries_rel(tenant_id, period_label, status);
CREATE INDEX IF NOT EXISTS idx_local_agents_tenant ON local_agents_rel(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_local_agent_jobs_agent ON local_agent_jobs_rel(tenant_id, agent_id, status);
CREATE INDEX IF NOT EXISTS idx_mkt_reviews_listing ON marketplace_reviews_rel(listing_id);
CREATE INDEX IF NOT EXISTS idx_mkt_licenses_tenant ON marketplace_licenses_rel(tenant_id, listing_id);

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'universal_connector_installations_rel',
      'contaai_accounts_rel',
      'contaai_entries_rel',
      'local_agents_rel',
      'local_agent_jobs_rel',
      'marketplace_reviews_rel',
      'marketplace_licenses_rel'
    ])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS p_tenant_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY p_tenant_isolation ON %I USING (tenant_id = current_setting(''app.current_tenant_id'', true) OR current_setting(''app.rls_bypass'', true) = ''true'') WITH CHECK (tenant_id = current_setting(''app.current_tenant_id'', true) OR current_setting(''app.rls_bypass'', true) = ''true'')',
      tbl
    );
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      universal_connector_installations_rel, contaai_accounts_rel, contaai_entries_rel,
      local_agents_rel, local_agent_jobs_rel, marketplace_reviews_rel, marketplace_licenses_rel
    TO ae_app_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_worker_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON
      universal_connector_installations_rel, contaai_entries_rel, local_agents_rel, local_agent_jobs_rel
    TO ae_worker_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_auditor_ro') THEN
    GRANT SELECT ON
      universal_connector_installations_rel, contaai_accounts_rel, contaai_entries_rel,
      local_agents_rel, local_agent_jobs_rel, marketplace_reviews_rel, marketplace_licenses_rel
    TO ae_auditor_ro;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ae_backup_role') THEN
    GRANT SELECT ON
      universal_connector_installations_rel, contaai_accounts_rel, contaai_entries_rel,
      local_agents_rel, local_agent_jobs_rel, marketplace_reviews_rel, marketplace_licenses_rel
    TO ae_backup_role;
  END IF;
END $$;

-- Extend AE-04 CHECK constraints cleanly for AE-C02 MT940/CAMT.053 banking formats and voice interruption state
ALTER TABLE bank_statement_imports_rel DROP CONSTRAINT IF EXISTS bank_statement_imports_rel_source_format_check;
ALTER TABLE bank_statement_imports_rel ADD CONSTRAINT bank_statement_imports_rel_source_format_check
  CHECK (source_format IN ('CSV','EXCEL','OFX','MT940','CAMT.053','MANUAL'));

ALTER TABLE voice_sessions_rel DROP CONSTRAINT IF EXISTS voice_sessions_rel_status_check;
ALTER TABLE voice_sessions_rel ADD CONSTRAINT voice_sessions_rel_status_check
  CHECK (status IN ('TRANSCRIBED','AWAITING_VISUAL_CONFIRMATION','CONFIRMED','EXECUTED_TEST','INTERRUPTED','CANCELLED'));

ALTER TABLE marketplace_reviews_rel ADD COLUMN IF NOT EXISTS review_type TEXT NOT NULL DEFAULT 'RATING';
ALTER TABLE marketplace_reviews_rel ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'OPEN';

INSERT INTO schema_migrations (version, description)
VALUES ('011_ae_c02_universal_integrations', 'AE-C02 Universal Integration Hub, ContaAI P0, Secure Local Agent, Marketplace Extensions')
ON CONFLICT (version) DO NOTHING;
