# Matriz de Riscos Actualizada — AE-01.1.1

| ID | Sev. | Estado AE-01 (`dd1e26d`) | Estado AE-01.1 (`8af11c8`) | Estado AE-01.1.1 (Local) | Evidência Principal |
|---|---|---|---|---|---|
| **RSK-01** | P0 | ABERTO | MITIGADO_LOCALMENTE | **MITIGADO_LOCALMENTE** | `PolicyEngine` fail-closed + `Orchestrator` integrado + `T01–T20` |
| **RSK-02** | P0 | ABERTO | MITIGADO_LOCALMENTE | **MITIGADO_LOCALMENTE** | `Orchestrator` + 6 módulos API migrados de RAM para `PersistentApprovalService` PG + `PROVA_REINICIO_API.json` + `T37` F5 real |
| **RSK-03** | **P0** | ABERTO | ABERTO (AE-01.2) | **ABERTO (AE-01.2)** | RLS nativo PostgreSQL e normalização de `platform_records` pendentes; `M48` mantida `PARCIAL` |
| **RSK-04** | P0 | ABERTO | MITIGADO_LOCALMENTE | **MITIGADO_LOCALMENTE** | `PROVA_FINANCEIRA_INTEGRADA.json` + `PROVA_CONCORRENCIA.json` (2 APIs) + `PROVA_REINICIO_TRABALHADOR.json` + 15 amostras `LISTEN/NOTIFY` (`p95=59 ms`) |
