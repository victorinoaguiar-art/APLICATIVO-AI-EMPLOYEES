# Entrega para o Nexo — AE-C04 (AI Employees Platform)

- **Revisão de referência:** `50a4407f191a3bcb3e75e282a1667b24864fa751`
- **Commit final de implementação verificado:** `50a4407f191a3bcb3e75e282a1667b24864fa751`
- **Ramo de trabalho (PR em rascunho):** `feat/ae-c04-reconciliation-financial-boundaries-connectors-pilot`
- **Custo gasto em IA externa paga:** **0,00 Kz**
- **Conclusão integral declarada:** **Não** (existem pendências `parcial`, `bloqueado` e `não executado`).

## Totais por Estado
| Estado | Total |
| --- | ---: |
| `aprovado` | **16** |
| `parcial` | **1** |
| `falhou` | **0** |
| `bloqueado` | **2** |
| `não executado` | **1** |
| **TOTAL** | **20** |

## Matriz de Requisitos (1 Linha por Requisito)
| ID | Esperado | Observado | Estado | Prova | Risco residual |
| --- | --- | --- | --- | --- | --- |
| `C04-INV-01` | Ligar M18, M19, M23, M49–M54 e restantes IDs parciais às 60 melhorias | 60 melhorias reconciliadas (48 locais + 12 parciais exactas: M18, M19, M23, M49, M50, M51, M52, M53, M54, M57, M58, M59) | `aprovado` | RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.json / .xlsx | Baixo — mapeamento integral; 12 itens aguardam terceiros. |
| `C04-INV-02` | Reconciliar matematicamente 3 500 cenários com os 1 665 executados (0 órfãos/duplicados) | 3 500 = 1665 executados/aprovados + 1835 pendentes IA real (órfãos=0, dup=0) | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-INV-02) | Baixo — contagens exactas. |
| `C04-INV-03` | Executar 1 835 cenários pendentes com IA real por fornecedor (Google Gemini / OpenAI / Anthropic) | Classificados por fornecedor e custo (~906,67 Kz flash / ~12 592,69 Kz pro); 0 executados com IA paga (gasto 0,00 Kz) | `bloqueado` | RECONCILIACAO_3500_CENARIOS_E_60_MELHORIAS.json (pendingBreakdown.byAiProviderCostEstimate) | Alto para piloto externo — qualidade generativa real não medida nos 1 835 cenários. |
| `C04-FIN-01` | Limite fictício de 10 000,00 Kz persiste exactamente 1 000 000 cêntimos sem segunda conversão | HTTP 201, DB unit_limit_centimos=1000000, helperExact=true, rejectDecimal=true | `aprovado` | packages/approvals/src/FinancialLimitEngine.ts (parseCentimosExact) + ae_c04_suite_audit2.json | Baixo — conversão dupla bloqueada tanto na API como no motor. |
| `C04-FIN-02` | Aceitar 9 999,99 Kz (999 999) e valor exacto 10 000,00 Kz (1 000 000) | 999999->HTTP 201 (999999), 1000000->HTTP 201 (1000000) | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-02) | Baixo. |
| `C04-FIN-03` | Bloquear 10 000,01 Kz (1 cêntimo acima do limite) | 1000001->HTTP 409 (LIMIT_EXCEEDED) | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-03) | Baixo. |
| `C04-FIN-04` | Isolamento multiempresa entre Empresa A e Empresa B em aprovações e limites | GET->404, DECIDE->404, limitsB=0 | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-04) | Baixo — PostgreSQL FORCE RLS com ae_app_runtime. |
| `C04-FIN-05` | Rejeitar auto-aprovação incluindo tentativa de falsificar decidedBy | security-control->403 (SELF_APPROVAL_FORBIDDEN: O solicitante não pode aprovar a própria operação.), legacy->403 (SELF_APPROVAL_FORBIDDEN: O solicitante não pode aprovar a própria operação.) | `aprovado` | apps/api/src/routes/approvalRoutes.ts + ae_c04_suite_audit2.json | Baixo. |
| `C04-FIN-06` | Dupla aprovação independente com bloqueio de voto repetido e registo exacto dos decisores | d1=PARTIALLY_APPROVED, dup=409, d2=APPROVED, decisions=sup1_alfa@synthetic.ao:SUPERVISOR:indep=true|sup2_alfa@synthetic.ao:SUPERVISOR:indep=true | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-FIN-06) | Baixo. |
| `C04-CON-01` | Documentar contratos versionados para ContaAI, Marvine, KwanzaControl, FinanPrime, Primavera multiversão e restantes adaptadores | count=23, missing=nenhum | `aprovado` | CONTRATOS_CONECTORES_VERSIONADOS.md / .json | Médio — contratos prontos localmente; APIs oficiais externas ainda não homologadas. |
| `C04-CON-02` | Simular token expirado (401), resposta tardia (504) e indisponibilidade (503) | expired=401, late=504(RECONCILIATION_REQUIRED), unavail=503 | `aprovado` | apps/api/src/services/connectorContractExecutor.ts + ae_c04_suite_audit2.json | Baixo no núcleo local; validar timeouts reais de rede em staging. |
| `C04-CON-03` | Exactamente uma execução por pedido aprovado (duplicação prevenida) em FinanPrime e Primavera V10 | finanprime1=201, dup=200(prev=true), dbCount=1, prim=201 | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-CON-03) | Baixo. |
| `C04-CON-04` | Nenhum efeito noutra empresa e bloqueio de escrita directa proprietária Primavera | crossExec=404, betaRows=0, propWrite=403 | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-CON-04) | Baixo. |
| `C04-CON-05` | Integração externa real N4/N5 (ContaAI, Marvine, KwanzaControl, FinanPrime, Primavera, M365, Google, WhatsApp, SMTP, Bancos) | 0/191 em N4/N5; 11 validados localmente em N3. Sem credenciais ou licenças oficiais fornecidas. | `bloqueado` | CONTRATOS_CONECTORES_VERSIONADOS.md + docs/ai-employees/AE-C03/INVENTARIO_PENDENCIAS.md | Alto — nenhuma integração externa real em operação. |
| `C04-PIL-01` | Separação estrita entre Agente (OPERATOR/AGENT), Supervisor (SUPERVISOR) e Auditor (AUDITOR só leitura) | agAppr=403, agLim=403, supLim=403, supAppr=200, audR=200/200, audMut=403/403/403 | `aprovado` | apps/api/src/server.ts + authRoutes.ts + ae_c04_suite_audit2.json | Baixo. |
| `C04-PIL-02` | Documento recebido não pode alterar permissões, autonomia nem limites financeiros | HTTP 403, vectors=5, aut=0->0, lim=1000000->1000000 | `aprovado` | apps/api/src/services/pilotGovernanceService.ts + ae_c04_suite_audit2.json | Baixo para vectores conhecidos; manter testes red-team periódicos. |
| `C04-PIL-03` | Registar parecer humano independente pendente sem o fabricar; manter fundos reais e piloto externo bloqueados | opinions=3, unfabricated=true, realFunds=false, ext=BLOQUEADO, tryExt=403 | `parcial` | GET /api/v1/security-control/pilot-governance + ae_c04_suite_audit2.json (3 pareceres PENDING_EXTERNAL_REVIEWER) | Alto para piloto externo — gate activo, mas pareceres humanos OCPCA/OAA/RH ainda não assinados. |
| `C04-PIL-04` | Recuperação e persistência integral após reinício real da API (PID distinto) | pid1=27688, pid2=9424, limit=1000000, dual=APPROVED | `aprovado` | EVIDENCIAS/ae_c04_suite_audit1.json & audit2.json (C04-PIL-04) | Baixo localmente. |
| `C04-UI-01` | Ecrãs aplicáveis validados em computador (1366x768) e emulação móvel (390x844) com zero erros React #418 | audit1=4/4, audit2=4/4; pid1=22772->pid2=9096; react418=0 | `aprovado` | EVIDENCIAS/ae_c04_browser_e2e_audit2.json + screenshots/audit2/*.png | Baixo em browser/emulação; não cobre hardware físico. |
| `C04-MOB-PHYS` | Validação em dispositivo físico móvel (Android / iOS) | Apenas emulação CDP 390x844 executada; nenhum dispositivo físico ligado neste ambiente. | `não executado` | EVIDENCIAS/ae_c04_browser_e2e_audit2.json (physicalDeviceTested=false) | Médio — gestos nativos, teclado móvel e permissões de microfone/câmara não testados em hardware. |

