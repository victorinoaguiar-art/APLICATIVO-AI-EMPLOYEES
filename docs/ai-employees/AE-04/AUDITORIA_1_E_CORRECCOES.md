# 1.ª Auditoria Independente e Correcções — AE-04

- **Data:** 2026-12-28
- **Branch:** `feat/ae-04-integrations-commercial-product-readiness`
- **Commit de código auditado e endurecido:** `c095aca6e6b9459db0c1a785f37e60b9d36cbd14`

## Achados e Correcções Aplicadas

| ID | Severidade | Componente | Achado | Correcção | Verificação |
| --- | --- | --- | --- | --- | --- |
| **AUD1-01** | ALTA | `apps/api/src/routes/commercialProductRoutes.ts` | `POST /api/v1/product/interviews/:id/lifecycle` não restringia `HIRE`, `SUSPEND`, `REPLACE` e `TERMINATE` a `APPROVER`/`ADMIN`. | Aplicado `isApproverOrAdmin` (`403 FORBIDDEN`) em `c095aca`. | `AE04-RBAC-01` **PASS** (`r5: 403`). |
| **AUD1-02** | ALTA | `scripts/ae04/run-ae04-browser-e2e.mjs` + inspecção visual | Screenshots iniciais mostraram `HTTP 404` porque `apps/web` tinha sido compilado sem `NEXT_PUBLIC_API_URL=http://127.0.0.1:4497` e o E2E gravou `ai_employee_token` em vez de `ai_employee_api_token` (`TOKEN_STORAGE_KEY`). | Rebuild de `apps/web` com `NEXT_PUBLIC_API_URL`, correcção da chave `ai_employee_api_token` e adição de asserções explícitas de dados reais (`Conectores (12)`, `Pacotes sectoriais disponíveis: 20`, ausência de `HTTP 404`). | **6/6 APROVADO** · `react418: 0` · `consoleErrors: 0`. |
| **AUD1-03** | MÉDIA | `apps/api/src/services/integrationHubService.ts` | Chamadas `sec.limits.reserveAmount` e `appr.id` ajustadas aos contratos reais `reserveLimitAtomic` e `appr.record.id`; removido import não usado `createDecipheriv`. | Corrigido antes do commit `5246dfe`. | `AE04-M54-01` **PASS**. |
| **AUD1-04** | MÉDIA | `apps/api/src/services/productExperienceService.ts` | `RolePackRegistry.getRole` e `displayName` substituídos por `get` e `display_name`. | Corrigido antes do commit `5246dfe`. | `tsc -b` **exit 0**. |
| **AUD1-05** | MÉDIA | `scripts/ae04/run-ae04-backend-suite.mjs` | (a) `platform_records` precisava ser pré-criada pelo owner antes de iniciar a API sob `ae_app_runtime`; (b) `runBackup`/`restoreBackupToIsolatedTarget` exigiam opções de contentor Docker em Windows sem `pg_dump` local; (c) asserção de texto em `AE04-M56-01` verificava `'Luanda'` em vez de `'Gerir cobranças B2B'`. | Todos os 3 corrigidos no script de validação. | **`16/16 PASSED`** (`AE04-BKP-01` e `AE04-M56-01` **PASS**). |
| **AUD1-06** | ARQUITECTURA | `mobile/` | Colocar app React Native/Expo fora de `apps/*` (`mobile/` na raiz) para não partir `npm ci` no monorepo/CI. | Confirmado no build limpo fora do OneDrive. | `npm ci` **exit 0** (`463` pacotes) + `mobile/tests` **2/2 PASS**. |
| **AUD1-07** | HONESTIDADE | `docs/ai-employees/AE-01/MATRIZ_60_MELHORIAS.json` | M49–M54, M57, M58 e M59 dependem de credenciais externas live / SDKs nativos móveis / checkout comercial. | Classificadas honestamente como **`PARCIAL`** (apenas `M55`, `M56`, `M60` promovidas a `VALIDADO_LOCALMENTE`). | Soma estrita = **60/60**. |

## Conclusão da 1.ª Auditoria
Todos os achados encontrados (incluindo os capturados pela inspecção visual real) foram corrigidos e revalidados. Sem bloqueios para a 2.ª auditoria final.
