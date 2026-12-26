# Relatório de Isolamento Multiempresa (5 Empresas)

- **Alfa docs visíveis:** 15 (todos próprios: `true`)
- **Beta docs visíveis:** 15 (todos próprios: `true`)
- **Download cruzado (Beta → doc Alfa):** HTTP `404`
- **Utilizador REVOKED:** HTTP `403` (`MEMBERSHIP_REVOKED`)
- **Contabilista multiempresa:** `3` empresas autorizadas, alternou Alfa→Beta com perfil exclusivo `["AUDITOR"]` (visível em API B: `true`), tentativa em Delta recusada com HTTP `403`.
