# Diagnóstico da Integração Anterior (AE-01.1 — Commit `8af11c8`)

A revisão independente do PR #8 detectou lacunas reais entre os novos serviços de segurança e a execução operacional:

1. `Orchestrator.ts` ainda chamava `ApprovalGateway.createPendingApproval(...)` em vez de `PersistentApprovalService`.
2. Seis módulos em `apps/api/src/` (`approvalRoutes.ts`, `employeeRoutes.ts`, `growthRoutes.ts`, `complexDocumentService.ts`, `multimodalIntakeService.ts`, `routineSchedulerService.ts`) mantinham referências directas a `ApprovalGateway`.
3. `T37` verificava apenas consulta `GET`, `T73` criava nova instância de classe em vez de reiniciar processo trabalhador, `T91` verificava `/health`, `T95` verificava assinatura `%PDF-`, e `T100` não concluíra o `next build` completo.
4. No AE-01.1.1 foram adicionalmente descobertos e corrigidos em execução real: (a) interpretação de string de cêntimos como Kz em `parseAmountToCentimos`, e (b) barra lateral fixa de 276px que comprimia a área útil em `360×800`.
