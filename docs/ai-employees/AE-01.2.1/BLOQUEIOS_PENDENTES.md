# Bloqueios e Pendências Externas (Produção)

1. **Armazenamento remoto 3-2-1 (S3 / Backblaze B2):** não activado em produção durante AE-01.2.1 (exige credenciais e aprovação operacional do proprietário).
2. **PITR contínuo em produção (Hetzner):** validado localmente em Docker PG16; pendente de configuração no servidor Hetzner/Coolify com bucket externo.
3. **Fornecedor externo de identidade (OIDC/Google SSO):** mecanismo local/PostgreSQL validado entre API A e API B; validação com IdP externo requer credenciais de produção.
4. **IA externa paga:** fluxos validados deterministicamente sem consumo de quotas pagas.
