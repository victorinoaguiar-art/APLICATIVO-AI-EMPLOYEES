# Arquitectura de Execução Empresarial (AE-03)

- **Migração `009`:** 24 tabelas relacionais com `FORCE ROW LEVEL SECURITY` (alinhadas com `004`–`008`).
- **Motor Central:** `enterpriseExecutionEngineService.ts` com idempotência, checkpoints append-only, gating proporcional (`PolicyEngine`) e verificação live de suspensão (`checkEmergencyBlock`) antes de cada etapa.
- **BI & Desempenho:** `businessIntelligenceService.ts` e `performanceAndRoiService.ts` com fórmulas documentadas e guarda contra divisão por zero.
