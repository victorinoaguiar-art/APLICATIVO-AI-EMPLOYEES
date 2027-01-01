# Primeira Auditoria e Correcções — AE-C05

- **Branch:** `feat/ae-c05-connectors-ai-human-control` (base `47986438938490d5c5baa3c1bce2d428ebb14aeb`)
- **Ambiente:** Contentor Docker PostgreSQL 16 isolado + migrações `001–011` + `ae_app_runtime` + `FORCE RLS` + portas isoladas `4550/4554`
- **Suíte integrada `audit1`:** **8/8 PASSED** (PID `2028` → `22728`)
- **Browser E2E `audit1`:** **4/4 PASSED** (PID `10084` → `24328`, `0` erros React `#418`)

## Melhorias e Controlos Auditados em AE-C05
| Área | Alteração auditada | Evidência (`audit1`) | Desvios encontrados |
| --- | --- | --- | --- |
| `§2.1 Reconciliação` | Reconciliação 20 requisitos AE-C04 + 3 500 cenários (`1 665 + 1 835`) por fornecedor IA, pré-requisito e custo (0,00 Kz gasto). | `RECONCILIACAO_1835_CENARIOS_AE_C05.json/.xlsx` (19 fórmulas `<f>SUM(`) | Nenhum |
| `§2.2 Escopo mínimo` | `minimalScopes` nos 23 contratos + bloqueio `403 EXCESSIVE_CONNECTOR_SCOPE` + auditoria `DENY`. | `C05-CON-01` PASSED | Nenhum |
| `§2.2 Reconciliação bidireccional` | `POST /api/v1/universal-integrations/:productKey/reconcile-bidirectional` (divergências local/remoto/montante em BigInt cêntimos, idempotência, cross-tenant `403`, `LOCAL_CONTRACT` vs `BLOQUEADO_SEM_CREDENCIAS_N4_N5`). | `C05-CON-03` PASSED | Nenhum |
| `§2.4 2.ª Aprovação Fundos` | Bloqueio `403 SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT` em `decide` e `execute` sem 2 decisores independentes distintos; não-monetárias preservadas. | `C05-FIN-01` PASSED (após correcção de payload do script `AUD1-OBS-01`) | `AUD1-OBS-01` no script de auditoria (`approvalMode: "SINGLE"` rejeitado pelo CHECK da BD; corrigido para modo padrão `requiredApprovals: 1` e revalidado 8/8) |
| `§2.3 Pareceres OCPCA/OAA/RH` | Metadados `signatureVerified=false`, `simulatedSignatureForbidden=true`, `reviewStage=AGUARDA_PARECER_INDEPENDENTE_EXTERNO`, sem assinatura fabricada, piloto externo `403`. | `C05-PIL-01` PASSED | Nenhum |
| `§2.4 Guardas Móveis` | `deviceCapabilitiesGuard.ts` (voz, câmara, permissões negadas sem crash/escalação, teclado/AOA) + 13/13 testes `mobile` + 0 dispositivos físicos ligados. | `npm --prefix mobile test` (13/13) | Nenhum |

## Confronto por Verificação (`audit1`)
| ID | Secção | Estado | Observado |
| --- | --- | --- | --- |
| `C05-CON-01` | 2.2 Conectores — Escopo Mínimo | `aprovado` | mig=true, forceRls=true, count=23, missing=0, allMinimal=true, allow=201, excessive=403(EXCESSIVE_CONNECTOR_SCOPE), audit=DENY/POL_CONNECTOR_MINIMAL_SCOPE |
| `C05-CON-02` | 2.2 Conectores — Token Expirado e Idempotência | `aprovado` | expired=401(dbCnt=0), first=201, repeat=200(dupPrev=true, dbCnt=1) |
| `C05-CON-03` | 2.2 Conectores — Reconciliação Bidireccional | `aprovado` | div=201(cnt=3,delta=-45000,env=LOCAL_CONTRACT,ext=BLOQUEADO_SEM_CREDENCIAS_N4_N5), replay=200(prev=true), conflict=409, bal=201(bal=true), xTenant=403, execsA=2->4, execsB=0->0 |
| `C05-FIN-01` | 2.4 Controlo Humano — Movimentação de Fundos (2.ª Aprovação) | `aprovado` | singleDec=403, singleExec=403(SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT), singleDb=0, dual1=200(PARTIALLY_APPROVED), preExec=403(SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT), dup=409, dual2=200(APPROVED), exec2=200(db=1), approvers=sup1_alfa@synthetic.ao|sup2_alfa@synthetic.ao, nonMon=200 |
| `C05-SEC-01` | 2.4 Isolamento Multiempresa | `aprovado` | read=404, decide=404, execAppr=404, execConn=404, limitsB=0, betaExecs=0 |
| `C05-SEC-02` | 2.4 Permissões no Servidor | `aprovado` | ag=403/403, sup=403/200, audR=200/200, audM=403/403/403 |
| `C05-PIL-01` | 2.3 Governação de Piloto — Pareceres Independentes | `aprovado` | opinions=3, validIntegrity=true, realFunds=false, extStatus=BLOQUEADO, tryExt=403 |
| `C05-REC-01` | 2.4 Recuperação e Persistência | `aprovado` | pid1=2028, pid2=22728, limit=1000000, dualStatus=EXECUTED, reconReplay=200(prev=true), execs=5->5 |
