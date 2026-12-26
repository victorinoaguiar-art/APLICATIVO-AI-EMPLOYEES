# Migrações PostgreSQL e Compatibilidade com Infraestrutura

- **Versão:** `001_ae01_1_operational_security`
- **Ficheiros:**
  - `packages/shared/migrations/001_ae01_1_operational_security.up.sql`
  - `packages/shared/migrations/001_ae01_1_operational_security.down.sql`
  - `packages/shared/src/db/migrations/operationalSecurityMigrations.ts` (exportado de forma compatível com bundle browser do Next.js)

## Tabelas Criadas (13 tabelas relacionais)

1. `schema_migrations`
2. `approval_policies`
3. `approval_requests`
4. `approval_decisions`
5. `approval_events`
6. `approval_delegations`
7. `financial_limit_policies`
8. `financial_limit_reservations`
9. `fx_conversion_policies`
10. `emergency_suspensions`
11. `operation_executions`
12. `policy_decisions_audit`
13. `employee_autonomy_configs`

## Prova de Reversibilidade

Executado em contentor isolado PostgreSQL 16 (`ae01-1-test-pg`, removido após os testes):
- **`UP → DOWN → UP`** executado com sucesso, preservando integridade referencial, índices e `CHECK` constraints.

## Compatibilidade Hetzner Cloud / Coolify / Caddy

- **Variáveis de ambiente:** Nenhuma nova variável obrigatória para produção — reutiliza `DATABASE_URL`, `AUTH_SECRET`, `JWT_SECRET` e `CORS_ALLOWED_ORIGINS` existentes. (A flag `ALLOW_TEST_TOKEN_ISSUER` permanece exclusiva para testes locais isolados.)
- **Arranque automático seguro:** Quando `DATABASE_URL` PostgreSQL está activo, `apps/api/src/server.ts` aplica automaticamente a migração idempotente e inicia `LISTEN ae_emergency_suspension`.
- **Nenhuma alteração em produção** foi executada neste ciclo.
