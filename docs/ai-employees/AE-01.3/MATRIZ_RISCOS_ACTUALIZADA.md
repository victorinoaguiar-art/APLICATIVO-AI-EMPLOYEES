# Matriz de Riscos Actualizada (AE-01.3)

- **RSK-01 (PolicyEngine fail-closed):** Mitigado (AE-01.1 / AE-01.1.1). Nenhum perfil profissional pode elevar permissões.
- **RSK-02 (Aprovações persistentes):** Mitigado (AE-01.1 / AE-01.1.1).
- **RSK-03 (Isolamento PostgreSQL / RLS / Backup / Revogações):** Mitigado em ambiente local isolado; reconciliação independente nas 6 etapas e downloads UI fechados no AE-01.3. Pendente bucket remoto S3/B2 em produção.
- **RSK-04 (Limites AOA e suspensão):** Mitigado (AE-01.1 / AE-01.1.1).
- **RSK-05 (Qualidade/Especialização dos 500 perfis):** Estruturalmente mitigado (500/500 EP2/EP3, 1 605 procedimentos, 15 prioritários corrigidos); **pendente avaliação qualitativa L4 (IA real) e certificação humana L5**.
