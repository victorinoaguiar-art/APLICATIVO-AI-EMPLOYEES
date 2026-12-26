# Relatório Executivo — AE-01.1.1 (Integração Operacional e Validação Ponta-a-Ponta)

- **Branch / PR (rascunho):** `fix/ae-01-1-operational-security-and-approvals` / **PR #8** (base: `audit/ae-01-integral-audit-60-improvements`, PR #7 preservado em rascunho)
- **Commit de referência inicial:** `8af11c8`
- **Data:** `2026-12-26`
- **Sem merge, sem deploy em produção, sem dados reais, sem consumo pago de IA.**

## Principais Resultados Comprovados

1. **Integração real do `Orchestrator` e eliminação de `ApprovalGateway` RAM em `apps/api/src/`:**
   - `Orchestrator.ts` injecta e utiliza `PersistentApprovalService`, `FinancialLimitEngine` e `EmergencySuspensionService`, incluindo novo método `resumeApprovedTask(...)` com revalidação SHA-256, idempotência e estados PT-PT (`OperationalTaskStatus`).
   - Criado `operationalApprovalBridge.ts`, eliminando **100%** das chamadas operacionais a `ApprovalGateway` em `approvalRoutes.ts`, `employeeRoutes.ts`, `growthRoutes.ts`, `complexDocumentService.ts`, `multimodalIntakeService.ts` e `routineSchedulerService.ts`.
2. **Bug real apanhado e corrigido durante o teste integrado:** `parseAmountToCentimos` tratava strings numéricas de cêntimos como Kz (ex.: `"75000000"` como `75 000 000,00 Kz`). Corrigido em `employeeRoutes.ts`, `operationalApprovalBridge.ts`, `securityControlRoutes.ts` e `Orchestrator.ts`.
3. **Fluxo financeiro integrado (`EMPRESA TESTE ALFA`):** limite `1 000 000,00 Kz` → reserva `750 000,00 Kz` (via rota normal `/employees/accounts_payable/execute`) → bloqueio `300 000,00 Kz` (`409 LIMIT_EXCEEDED`) → **reinício real da API (`PID 28864 → 11852`)** → aprovação por 2.º utilizador → execução única (`750 000,00 Kz` usado, `0,00 Kz` reservado, `250 000,00 Kz` disponível) → replay idempotente (`0` duplicações).
4. **Trabalhador independente real (`T73`):** processo filho `operationalWorker.js` (`WORKER_PID 10532 → 28536`), suspensão preservada com `0` tentativas após reinício, execução única após reactivação.
5. **Propagação de suspensão (15 amostras `LISTEN/NOTIFY`):** `min=25 ms`, `média=41 ms`, **`p95=59 ms`**, `max=59 ms`, **`0` falhas**.
6. **Build completo do frontend fora do OneDrive (`T100`):** `CLEAN_BUILD_EXIT=0` e `REBUILD_EXIT=0` (**Next.js 15.5.31**, `static 4/4`, `eslint --max-warnings=0`).
7. **Validação real no Google Chrome headless CDP:** `T37` F5 real **PASS**, `I23` **11/11** separadores **PASS** (`OPERATOR` bloqueado `403`), `T91` chat funcional controlado **PASS**, multiempresa Alfa/Beta **PASS**, responsividade mobile `< 768px` corrigida e verificada visualmente em `360×800` e `390×844`.
8. **Documentos reais (`T95`):** PDF, DOCX, XLSX (células numéricas reais + fórmula `SUM` + larguras explícitas) e TXT UTF-8 validados com total exacto **`1 250 000,00 Kz`**.
9. **Testes:** **100/100** originais reconciliados + **25/25** complementares `I01–I25` aprovados separadamente.
