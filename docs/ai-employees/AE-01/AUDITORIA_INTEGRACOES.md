# Auditoria das Integrações Externas

- **Conectores registados em `ConnectorRegistry`:** **19** (**1** interno activo: `T.DOCS.GENERATOR`; **18** externos com `hasAuth: false`)

## Inventário das 18 Integrações Avaliadas (Secção 16)

| Integração | Classificação AE-01 | Método / API Oficial | Autenticação | Permissões | Limitações / Dependência Externa |
|---|---|---|---|---|---|
| Microsoft 365 | Interface preparada / Inexistente | Microsoft Graph REST | OAuth2 PKCE (falta) | Delegated scopes | Requer registo Azure Entra ID |
| Google Workspace | Adaptador parcial / Simulada | Google REST APIs | OAuth2 (apenas SSO/env global) | Gmail/Drive/Sheets | Falta cofre per-tenant, Drive e Sheets |
| Gmail | Adaptador implementado (envio) | Gmail API v1 | `GMAIL_OAUTH_TOKEN` global | `gmail.send` | Sem inbound; fallback mock em dev |
| Outlook | Simulada (`OUTLOOK.MOCK`) | Microsoft Graph Mail | Nenhuma | — | Bloqueado em produção |
| Google Drive | Inexistente | Drive API v3 | — | — | Não implementado |
| OneDrive | Inexistente | Graph Drives API | — | — | Não implementado |
| Google Sheets | Inexistente | Sheets API v4 | — | — | Não implementado |
| Microsoft Excel (Online) | Interface / Export local | Graph Workbook API (ou OOXML local) | — | — | Export local XLSX funciona; online inexistente |
| WhatsApp Business Platform | Adaptador implementado (não validado) | Meta Cloud API + Webhook | `WHATSAPP_TOKEN` + HMAC | Mensagens/templates | Sem credenciais Meta em produção |
| Primavera ERP | Simulada / Bloqueada | WebAPI Primavera / SAF-T AO | — | Read-only (writes bloqueados) | Requer licença/API e piloto externo |
| Marvine Suite Fiscal | Inexistente | API oficial não confirmada | — | — | Dependente de documentação oficial parceiro |
| KwanzaControl ERP | Inexistente | API oficial não confirmada | — | — | Dependente de contrato OpenAPI / sandbox |
| FinCore 360 | Inexistente | API oficial não confirmada | — | — | Dependente de especificação técnica |
| Bella360 | Inexistente | API oficial não confirmada | — | — | Dependente de especificação técnica |
| MercadoPro 360 | Inexistente | API oficial não confirmada | — | — | Dependente de especificação técnica |
| Instituições bancárias | Inexistente | OFX/MT940 / Open Banking | — | Leitura extractos; pagamento HITL | Requer acordos bancários Angola |
| Serviços de pagamento | Testada localmente (webhook) | ExpressPay (EMIS) / Stripe | HMAC constant-time | Subscrições SaaS | Sem credenciais live em produção |
| Portais públicos autorizados | Adaptador parcial (`AGT/INSS/DR/BNA`) | HTTP público read-only | Nenhuma (sem contorno CAPTCHA) | Leitura apenas | Submissões oficiais sempre humanas (HITL) |

> **Aviso:** Não assumimos disponibilidade de APIs oficiais privadas (Marvine, KwanzaControl, FinCore 360, Bella360, MercadoPro 360, bancos angolanos) sem confirmação documental.
