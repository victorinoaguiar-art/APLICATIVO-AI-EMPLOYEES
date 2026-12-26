# Preparação para AE-01.2 (`RSK-03` — RLS PostgreSQL & Isolamento Total)

- As lacunas de integração operacional do **AE-01.1** foram resolvidas.
- **Não repetir no AE-01.2:** auditoria AE-01, matriz das 60 melhorias, migração de `ApprovalGateway`, motor financeiro AOA nem trabalhador de suspensão.
- **Foco exclusivo do AE-01.2:** `ENABLE/FORCE ROW LEVEL SECURITY` em PostgreSQL, normalização incremental de `platform_records`, refresh tokens / cofre de segredos AES-256-GCM e investigação residual do `React #418` no bundle `next start`.
