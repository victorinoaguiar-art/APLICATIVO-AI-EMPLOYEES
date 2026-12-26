# Arquitectura de Dados Proposta (Evolução AE-01.3 / AE-02+)

- Manter PostgreSQL 16 + RLS nativo como fundação.
- No AE-02: adicionar tabelas de memória episódica multi-scope com FK composta `(tenant_id, employee_id)` e opcionalmente `pgvector`.
- No AE-08: migrar `auth_identity.db` (revogações JWT) para PostgreSQL e adicionar hash-chain `prev_hash` em `audit_events_rel`.
- Em produção (Hetzner/Coolify): activar arquivamento contínuo de WAL para S3/Backblaze B2 (habilitando RPO ≤ 15 min / PITR).
