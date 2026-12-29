# Relatório de Segurança Defensiva — AE-C03

- RBAC, revogação de sessão, `ae_app_runtime` com privilégios mínimos e `FORCE RLS` nas migrações `001`–`011`.
- Sem execução arbitrária de shell no Agente Local (`403`), sem escrita proprietária Primavera (`403`), sem palavras-passe bancárias pessoais (`400`), sem ferramentas não declaradas no Marketplace (`403`).
- Guardião anti-declaração falsa activo em todos os caminhos (incl. `CONTRADITORIO`).
