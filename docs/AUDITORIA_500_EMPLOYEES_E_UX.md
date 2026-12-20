# Auditoria Profunda — 500 Funcionários de IA & Estrutura UX

**Data:** 20 de Dezembro de 2026  
**Âmbito:** 500 funções canónicas (`packages/rolepack`), 44 departamentos, 100 cargos críticos com aprovação humana obrigatória (`AP.HUMAN_REQUIRED`), motores determinísticos e toda a camada de navegação/UX (`apps/web`).

---

## Parte 1 — Diagnóstico Estrutural dos 500 Funcionários

### Lacunas encontradas antes desta intervenção
1. **Missões genéricas idênticas nos 500 cartões:** `translateRoleMission()` em `apps/web/lib/roleTranslations.ts` repetia a mesma frase genérica para todos os 500 cargos (*"Executa a função de X no departamento de Y..."*), sem explicar entregáveis reais, cadência, KPIs ou valor prático para o gestor.
2. **SOPs apenas ao nível do departamento:** `employeeContextBuilder.ts` injectava o mesmo SOP geral para todos os cargos de um departamento — um `quantity_surveying`, um `site_inspection` e um `safety_inspection` recebiam o mesmo guião sem entregáveis/KPIs/handoffs específicos.
3. **Desconexão entre os Funcionários de IA e os novos Motores Determinísticos:** os cargos financeiros, fiscais, de engenharia e regulatórios não recomendavam nem encaminhavam o utilizador para o motor determinístico exacto (`EVEF`, `Fiscal AGT & INSS`, `BOQ/DXF/CPU/Gantt`, `Monitor Público`).
4. **Ausência de tarefas prontas (1 clique) e de colaboração inter-departamental (`handoffRoles`):** o utilizador tinha de adivinhar o que pedir em cada chat e a quem passar o resultado a seguir.

### Auditoria Completa dos 44 Departamentos (500 Funções)

