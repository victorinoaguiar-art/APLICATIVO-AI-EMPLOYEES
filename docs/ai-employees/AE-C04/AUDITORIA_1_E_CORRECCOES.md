# Primeira Auditoria e Correcções — AE-C04

- **Commit verificado:** `50a4407f191a3bcb3e75e282a1667b24864fa751`
- **Suíte integrada `audit1`:** **15/17 PASSED** (`ae_c04_suite_audit1.json`)
- **Browser E2E `audit1`:** **4/4 PASSED** (`ae_c04_browser_e2e_audit1.json`)

## Desvios Detectados, Causa Demonstrada e Correcções Aplicadas
| ID | Primeiro desvio observado | Causa-raiz demonstrada | Correcção aplicada | Regressão |
| --- | --- | --- | --- | --- |
| `GAP-C04-01` | Campos `*Centimos` passavam por `parseAmountToCentimos()` dentro de `FinancialLimitEngine.ts`. | `parseAmountToCentimos()` multiplica qualquer `string`/`number` por `100` (apenas `bigint` fica intacto), criando risco de conversão dupla `100×` fora da rota HTTP. | Criado e exportado `parseCentimosExact()`; aplicado em `toOptCentimos()` e `reserveLimitAtomic()`. | `C04-FIN-01`, `C04-FIN-02`, `C04-FIN-03` |
| `GAP-C04-02` | `POST /api/v1/approvals/:id/decide` não validava papel e aceitava `req.body.decidedBy`; `SUPERVISOR` ausente em `ALLOWED_MEMBER_ROLES`; `AUDITOR` sem bloqueio global em mutações. | Controlo de RBAC distribuído sem guarda central read-only para `AUDITOR` nem remoção do parâmetro `decidedBy` legado. | Adicionado `SUPERVISOR`/`AGENT` em `authRoutes.ts`; bloqueio global `AUDITOR_READ_ONLY_FORBIDDEN` em `server.ts`; papel obrigatório e `actorId: auth.user_id` em `approvalRoutes.ts`; `SUPERVISOR` em `isApproverOrAdmin`. | `C04-FIN-05`, `C04-PIL-01` |
| `GAP-C04-03` | Ausência de executor unificado por contrato versionado com ensaio determinístico de falhas e idempotência por aprovação. | Conectores existiam no catálogo e no `universalIntegrationService.ts`, mas sem endpoint único de contrato/execução resiliente. | Criado `connectorContractExecutor.ts` com `GET /api/v1/universal-integrations/contracts` e `POST /api/v1/universal-integrations/:productKey/execute` (protegido contra escrita proprietária e simulação desligada em produção). | `C04-CON-01`..`C04-CON-04` |
| `GAP-C04-04` | Faltava endpoint dedicado de inspecção de documentos maliciosos e registo explícito dos pareceres independentes pendentes sem fabricação. | Governação de piloto existia apenas em documentos estáticos (`PLANO_PILOTO.md` / `DECISAO_FINAL_PRONTIDAO.md`). | Criado `pilotGovernanceService.ts` com `GET /pilot-governance`, `POST /request-external-pilot` (`403` fail-closed) e `POST /inspect-document` (`403` em tentativa de escalação). | `C04-PIL-02`, `C04-PIL-03` |
| `AUD1-OBS-01` | `C04-INV-02` leu `exec=0, pend=0, órfãos=3500` na 1.ª execução (`audit1`). | O script de reconciliação acedia a `c01.results` enquanto `AE-C01/RESULTADOS_3500_CENARIOS.json` guarda o array em `c01.scenarios`. | Corrigido selector para `c01.scenarios` no script de verificação (`run-ae-c04-suite.mjs`). | `C04-INV-02` (`audit2`: `1665+1835=3500`) |
| `AUD1-OBS-02` | `C04-CON-04` recebeu HTTP `404` em vez de `403` no acesso cross-tenant (`betaRows=0`). | PostgreSQL `FORCE RLS` oculta legitimamente linhas da Empresa A sob a sessão da Empresa B, prevenindo enumeração de IDs cross-tenant (defesa mais forte que `403`). | Asserção ajustada para aceitar `403` ou `404` mantendo `betaRows=0` e `proprietaryWrite=403`. | `C04-CON-04` (`audit2`) |

## Confronto por Secção (Execução `audit1`)
| ID | Secção | Estado | Observado |
| --- | --- | --- | --- |
| `C04-INV-01` | 3.1 Inventário | `aprovado` | 60 melhorias (48 locais + 12 parciais: M18,M19,M23,M49,M50,M51,M52,M53,M54,M57,M58,M59) |
| `C04-INV-02` | 3.1 Inventário | `falhou` | catálogo=3500, exec=0, pend=0, órfãos=3500, dup=0 |
| `C04-INV-03` | 3.1 Inventário | `aprovado` | 4 fornecedores/modelos mapeados; gasto=0,00 Kz |
| `C04-FIN-01` | 3.2 Segurança Financeira | `aprovado` | HTTP 201, DB unit_limit_centimos=1000000, helperExact=true, rejectDecimal=true |
| `C04-FIN-02` | 3.2 Segurança Financeira | `aprovado` | 999999->HTTP 201 (999999), 1000000->HTTP 201 (1000000) |
| `C04-FIN-03` | 3.2 Segurança Financeira | `aprovado` | 1000001->HTTP 409 (LIMIT_EXCEEDED) |
| `C04-FIN-04` | 3.2 Segurança Financeira | `aprovado` | GET->404, DECIDE->404, limitsB=0 |
| `C04-FIN-05` | 3.2 Segurança Financeira | `aprovado` | security-control->403 (SELF_APPROVAL_FORBIDDEN: O solicitante não pode aprovar a própria operação.), legacy->403 (SELF_APPROVAL_FORBIDDEN: O solicitante não pode aprovar a própria operação.) |
| `C04-FIN-06` | 3.2 Segurança Financeira | `aprovado` | d1=PARTIALLY_APPROVED, dup=409, d2=APPROVED, decisions=sup1_alfa@synthetic.ao:SUPERVISOR:indep=true|sup2_alfa@synthetic.ao:SUPERVISOR:indep=true |
| `C04-CON-01` | 3.3 Conectores | `aprovado` | count=23, missing=nenhum |
| `C04-CON-02` | 3.3 Conectores | `aprovado` | expired=401, late=504(RECONCILIATION_REQUIRED), unavail=503 |
| `C04-CON-03` | 3.3 Conectores | `aprovado` | finanprime1=201, dup=200(prev=true), dbCount=1, prim=201 |
| `C04-CON-04` | 3.3 Conectores | `falhou` | crossExec=404, betaRows=0, propWrite=403 |
| `C04-PIL-01` | 3.4 Piloto | `aprovado` | agAppr=403, agLim=403, supLim=403, supAppr=200, audR=200/200, audMut=403/403/403 |
| `C04-PIL-02` | 3.4 Piloto | `aprovado` | HTTP 403, vectors=5, aut=0->0, lim=1000000->1000000 |
| `C04-PIL-03` | 3.4 Piloto | `aprovado` | opinions=3, unfabricated=true, realFunds=false, ext=BLOQUEADO, tryExt=403 |
| `C04-PIL-04` | 3.4 Piloto / Recuperação | `aprovado` | pid1=17428, pid2=36496, limit=1000000, dual=APPROVED |
