# Bloqueios e Pendências — AE-01.2

| ID | Descrição | Impacto | Fase |
|---|---|---|---|
| **BLK-01** | WAL/PITR contínuo + armazenamento remoto S3/B2 | Impede declarar RPO ≤ 15 min como atingido em produção | **Ops / AE-12** |
| **BLK-02** | Homologação multi-contentor em Hetzner/Coolify com credenciais `ae_app_runtime` | Testes locais não substituem homologação/produção | **Ops / AE-12** |
| **BLK-03** | Consolidação de `auth_identity.db` (SQLite) para PostgreSQL | Revogações JWT ainda usam SQLite local | **AE-08** |
| **BLK-04** | IA real (Gemini live) em chat/avaliação profissional dos 500 funcionários | D57 usou `TEST_DETERMINISTIC_CONTROLLED` | **AE-02 / AE-11** |
