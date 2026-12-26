-- AE-01.1 Operational Security, Persistent Approvals, AOA Financial Limits & Emergency Suspensions
-- Migration: 001_ae01_1_operational_security (DOWN — reversible rollback)

DROP TABLE IF EXISTS employee_autonomy_configs;
DROP TABLE IF EXISTS policy_decisions_audit;
DROP TABLE IF EXISTS operation_executions;
DROP TABLE IF EXISTS emergency_suspensions;
DROP TABLE IF EXISTS fx_conversion_policies;
DROP TABLE IF EXISTS financial_limit_reservations;
DROP TABLE IF EXISTS financial_limit_policies;
DROP TABLE IF EXISTS approval_delegations;
DROP TABLE IF EXISTS approval_events;
DROP TABLE IF EXISTS approval_decisions;
DROP TABLE IF EXISTS approval_requests;
DROP TABLE IF EXISTS approval_policies;
DELETE FROM schema_migrations WHERE version = '001_ae01_1_operational_security';
