# Modelo de Aprendizagem por Correcções Supervisionadas (M02)

- **Tabela:** `learning_correction_proposals_rel` (FORCE RLS).
- **Fluxo:** `PROPOSED` -> detecção automática de contradição (`CONFLICT_DETECTED`) -> revisão humana (`APPROVER`/`ADMIN`) -> `APPROVED` (promove memória) -> medição (`applied_count`, `positive_outcomes`, `negative_outcomes`) -> `REVERTED` (revoga memória promovida).
- **Segurança:** Rejeita (`403`) tentativas de alterar legislação, políticas de segurança, autonomia ou outras empresas.
