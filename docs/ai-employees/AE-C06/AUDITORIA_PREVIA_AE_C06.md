# Auditoria Prévia — AE-C06 (AI Employees Platform)

- **Data:** 2027-01-02 (`Africa/Luanda`)
- **Revisão de referência:** `423eeaa921bf29f2d8f594be4430e5566d2da7e2` (branch `feat/ae-c05-connectors-ai-human-control`, Draft PR #18 `OPEN`/`DRAFT`, CI run `53152983728` `SUCCESS`)
- **Ramo de trabalho AE-C06:** `feat/ae-c06-ai-reconciliation-pilot-auth-hosting-continuity` (criado directamente sobre `423eeaa921bf29f2d8f594be4430e5566d2da7e2`)
- **Alterações posteriores à referência:** Nenhuma (`0` commits à frente antes do início de AE-C06; árvore de trabalho limpa)
- **Orçamento gasto em IA externa paga:** **0,00 Kz** (a quota do agente de desenvolvimento **não** autoriza despesas com IA externa)

---

## 1. Linha de Base AE-C05 Reconciliada (15 Linhas)

| Estado | Total | IDs |
| --- | ---: | --- |
| `aprovado` | **11** | `C05-REC-1835`, `C05-CON-01`, `C05-CON-02`, `C05-CON-03`, `C05-FIN-01`, `C05-SEC-01`, `C05-SEC-02`, `C05-PIL-01`, `C05-REC-01`, `C05-MOB-01`, `C05-UI-01` |
| `parcial` | **1** | `C04-PIL-03` (3 pareceres independentes `OCPCA_AO`, `OAA_AO`, `RH_CONTROLO_INTERNO_INDEPENDENTE` pendentes de assinatura física) |
| `falhou` | **0** | — |
| `bloqueado` | **2** | `C04-INV-03` (`1 835` cenários aguardam orçamento IA real), `C04-CON-05` (`0/191` conectores em `N4/N5` externo) |
| `não executado` | **1** | `C04-MOB-PHYS` (`0` dispositivos físicos Android/iOS ligados neste ambiente) |
| **TOTAL** | **15** | Os `16` requisitos aprovados em AE-C04 mantêm-se preservados sem regressão |

## 2. Nova Lacuna Real Detectada na Auditoria Inicial

| ID | Ficheiros | Lacuna / Causa | Acção AE-C06 |
| --- | --- | --- | --- |
| `GAP-C06-01` | `mobile/src/api/mobileApiClient.ts` e `mobile/src/storage/secureSession.ts` | (1) `MobileApiClient` apenas lançava `Error('HTTP_401')` sem limpar a sessão segura local nem notificar `onSessionRevoked` em `401`/`403` (`TOKEN_REVOKED`, `MEMBERSHIP_REVOKED`, `ACCOUNT_DISABLED`); (2) inexistência de validação pré-chamada de expiração local (`isSessionExpired`); (3) `triggerEmergencySuspend` apontava para `/api/v1/security/emergency-suspension` em vez da rota real `/api/v1/security-control/suspensions`. | Adicionar `isSessionExpired`/`revokeLocalSession` em `secureSession.ts`, limpeza automática + `onSessionRevoked` + correcção da rota em `mobileApiClient.ts`, regressões em `devicePermissionsAndInputs.test.mjs` e prova real de revogação `POST /api/v1/auth/logout → 401 TOKEN_REVOKED` na suíte PG16. |

## 3. Dependências de Alojamento e Fornecedores Identificadas (Análise Estática)

- **Render:** apenas blueprint opcional [render.yaml](../../../render.yaml) (Dockerfile + PG16 Frankfurt); **zero SDK proprietário Render** no runtime. Lacunas: sem volume persistente para documentos/backups e sem `DATABASE_RUNTIME_URL`/`INTEGRATION_VAULT_KEY`/`REDIS_URL`.
- **Supabase:** **zero dependências** (`@supabase/*` ausente); PostgreSQL 16 padrão (`pg`) com migrações `001–011`, `FORCE RLS` e perfis mínimos.
- **Cloudflare:** **zero dependências de runtime** (`wrangler`/Workers/D1/R2 ausentes); proxy TLS portável em Caddy 2 (`caddy:2-alpine`).
- **Actual (`docker-compose.prod.yml`):** Hetzner Cloud / Coolify / Caddy + PG16 + volumes locais.
- **Staging proposto (`infra/environments/docker-compose.staging.yml`):** PG16 com `wal_level=replica` + `archive_mode=on` + Redis 7 AOF + `ae_app_runtime` + Caddy 2.
