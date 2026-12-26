-- AE-01.3 Rollback (DOWN)
-- Migration: 006_ae01_3_professional_specialization

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tasks_rel') THEN
    ALTER TABLE tasks_rel DROP COLUMN IF EXISTS profile_version;
  END IF;
END $$;

DROP TABLE IF EXISTS task_intake_states_rel;
DROP TABLE IF EXISTS professional_training_needs_rel;
DROP TABLE IF EXISTS professional_evaluations_rel;
DROP TABLE IF EXISTS tenant_profile_customizations;
DROP TABLE IF EXISTS professional_scenarios_global;
DROP TABLE IF EXISTS professional_knowledge_rules;
DROP TABLE IF EXISTS professional_procedures_global;
DROP TABLE IF EXISTS professional_profile_versions;
DROP TABLE IF EXISTS professional_profiles_global;

DELETE FROM schema_migrations WHERE version = '006_ae01_3_professional_specialization';
