# Decisão Final de Prontidão (Baseada em Evidências — AE-04)

| Fase | Decisão | Justificação |
| --- | --- | --- |
| **Desenvolvimento** | `APROVADO` | Migrações `001–010`, APIs, painéis web, PWA, `mobile/` e suites locais aprovados. |
| **Testes internos** | `APROVADO` | Backend PG16, 10 empresas, RBAC, RLS, recuperação PID distinto, backup/restauro e E2E 5 viewports aprovados. |
| **Homologação** | `APROVADO_COM_RESTRICOES` | Requer provisionamento staging Hetzner, WAL/PITR remoto e credenciais sandbox externas. |
| **Piloto** | `APROVADO_COM_RESTRICOES` | Aguarda orçamento de IA real, revisão de preços e conclusão da homologação. |
| **Produção** | `BLOQUEADO` | Deploy em produção proibido sem homologação, piloto aprovado, conformidade jurídica e autorização explícita. |
| **Comercialização** | `BLOQUEADO` | Requer preços finais aprovados, checkout live (EMIS/Stripe) e termos jurídicos revistos. |