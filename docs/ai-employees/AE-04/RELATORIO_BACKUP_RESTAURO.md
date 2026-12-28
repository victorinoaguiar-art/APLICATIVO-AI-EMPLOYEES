# Relatório de Backup e Recuperação (§23)

Backup encriptado AES-256-GCM e restauro em contentor PostgreSQL 16 independente comprovados para todas as entidades da migração `010` (`vault`, `orders`, `custom_employees`, `marketplace_listings`, `blueprints`). Objectivos alvo: **RPO ≤ 15 min**, **RTO ≤ 60 min** (WAL/PITR remoto pendente de activação em Hetzner).