# Arquitectura de Memória Profissional Permanente (M01)

- **Tabelas PostgreSQL (FORCE RLS):** `memory_entries_rel`, `memory_entry_history_rel`, `memory_usage_log_rel`.
- **Âmbitos:** `ORGANIZATION`, `COMPANY`, `CLIENT`, `USER`, `DEPARTMENT`, `HIRED_EMPLOYEE`, `PROJECT`, `CONVERSATION`, `TASK`.
- **Recuperação:** `LEXICAL_LOCAL` determinístico (BM25-like) sem consumo pago de embeddings.
- **Segurança:** Histórico e log de uso append-only, isolamento RLS verificado entre `MARVINE TESTE DIGITAL` e `EMPRESA ISOLADA BETA`, persistência comprovada pós-reinício da API e backup/restauro.
