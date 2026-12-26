# Diagnóstico dos 500 Funcionários Digitais

- **Commit de referência:** `34caf51a15774912ecca302105c2ceb23dc4ac23`
- **Fontes reconciliadas:** `INVENTARIO_FUNCIONARIOS.json`, `INVENTARIO_FUNCIONARIOS.csv`, `CENARIOS_3500_FUNCIONARIOS.json`, `CASOS_15_PRIORITARIOS_ANGOLA.json`

## Reconciliação Exacta

| Métrica | Valor |
|---|---:|
| Total anunciado na plataforma | **500** |
| Total encontrado no catálogo compilado | **500** |
| Identificadores (`id`) únicos / duplicados | **500** / **0** |
| `role_key`s únicos / duplicados | **500** / **0** |
| Departamentos | **44** |
| Activos no catálogo (`lifecycle: certified`) | **500** |
| Inactivos | **0** |
| Com `AP.HUMAN_REQUIRED` (HITL) | **100** |
| Com `AP.NONE` | **400** |
| Com SOP departamental dedicado | **500** |
| Com override individual em `ROLE_OVERRIDES` | **19** |
| Assinaturas distintas de template (`dept+missão+entregáveis+tools`) | **63** (das quais **19** são únicas 1:1) |
| Com motor determinístico associado | **266** |
| Smoke test histórico IA real (Fases 1–12) | **500** *(não equivale a certificação 0–100)* |
| Aprovados profissionalmente (rubrica 0–100) | **0** |
| **Não avaliados profissionalmente (0–100)** | **500** |

## Análise de Especialização vs Alteração de Nome

- **19 funcionários** (ex.: `ceo_assistant`, `vat`, `corporate_tax`, `payroll_tax`, `bank_reconciliation`, `internal_audit`, `quantity_surveying`, `legal_document_employee`) possuem **override individual explícito** em `apps/api/src/services/rolePlaybookService.ts`.
- Os restantes **481 funcionários** herdam um dos **44 templates departamentais** (agrupados em **63 assinaturas distintas** ao cruzar departamento + missão + entregáveis + ferramentas).
- **Diagnóstico honesto:** Não há duplicação de identificadores, mas existe **sobreposição elevada de comportamento-base intra-departamental**. Muitos funcionários diferem principalmente no nome/título, `capabilities` e `role_key`, partilhando o mesmo SOP e ferramentas. O mesmo modelo de IA (Gemini) não é motivo de duplicação — a ausência de checklists, critérios determinísticos e exemplos específicos é que exige evolução gradual (AE-02 e AE-11).

## Ferramentas e Capacidade Efectiva de Execução

Dos **19** conectores registados em `ConnectorRegistry`, **apenas 1 (`T.DOCS.GENERATOR`, gerador interno de documentos)** está activo com `hasAuth: true` sem credenciais externas. Assim, embora 426 funções referenciem esse gerador interno, **0 / 500 funcionários conseguem hoje operar APIs SaaS/ERP/fiscais externas em produção sem configuração prévia de credenciais**.

## Maiores Departamentos (Top 12)

| Departamento | Total | HITL | AP.NONE | SOP Dedicado | Motor Determ. |
|---|---:|---:|---:|---:|---:|
| Documents | 26 | 0 | 26 | 26 | 26 |
| Banking & Financial Services | 16 | 10 | 6 | 16 | 16 |
| Finance | 16 | 4 | 12 | 16 | 16 |
| Manufacturing | 16 | 0 | 16 | 16 | 0 |
| Public Administration | 16 | 7 | 9 | 16 | 16 |
| Agriculture & Agribusiness | 14 | 0 | 14 | 14 | 14 |
| Energy & Utilities | 14 | 4 | 10 | 14 | 0 |
| HR | 14 | 2 | 12 | 14 | 14 |
| Insurance | 14 | 7 | 7 | 14 | 0 |
| Marketing | 14 | 0 | 14 | 14 | 14 |
| Sales | 14 | 0 | 14 | 14 | 14 |
| Telecommunications | 14 | 4 | 10 | 14 | 0 |

## 15 Funcionários Prioritários (Casos Empresariais Angola)

| Ordem | Perfil | `role_key` Mapeado | Departamento | Risco | Política | Avaliação 0–100 |
|---|---|---|---|---|---|---|
| 01 | Contabilista | `accounting_assistant` | Accounting | R3 | `AP.NONE` | NAO_AVALIADO |
| 02 | Consultor fiscal | `vat` | Tax & Compliance | R4 | `AP.HUMAN_REQUIRED` | NAO_AVALIADO |
| 03 | Auditor | `internal_audit` | Audit | R3 | `AP.NONE` | NAO_AVALIADO |
| 04 | Analista financeiro | `financial_planning` | Finance | R3 | `AP.NONE` | NAO_AVALIADO |
| 05 | Técnico de salários | `payroll_tax` | Tax & Compliance | R4 | `AP.HUMAN_REQUIRED` | NAO_AVALIADO |
| 06 | Gestor de recursos humanos | `hr_employee` | HR | R3 | `AP.NONE` | NAO_AVALIADO |
| 07 | Assistente administrativo | `patient_administration` | Healthcare Admin | R4 | `AP.HUMAN_REQUIRED` | NAO_AVALIADO |
| 08 | Secretário executivo | `ceo_assistant` | Strategy | R2 | `AP.NONE` | NAO_AVALIADO |
| 09 | Gestor comercial | `proposal` | Sales | R2 | `AP.NONE` | NAO_AVALIADO |
| 10 | Gestor de cobranças | `accounts_receivable` | Finance | R3 | `AP.NONE` | NAO_AVALIADO |
| 11 | Especialista em compras | `procurement` | Procurement | R3 | `AP.NONE` | NAO_AVALIADO |
| 12 | Gestor de stock | `inventory_accounting` | Accounting | R4 | `AP.HUMAN_REQUIRED` | NAO_AVALIADO |
| 13 | Consultor jurídico | `legal_document_employee` | Documents | R2 | `AP.NONE` | NAO_AVALIADO |
| 14 | Gestor de projectos | `project_manager` | Projects | R2 | `AP.NONE` | NAO_AVALIADO |
| 15 | Director-geral | `ceo_assistant` | Strategy | R2 | `AP.NONE` | NAO_AVALIADO |

> Nota: Os 15 casos incluem valores em AOA (`1 250 000,00 Kz`), cálculos determinísticos de referência e diplomas legais angolanos (Decreto 82/01 PGC, Lei 7/19 CIVA, DP 312/18 SAF-T AO, Lei 12/23 LGT, INSS 3%+8%, Lei 22/11 APD), marcando explicitamente qualquer taxa/tabela dinâmica (ex.: escalões IRT do OGE vigente) para validação humana.
