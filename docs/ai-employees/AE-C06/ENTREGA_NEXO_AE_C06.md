# Entrega ao Nexo — AE-C06 (AI Employees Platform)

- **Revisão de referência:** `423eeaa921bf29f2d8f594be4430e5566d2da7e2` (Draft PR #18, CI `53152983728` verde)
- **Branch (Draft PR #19):** `feat/ae-c06-ai-reconciliation-pilot-auth-hosting-continuity`
- **Custo gasto em IA externa paga:** **0,00 Kz** (a quota do agente de desenvolvimento não autoriza despesas com IA externa)
- **Piloto externo / Fundos reais / Produção:** **BLOQUEADO** (CI ou simulação nunca autorizam piloto externo)

## Totais por Estado (Sem Retirar Dependências)
| Estado | Total |
| --- | ---: |
| `aprovado` | **6** |
| `parcial` | **1** |
| `falhou` | **0** |
| `bloqueado` | **2** |
| `não executado` | **1** |
| **TOTAL** | **10** |

## Matriz por Requisito
| ID | Estado anterior | Esperado | Observado | Estado actual | Prova | Risco | Próximo passo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `C04-INV-03` | bloqueado | Executar 1 835 cenários com IA real (quota dev não autoriza despesas) | Classificados por 4 conectores, custo (Flash ~906,67 AOA / Pro ~12 592,69 AOA) e autorização; 0 chamadas pagas (0,00 Kz) | `bloqueado` | RECONCILIACAO_CONECTORES_E_1835_AE_C06.xlsx | Alto p/ piloto externo — respostas generativas reais não medidas. | Aprovar orçamento IA externa e chaves de staging. |
| `C04-CON-05` | bloqueado | Integração externa real N4/N5 (ContaAI, Primavera, Marvine, KwanzaControl, bancos) | 0/191 em N4/N5; risco residual mapeado para 24 conectores/grupos | `bloqueado` | RECONCILIACAO_CONECTORES_E_1835_AE_C06.json (residualRiskByConnector) | Alto — sem credenciais/licenças oficiais de terceiros. | Emitir credenciais OAuth/API e licenças Cegid Primavera de sandbox oficial. |
| `C04-PIL-03` | parcial | Pareceres independentes contabilístico (OCPCA), jurídico (OAA) e RH assinados | opinions=3, ok=true, realFunds=false, tryExt=403 | `parcial` | EVIDENCIAS/ae_c06_suite_audit2.json (C06-PIL-01) | Alto p/ piloto externo — bloqueio activo, mas sem assinaturas externas. | Recolher os 3 pareceres físicos assinados. |
| `C04-MOB-PHYS` | não executado | Em dispositivo físico: voz, câmara, teclado, recusa de permissões e sessão revogada | 0 dispositivos físicos ligados (adb/android/xcrun/idevice_id ausentes). Apenas emulação CDP 390x844 e testes locais mobile. | `não executado` | EVIDENCIAS/ae_c06_browser_e2e_audit2.json (physicalDeviceTested=false) | Médio — comportamento real em hardware físico não validado. | Ligar telemóvel Android/iOS autorizado com build nativo e registar capturas e modelo. |
| `C06-REC-01` | aprovado (AE-C05) | Reconciliar 15 linhas AE-C05 e 3 500 = 1 665 + 1 835 sem duplicados nem órfãos | 3 500 = 1665 + 1835; dup=0; órfãos=0; conectores=4 | `aprovado` | RECONCILIACAO_CONECTORES_E_1835_AE_C06.json / .xlsx | Baixo — contagens exactas e fórmulas SUM verificadas. | Reconciliar novamente após execução dos 1 835 cenários. |
| `C06-SANDBOX-01` | aprovado (AE-C05) | Escopo mínimo (403), credencial expirada (401), evento repetido (200) e reconciliação bidireccional | scope=403, exp=401, ok=201, dup=200(true), recon=201(div=2,env=LOCAL_CONTRACT) | `aprovado` | EVIDENCIAS/ae_c06_suite_audit1.json & audit2.json (C06-SANDBOX-01) | Médio — sandbox local validada; falta sandbox oficial externa (C04-CON-05). | Repetir em sandbox oficial quando credenciais N4 existirem. |
| `C06-FIN-01` | aprovado (AE-C05) | Limites cêntimos (1000000 vs 1000001=409), auto-aprovação (403), 2.ª aprovação fundos e isolamento | lim=201, over=409, self=403, v1=PARTIALLY_APPROVED, preExec=403, v2=200(APPROVED), beta=404/execs=0 | `aprovado` | EVIDENCIAS/ae_c06_suite_audit1.json & audit2.json (C06-FIN-01) | Baixo — zero movimentos reais e zero efeitos cross-tenant. | Manter regressão em CI. |
| `C06-REV-01` | novo (GAP-C06-01) | Revogação real de sessão no servidor (401 TOKEN_REVOKED) + limpeza segura e callback no cliente móvel | before=200, logout=200, after=401(TOKEN_REVOKED); testes locais SESSION-REV-01 + MobileApiClient actualizados | `aprovado` | mobile/src/api/mobileApiClient.ts + mobile/src/storage/secureSession.ts + ae_c06_suite_audit2.json | Baixo localmente; falta ensaio em dispositivo físico (C04-MOB-PHYS). | Validar fluxo completo de logout/revogação em telemóvel físico. |
| `C06-DR-01` | novo (AE-C06 §3) | Inventário Render/Supabase/Cloudflare, rollback limpo, backup encriptado, destruição primário e restauro PG16 + docs SHA-256 com RTO/RPO medidos | rollback=true, enc=true, docs=3/3, diff=0, rto=31516ms, rpo=0s, pid=19908->34580, lim=1000000 | `aprovado` | CONTINUIDADE_ALOJAMENTO_E_DR_AE_C06.md / .json + ae_c06_suite_audit2.json | Médio — validado em contentores Docker descartáveis; repetir em servidor remoto de homologação. | Agendar DR trimestral em staging remoto com WAL archiving activo. |
| `C06-UI-01` | aprovado (AE-C05) | Browser E2E isolado (4564/4566, porta 4000 intocada), 1366x768 e emulação 390x844 sem React #418/overflow | audit1=4/4, audit2=4/4; pid=16392->32840; react418=0 | `aprovado` | EVIDENCIAS/ae_c06_browser_e2e_audit2.json + screenshots/audit2/*.png | Baixo em emulação; não substitui hardware físico. | Ver C04-MOB-PHYS. |

## `git diff --stat` (face a `423eeaa`)
```text
mobile/src/api/mobileApiClient.ts                | 64 ++++++++++++++++++++++--
 mobile/src/storage/secureSession.ts              | 25 +++++++++
 mobile/tests/devicePermissionsAndInputs.test.mjs | 36 +++++++++++++
 3 files changed, 121 insertions(+), 4 deletions(-)
```

## Capturas Anonimizadas (`audit2` — Emulação CDP ≠ Dispositivo Físico)
| Ficheiro | Rota | Perfil | Viewport | Modo | Sem Overflow |
| --- | --- | --- | --- | --- | --- |
| `docs/ai-employees/AE-C06/EVIDENCIAS/screenshots/audit2/01_home_admin_desktop_1366.png` | / (Início) | `ADMIN` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C06/EVIDENCIAS/screenshots/audit2/02_integracoes_admin_desktop_1366.png` | / (tab: integration_hub -> Catálogo Universal) | `ADMIN` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C06/EVIDENCIAS/screenshots/audit2/03_integracoes_admin_mobile_emulacao_390.png` | / (tab: integration_hub -> Catálogo Universal) | `ADMIN` | `390x844` | `MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE` | Sim |
| `docs/ai-employees/AE-C06/EVIDENCIAS/screenshots/audit2/04_seguranca_supervisor_desktop_1366.png` | / (tab: security_control_center) | `SUPERVISOR` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C06/EVIDENCIAS/screenshots/audit2/05_seguranca_supervisor_mobile_emulacao_390.png` | / (tab: security_control_center) | `SUPERVISOR` | `390x844` | `MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE` | Sim |
| `docs/ai-employees/AE-C06/EVIDENCIAS/screenshots/audit2/06_seguranca_auditor_pos_reinicio_1366.png` | / (tab: security_control_center, pós reinício API) | `AUDITOR` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |

## Comandos Reproduzíveis
```powershell
npm run build:packages; npm --workspace @ai-employee/web run lint -- --max-warnings=0; npm run build:web; npm test; npm --prefix mobile test
node scripts/ae-c06/reconcile-ae-c06.mjs
node scripts/ae-c06/run-ae-c06-suite.mjs --run-tag audit1; node scripts/ae-c06/run-ae-c06-browser-e2e.mjs --run-tag audit1
node scripts/ae-c06/run-ae-c06-suite.mjs --run-tag audit2; node scripts/ae-c06/run-ae-c06-browser-e2e.mjs --run-tag audit2
node scripts/ae-c06/generate-ae-c06-deliverables.mjs
```
