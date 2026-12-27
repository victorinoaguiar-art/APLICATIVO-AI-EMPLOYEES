-- Reversible rollback for AE-01.3.1 migration 007
DROP TABLE IF EXISTS professional_validation_reviews_rel;
DROP TABLE IF EXISTS professional_evaluation_evidence_rel;
DROP TABLE IF EXISTS professional_scenario_runs_tenant;
DROP TABLE IF EXISTS professional_maturity_history;
DROP TABLE IF EXISTS professional_maturity_state_global;
DROP TABLE IF EXISTS professional_scenario_runs_global;
DELETE FROM schema_migrations WHERE version = '007_ae01_3_1_maturity_and_scenario_runs';
