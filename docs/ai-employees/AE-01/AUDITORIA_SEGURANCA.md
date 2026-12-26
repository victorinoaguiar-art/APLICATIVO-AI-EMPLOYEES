# Auditoria de Segurança, Permissões e Autonomia

- **Commit auditado:** `34caf51a15774912ecca302105c2ceb23dc4ac23`

## Controlos Existentes Confirmados (Pontos Fortes)
- **Passwords:** `scryptSync` + `timingSafeEqual` com salt aleatório de 16 bytes (`authRoutes.ts`).
- **Segredos e CORS:** Fail-fast startup gate exige `AUTH_SECRET`/`JWT_SECRET` ≥ 32 chars; CORS fail-closed em produção; `PUBLIC_TOKEN_ISSUER_DISABLED` elimina emissão arbitrária de tokens.
- **Headers & Rate Limiting:** `nosniff`, `DENY`, `HSTS`, `CSP`, `x-correlation-id`; limitadores separados para geral (`120/m`), auth (`20/m`) e webhooks (`60/m`).
- **Webhooks de pagamento:** Verificação HMAC em tempo constante (`verify:payments` 5/5 PASS).
- **Snapshot HITL:** `ApprovalGateway` bloqueia execução com `APPROVED_SNAPSHOT_MISMATCH` se o payload mudar após aprovação.
- **Isolamento em camadas de serviço:** `TenantIsolationGuard` bloqueia acesso cross-tenant.

## Vulnerabilidades e Lacunas Identificadas

| ID | Severidade | Descrição | Evidência Verificada | Correcção Mínima |
|---|---|---|---|---|
| **RSK-01** | **P0** | **`PolicyEngine.evaluatePolicy()` é fail-open para políticas desconhecidas** — cai em `POL_DEFAULT_ALLOW` (`requiresApproval: false`). | `packages/policies/src/PolicyEngine.ts` + teste 6 de `ae01-characterization.test.mjs` | Inverter default para `requiresApproval: true` (`POL_UNKNOWN_POLICY_FAIL_CLOSED`). |
| **RSK-02** | **P0** | **`ApprovalGateway` armazena aprovações em `Map` RAM** — reinício perde pendências e não aplica `decidedBy !== requestedBy`. | `packages/approvals/src/ApprovalGateway.ts:5` | Persistir em PostgreSQL + validar dupla aprovação real. |
| **RSK-03** | **P0** | **Ausência de PostgreSQL RLS** — bug num filtro JS exporia dados entre tenants. | `packages/shared/src/db/dbDriver.ts` | Activar RLS nas tabelas críticas normalizadas. |
| **RSK-04** | **P0** | **Limite monetário hardcoded EUR 1 000 + falta kill-switch global por tenant**; 400/500 funções com `AP.NONE`. | `PolicyEngine.ts:44`, `catalogDefinitions.ts` | Limites configuráveis em **AOA** + flag `tenant.emergencyStop`. |
| **RSK-09** | **P1** | Sem refresh tokens curtos / MFA / cofre encriptado per-tenant para OAuth externo. | `authRoutes.ts`, `tool-sdk` | Refresh tokens rotativos + `CredentialVault` AES-256-GCM. |

## Modelo de Autonomia L0–L5 Recomendado (AE-08)

| Nível | Designação | Capacidade | Estado Actual no Código |
|---|---|---|---|
| **L0** | Observador | Consulta autorizada apenas de leitura | Tipo existe; não imposto no servidor por operação |
| **L1** | Consultor | Análise e recomendações | Tipo existe |
| **L2** | Assistente | Prepara rascunhos/trabalhos para aprovação | Usado em R4/R5 |
| **L3** | Executor Supervisionado | Executa operações previamente aprovadas | Default em não-R4/R5 (com `AP.NONE` demasiado permissivo) |
| **L4** | Autónomo Condicionado | Executa dentro de limites em AOA e regras autorizadas | Tipo existe; limites AOA inexistentes |
| **L5** | Gestor Digital | Coordena equipas e processos delegados | **Inexistente nos tipos/código** |

### Operações que Exigem SEMPRE Aprovação Humana (Independentemente do Nível)
1. Ordens de pagamento, transferências bancárias ou alterações de IBAN/beneficiário.
2. Submissão oficial de declarações fiscais ou legais (AGT, INSS, tribunais, portais públicos).
3. Contratação, alteração salarial, sanções disciplinares ou despedimentos.
4. Assinatura/envio vinculativo de contratos ou aceitação de dívida.
5. Alteração de permissões `ADMIN`, elevação de autonomia ou desactivação do botão de emergência.
6. Eliminação permanente de documentos, históricos ou registos de auditoria.
