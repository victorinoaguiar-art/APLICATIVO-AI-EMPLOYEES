# Integração Prioritária ContaAI (P0) — AE-C02 §5

- **Persistência relacional PG16 com RLS:** `contaai_accounts_rel` e `contaai_entries_rel` (migração `011`).
- **Plano de contas Angola PGC:** 12 contas nucleares pré-carregadas + criação de subcontas personalizadas.
- **Integridade contabilística:** `BigInt` em cêntimos AOA; lançamentos desequilibrados são rejeitados (`400 UNBALANCED_JOURNAL_ENTRY`).
- **Deduplicação:** `SHA-256` por tenant/documento/diário/período/linhas (`duplicatePrevented: true`).
- **Segregação de Funções (SoD):** quem prepara não pode aprovar nem contabilizar (`403 SEGREGATION_OF_DUTIES_VIOLATION`).
- **Relatórios calculados a partir do PG16:** Balancete, Balanço, Demonstração de Resultados e Fluxo de Caixa.
- **Pendência externa:** acesso ao repositório/API real do ContaAI para homologação `N4`.