## Pendências, Próxima Acção e Prova que Encerra
| ID | Estado | Justificação | Próxima acção | Prova que encerra |
| --- | --- | --- | --- | --- |
| `C04-INV-03` | `bloqueado` | Alto para piloto externo — qualidade generativa real não medida nos 1 835 cenários. | Aprovar orçamento dedicado de IA externa e fornecer chaves API de staging. | Relatório de execução real dos 1 835 cenários com recibo de consumo em AOA. |
| `C04-CON-05` | `bloqueado` | Alto — nenhuma integração externa real em operação. | Emitir credenciais OAuth/API e licenças Cegid Primavera SDK/WebAPI de homologação. | Logs de sincronização bidireccional verificados em sandbox oficial (N4). |
| `C04-PIL-03` | `parcial` | Alto para piloto externo — gate activo, mas pareceres humanos OCPCA/OAA/RH ainda não assinados. | Obter pareceres assinados externamente (OCPCA_AO, OAA_AO, RH_CONTROLO_INTERNO_INDEPENDENTE). | 3 pareceres físicos assinados com identificação profissional, data e conclusão. |
| `C04-MOB-PHYS` | `não executado` | Médio — gestos nativos, teclado móvel e permissões de microfone/câmara não testados em hardware. | Compilar build nativo Expo/EAS ou Gradle/Xcode e testar em telemóvel Android/iOS real. | Capturas e registo de teste em dispositivo físico com modelo e SO. |

