# Integridade Referencial e Empresarial

- FKs compostas `(tenant_id, id)` em `chat_messages_rel → conversations`, `task_steps → tasks_rel`, `documents → tasks_rel`, `document_versions → documents`.
- **Prova D35:** tentativa de inserir documento da **Empresa Beta** referenciando tarefa da **Empresa Alfa** falhou nativamente com código PostgreSQL `23503`.
- **Política de eliminação:** `ON DELETE RESTRICT` em todas as tabelas de histórico, finanças, aprovações, documentos e auditoria (zero eliminações em cascata destrutivas).
