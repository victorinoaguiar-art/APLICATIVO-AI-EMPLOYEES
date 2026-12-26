# Arquitectura de Dados Actual (Pós-AE-01.2)

- **PostgreSQL 16** como fonte oficial de verdade para entidades críticas, segurança operacional, fila de trabalhadores, documentos (metadados + SHA-256), backups e reconciliações.
- **Armazenamento de ficheiros** (`DOCUMENT_STORAGE_DIR`) guarda os binários; PostgreSQL guarda `storage_ref`, `size_bytes`, `sha256` e vínculo relacional composto `(tenant_id, task_id)`.
- **Contexto transaccional RLS:** `withTenantContext()` executa `BEGIN; SELECT set_config('app.current_tenant_id', ..., true); ... COMMIT;` garantindo segurança total em connection pools.
