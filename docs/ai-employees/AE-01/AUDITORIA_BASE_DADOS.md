# Auditoria da Base de Dados e Persistência

- **Tecnologia em produção:** PostgreSQL 16 (`postgres:16-alpine`, volume `pg_data`)
- **Tecnologia local/fallback:** SQLite WAL (`node:sqlite`) e fallback memória em browser/testes
- **Ficheiro central:** `packages/shared/src/db/dbDriver.ts` (**28 tabelas lógicas**)

## Estrutura Actual & Crítica Arquitectural

```sql
CREATE TABLE IF NOT EXISTS platform_records (
  table_name TEXT NOT NULL,
  id TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (table_name, id)
);
CREATE INDEX IF NOT EXISTS idx_platform_records_table ON platform_records (table_name);
```

### Pontos Fortes
- Persistência real confirmada em produção (PostgreSQL 16 com latência ~4 ms).
- Isolamento local de testes com SQLite WAL validado no AE-01 (reabertura mantém dados).
- Simplicidade inicial de esquema para evolução rápida do MVP.

### Limitações Críticas (`RSK-03 — P0`)
1. **Sem integridade referencial (FKs):** Relações entre `companies`, `users`, `tasks`, `approvals` e `billing_invoices` não são impostas pelo PostgreSQL.
2. **Sem Row-Level Security (RLS):** O isolamento multiempresa depende 100% de filtros JavaScript (`findWhere(table, d => d.tenantId === callerTenant)`).
3. **Sem índice por `tenant_id` / `created_at`:** Consultas filtram `data_json` em memória à medida que o volume cresce.
4. **Sem sistema formal de migrações versionadas** (ex.: `node-pg-migrate` / Prisma / Drizzle / SQL migrations).
5. **Dependências em RAM:** `ApprovalGateway` e `QueueManager` ainda não persistem em PostgreSQL.

## Comparação de Alternativas (Fundamentada)

| Opção | Vantagens | Desvantagens | Recomendação |
|---|---|---|---|
| **Manter PostgreSQL 16 + normalizar tabelas críticas + RLS + pgvector** | Zero migração de infra, ACID, RLS nativo, busca vectorial futura, custo mínimo | Exige migrações cuidadosas em AE-05/AE-08 | **RECOMENDADA** |
| Manter JSONB único `platform_records` | Zero esforço imediato | Degrada acima de 50–100 empresas; risco de fuga por bug JS | Não recomendada para escala |
| Migrar para MongoDB / NoSQL | Esquema flexível | Perde transacções relacionais/FKs/RLS e exige nova infra | Não recomendada |
