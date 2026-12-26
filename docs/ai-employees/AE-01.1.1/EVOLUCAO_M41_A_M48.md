# Evolução das Melhorias `M41–M48` (AE-01 → AE-01.1 → AE-01.1.1)

| ID | Nome | AE-01 | AE-01.1 | AE-01.1.1 | Justificação |
|---|---|---|---|---|---|
| **M41** | Níveis de autonomia configuráveis | `PARCIAL` | `VALIDADO_LOCALMENTE` | **`VALIDADO_LOCALMENTE`** | L0–L5 + formulário funcional no separador D |
| **M42** | Limites financeiros e operacionais | `PARCIAL` | `VALIDADO_LOCALMENTE` | **`VALIDADO_LOCALMENTE`** | Comprovado pelo fluxo normal `/employees/accounts_payable/execute` (`PROVA_FINANCEIRA_INTEGRADA.json`) |
| **M43** | Aprovação por excepção | `PARCIAL` | `VALIDADO_LOCALMENTE` | **`VALIDADO_LOCALMENTE`** | Fluxo do `Orchestrator` + 6 módulos API sem RAM + `T37` F5 real |
| **M44** | Auditoria completa das operações | `VALIDADO_LOCALMENTE` | `VALIDADO_LOCALMENTE` | **`VALIDADO_LOCALMENTE`** | Rastreabilidade ponta-a-ponta via `correlationId` |
| **M45** | Botão de emergência | `PARCIAL` | `VALIDADO_LOCALMENTE` | **`VALIDADO_LOCALMENTE`** | Trabalhador independente real (`WORKER_PID1 → WORKER_PID2`) + `p95=59 ms` |
| **M46** | Ambiente de simulação | `PARCIAL` | `PARCIAL` | **`PARCIAL`** | Mantido inalterado |
| **M47** | Reversão e compensação de operações | `NAO_IMPLEMENTADO` | `NAO_IMPLEMENTADO` | **`NAO_IMPLEMENTADO`** | Mantido inalterado |
| **M48** | Protecção de dados empresariais | `VALIDADO_LOCALMENTE` | `PARCIAL` | **`PARCIAL`** | Mantida `PARCIAL` até RLS PostgreSQL nativo no **AE-01.2** (`RSK-03`) |
