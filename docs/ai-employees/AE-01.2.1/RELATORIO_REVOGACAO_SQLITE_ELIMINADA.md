# Eliminação da Dependência Operacional de SQLite para Revogações JWT

- **Tabela central:** `token_revocations_pg` + `auth_sessions_pg` (migração `005_ae01_2_1_central_auth_and_scheduler`).
- **Propagação API A → API B:** `110 ms` (HTTP 401 / 401).
- **Reinício API A:** PID `29452` → `13808` (HTTP `401`).
- **Reinício API B:** PID `5432` → `28220` (HTTP `401`).
- **Reinício Worker:** PID `24432` → `10532`.
- **Novo login autorizado:** HTTP `200`.
- SQLite `auth_identity.db` permanece apenas para compatibilidade de testes unitários offline sem PostgreSQL.
