# Matriz de Riscos Actualizada — AE-01.2

| Risco | Descrição | Estado Anterior | Estado Actual (Local) | Evidência |
|---|---|---|---|---|
| **RSK-01** | PolicyEngine fail-open | MITIGADO_LOCALMENTE | **MITIGADO_LOCALMENTE** | T01–T20 (100/100 revalidado) |
| **RSK-02** | ApprovalGateway em memória RAM | MITIGADO_LOCALMENTE | **MITIGADO_LOCALMENTE** | T21–T40 + I01–I09 + D52 |
| **RSK-03** | Isolamento BD sem RLS / JSONB único / falta backup+restauro | **CRÍTICO (ABERTO)** | **MITIGADO_LOCALMENTE** *(pendente homologação/produção + WAL/PITR)* | Migrações 003/004, RLS `ae_app_runtime` (D11–D25), backup+restauro PG16 separado (D36–D55) |
| **RSK-04** | Limite fixo EUR / sem kill-switch global | MITIGADO_LOCALMENTE | **MITIGADO_LOCALMENTE** | T41–T80 + D33–D34 + I10–I19 |
