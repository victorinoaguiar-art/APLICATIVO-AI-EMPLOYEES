# Integração Efectiva do `Orchestrator`

- **Ficheiro:** `packages/runtime/src/orchestrator/Orchestrator.ts`
- **Configuração global no arranque PG:** `ensureSecurityControlReady()` em `apps/api/src/routes/securityControlRoutes.ts` invoca `Orchestrator.configureOperationalServices({ approvals, limits, suspensions })`.
- **Fluxo `executeTask()`:** `correlationId` → `PermissionEngine` → `EmergencySuspensionService.checkBlocked` → `PolicyEngine.evaluatePolicy` → `FinancialLimitEngine.reserveLimitAtomic` → `PersistentApprovalService.createRequest` (+ ligação de `reservationId`) → estado `AGUARDA_APROVACAO`.
- **Retoma `resumeApprovedTask()`:** trata `REJECTED`, `EXPIRED`, `CANCELLED`, `REVOKED` (libertando reservas uma única vez), revalida suspensão e snapshot SHA-256, reivindica execução idempotente (`claimIdempotentExecution`), executa uma única vez e transita reserva para `CONSUMED` (ou `RECONCILIATION_REQUIRED` em resultado incerto).
- **Fallback em memória:** estritamente bloqueado fora de `NODE_ENV === 'test'` ou `allowInMemoryForUnitTest: true`.
