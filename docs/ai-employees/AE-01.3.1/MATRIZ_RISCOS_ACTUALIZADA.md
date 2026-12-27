# Matriz de Riscos Actualizada (AE-01.3.1)

- **RSK-01 (PolicyEngine fail-closed):** Mitigado.
- **RSK-02 (Aprovações persistentes):** Mitigado.
- **RSK-03 (Isolamento PostgreSQL / RLS / Backup):** Mitigado localmente incluindo tabelas `006` e `007`; pendente bucket S3/B2 em produção.
- **RSK-04 (Limites AOA e suspensão):** Mitigado (`P73` revalidado ponta-a-ponta com reinício).
- **RSK-05 (Maturidade/especialização inflacionada):** **Mitigado no AE-01.3.1** — 481 perfis reclassificados honestamente para `EP1` até receberem especialização individual.
- **RSK-06 (Qualidade qualitativa sem IA real / revisão humana):** Aberto — `EP4=0`, `EP5=0`.
