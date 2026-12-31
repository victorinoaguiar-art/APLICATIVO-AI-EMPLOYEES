# Auditoria Prévia — AE-C04 (AI Employees Platform)

- **Data:** 2026-12-31 (`Africa/Luanda`)
- **Repositório:** `victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES`
- **Revisão de referência:** `50a4407f191a3bcb3e75e282a1667b24864fa751`
- **Ramo de trabalho criado:** `feat/ae-c04-reconciliation-financial-boundaries-connectors-pilot` (baseado directamente em `50a4407f191a3bcb3e75e282a1667b24864fa751`)
- **Ramo principal:** `master` (`34caf51`) — `0` commits à frente da revisão de referência; ramo de trabalho encontra-se `89` commits à frente de `master`
- **Alterações posteriores à revisão de referência:** Nenhuma (`git log 50a4407f191a3bcb3e75e282a1667b24864fa751..HEAD` vazio)
- **Ficheiros `AGENTS.md`:** Nenhum presente no repositório (confirmado por pesquisa recursiva)
- **Orçamento gasto em IA externa paga:** **0,00 Kz**

---

## 1. Estado Confirmado do PR #16 e do CI Run `52562451224`

- **PR #16:** `OPEN` · `isDraft: true` · `headRefName`: `feat/ae-c03-final-validation-homologation-readiness` · `baseRefName`: `feat/ae-c02-universal-integrations-contaai-mobile-voice-marketplace` · `headRefOid`: `50a4407f191a3bcb3e75e282a1667b24864fa751`
- **URL PR #16:** https://github.com/victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES/pull/16
- **CI Run `52562451224`:** `status: completed` · `conclusion: success` · `headSha`: `50a4407f191a3bcb3e75e282a1667b24864fa751`
  - Job `162632952095` — `Clean Checkout Local Verification (22.x)`: `SUCCESS` (`2026-12-29T16:20:47Z` → `16:23:02Z`)
  - Job `162634515975` — `Deterministic Build, Typecheck, Test & Audit (22.x)`: `SUCCESS` (`2026-12-29T16:23:08Z` → `16:27:32Z`), incluindo *strict typecheck*, *build packages/web*, *ESLint*, *automated tests*, *payment/webhook verification*, *multi-tenant authz*, *controlled pilot simulation*, *evidence coherence & same-SHA gate*.
- **Salvaguarda obrigatória:** Uma CI aprovada confirma apenas compilação, integridade estrutural e testes determinísticos locais; **não substitui homologação funcional, validação externa `N4/N5`, dispositivos físicos nem parecer humano independente**.

---

## 2. Provas Válidas Herdadas da Revisão `50a4407`

- `docs/ai-employees/AE-C03/RELATORIO_EXECUTIVO_FINAL.md` — painel consolidado (48/60 `VALIDADO_LOCALMENTE`, 12 `PARCIAL`, 500 funcionários `EP2:460 · EP3:40`, 1 665/3 500 cenários determinísticos, 191 integrações `N0–N3`).
- `docs/ai-employees/AE-C03/EVIDENCIAS/ae_c03_3500_scenarios.json` — run `aec03_scn_d0337765cbde` (`1 665` executados/aprovados, `0` falhas, `1 835` pendentes de IA externa real).
- `docs/ai-employees/AE-C03/MATRIZ_FINAL_60_MELHORIAS.json` — classificação integral das 60 melhorias `M01`–`M60`.
- `docs/ai-employees/AE-C03/INVENTARIO_PENDENCIAS.md` e `PLANO_PILOTO.md`.

---

## 3. Lacunas Identificadas na Inspecção Prévia do Código (por ID)

| ID | Localização | Lacuna / Risco Demonstrado | Impacto | Acção Planeada no AE-C04 |
| --- | --- | --- | --- | --- |
| `GAP-C04-01` | `packages/approvals/src/FinancialLimitEngine.ts` | `toOptCentimos()` e `reserveLimitAtomic()` delegam campos `*Centimos` (`string`/`number`) para `parseAmountToCentimos()`, que multiplica qualquer `string`/`number` por `100` (apenas `bigint` é preservado). Chamadas directas fora de `securityControlRoutes.ts` arriscam segunda conversão `100×`. | Elevado (precisão financeira AOA) | Criar e exportar `parseCentimosExact()` e aplicá-lo a `toOptCentimos()` e `reserveLimitAtomic()`. |
| `GAP-C04-02` | `apps/api/src/routes/approvalRoutes.ts`, `authRoutes.ts`, `server.ts`, `securityControlRoutes.ts`, `universalIntegrationRoutes.ts`, `integrationHubRoutes.ts` | (a) `POST /api/v1/approvals/:id/decide` não exige papel `APPROVER`/`SUPERVISOR`/`ADMIN` e aceita `req.body.decidedBy` como `actorId`; (b) `SUPERVISOR` não consta em `ALLOWED_MEMBER_ROLES` nem em `isApproverOrAdmin`; (c) `AUDITOR` (só leitura) não está bloqueado globalmente em métodos mutáveis HTTP. | Crítico (segregação de funções e RBAC) | Impor `SUPERVISOR`/`AGENT`, bloqueio global `AUDITOR_READ_ONLY_FORBIDDEN`, validação de papel e `actorId: auth.user_id` em `/api/v1/approvals/:id/decide`. |
| `GAP-C04-03` | `apps/api/src/services/universalIntegrationService.ts` / `integrationHubService.ts` | Falta camada central de contratos versionados e executor resiliente por pedido aprovado que garanta exactamente 1 execução por aprovação e simule falhas (`EXPIRED_TOKEN`, `LATE_RESPONSE`, `UNAVAILABLE`, `DUPLICATE`) em ContaAI, Marvine, KwanzaControl, FinanPrime, Primavera multiversão e restantes adaptadores sem custos externos. | Elevado (fiabilidade de conectores) | Criar `connectorContractExecutor.ts` e expor `GET /api/v1/universal-integrations/contracts` e `POST /api/v1/universal-integrations/:productKey/execute`. |
| `GAP-C04-04` | Governança de piloto e documentos não confiáveis | Ausência de endpoint/serviço explícito para (a) registar e bloquear tentativa de alteração de permissões a partir de documento recebido e (b) expor o estado real dos 3 pareceres independentes pendentes (`OCPCA_AO`, `OAA_AO`, `RH_CONTROLO_INTERNO_INDEPENDENTE`) sem fabricar aprovação humana e mantendo fundos reais e piloto externo `BLOQUEADO` (`403`). | Elevado (governação pré-piloto) | Criar `pilotGovernanceService.ts` e expor `/api/v1/security-control/pilot-governance`, `/request-external-pilot` e `/inspect-document`. |
