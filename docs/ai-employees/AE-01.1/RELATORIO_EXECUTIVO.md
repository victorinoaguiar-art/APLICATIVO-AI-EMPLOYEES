# Relatório Executivo — AE-01.1 (Segurança Operacional, Aprovações Persistentes, Limites AOA e Suspensão de Emergência)

- **Projecto:** AI Employees Platform (`victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES`)
- **Branch de trabalho:** `fix/ae-01-1-operational-security-and-approvals`
- **Base / PR #7 (preservado em rascunho):** `audit/ae-01-integral-audit-60-improvements` (commit `dd1e26d`)
- **Data:** `2026-12-26`
- **Mercado / Moeda / Idioma:** Angola / **AOA (Kz)** / Português de Portugal (PT-PT)
- **Infraestrutura compatível:** Hetzner Cloud / Coolify / Caddy / PostgreSQL 16 / Docker

## Síntese Executiva

O ciclo **AE-01.1** corrigiu em ambiente de desenvolvimento e testes isolados com **PostgreSQL 16 real** os três riscos operacionais prioritários identificados no AE-01:

1. **`RSK-01` — `PolicyEngine` estritamente fail-closed:** Eliminado qualquer comportamento permissivo em políticas desconhecidas, inexistentes, desactivadas, expiradas, erro interno ou contexto incompleto. Modelo centralizado de decisão com **9 resultados** (`ALLOW`, `DENY`, `REQUIRE_APPROVAL`, `REQUIRE_ADDITIONAL_APPROVAL`, `SUSPENDED`, `LIMIT_EXCEEDED`, `INVALID_POLICY`, `INSUFFICIENT_CONTEXT`, `POLICY_UNAVAILABLE`) e **20 campos** de auditoria.
2. **`RSK-02` — Aprovações persistentes em PostgreSQL:** Substituída a dependência operacional exclusiva de `Map` em memória RAM por **13 tabelas relacionais PostgreSQL** (migração reversível `001_ae01_1_operational_security`), ciclo de vida de **13 estados**, vinculação criptográfica SHA-256 canónica, segregação de funções (`actorId !== requestedBy`), delegações revogáveis e execução idempotente.
3. **`RSK-04` — Limites financeiros em AOA, delimitação de `AP.NONE` e Suspensão de Emergência:** Eliminado o tecto fixo de `EUR 1 000`. Implementado motor financeiro em **`BigInt` cêntimos AOA**, fuso horário **`Africa/Luanda`**, reservas atómicas (`SELECT ... FOR UPDATE`), política explícita para moeda estrangeira, reconciliação das **500 funções** (100 `AP.HUMAN_REQUIRED` + 400 `AP.NONE` estritamente limitadas a baixo risco) e suspensão de emergência em **8 âmbitos** com propagação PostgreSQL `LISTEN/NOTIFY` (**70 ms** medidos entre duas instâncias API).

O risco **`RSK-03`** (RLS nativo PostgreSQL e normalização integral de `platform_records`) permanece **ABERTO** para o ciclo **AE-01.2**, mantendo a melhoria **`M48`** explicitamente classificada como `PARCIAL`.

## Indicadores Comprovados em Ambiente Isolado

| Indicador | Resultado Verificado |
|---|---|
| Bateria obrigatória `T01–T100` (PostgreSQL 16 real) | **100 / 100 APROVADOS** (0 reprovados) |
| Prova de Persistência de 25 passos (PID restart real) | **25 / 25 passos aprovados** (`PID 5108 → 10812`) |
| Propagação de suspensão entre 2 instâncias API (`LISTEN/NOTIFY`) | **70 ms** (objectivo: `< 1 000 ms`) |
| Operações simultâneas (`600 000,00 Kz + 500 000,00 Kz` vs `1 000 000,00 Kz`) | **1 reservada, 1 bloqueada** (sem ultrapassar o tecto) |
| Reconciliação financeira após execução idempotente | Aprovado `750 000,00 Kz` / Limite `1 000 000,00 Kz` / Remanescente `250 000,00 Kz` / Duplicações **0** |
| Políticas dos 500 funcionários reconciliadas | **500** (100 `AP.HUMAN_REQUIRED` + 400 `AP.NONE` restritas; **0** com autorização ilimitada) |
| Migração PostgreSQL reversível | **`UP → DOWN → UP`** comprovado em PostgreSQL 16 |
| Interface **Centro de Controlo e Segurança** | 11 separadores (A–K) ligados às APIs live (`/api/v1/security-control/*`) |
| Estado da Matriz das 60 Melhorias (M01–M60) | `VALIDADO_LOCALMENTE`: **5** / `PARCIAL`: **27** (`M48` mantida `PARCIAL`) |

> **Nota de Rigor:** A validação local aprovada **não equivale a autorização para entrada em produção**. Nenhum merge, deploy em produção ou alteração de segredos/dados reais foi efectuado.
