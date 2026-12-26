# Bloqueios e Pendências Externas

| Item | Tipo | Motivo Exacto | Impacto | Acção Necessária |
|---|---|---|---|---|
| **Redeploy PR #6 (`34caf51`)** | Operacional | Coolify ainda sem auto-deploy por webhook | Produção em `2970adc` (erro intermitente `.configured`) | Clicar *Redeploy* no Coolify ou configurar Option 1/2 webhook |
| **Execução dos 3 500 cenários com IA real** | Orçamental (Regra 14) | Ausência de orçamento autorizado (~USD 15,75 / 14 490 Kz estim.) | 500 funcionários permanecem `NAO_AVALIADO` (0–100) | Autorizar orçamento de certificação no AE-11 |
| **Credenciais WhatsApp Business (Meta)** | Externo | `WHATSAPP_TOKEN` / `WHATSAPP_APP_SECRET` não definidos | `M19` não validável com número real | Criar conta Meta Cloud API e configurar em homologação |
| **Credenciais OAuth Google / Microsoft** | Externo | Sem Client ID/Secret nem cofre per-tenant | `M49` e `M50` pendentes | Registar apps Azure Entra ID e Google Cloud |
| **APIs Primavera / Marvine / KwanzaControl / Bancos** | Comercial / Externo | Sem documentação oficial de parceiro nem sandbox no repo | `M51–M54` bloqueadas para escrita real | Obter contratos e especificações OpenAPI oficiais |
| **Billing Live (ExpressPay / Stripe)** | Comercial | Sem credenciais de comerciante activas | Checkout SaaS não monetiza automaticamente | Activar sandbox e chaves live |
| **Verificação SSH de Backups & Restore** | Acesso Servidor | Sem acesso SSH/cron neste prompt AE-01 | Risco `RSK-09` não encerrado | Confirmar cron `backup-postgres.sh`, off-site e drill `pg_restore` |
| **Build local `apps/web` (`next build`)** | Ambiente Windows | OneDrive afecta `node_modules/next` localmente | `build:web` executado via GitHub Actions CI Ubuntu | Manter CI como fonte autoritativa de build web |
