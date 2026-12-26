# Correcção do Mapeamento dos 15 Profissionais Prioritários

| Ordem | Perfil Solicitado | `role_key` Anterior (AE-01) | `role_key` Corrigido (AE-01.3) | Departamento | Procedimentos |
| --- | --- | --- | --- | --- | ---: |
| 01 | Contabilista | `accounting_assistant` | `accounting_assistant` | Contabilidade | 10 |
| 02 | Consultor Fiscal | `vat` | `tax_review` | Fiscalidade e Conformidade | 10 |
| 03 | Auditor | `internal_audit` | `internal_audit` | Auditoria Interna | 10 |
| 04 | Analista Financeiro | `financial_planning` | `financial_analysis` | Finanças | 10 |
| 05 | Técnico de Processamento Salarial | `payroll_tax` | `payroll_tax` | Fiscalidade e Conformidade | 10 |
| 06 | Gestor de Recursos Humanos | `hr_employee` | `hr_employee` | Recursos Humanos | 10 |
| 07 | Assistente Administrativo | `patient_administration` | `letter_employee` | Gestão Documental | 10 |
| 08 | Secretário Executivo | `ceo_assistant` | `ceo_assistant` | Estratégia e Direcção | 10 |
| 09 | Gestor Comercial | `proposal` | `pipeline_manager` | Comercial e Vendas | 10 |
| 10 | Gestor de Cobranças | `accounts_receivable` | `collections` | Finanças | 10 |
| 11 | Especialista em Compras | `procurement` | `procurement` | Compras e Aprovisionamento | 10 |
| 12 | Gestor de Stock | `inventory_accounting` | `inventory` | Gestão de Stock | 10 |
| 13 | Consultor Jurídico | `legal_document_employee` | `legal_assistant` | Jurídico | 10 |
| 14 | Gestor de Projectos | `project_manager` | `project_manager` | Gestão de Projectos | 10 |
| 15 | Director-Geral | `ceo_assistant` | `decision_support_employee` | Estratégia e Direcção | 10 |

- Todos os 15 `role_key`s são agora distintos e compatíveis com as funções solicitadas.
- Nota: o catálogo base não possui `office_assistant` nem `managing_director` literais; `letter_employee` (Documents) e `decision_support_employee` (Strategy) foram especializados sem eliminar nenhum ID.