| # | Departamento | O que faz actualmente | O que mais deve fazer (Mercado & Valorização) | Entregáveis-Chave | KPIs | Motor Ligado |
|---|---|---|---|---|---|---|
| 1 | **Strategy** (10) | Apoio ao CEO, KPIs, planos de negócio, relatórios de conselho | Ancorar decisões em EVEF determinístico, cenários e alertas semanais executivos | Plano estratégico, relatório do conselho, sumário executivo | Metas cumpridas %, tempo de decisão | **EVEF** |
| 2 | **Sales** (14) | Prospecção, qualificação, propostas, cotações, renovações | Propostas em AOA/USD com IVA 14% verificado e follow-up automático multicanal | Proposta B2B, pipeline semanal, guião de negociação | Taxa de conversão, ticket médio, SLA de resposta | **Estúdio Doc.** |
| 3 | **Marketing** (10) | Campanhas, conteúdos, redes sociais, análise de canais | Calendário editorial alinhado à marca (DOC-02) e atribuição de leads por canal | Plano de campanha, calendário mensal, relatório ROI | CPL, CTR, leads qualificados | **Estúdio Doc.** |
| 4 | **Customer Service** (10) | Triagem, reclamações, FAQ, onboarding, retenção | Resposta omnicanal (WhatsApp/Email) com SLA, escalação e análise de causa raiz | Resposta estruturada, matriz de reclamações, playbook FAQ | CSAT, tempo 1.ª resposta, % resolvido 1.º contacto | — |
| 5 | **Finance** (16) | Tesouraria, fluxo de caixa, contas a pagar/receber, reconciliação | Integrar reconciliação bancária determinística e modelagem EVEF (VAL/TIR/DSCR) | Mapa de caixa, reconciliação bancária, análise EVEF | Liquidez, desvios vs orçamento, prazo recebimento | **EVEF** |
| 6 | **Accounting** (10) | Lançamentos PGC, classificação documental, fecho, consolidação | Pré-validar SAF-T AO e balancetes antes do fecho contabilístico com aprovação HITL | Balancete comentado, mapa de lançamentos PGC, checklist fecho | Fecho em D+N, erros de classificação, equilíbrio D/C | **Fiscal AGT/INSS** |
| 7 | **Tax & Compliance** (12) | Calendário fiscal, IVA, IRT, Imposto Industrial, monitorização | Ligar directamente ao Validador Determinístico AGT/INSS e ao Monitor Público de leis | Dossier IVA/IRT/INSS, calendário fiscal, alertas legais | Submissões no prazo %, divergências detectadas | **Fiscal AGT/INSS** / **Monitor Público** |
| 8 | **HR** (14) | Recrutamento, triagem CV, onboarding, férias, formação, políticas | Conferir folha INSS (3%+8%) e IRT progressivo e garantir conformidade LGT Angola | Parecer de recrutamento, mapa de onboarding, conferência INSS/IRT | Tempo contratação, conformidade LGT/INSS, turnover | **Fiscal AGT/INSS** |
| 9 | **Procurement** (10) | Pesquisa fornecedores, RFQ, comparativo de cotações, encomendas | Comparativo normalizado de 3+ cotações com risco fiscal (NIF) e poupança medida | Quadro comparativo RFQ, recomendação adjudicação, minuta PO | Poupança obtida %, prazo cotação, conformidade | **Estúdio Doc.** |
| 10 | **Inventory** (8) | Controlo stock, ponto encomenda, contagem cíclica | Alertas de ruptura/excesso e conciliação físico vs contabilístico (PGC) | Mapa de rupturas, plano de reposição, relatório inventário | Acurácia stock %, rotação, rupturas evitadas | — |
| 11 | **Logistics** (10) | Planeamento de rotas, entregas, frota, rastreamento | Otimização de custos de transporte, janelas de entrega e plano de contingência | Plano de expedição, mapa de custos rota, relatório ocorrências | OTIF %, custo/km, atrasos reduzidos | — |
| 12 | **Operations** (10) | Monitorização processos, SLA, excepções, capacidade | Painel contínuo de gargalos e automação de relatórios operacionais semanais | Matriz de gargalos, plano acção SLA, resumo operacional | SLA cumprido %, tempo ciclo, backlog | — |
| 13 | **Projects** (10) | Planeamento, marcos, riscos, custos, documentação, fecho | Ligar ao motor de Gantt + Curva S + SVG vectorial e monitorização SPI | Cronograma Gantt/Curva S, registo riscos, relatório PMO | SPI, desvios de custo %, marcos no prazo | **Engenharia BOQ/Gantt** |
| 14 | **Legal** (10) | Contratos, revisão cláusulas, pareceres, conformidade | Minutas timbradas com alerta de cláusulas de risco e HITL jurídico obrigatório | Minuta contratual, matriz de riscos, checklist assinatura | Tempo revisão, cláusulas críticas mitigadas | **Estúdio Doc.** |
| 15 | **Audit** (10) | Auditoria interna, testes controlo, fraude, segregação funções | Evidências criptográficas SHA-256, testes sobre SAF-T/folhas e plano remediação | Relatório de auditoria, matriz achados, plano remediação | Achados fechados no prazo %, cobertura testes | **Fiscal AGT/INSS** |
| 16 | **IT** (12) | Helpdesk, incidentes, DevOps, QA, cibersegurança, backups | Triagem estruturada OWASP/SLA, playbooks de contenção e revisão de acessos | Relatório incidente, plano correcção, auditoria acessos | MTTR, uptime %, vulnerabilidades fechadas | — |
| 17 | **Product** (8) | Pesquisa produto, priorização, PRDs, QA, releases | PRDs com critérios de aceitação testáveis e impacto financeiro claro | PRD, roadmap priorizado, notas de lançamento | Adopção %, tempo entrega, bugs pós-release | — |
| 18 | **International Trade** (10) | Importação/exportação, DU, incoterms, aduanas | Conferência cruzada Factura + Packing List + BL/AWB + código pautal antes da AGT | Checklist aduaneiro DU, análise de custos CIF/FOB | Desembaraço sem multas %, desvios documentais | **Estúdio Doc.** |
| 19 | **Construction** (10) | Fiscalização, medições, materiais, custos, HSE, defeitos | Integração total BOQ + DXF/IFC + CPU/BDI + Gantt/Curva S SVG + Auto de Medição | Auto de medição, mapa BOQ, parecer fiscalização, HSE | SPI, desvios medido vs contratado, incidentes HSE | **Engenharia BOQ/Gantt** |
| 20 | **Healthcare Admin** (10) | Administração clínica, agendamento, facturação, dados | Privacidade APD estrita, zero diagnóstico autónomo e auditoria administrativa | Relatório administrativo, checklist conformidade APD | Tempo espera, erros facturação, conformidade | — |
| 21 | **Education** (8) | Apoio aluno, tutoria, inscrições, avaliações, cursos | Planos curriculares estruturados, rubricas objectivas e alertas de retenção | Plano de curso, grelha avaliação, relatório aproveitamento | Taxa conclusão %, satisfação aluno | — |
| 22 | **Real Estate** (8) | Vendas, arrendamento, rendas, manutenção, portfólio | Integrar análise EVEF de rentabilidade imobiliária e controlo documental registral | Ficha avaliação imóvel, contrato arrendamento, mapa rendas | Ocupação %, inadimplência %, yield | **EVEF** |
| 23 | **Hospitality** (8) | Ocupação, tarifa média, experiência hóspede, reservas | Planos semanais de RevPAR, resposta rápida a avaliações e eventos | Relatório RevPAR, plano melhoria hóspede | ADR, ocupação %, NPS | — |
| 24 | **Retail** (8) | Vendas loja, preços, promoções, stock, fidelização | Controlo de margens promocionais e alerta de rupturas de alta rotação | Mapa margens/promoções, plano reposição loja | Rupturas %, margem bruta %, ticket médio | — |
| 25 | **Workforce Management** (10) | Gestão da força digital de IA, roteamento, qualidade, custos | Monitorizar uso real, taxa de aprovação HITL, custos por tarefa e calibração | Relatório governance IA, mapa custos/ROI IA | Taxa aprovação 1.ª tentativa, custo/tarefa | — |
| 26 | **Documents** (26) | Criação, formatação, revisão, PDF/Word/Excel/propostas | Ligação directa ao Estúdio DOC-01, papel timbrado DOC-02 e Visualizador A4 | Documento timbrado, minuta, versão revista v2+ | Tempo emissão, retrabalho %, conformidade marca | **Estúdio Doc.** |
| 27 | **Banking & Financial Services** (16) | Crédito, KYC, AML, cobrança, operações balcão | Cruzar análise de crédito com EVEF (DSCR/VAL/TIR) sob aprovação HITL | Parecer de crédito, dossiê KYC/AML, mapa DSCR | Taxa NPL, tempo aprovação, alertas AML | **EVEF** |
| 28 | **Insurance** (10) | Apólices, sinistros, conformidade ARSEG, antifraude | Verificação objectiva de exclusões/franquias e dossiê de liquidação HITL | Parecer sinistro, checklist ARSEG, alerta inconsistências | Tempo liquidação, perda evitada fraude | — |
| 29 | **Agriculture & Agribusiness** (14) | Planeamento safra, insumos, irrigação, pecuária, custos | Calendário agrícola + viabilidade económica EVEF por campanha/cultura | Plano de safra, orçamento insumos, previsão escoamento | Produtividade/ha, custo/ton, perdas pós-colheita | **EVEF** |
| 30 | **Manufacturing** (16) | Planeamento produção, OEE, manutenção, BOM, custeio | Análise de paragens OEE, custeio real e plano preventivo de manutenção | Relatório OEE, BOM valorizado, plano manutenção | OEE %, taxa refugo %, MTBF | — |
| 31 | **Energy & Utilities** (14) | Operações rede, perdas, facturação, manutenção, renováveis | Triagem de interrupções, análise de perdas técnicas/comerciais e reporte regulatório | Relatório indisponibilidade, balanço perdas | SAIDI/SAIFI, perdas %, SLA restabelecimento | — |
| 32 | **Telecommunications** (14) | NOC, torres, onboarding, retenção, fraude, capacity | Garantia de receita (revenue assurance) e prevenção de churn com SLA | Relatório NOC, análise churn, auditoria facturação | Uptime %, churn %, receita recuperada | — |
| 33 | **Mining** (12) | Planeamento mina, produção, equipamentos, segurança, custos | Controlo de custos/tonelada, disponibilidade frota e conformidade ambiental | Relatório produção turno, mapa custos, HSE mineiro | Utilização frota %, custo/ton, LTIFR | **Engenharia BOQ/Gantt** |
| 34 | **Oil & Gas** (12) | Poços, oleodutos, terminais, HSE, conformidade ANPG | Rigor máximo HSE/ANPG, integridade de activos e trilha HITL | Dossiê HSE/ANPG, relatório alocação, plano manutenção | Incidentes zero, conformidade %, disponibilidade | — |
| 35 | **Public Administration** (16) | Pedidos cidadão, licenciamento, SNCP, obras públicas | Liga directamente ao Monitor Público (SNCP/DR) e instrução auditável HITL | Parecer administrativo, checklist SNCP, minuta ofício | Prazo resposta, conformidade legal %, backlog | **Monitor Público** |
| 36 | **Facilities Management** (12) | Manutenção predial, energia, espaço, SLAs, fornecedores | Manutenção preventiva programada e controlo de consumos energéticos | Plano preventivo, mapa SLA predial, análise energia | SLA %, custo/m², consumo kWh/m² | **Engenharia BOQ/Gantt** |
| 37 | **Security & Safety** (12) | Segurança física, acessos, CCTV, emergências, continuidade | Triagem rápida de incidentes com preservação SHA-256 e escalada HITL | Relatório incidente, plano emergência, revisão acessos | Tempo contenção, incidentes críticos | — |
| 38 | **ESG & Sustainability** (10) | Reporte ESG, carbono, resíduos, água, impacto social | Indicadores auditáveis sem *greenwashing* e conformidade ambiental | Relatório ESG, inventário emissões, plano redução | Intensidade CO2, resíduos desviados %, metas | — |
| 39 | **Research & Intelligence** (12) | Análise mercado, tendências, verificação fontes, síntese | Pesquisa web fundamentada (Grounding) com distinção facto vs estimativa | Dossiê de mercado, matriz concorrência, síntese | Fontes verificadas %, acurácia, impacto | **Monitor Público** |
| 40 | **Media & Creator Economy** (10) | Estratégia editorial, conteúdos, patrocínios, audiências | Calendário multicanal com segurança de marca e direitos verificados | Plano editorial, guião, relatório audiência | Alcance, engagement %, receita patrocínio | — |
| 41 | **Aviation & Airports** (10) | Operações voo, handling, bagagem, manutenção, SMS | Checklists SMS de segurança operacional e gestão de disrupções com HITL | Relatório turnaround, checklist SMS, plano contingência | OTP %, incidentes SMS, tempo escala | — |
| 42 | **Pharma & Life Sciences Admin** (8) | Regulatório, farmacovigilância, lotes, fornecedores | Rastreabilidade completa de lote/validade e zero aconselhamento clínico | Dossiê regulatório, auditoria lote, SOP qualidade | Conformidade lote %, desvios cadeia frio | — |
| 43 | **Franchise & Multi-site Operations** (6) | Operações rede, conformidade marca, expansão | Benchmarking uniforme entre unidades e planos correctivos objectivos | Scorecard multi-loja, auditoria marca | Desvio padrão unidades, conformidade % | — |
| 44 | **Data & AI Operations** (6) | Qualidade dados, governação, catálogo, MLOps, custos IA | Auditoria contínua de alucinação, deriva, privacidade APD e custos LLM | Relatório qualidade dados, painel custo/latência IA | Exactidão dados %, custo/1k execuções | — |

