# Contratos Bidireccionais e Escopo Mínimo de Conectores — AE-C05

- **Schema de contrato:** `1.1.0-ae-c05`
- **Branch:** `feat/ae-c05-connectors-ai-human-control` (base `47986438938490d5c5baa3c1bce2d428ebb14aeb`)
- **Tipo de ambiente verificado:** `LOCAL_CONTRACT`
- **Estado de ambiente oficial externo (N4/N5):** `BLOQUEADO_SEM_CREDENCIAS_N4_N5`
- **Custo externo gasto:** **0,00 Kz**
- **Total de contratos prioritários publicados com `minimalScopes`:** **23**
- **Famílias Primavera cobertas:** **5** (`V6/V7`, `V8`, `V9`, `V10`, `Cegid Cloud`)

## Catálogo de Contratos com Escopo Mínimo (`minimalScopes`)
| Conector (`productKey`) | Nome | Versões | Auth | Nível | `minimalScopes` | Dependência Externa |
| --- | --- | --- | --- | --- | --- | --- |
| `contaai` | ContaAI (Integração Prioritária P0) | 1.0, API v1 (contrato) | `LOCAL_AGENT` | `N3` | `contaai.accounts.read, contaai.entries.propose, contaai.reports.read` | Acesso ao repositório/API externa ContaAI para validação N4. |
| `marvine_fiscal` | Marvine Suite Fiscal | API v1 (contrato) | `REST_TOKEN` | `N2` | `marvine.originals.read, marvine.entries.propose, marvine.bank.reconcile` | Acesso à API oficial e credenciais de sandbox Marvine Suite Fiscal. |
| `kwanzacontrol_erp` | KwanzaControl ERP | API v1 (contrato) | `REST_TOKEN` | `N2` | `kc.sales.read, kc.purchases.read, kc.treasury.read, kc.drafts.propose` | Endpoints oficiais versionados KwanzaControl ERP. |
| `finanprime` | Finanprime | 0.1 (contrato) | `REST_TOKEN` | `N2` | `finanprime.manifest.read, finanprime.export.read` | Contrato OpenAPI oficial Finanprime. |
| `fincore_360` | FinCore 360 | 0.1 (contrato) | `REST_TOKEN` | `N2` | `fincore.manifest.read, fincore.export.read` | Contrato OpenAPI oficial FinCore 360. |
| `bella360` | Bella360 | 0.1 (contrato) | `REST_TOKEN` | `N2` | `bella360.manifest.read, bella360.export.read` | Contrato OpenAPI oficial Bella360. |
| `mercadopro_360` | MercadoPro 360 | 0.1 (contrato) | `REST_TOKEN` | `N2` | `mercadopro.manifest.read, mercadopro.export.read` | Contrato OpenAPI oficial MercadoPro 360. |
| `socialflow` | Socialflow | 0.1 (contrato) | `OAUTH2` | `N1` | `socialflow.manifest.read, socialflow.drafts.export` | Acesso à API/repositório Socialflow. |
| `cegid_primavera_v6` | Cegid Primavera V6 | V6.x | `LOCAL_AGENT` | `N2` | `primavera.v6.export.read, primavera.v6.staging.import` | Instância local V6 + autorização. |
| `cegid_primavera_v7` | Cegid Primavera V7 | V7.0, V7.5 | `LOCAL_AGENT` | `N2` | `primavera.v7.saft.read, primavera.v7.staging.import` | Instância local V7 + autorização. |
| `cegid_primavera_v8` | Cegid Primavera V8 | V8.0, V8.15 | `SDK_LICENSED` | `N2` | `primavera.v8.sdk.read, primavera.v8.staging.import` | Licença SDK legado ou agente local V8. |
| `cegid_primavera_v9` | Cegid Primavera V9 | V9.0, V9.15, V9.25 | `SDK_LICENSED` | `N2` | `primavera.v9.sdk.read, primavera.v9.staging.import` | Licença SDK V9 ou agente local. |
| `cegid_primavera_v10` | Cegid Primavera V10 | V10.0, V10.00.10+ | `OAUTH2` | `N3` | `primavera.v10.entities.read, primavera.v10.saft.read, primavera.v10.staging.propose` | Licença WebAPI/SDK oficial para validação N4. |
| `cegid_primavera_cloud` | Cegid Primavera Cloud | Cloud SaaS | `OAUTH2` | `N1` | `primavera.cloud.entities.read, primavera.cloud.saft.read, primavera.cloud.staging.propose` | Tenant sandbox oficial Cegid Cloud. |
| `m365_graph` | Microsoft 365 (Suite) | Graph v1.0 | `OAUTH2` | `N2` | `Files.Read.Selected, Mail.Read, Calendars.Read` | App Entra ID e consentimento OAuth 2.0. |
| `google_workspace` | Google Workspace (Suite) | v1–v4 | `OAUTH2` | `N2` | `drive.readonly, gmail.readonly, calendar.readonly` | Projecto Google Cloud verificado + OAuth 2.0. |
| `whatsapp_business` | WhatsApp Business Platform | Cloud API v21 | `REST_TOKEN` | `N2` | `whatsapp.messages.read, whatsapp.templates.draft` | Credenciais oficiais Meta Cloud API. |
| `smtp_generic` | SMTP (Correio de Saída) | TLS/STARTTLS | `SMTP_IMAP_TLS` | `N2` | `smtp.draft.validate, smtp.tls.inspect` | Host/credenciais SMTP autorizadas. |
| `imap_generic` | IMAP (Correio de Entrada) | IMAPS | `SMTP_IMAP_TLS` | `N2` | `imap.messages.read` | Host/credenciais IMAP autorizadas. |
| `angola_banking_payments` | Bancos & Meios de Pagamento (Angola) | 1.0.0 | `FILE_IMPORT_EXPORT` | `ADAPTADOR_IMPLEMENTADO` | `bank.statements.import, bank.movements.reconcile, payments.test_adapter.prepare` | Sem APIs bancárias públicas assumidas; liquidação real desactivada (adaptador de testes). |
| `emis` | EMIS (Rede Multicaixa) | Referências / TPA | `REST_TOKEN` | `N1` | `emis.references.read, emis.settlements.reconcile` | Credenciação oficial EMIS / banco adquirente. |
| `multicaixa_express` | Multicaixa Express | Referências / Webhooks | `REST_TOKEN` | `N1` | `mcx.references.read, mcx.webhooks.verify` | Contrato comercial EMIS/GPO. |
| `pharmaprime` | PharmaPrime | 0.1.0 | `REST_TOKEN` | `INTERFACE_PREPARADA` | `pharmaprime.manifest.read, pharmaprime.export.read` | Aguarda contrato OpenAPI oficial do PharmaPrime. |

## Evidência de Reconciliação Bidireccional (`audit2` — Sessão Limpa)
- **Endpoint:** `POST /api/v1/universal-integrations/:productKey/reconcile-bidirectional`
- **Caso divergente (`contaai`):** `localCount=3`, `remoteCount=3`, `matched=1`, `missingLocal=1`, `missingRemote=1`, `amountMismatch=1`, `totalLocalCentimos=775000`, `totalRemoteCentimos=730000`, `netDeltaCentimos=-45000`, `environmentType=LOCAL_CONTRACT`, `officialExternalEnvStatus=BLOQUEADO_SEM_CREDENCIAS_N4_N5`.
- **Caso equilibrado (`cegid_primavera_v10`):** `matched=1`, `divergenceCount=0`, `netDeltaCentimos=0`, `balanced=true`, `environmentType=LOCAL_CONTRACT`, `officialExternalEnvStatus=BLOQUEADO_SEM_CREDENCIAS_N4_N5`.
- **Saldos/Efeitos na BD (Tenant A — Antes → Depois):** `executionsTotal: 2 → 4` (+2 reconciliações), `policyAuditsTotal: 5 → 9`, limites activos inalterados (`1000000` cêntimos), **Tenant B = 0 efeitos cross-tenant**.
