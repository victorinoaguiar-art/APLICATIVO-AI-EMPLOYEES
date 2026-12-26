# Inventário Completo de Referências a `ApprovalGateway`

| Localização | Classificação | Acção Executada no AE-01.1.1 |
|---|---|---|
| `apps/api/src/routes/approvalRoutes.ts` | A. Operacional | **Removido** — delegado a `operationalApprovalBridge.ts` |
| `apps/api/src/routes/employeeRoutes.ts` (revisão + execute) | A. Operacional | **Removido** — delegado a `operationalApprovalBridge.ts` com reserva AOA e `correlationId` |
| `apps/api/src/routes/growthRoutes.ts` (webhook WhatsApp) | A. Operacional | **Removido** — delegado a `decideOperationalApproval` |
| `apps/api/src/services/complexDocumentService.ts` | A. Operacional | **Removido** — delegado a `operationalApprovalBridge.ts` |
| `apps/api/src/services/multimodalIntakeService.ts` | A. Operacional | **Removido** — delegado a `operationalApprovalBridge.ts` |
| `apps/api/src/services/routineSchedulerService.ts` | A. Operacional | **Removido** — delegado a `operationalApprovalBridge.ts` |
| `packages/runtime/src/orchestrator/Orchestrator.ts` | D. Compatibilidade temporária (apenas unit tests) | Guardado por `allowInMemoryForUnitTest || NODE_ENV === 'test'`; lança `OPERATIONAL_PERSISTENCE_REQUIRED` fora de teste unitário |
| `packages/runtime/src/test/orchestrator.test.ts` | B. Teste unitário | Preservado para compatibilidade unitária |
| `packages/approvals/src/ApprovalGateway.ts` | D. Compatibilidade / C. Simulação isolada | Protegido por `assertInMemoryAllowed()` (bloqueado em `production`) |
| `packages/runtime/src/ordks/RoleKnowledgeProfileRegistry.ts` | E. Texto descritivo | Referência meramente textual |
