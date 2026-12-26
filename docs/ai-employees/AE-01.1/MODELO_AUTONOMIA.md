# Modelo de Autonomia (L0–L5) e Delimitação de `AP.NONE`

- **Ficheiro:** `packages/policies/src/AutonomyModel.ts`
- **Persistência:** tabela PostgreSQL `employee_autonomy_configs`
- **API:** `GET/PUT /api/v1/security-control/autonomy`

## Os 6 Níveis de Autonomia

| Nível | Designação | Alteração de Dados | Execução Externa | Delegação | Aprovação por Padrão |
|---|---|---:|---:|---:|---:|
| **L0** | Observador | Não | Não | Não | Sim |
| **L1** | Consultor | Não | Não | Não | Sim |
| **L2** | Assistente | Sim | Não | Não | Sim |
| **L3** | Executor Supervisionado | Sim | Sim | Não | Sim |
| **L4** | Autónomo Condicionado | Sim | Sim | Não | Não (excepções sim) |
| **L5** | Gestor Digital | Sim | Sim | Sim | Não (excepções sim) |

## Regras de Protecção

- **O nível L5 não concede poderes administrativos irrestritos.**
- **Nenhum funcionário digital pode elevar o próprio nível de autonomia** (comprovado em `T20`).
- **Operações que exigem sempre aprovação humana (`ALWAYS_HUMAN_APPROVED_OPERATIONS`):**
  `bank_transfer`, `payment`, `execute_payment`, `change_bank_account`, `submit_tax_declaration`, `tax_submission`, `approve_payroll`, `sign_contract`, `change_permissions`, `escalate_autonomy`, `delete_enterprise_document`, `change_financial_config`.
- **Alterações de autonomia** exigem papel `ADMIN`, validação server-side e ficam auditadas.
- **Reconciliação das 500 funções:** ver `MATRIZ_POLITICAS_500_FUNCIONARIOS.json` (**100** `AP.HUMAN_REQUIRED` + **400** `AP.NONE` restritas a baixo risco; **0** com autorização ilimitada).
