# 1.ª Auditoria Independente e Correcções — AE-02

- **Data:** 2026-12-28
- **Branch:** `feat/ae-02-intelligence-memory-digital-teams`
- **Commit de referência das correcções:** `2444d31`
- **Âmbito:** Revisão independente de código, RBAC, PostgreSQL FORCE RLS, build limpo fora do OneDrive, testes unitários/segurança, suite backend Docker PG16 e suite browser E2E em Chrome CDP.

## Achados e Correcções Aplicadas

| ID | Severidade | Componente | Achado na 1.ª Auditoria | Correcção Aplicada | Verificação |
| --- | --- | --- | --- | --- | --- |
| **AUD1-01** | ALTA | `apps/web/components/ui/ChatboxWorkspace.tsx` | Chamadas a `notify(msg, 'info')` e `requestPrompt({ title, message })` com assinatura incompatível com `ToastContext.tsx` (detectado pelo `next build` no build limpo fora do OneDrive; `tsc -b` não compila `apps/web`). | Corrigidas as assinaturas para `notify({ title, variant })` e `requestPrompt(message)` (commit `2444d31`). | `next build` limpo em `C:\Temp\ae02-clean-build` **exit 0**; Chrome CDP **0 erros consola / 0 React #418**. |
| **AUD1-02** | ALTA | `apps/api/src/routes/intelligenceRoutes.ts` | `PUT /api/v1/memory/:id` e `POST /api/v1/memory/:id/status` permitiam a utilizadores `OPERATOR` rectificar, revogar ou eliminar memórias empresariais. | Aplicado controlo `isApproverOrAdmin(getAuthenticatedRoles(req))` devolvendo `403 FORBIDDEN` para perfis não autorizados (commit `2444d31`). | Novo teste negativo `AE02-M01-06` **APROVADO** (`403` em ambos os endpoints). |
| **AUD1-03** | ALTA | `apps/api/src/routes/digitalOrgRoutes.ts` | `POST /api/v1/org-chart/nodes` e `PUT /api/v1/org-chart/nodes/:id` permitiam a `OPERATOR` reestruturar o organograma empresarial. | Aplicado controlo `isApproverOrAdmin(getAuthenticatedRoles(req))` devolvendo `403 FORBIDDEN` (commit `2444d31`). | Novo teste negativo `AE02-M09-02` **APROVADO** (`403` em ambos os endpoints). |
| **AUD1-04** | MÉDIA | `apps/api/src/services/digitalOrganizationService.ts` | Detecção de ciclos em `createDelegation` validava apenas 2 saltos (`A->B->A`). | Actualizada para travessia BFS completa no grafo dirigido da cadeia (detecta `A->A`, `A->B->A` e ciclos multi-salto `A->B->C->A`, commit `4d53db2`). | Teste `AE02-M11-01` **APROVADO** (`409` em ciclo multi-salto `A->B->C->A`). |
| **AUD1-05** | MÉDIA | `scripts/ae01-3-1/*` | Fecho das pendências AE-01.3.1 §4: `Q59` tinha atribuição fixa `true`, `Q60` não verificava o recibo de build limpo/regressão backend, e cenários de contradição/bloqueio não encaminhavam aos serviços operacionais reais. | `Q59` passa a validar existência real das 5 evidências `V46–V50`; `Q60` valida build limpo + regressão backend + 15 execuções UI + React #418=0; cenários de contradição e bloqueio encaminham para `evaluateTaskInformationIntake` e `PolicyEngine.evaluatePolicy` (commit `2444d31`). | Scripts auditados e versionados. |
| **AUD1-06** | MÉDIA | `scripts/ae02/run-ae02-browser-e2e.mjs` | Condições de corrida no harness E2E: `beforeCount` era lido antes da troca de função no `<select>` e o F5 corria antes da confirmação de escrita `POST /api/v1/memory`. | Reordenada medição de `beforeCount` após estabilização da troca de função, espera explícita pela mensagem de confirmação em `AE02-UI-M01` e troca de token para `APPROVER` independente na aprovação inline `R4`. | **4/4 checks E2E APROVADOS**, incluindo **15/15** execuções reais via Chatbox UI e persistência pós-F5. |

## Conclusão da 1.ª Auditoria
Todos os achados identificados foram corrigidos e revalidados localmente com evidência executável. Sem bloqueios abertos para a 2.ª auditoria independente.
