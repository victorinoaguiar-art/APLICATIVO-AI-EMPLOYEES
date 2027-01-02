# Segunda Auditoria em Sessão Limpa — AE-C06

- **Suíte `audit2`:** **5/5 PASSED** (RTO DR = `31516ms`, RPO = `0s`, `3/3` docs SHA-256, `0` divergências)
- **Browser E2E `audit2`:** **4/4 PASSED** (PID `16392 → 32840`, `0` React `#418`)
- **Distinção de ambientes:** Simulação/ensaio local PG16 Docker + emulação Chrome CDP `390x844`. **Dispositivo físico: não executado.** **Ambiente remoto/aprovação externa: bloqueado.**

## Resultados `audit2`
- `C06-SANDBOX-01`: **aprovado** — scope=403, exp=401, ok=201, dup=200(true), recon=201(div=2,env=LOCAL_CONTRACT)
- `C06-FIN-01`: **aprovado** — lim=201, over=409, self=403, v1=PARTIALLY_APPROVED, preExec=403, v2=200(APPROVED), beta=404/execs=0
- `C06-REV-01`: **aprovado** — before=200, logout=200, after=401(TOKEN_REVOKED)
- `C06-PIL-01`: **aprovado** — opinions=3, ok=true, realFunds=false, tryExt=403
- `C06-DR-01`: **aprovado** — rollback=true, enc=true, docs=3/3, diff=0, rto=31516ms, rpo=0s, pid=19908->34580, lim=1000000
