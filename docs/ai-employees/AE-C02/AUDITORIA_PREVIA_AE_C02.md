# Etapa 1 — Auditoria Prévia do Prompt AE-C02

- **Data:** 2026-12-29
- **Branch:** `feat/ae-c02-universal-integrations-contaai-mobile-voice-marketplace`
- **Base:** `fix/ae-c01-integral-audit-maturity-and-hardening` (`fa2a0ca`, Draft PR #14)
- **Idioma / Moeda / Fuso:** Português de Portugal (`pt-PT`) · `AOA` · `Africa/Luanda`
- **Orçamento gasto em IA externa paga:** **0,00 Kz**

---

## 1. Diagnóstico do Estado Real do Código (Antes do AE-C02)

| Área | Estado Real Encontrado | Lacunas a Resolver no AE-C02 |
| --- | --- | --- |
| **Integration Hub (`M49`–`M54`)** | `integrationHubService.ts` com 12 conectores, cofre AES-256-GCM, staging ERP `primavera_v10`, CSV/OFX bancário e conflito optimista. | Falta catálogo universal extensível (135+ produtos, `N0`–`N5`), parsers **`MT940`** e **`CAMT.053`**, rotação/revogação de credenciais e detecção de credenciais expiradas (`401`). |
| **Ecossistema Próprio (14 apps)** | Apenas cartões `INTERFACE_PREPARADA` para `marvine_fiscal`, `kwanzacontrol_erp`, `fincore_360`, `finanprime`, `bella360`, `mercadopro_360`. | Falta o **ContaAI** (prioritário `P0`) com plano de contas PGC, lançamentos equilibrados `BigInt`, deduplicação SHA-256, SoD, aprovação humana e relatórios (Balancete, Balanço, DR, Fluxos); faltam entradas/contratos para os 14 aplicativos do ecossistema. |
| **Primavera Multiversão** | Chave única `primavera_v10`. | Substituir dependência exclusiva por arquitectura multiversão (`V6`, `V7`, `V8`, `V9`, `V10`, `Cegid Cloud`) com descoberta de capacidades/módulos e bloqueio de escrita directa em tabelas proprietárias (`403`). |
| **Bases de Dados & Agente Local** | Sem módulo de agente local seguro. | Criar registo autorizado (token apenas em hash SHA-256), lista explícita de operações permitidas, cifragem AES-256-GCM, bloqueio `403` de shell/SQL arbitrário, suspensão e revogação. |
| **Voz (`M57`)** | `createVoiceSession` e `confirmVoiceSessionVisual` (`428`). | Adicionar Web Speech API no frontend (microfone + síntese + **interromper resposta**), catálogo de vozes `pt-AO`/`pt-PT`, controlo de custos AOA e estado `INTERRUPTED`. |
| **Aplicação Móvel (`M58`)** | `mobile/App.tsx` era apenas um texto informativo de 11 linhas (`"18 ecrãs declarados"`). | Substituir por aplicação React Native / Expo funcional com os **18 ecrãs reais**, router com guarda de autenticação/biometria, cliente API completo, fila offline idempotente, bloqueio de operações críticas offline e testes automatizados. |
| **Marketplace (`M59`)** | Registo de criadores, listagens, transições e liquidações base. | Adicionar pesquisa/filtro, demonstração sandbox (`try`), checkout de teste + licenciamento reconciliado, avaliações/reclamações e sandbox de ferramentas de terceiros (`403` para ferramentas não declaradas). |
| **Regressão (`M55`, `M56`, `M60`)** | Funcionais desde AE-04. | Preservar 100% e validar em testes de regressão. |

## 2. Fronteiras Externas e Honestidade de Classificação
- Outros repositórios do ecossistema (ContaAI, Marvine, KwanzaControl, etc.) não estão abertos neste workspace; **não serão alterados** nem serão inventados endpoints externos não confirmados.
- Nenhuma integração recebe nível **`N4`** ou **`N5`** sem evidência real de homologação/produção externa. Todos os conectores locais permanecem classificados honestamente entre `N0`, `N1`, `N2` e `N3`.
- Nenhum pagamento real, submissão fiscal real ou mensagem a terceiros será efectuado.

## 3. Critérios Verificáveis de Aceitação
1. Migração PostgreSQL `011` aplicada com RLS (`ENABLE` + `FORCE`) e privilégios mínimos para `ae_app_runtime`.
2. Catálogo universal `>= 135` produtos pesquisável por nome, fabricante, categoria, versão, prioridade e nível `N0`–`N5`.
3. Ciclo completo ContaAI com `BigInt` (`débito === crédito`), deduplicação SHA-256, SoD `403`, aprovação humana e Balancete/Balanço/DR exactos.
4. Parsers reais `CSV`, `OFX`, `MT940` e `CAMT.053` + fluxo integrado de 12 etapas (§20) + resiliência (credencial expirada `401`, conflito `409`, reinício real com PID distinto, backup/restauro PG16).
5. `mobile/App.tsx` funcional com 18 ecrãs reais, navegação e testes `mobile/tests/*.test.mjs` aprovados.
6. Frontend compilado (`lint --max-warnings=0`, `build:web`) e validado via Chrome CDP sem `HTTP 404`, sem React `#418` e sem erros de consola.
7. 16 entregáveis obrigatórios em `docs/ai-employees/AE-C02/`, 1.ª e 2.ª auditorias, Draft PR #15 e GitHub Actions CI verde.
