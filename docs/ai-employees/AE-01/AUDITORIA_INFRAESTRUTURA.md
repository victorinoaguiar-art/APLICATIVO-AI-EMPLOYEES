# Auditoria de Infraestrutura e Produção

## Separação Rigorosa de Estados

| Camada | No Repositório | Efectivamente Implantado | Em Execução | Validado Operacionalmente |
|---|---|---|---|---|
| Hetzner VPS `CX23` (2 vCPU, 4 GB RAM, 40 GB SSD) | Documentado em `docs/GUIA_DEPLOY_HETZNER_COOLIFY.md` | Sim (`178.105.123.147`, Falkenstein) | Sim | Parcial (sem auditoria SSH directa no AE-01) |
| Coolify v4.7.13 | Compatível com `docker-compose.prod.yml` | Sim (porta `8000`) | Sim | Deploy manual; **auto-deploy não configurado** |
| Caddy / HTTPS | `deploy/hetzner/Caddyfile` (perfil opcional) | Proxy TLS gerido pelo Coolify | Sim | HTTPS válido em `app.*` e `api.*` (`sslip.io`) |
| `web` (Next.js :3001) | `Dockerfile` + `docker-compose.prod.yml` | Sim (**`2970adc`**) | Sim | Sim (`API LIGADA`; **PR #6 `34caf51` aguarda Redeploy**) |
| `api` (Express :4000) | `Dockerfile` + `docker-compose.prod.yml` | Sim (`2970adc`) | Sim | `/api/v1/health` 200 OK (`llmConfigured: true`) |
| `postgres` (16-alpine) | `docker-compose.prod.yml` + volume `pg_data` | Sim | Sim | 28 tabelas lógicas, latência ~4 ms |
| Redis / Worker separado | `RedisQueueProvider.ts` (código) | **Não** | **Não** | Inexistente em produção |
| Backups & Restore | `deploy/hetzner/backup-postgres.sh` | **Não verificado no servidor** | **Não verificado** | **Drill de restauro pendente** |
| Separação Dev / Staging / Prod | Apenas dev local e prod | Sem staging dedicado | — | Criar ambiente de homologação recomendado |

## Verificações Pendentes Directamente no Servidor (Fora do Escopo AE-01)
- Confirmar crontab do `backup-postgres.sh` e cópia **off-site** (ex.: Hetzner Storage Box / S3).
- Executar teste real de `pg_restore` num contentor isolado.
- Fechar ou restringir por IP a porta `8000` do Coolify após configuração de domínio próprio e SSL.
- Configurar domínio empresarial final (substituir `sslip.io`) e actualizar `CORS_ALLOWED_ORIGINS`.