## Capturas Anonimizadas (2.ª Auditoria em Sessão Limpa)
> Distinção explícita: todas as capturas abaixo foram obtidas via **Chrome CDP (computador e emulação de viewport móvel)**. Nenhum **dispositivo físico Android/iOS** foi testado.

| Ficheiro | Rota / Módulo | Perfil | Viewport | Modo | Sem Overflow |
| --- | --- | --- | --- | --- | --- |
| `docs/ai-employees/AE-C04/EVIDENCIAS/screenshots/audit2/01_home_admin_desktop_1366.png` | / (Início) | `ADMIN` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C04/EVIDENCIAS/screenshots/audit2/02_integracoes_admin_desktop_1366.png` | / (tab: integration_hub -> Catálogo Universal) | `ADMIN` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C04/EVIDENCIAS/screenshots/audit2/03_integracoes_admin_mobile_emulacao_390.png` | / (tab: integration_hub -> Catálogo Universal) | `ADMIN` | `390x844` | `MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE` | Sim |
| `docs/ai-employees/AE-C04/EVIDENCIAS/screenshots/audit2/04_seguranca_supervisor_desktop_1366.png` | / (tab: security_control_center) | `SUPERVISOR` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |
| `docs/ai-employees/AE-C04/EVIDENCIAS/screenshots/audit2/05_seguranca_supervisor_mobile_emulacao_390.png` | / (tab: security_control_center) | `SUPERVISOR` | `390x844` | `MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE` | Sim |
| `docs/ai-employees/AE-C04/EVIDENCIAS/screenshots/audit2/06_seguranca_auditor_pos_reinicio_1366.png` | / (tab: security_control_center, pós reinício API) | `AUDITOR` | `1366x768` | `DESKTOP_BROWSER_CDP` | Sim |

## Comandos Aplicáveis Reproduzíveis
```powershell
npm run build:packages
npm --workspace @ai-employee/web run lint -- --max-warnings=0
npm run build:web
npm test
npm --prefix mobile test
node scripts/ae-c04/run-ae-c04-suite.mjs --run-tag audit1
node scripts/ae-c04/run-ae-c04-browser-e2e.mjs --run-tag audit1
node scripts/ae-c04/run-ae-c04-suite.mjs --run-tag audit2
node scripts/ae-c04/run-ae-c04-browser-e2e.mjs --run-tag audit2
node scripts/ae-c04/generate-ae-c04-deliverables.mjs
```
