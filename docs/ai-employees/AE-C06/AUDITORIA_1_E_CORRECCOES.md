# Primeira Auditoria e Correcções — AE-C06

- **Suíte `audit1`:** **5/5 PASSED** (RTO DR = `80881ms`, RPO = `0s`)
- **Browser E2E `audit1`:** **4/4 PASSED** (PID `6452 → 21848`)

## Correcção Aplicada
- **`GAP-C06-01`:** `mobile/src/storage/secureSession.ts` (`isSessionExpired`, `revokeLocalSession`), `mobile/src/api/mobileApiClient.ts` (limpeza automática + `onSessionRevoked` em `401`/`403` de revogação + rota `POST /api/v1/security-control/suspensions`), regressão `SESSION-REV-01` em `mobile/tests/devicePermissionsAndInputs.test.mjs`.
- **Achado operacional DR (`run-ae-c06-suite.mjs`):** `pg_dump` de base única não inclui perfis de cluster nem `GRANT CONNECT ON DATABASE`; runbook de DR e script actualizados para pré-criar os 4 perfis (`ae_app_runtime`, `ae_worker_runtime`, `ae_auditor_ro`, `ae_backup_role`) e reaplicar grants de BD após restauro. Também corrigido `externalId`/`divergenceCount` no payload de teste e `legal_name` na seed de `tenants`.

## Resultados `audit1`
- `C06-SANDBOX-01`: **aprovado** — scope=403, exp=401, ok=201, dup=200(true), recon=201(div=2,env=LOCAL_CONTRACT)
- `C06-FIN-01`: **aprovado** — lim=201, over=409, self=403, v1=PARTIALLY_APPROVED, preExec=403, v2=200(APPROVED), beta=404/execs=0
- `C06-REV-01`: **aprovado** — before=200, logout=200, after=401(TOKEN_REVOKED)
- `C06-PIL-01`: **aprovado** — opinions=3, ok=true, realFunds=false, tryExt=403
- `C06-DR-01`: **aprovado** — rollback=true, enc=true, docs=3/3, diff=0, rto=80881ms, rpo=0s, pid=3984->36252, lim=1000000
