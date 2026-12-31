# Segunda Auditoria em Sessão Limpa — AE-C05

- **Branch:** `feat/ae-c05-connectors-ai-human-control` (base `47986438938490d5c5baa3c1bce2d428ebb14aeb`)
- **Ambiente limpo:** Novo contentor PostgreSQL 16 Docker vazio + migrações `001–011` + `ae_app_runtime` + `FORCE RLS` + nova instância da API + nova sessão limpa Chrome CDP (portas isoladas `4552/4556`, porta `4000` do host intocada)
- **Suíte integrada `audit2`:** **8/8 PASSED** (PID `13464` → `35412`)
- **Browser E2E `audit2`:** **4/4 PASSED** (PID `7924` → `26428`, `0` erros React `#418`)
- **Dispositivo físico móvel:** **Não testado** (apenas emulação CDP `390x844`; 0 dispositivos físicos ligados).

## Comparação de Saldos e Efeitos (Antes → Depois em Sessão Limpa `audit2`)
| Operação | Tenant A Antes | Tenant A Depois | Tenant B Antes → Depois | Verificação |
| --- | --- | --- | --- | --- |
| Reconciliação bidireccional (`contaai` + `cegid_primavera_v10`) | execs=`2`, audits=`5`, limite=`1000000` | execs=`4`, audits=`9`, limite=`1000000` | execs=`0 → 0` | +2 execuções em Tenant A, 0 efeitos em Tenant B, limite inalterado |
| Movimentação de fundos (1 voto bloqueado vs 2 decisores independentes) | execs=`4`, aprovações=`4` | execs=`5`, aprovações=`7` | — | 0 execuções no pedido 1-voto; 1 execução após 2.º aprovador distinto |
| Reinício real da API (PID `13464` → `35412`) | execs=`5`, aprovações=`8` | execs=`5`, aprovações=`8` | — | Persistência 100% preservada pós-reinício |

## Resultados da Sessão Limpa (`audit2`)
| ID | Secção | Estado | Observado |
| --- | --- | --- | --- |
| `C05-CON-01` | 2.2 Conectores — Escopo Mínimo | `aprovado` | mig=true, forceRls=true, count=23, missing=0, allMinimal=true, allow=201, excessive=403(EXCESSIVE_CONNECTOR_SCOPE), audit=DENY/POL_CONNECTOR_MINIMAL_SCOPE |
| `C05-CON-02` | 2.2 Conectores — Token Expirado e Idempotência | `aprovado` | expired=401(dbCnt=0), first=201, repeat=200(dupPrev=true, dbCnt=1) |
| `C05-CON-03` | 2.2 Conectores — Reconciliação Bidireccional | `aprovado` | div=201(cnt=3,delta=-45000,env=LOCAL_CONTRACT,ext=BLOQUEADO_SEM_CREDENCIAS_N4_N5), replay=200(prev=true), conflict=409, bal=201(bal=true), xTenant=403, execsA=2->4, execsB=0->0 |
| `C05-FIN-01` | 2.4 Controlo Humano — Movimentação de Fundos (2.ª Aprovação) | `aprovado` | singleDec=403, singleExec=403(SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT), singleDb=0, dual1=200(PARTIALLY_APPROVED), preExec=403(SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT), dup=409, dual2=200(APPROVED), exec2=200(db=1), approvers=sup1_alfa@synthetic.ao|sup2_alfa@synthetic.ao, nonMon=200 |
| `C05-SEC-01` | 2.4 Isolamento Multiempresa | `aprovado` | read=404, decide=404, execAppr=404, execConn=404, limitsB=0, betaExecs=0 |
| `C05-SEC-02` | 2.4 Permissões no Servidor | `aprovado` | ag=403/403, sup=403/200, audR=200/200, audM=403/403/403 |
| `C05-PIL-01` | 2.3 Governação de Piloto — Pareceres Independentes | `aprovado` | opinions=3, validIntegrity=true, realFunds=false, extStatus=BLOQUEADO, tryExt=403 |
| `C05-REC-01` | 2.4 Recuperação e Persistência | `aprovado` | pid1=13464, pid2=35412, limit=1000000, dualStatus=EXECUTED, reconReplay=200(prev=true), execs=5->5 |

## Validação Visual (`audit2` — Computador 1366x768 e Emulação Móvel 390x844)
| Check | Resultado |
| --- | --- |
| `AEC05-UI-01` — Centro Universal com ContaAI e Catálogo 191 (sem HTTP 404) | `aprovado` |
| `AEC05-UI-02` — Centro de Controlo & Segurança acessível para SUPERVISOR e AUDITOR com dados sintéticos | `aprovado` |
| `AEC05-UI-03` — Zero overflow horizontal em computador (1366x768) e emulação móvel (390x844) | `aprovado` |
| `AEC05-UI-04` — Zero erros React #418 e zero excepções de página pós reinício API (PID distinto) | `aprovado` |

> Inspecção visual directa efectuada sobre 2 capturas-chave de `audit2`: `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/02_integracoes_admin_desktop_1366.png` e `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/05_seguranca_supervisor_mobile_emulacao_390.png` (anonimizadas, legíveis, sem overflow nem erros visuais).
