DROP TABLE IF EXISTS marketplace_licenses_rel;
DROP TABLE IF EXISTS marketplace_reviews_rel;
DROP TABLE IF EXISTS local_agent_jobs_rel;
DROP TABLE IF EXISTS local_agents_rel;
DROP TABLE IF EXISTS contaai_entries_rel;
DROP TABLE IF EXISTS contaai_accounts_rel;
DROP TABLE IF EXISTS universal_connector_installations_rel;
DELETE FROM schema_migrations WHERE version = '011_ae_c02_universal_integrations';
