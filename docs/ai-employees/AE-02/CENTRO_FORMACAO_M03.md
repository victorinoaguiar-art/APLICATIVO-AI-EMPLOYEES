# Centro de Formação Personalizada (M03)

- **Tabelas:** `training_materials_rel`, `training_programs_rel` (FORCE RLS).
- **Mecanismo efectivo:** Recuperação documental indexada (`KNOWLEDGE_RETRIEVAL_RAG`) — **NÃO** altera pesos de modelos de IA nem permissões.
- **Protecções:** Validação de formato/tamanho, duplicados por SHA-256, sinalização de prompt-injection, detecção de expiração.
