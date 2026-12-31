# Entrega para o Nexo — AE-C05 (AI Employees Platform)

- **Revisão base:** `47986438938490d5c5baa3c1bce2d428ebb14aeb` (PR #17 Draft, CI `52955270726` verde)
- **Ramo de trabalho (Draft PR #18):** `feat/ae-c05-connectors-ai-human-control`
- **Commit de trabalho verificado:** `47986438938490d5c5baa3c1bce2d428ebb14aeb`
- **Custo gasto em IA externa paga:** **0,00 Kz** (0 chamadas pagas)
- **Conclusão integral declarada:** **Não** (permanecem 1 `parcial`, 2 `bloqueado` e 1 `não executado` — zero dependências omitidas).

## Totais por Estado (Sem Retirar Dependências)
| Estado | Total |
| --- | ---: |
| `aprovado` | **11** |
| `parcial` | **1** |
| `falhou` | **0** |
| `bloqueado` | **2** |
| `não executado` | **1** |
| **TOTAL** | **15** |

> **Linha de base AE-C04 preservada:** os 16 requisitos já aprovados em AE-C04 mantêm-se sem regressão; os 4 itens abertos (`C04-INV-03`, `C04-CON-05`, `C04-PIL-03`, `C04-MOB-PHYS`) constam explicitamente acima.

## Matriz de Requisitos AE-C05 (1 Linha por Requisito)
| ID | Estado anterior | Esperado | Observado | Estado actual | Prova | Risco | Próxima acção |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `C04-INV-03` | `bloqueado` | Executar 1 835 cenários pendentes com IA real por fornecedor (Google Gemini / OpenAI / Anthropic) sem gastar orçamento não autorizado | 1 835 cenários reconciliados (3 500 = 1 665 + 1 835, 0 dup, 0 órfãos, 100% IDs SCN3-*) e agrupados por 4 modelos de 3 fornecedores (Gemini Flash $0.99/906,67 AOA; Gemini Pro $13.76/12 592,69 AOA; OpenAI gpt-4o-mini $0.99/906,67 AOA; Anthropic Claude 3.5 Sonnet $23.12/21 155,72 AOA) e pré-requisitos; 0 chamadas pagas (0,00 Kz gasto) | `bloqueado` | RECONCILIACAO_1835_CENARIOS_AE_C05.json / .xlsx (19 fórmulas SUM) | Alto para piloto externo — qualidade generativa real dos 1 835 cenários permanece não medida sem orçamento aprovado. | Aprovar orçamento dedicado de IA externa e fornecer chaves API de staging para execução controlada. |
| `C04-CON-05` | `bloqueado` | Integração externa real N4/N5 (ContaAI, Marvine, KwanzaControl, FinanPrime, Primavera, M365, Google, WhatsApp, SMTP, Bancos) | Contratos locais evoluídos para v1.1.0-ae-c05 com minimalScopes e reconciliação bidireccional (LOCAL_CONTRACT), mas 0/191 conectores em N4/N5 (officialExternalEnvStatus=BLOQUEADO_SEM_CREDENCIAS_N4_N5) | `bloqueado` | CONTRATOS_BIDIRECCIONAIS_AE_C05.md / .json + ae_c05_suite_audit2.json | Alto — nenhuma credencial ou licença oficial de terceiros foi fornecida; integrações reais não estão em operação. | Emitir credenciais OAuth/API oficiais e licenças Cegid Primavera SDK/WebAPI de homologação N4. |
| `C04-PIL-03` | `parcial` | Registar pareceres independentes OCPCA/OAA/RH sem fabricação e manter fundos reais e piloto externo bloqueados | opinions=3, validIntegrity=true, realFunds=false, extStatus=BLOQUEADO, tryExt=403 (signatureVerified=false, simulatedSignatureForbidden=true, reviewStage=AGUARDA_PARECER_INDEPENDENTE_EXTERNO) | `parcial` | apps/api/src/services/pilotGovernanceService.ts + ae_c05_suite_audit2.json (C05-PIL-01) | Alto para piloto externo — gate de integridade reforçado, mas os 3 pareceres humanos externos ainda não foram assinados. | Recolher pareceres físicos assinados por OCPCA_AO, OAA_AO e RH_CONTROLO_INTERNO_INDEPENDENTE. |
| `C04-MOB-PHYS` | `não executado` | Validação em dispositivo físico móvel (Android / iOS) incluindo voz, câmara, permissões e teclado | 0 dispositivos físicos ligados (adb/android/xcrun/idevice_id ausentes). Apenas emulação CDP 390x844 e guardas locais mobile/tests (13/13) executados. | `não executado` | ae_c05_browser_e2e_audit2.json (physicalDeviceTested=false) + mobile/tests/devicePermissionsAndInputs.test.mjs | Médio — hardware físico real (microfone, câmara, SO móvel, teclado nativo) continua sem validação em dispositivo físico. | Ligar dispositivo físico Android/iOS com build Expo/EAS ou nativo e registar capturas e evidência de hardware. |
| `C05-REC-1835` | `novo (AE-C05)` | Reconciliar os 20 requisitos AE-C04 e os 3 500 cenários (1 665 + 1 835) com 0 duplicações, 0 órfãos, 100% IDs e agrupamento completo com fórmulas SUM | 3 500 = 1665 + 1835; dup=0; órfãos=0; SCN3=100%; 4 opções de fornecedor IA; gasto=0,00 Kz | `aprovado` | RECONCILIACAO_1835_CENARIOS_AE_C05.json / .xlsx + scripts/ae-c05/reconcile-ae-c05.mjs | Baixo — reconciliação matemática e orçamental integralmente verificada localmente. | Atualizar após aprovação de orçamento de IA externa. |
| `C05-CON-01` | `novo (AE-C05)` | Adicionar minimalScopes a todos os contratos e rejeitar escopo excessivo com 403 EXCESSIVE_CONNECTOR_SCOPE e registo de auditoria | mig=true, forceRls=true, count=23, missing=0, allMinimal=true, allow=201, excessive=403(EXCESSIVE_CONNECTOR_SCOPE), audit=DENY/POL_CONNECTOR_MINIMAL_SCOPE | `aprovado` | apps/api/src/services/connectorContractExecutor.ts + ae_c05_suite_audit1.json & audit2.json | Baixo localmente; validar mapeamento de escopos OAuth reais em homologação N4. | Confrontar minimalScopes com documentação OAuth oficial quando credenciais N4 existirem. |
| `C05-CON-02` | `aprovado (AE-C04)` | Rejeitar token expirado (401, 0 execuções) e prevenir evento repetido (200 duplicatePrevented=true, 1 execução BD) | expired=401(dbCnt=0), first=201, repeat=200(dupPrev=true, dbCnt=1) | `aprovado` | ae_c05_suite_audit1.json & audit2.json (C05-CON-02) | Baixo no núcleo local. | Repetir ensaio contra tokens reais em staging N4. |
| `C05-CON-03` | `novo (AE-C05)` | Reconciliação bidireccional com detecção de divergências local/remoto/montante em BigInt cêntimos, idempotência, saldos antes/depois e distinção LOCAL_CONTRACT vs BLOQUEADO_SEM_CREDENCIAS_N4_N5 | div=201(cnt=3,delta=-45000,env=LOCAL_CONTRACT,ext=BLOQUEADO_SEM_CREDENCIAS_N4_N5), replay=200(prev=true), conflict=409, bal=201(bal=true), xTenant=403, execsA=2->4, execsB=0->0 | `aprovado` | POST /api/v1/universal-integrations/:productKey/reconcile-bidirectional + CONTRATOS_BIDIRECCIONAIS_AE_C05.md + ae_c05_suite_audit2.json | Médio — validado sobre snapshots sintéticos locais; requer snapshots reais em N4. | Ligar reconciliação bidireccional a sandboxes oficiais dos ERP/bancos. |
| `C05-FIN-01` | `parcial (AE-C04)` | Bloquear movimentação de fundos sem 2.ª aprovação (403 SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT) e permitir apenas com 2 decisores independentes distintos; preservar não-monetárias | singleDec=403, singleExec=403(SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT), singleDb=0, dual1=200(PARTIALLY_APPROVED), preExec=403(SECOND_APPROVAL_REQUIRED_FOR_FUNDS_MOVEMENT), dup=409, dual2=200(APPROVED), exec2=200(db=1), approvers=sup1_alfa@synthetic.ao|sup2_alfa@synthetic.ao, nonMon=200 | `aprovado` | apps/api/src/routes/securityControlRoutes.ts + ae_c05_suite_audit1.json & audit2.json (C05-FIN-01) | Baixo — bloqueio activo tanto em auto-execute como em /execute; fundos reais continuam desactivados. | Manter regressão obrigatória em CI. |
| `C05-SEC-01` | `aprovado (AE-C04)` | Isolamento cross-tenant (Empresa B sem acesso nem efeitos sobre Empresa A em aprovações, conectores, reconciliação e limites) | read=404, decide=404, execAppr=404, execConn=404, limitsB=0, betaExecs=0 | `aprovado` | PostgreSQL FORCE RLS (ae_app_runtime) + ae_c05_suite_audit1.json & audit2.json (C05-SEC-01) | Baixo localmente. | Revalidar em ambiente remoto de staging. |
| `C05-SEC-02` | `aprovado (AE-C04)` | Permissões no servidor estritas para AGENT, SUPERVISOR e AUDITOR (incl. bloqueio de reconciliação pelo AUDITOR) | ag=403/403, sup=403/200, audR=200/200, audM=403/403/403 | `aprovado` | ae_c05_suite_audit1.json & audit2.json (C05-SEC-02) | Baixo localmente. | Nenhuma localmente. |
| `C05-PIL-01` | `parcial (AE-C04)` | Metadados de integridade nos 3 pareceres (signatureVerified=false, simulatedSignatureForbidden=true, reviewStage) sem assinatura fabricada e bloqueio 403 do piloto externo | opinions=3, validIntegrity=true, realFunds=false, extStatus=BLOQUEADO, tryExt=403 | `aprovado` | apps/api/src/services/pilotGovernanceService.ts + ae_c05_suite_audit1.json & audit2.json (C05-PIL-01) | Baixo para o controlo técnico de integridade; o gate humano continua pendente em C04-PIL-03. | Ver C04-PIL-03 para obtenção das assinaturas externas. |
| `C05-REC-01` | `aprovado (AE-C04)` | Persistência integral após reinício real da API (PID distinto) incluindo limites, dupla aprovação de fundos e idempotência de reconciliação | pid1=13464, pid2=35412, limit=1000000, dualStatus=EXECUTED, reconReplay=200(prev=true), execs=5->5 | `aprovado` | ae_c05_suite_audit1.json & audit2.json (C05-REC-01) | Baixo localmente. | Validar reinício de serviço em staging remoto. |
| `C05-MOB-01` | `novo (AE-C05)` | Guardas móveis locais (voz, câmara, permissões negadas sem crash/escalação e teclado/AOA seguro sem sobreposição/duplicação) com casos permitidos e recusados | mobile/src/device/deviceCapabilitiesGuard.ts criado; npm --prefix mobile test passou 13/13 (0 fail, 0 skipped) | `aprovado` | mobile/src/device/deviceCapabilitiesGuard.ts + mobile/tests/devicePermissionsAndInputs.test.mjs | Médio — lógica validada localmente em Node; não substitui teste em hardware físico (C04-MOB-PHYS). | Executar sobre build nativo em dispositivo físico (ver C04-MOB-PHYS). |
| `C05-UI-01` | `aprovado (AE-C04)` | Browser E2E isolado (portas 4554/4556, porta 4000 intocada) em desktop 1366x768 e emulação móvel 390x844 com 0 erros React #418 e 0 overflow | audit1=4/4, audit2=4/4; pid1=7924->pid2=26428; react418=0; hostPort4000Touched=false | `aprovado` | EVIDENCIAS/ae_c05_browser_e2e_audit1.json & audit2.json + screenshots/audit2/*.png | Baixo em browser/emulação CDP; não substitui dispositivo físico (C04-MOB-PHYS). | Ver C04-MOB-PHYS. |

## Capturas Anonimizadas (2.ª Auditoria em Sessão Limpa — `audit2`)
> Distinção explícita: todas as capturas foram obtidas via **Chrome CDP (desktop 1366x768 e emulação móvel 390x844)** sobre portas isoladas (`4556`/`3556`, porta `4000` do host intocada). Nenhum **dispositivo físico Android/iOS** foi testado.

| Ficheiro | Rota / Módulo | Perfil | Viewport | Modo | Sem Overflow |
| --- | --- | --- | --- | --- | --- |
| `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/01_home_admin_desktop_1366.png` | / (Início) | `ADMIN` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/02_integracoes_admin_desktop_1366.png` | / (tab: integration_hub -> Catálogo Universal) | `ADMIN` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/03_integracoes_admin_mobile_emulacao_390.png` | / (tab: integration_hub -> Catálogo Universal) | `ADMIN` | `390x844` | `MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE` | Sim |
| `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/04_seguranca_supervisor_desktop_1366.png` | / (tab: security_control_center) | `SUPERVISOR` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/05_seguranca_supervisor_mobile_emulacao_390.png` | / (tab: security_control_center) | `SUPERVISOR` | `390x844` | `MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE` | Sim |
| `docs/ai-employees/AE-C05/EVIDENCIAS/screenshots/audit2/06_seguranca_auditor_pos_reinicio_1366.png` | / (tab: security_control_center, pós reinício API) | `AUDITOR` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |

## `git diff --stat` (face à base `47986438938490d5c5baa3c1bce2d428ebb14aeb`)
```text
apps/api/src/routes/securityControlRoutes.ts       | 143 +++++-
 apps/api/src/routes/universalIntegrationRoutes.ts  |  39 +-
 apps/api/src/services/connectorContractExecutor.ts | 477 +++++++++++++++++++--
 apps/api/src/services/pilotGovernanceService.ts    |  24 +-
 mobile/package.json                                |   2 +-
 5 files changed, 648 insertions(+), 37 deletions(-)
```

## Comandos Reproduzíveis
```powershell
npm run build:packages
npm --workspace @ai-employee/web run lint -- --max-warnings=0
npm run build:web
npm test
npm --prefix mobile test
node scripts/ae-c05/reconcile-ae-c05.mjs
node scripts/ae-c05/run-ae-c05-suite.mjs --run-tag audit1
node scripts/ae-c05/run-ae-c05-browser-e2e.mjs --run-tag audit1
node scripts/ae-c05/run-ae-c05-suite.mjs --run-tag audit2
node scripts/ae-c05/run-ae-c05-browser-e2e.mjs --run-tag audit2
node scripts/ae-c05/generate-ae-c05-deliverables.mjs
```