---

## Parte 2 — Auditoria da Estrutura e Usabilidade (UX)

| ID | Gravidade | Problema Encontrado | Solução Implementada |
|---|---|---|---|
| **UX1** | **CRÍTICA** | Os módulos mais valiosos (`Estúdio & Pré-visualização`, `Viabilidade (EVEF)`, `Fiscal AGT & INSS`, `Engenharia, BOQ & CAD`, `Marca & Papel Timbrado`) estavam escondidos dentro do dropdown do topo — ausentes na barra lateral. | Criada nova secção **`DOCUMENTOS & MOTORES`** expandida por padrão na barra lateral ([page.tsx](file:///c:/Users/Victorino%20Aguiar/OneDrive/Desktop/APLICATIVO%20AI%20EMPLOYEES/apps/web/app/page.tsx)) + atalho **`Monitor AGT / INSS / Leis`** em `CONHECIMENTO`. |
| **UX2** | **ALTA** | O **`Dashboard`** (`Resumo`) mostrava uma lista longa de 44 códigos técnicos em vez de orientar o utilizador sobre como começar, e a aba `Custos` ainda citava `Gemini 1.5`. | Reformulado o `Dashboard` ([OverviewScreens.tsx](file:///c:/Users/Victorino%20Aguiar/OneDrive/Desktop/APLICATIVO%20AI%20EMPLOYEES/apps/web/components/screens/OverviewScreens.tsx)) com **Guia Rápido em 3 Passos**, **6 atalhos "O que pretende fazer hoje?"**, KPIs reais da conta e referências actualizadas para **Gemini 2.5 Flash**. |
| **UX3** | **ALTA** | O chat **`Conversas`** abria sem sugestões práticas nem ligação directa ao motor determinístico do funcionário activo. | Adicionada barra **`Tarefas Prontas (1 clique)`** (3 prompts específicos por cargo) + botão **`Abrir Motor: [nome]`** acima do compositor ([ChatboxWorkspace.tsx](file:///c:/Users/Victorino%20Aguiar/OneDrive/Desktop/APLICATIVO%20AI%20EMPLOYEES/apps/web/components/ui/ChatboxWorkspace.tsx)). |
| **UX4** | **MÉDIA** | O ecrã **`Detalhe do Funcionário` (`WF-03`)** não mostrava entregáveis concretos, KPIs, cadência, melhorias de mercado nem colaboradores (`handoffRoles`). | Enriquecido com cartão completo de **Perfil Profissional, Entregáveis, KPIs, Melhorias de Mercado, Colaboradores Inter-departamentais, Motor Ligado e 3 Tarefas Prontas (1 clique → Conversas)** ([WorkforceScreens.tsx](file:///c:/Users/Victorino%20Aguiar/OneDrive/Desktop/APLICATIVO%20AI%20EMPLOYEES/apps/web/components/screens/WorkforceScreens.tsx)). |


---

## Parte 3 — Re-Auditoria Pós-Implementação (Fecho de Todas as Lacunas)

**Data da Re-Auditoria:** 21 de Dezembro de 2026

### Lacunas adicionais detectadas e corrigidas nesta ronda
| # | Lacuna | Correcção Aplicada | Estado |
|---|---|---|---|
| **G1** | 40 `handoffRoles` inválidos em 5 departamentos (`Product`, `Healthcare Admin`, `Hospitality`, `Media & Creator Economy`, `Franchise & Multi-site Operations`) apontando para chaves genéricas inexistentes (`marketing`, `billing_payments`, `retail`) | Substituídos por chaves canónicas reais (`product_marketing`, `billing`, `campaign_manager`, `social_media`, `store_performance`) em backend e frontend | **RESOLVIDO (0 inválidos)** |
| **G2** | Paridade incompleta no frontend (`apps/web/lib/rolePlaybook.ts`): apenas 20/44 departamentos e 13/19 `ROLE_OVR` definidos | Completados **44/44 departamentos** e **19/19 sobreposições específicas** com tipagem estrita TypeScript | **RESOLVIDO (100% paridade)** |
| **G3** | Chips `Colabora com:` em `WF-03` exibiam `role_key` cru em inglês (`financial_planning`, etc.) | Traduzidos via `translateRoleName` com `title={rk}` preservando a navegação | **RESOLVIDO** |
| **G4** | Bug real de `useEffect` em `WF-03` impedia a troca de funcionário ao clicar nos chips `Colabora com:` ou no `<select>` | Removido `selectedDetailRoleKey` das dependências do `useEffect` e criado `handleSelectRole` sincronizado com `NavigationContext` | **RESOLVIDO & VALIDADO NO BROWSER** |
| **G5** | Cartões do Catálogo (`WF-02`) sem acesso directo ao perfil completo nem destaque do motor determinístico | Adicionados badge verde **`Motor: ...`** e botão **`Ver Perfil`** lado a lado com `Contratar Funcionário` / `Ver Instância` | **RESOLVIDO** |
| **G6** | Referências obsoletas a `Gemini 1.5` e últimos rótulos em inglês (`Squad`, `Employees`, `Workforce`, `Overview`, `Currentness`, `Delivery`, `Take Over`) | Actualizados para **`Gemini 2.5 Flash / Pro`** e português consistente (mantendo apenas `Dashboard` em inglês) em `WorkforceScreens`, `CommerceScreens`, `KnowledgeScreens`, `OverviewScreens`, `OrganizationScreens`, `CommunicationScreens` e `QualityScreens` | **RESOLVIDO (0 ocorrências `Gemini 1.5`)** |

### Verificação Integral (Resultados Reais)
- **Re-auditoria programática (`verify-full-reaudit.mjs`):** **18 / 18 PASS** (`500` funções, `44` departamentos, `100` HITL `AP.HUMAN_REQUIRED`, `266` ligadas a motores, `44/44` departamentos no frontend, `19/19` overrides no frontend, `0` handoffs inválidos, `0` ocorrências `Gemini 1.5`).
- **Compilação & Lint:**
  - `npm run build --workspace=apps/api` → **exit 0**
  - `npm run lint --workspace=apps/web` → **0 erros, 0 avisos**
  - `npm run build --workspace=apps/web` → **exit 0** (`/` `352 kB`, `First Load JS 455 kB`)
- **Gates Oficiais:**
  - `npm test` → **exit 0** (catalog, runtime, security, billing, tools **7/7**, eval **12/12**)
  - `npm run validate:manifests` → **PASS**
  - `npm run verify:hashes` → **PASS (3/3)**
  - `npm run verify:security` → **PASS (5/5)**
  - `npm run verify:payments` → **PASS (5/5)**
  - `npm run verify:auth` → **PASS (30/30)**
- **Suites E2E contra API viva (`PostgreSQL` 23 tabelas + fila `SKIP LOCKED`):**
  - `verify-playbook-and-ux-e2e.mjs` → **`ALL_AUDIT_PLAYBOOK_UX_E2E_PASSED`**
  - `verify-all-improvements-e2e.mjs` → **`ALL_8_IMPROVEMENTS_E2E_PASSED`**
- **Validação Visual no Browser (`http://localhost:3001`):**
  - `0` erros de consola e `0` respostas HTTP `>= 400`.
  - Confirmados `WF-02` (badges `Motor:` + `Ver Perfil`) e `WF-03` (chips `Colabora com:` em português, troca real de `ceo_assistant` → `financial_planning` via chip e → `quantity_surveying` via `<select>` com `Abrir Motor: Engenharia, BOQ & CAD`).
