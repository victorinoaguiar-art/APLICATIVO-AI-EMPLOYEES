# Auditoria de Memória e Aprendizagem

- **Commit de referência:** `34caf51a15774912ecca302105c2ceb23dc4ac23`

## Matriz de Cobertura de Memória

| Tipo / Âmbito | Estado | Comportamento Real |
|---|---|---|
| Memória da conversa | `PARCIAL` | `chat_messages` persistido em PostgreSQL; janela recente injectada no prompt |
| Memória de curto prazo | `PARCIAL` | Últimas mensagens da thread por `roleKey` e `tenantId` |
| Memória permanente estruturada | `NAO_IMPLEMENTADO` | Sem tabela de factos/decisões permanentes com validade |
| Memória por empresa | `PARCIAL` | `company_branding` e `knowledge_sources` por `tenant_id` |
| Memória por departamento / utilizador / cliente / projecto | `NAO_IMPLEMENTADO` | Não existem chaves estruturadas de escopo fino |
| Preferências do utilizador | `PARCIAL` | Apenas `customName` da instância |
| Procedimentos internos & RAG | `PARCIAL` | Upload + pesquisa lexical (`documentParserService.ts`); sem embeddings |
| Correcções aprovadas | `PARCIAL` | `task_feedback` guarda reacções, mas não altera regras futuras |
| Histórico de versões / eliminação autorizada | `PARCIAL` | `knowledge_sources` tem versão/expiração; falta gestão de esquecimento LGPD/APD |

## Comportamento Após Eventos Operacionais
- **Após F5 / fecho do browser / novo login / reinício do backend:** Histórico `chat_messages` e `knowledge_sources` sobrevivem em PostgreSQL. Aprovações pendentes em `ApprovalGateway` (RAM) e jobs em `QueueManager` (RAM) **não sobrevivem**.
- **Indisponibilidade LLM:** Fora de produção cai em simulador; em produção falha de modo fechado (`MODEL_GATEWAY_UNAVAILABLE`).
- **Isolamento entre empresas:** Filtrado em código JS por `tenantId`; recomenda-se RLS nativo PostgreSQL no AE-08.

## Distinção Rigorosa
A plataforma realiza hoje **recuperação lexical (RAG)** e **injecção de histórico** no prompt — **não realiza** memória episódica permanente nem treino/fine-tuning de modelos.
