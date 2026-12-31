# Contratos Versionados de Conectores — AE-C04

- **Schema de contrato:** `1.0.0-ae-c04`
- **Commit de referência:** `50a4407f191a3bcb3e75e282a1667b24864fa751`
- **Total de contratos prioritários publicados:** **23**
- **Famílias Primavera cobertas:** **5** (`V6/V7`, `V8`, `V9`, `V10`, `Cegid Cloud`)

| Conector (`productKey`) | Nome | Fornecedor | Versões | Autenticação | Nível | Operações Permitidas | Dependência Externa |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `contaai` | ContaAI (Integração Prioritária P0) | Ecossistema Proprietário | 1.0, API v1 (contrato) | `LOCAL_AGENT` | `N3` | accounts.list, accounts.create, entries.propose, entries.validate_balance, entries.approve_and_post_test (+4) | Acesso ao repositório/API externa ContaAI para validação N4. |
| `marvine_fiscal` | Marvine Suite Fiscal | Marvine Angola | API v1 (contrato) | `REST_TOKEN` | `N2` | catalog.inspect, file.import_staging, file.export_structured, companies.read, users.verify (+11) | Acesso à API oficial e credenciais de sandbox Marvine Suite Fiscal. |
| `kwanzacontrol_erp` | KwanzaControl ERP | KwanzaControl | API v1 (contrato) | `REST_TOKEN` | `N2` | catalog.inspect, file.import_staging, file.export_structured, sales.read, purchases.read (+11) | Endpoints oficiais versionados KwanzaControl ERP. |
| `finanprime` | Finanprime | Ecossistema Proprietário | 0.1 (contrato) | `REST_TOKEN` | `N2` | catalog.inspect, file.import_staging, file.export_structured, contract.read_manifest, export.structured_json | Contrato OpenAPI oficial Finanprime. |
| `fincore_360` | FinCore 360 | Ecossistema Proprietário | 0.1 (contrato) | `REST_TOKEN` | `N2` | catalog.inspect, file.import_staging, file.export_structured, contract.read_manifest, export.structured_json | Contrato OpenAPI oficial FinCore 360. |
| `bella360` | Bella360 | Ecossistema Proprietário | 0.1 (contrato) | `REST_TOKEN` | `N2` | catalog.inspect, file.import_staging, file.export_structured, contract.read_manifest, export.structured_json | Contrato OpenAPI oficial Bella360. |
| `mercadopro_360` | MercadoPro 360 | Ecossistema Proprietário | 0.1 (contrato) | `REST_TOKEN` | `N2` | catalog.inspect, file.import_staging, file.export_structured, contract.read_manifest, export.structured_json | Contrato OpenAPI oficial MercadoPro 360. |
| `socialflow` | Socialflow | Ecossistema Proprietário | 0.1 (contrato) | `OAUTH2` | `N1` | catalog.inspect, file.import_staging, file.export_structured, contract.read_manifest, drafts.export | Acesso à API/repositório Socialflow. |
| `cegid_primavera_v6` | Cegid Primavera V6 | Cegid Primavera | V6.x | `LOCAL_AGENT` | `N2` | catalog.inspect, file.import_staging, file.export_structured | Instância local V6 + autorização. |
| `cegid_primavera_v7` | Cegid Primavera V7 | Cegid Primavera | V7.0, V7.5 | `LOCAL_AGENT` | `N2` | catalog.inspect, file.import_staging, file.export_structured | Instância local V7 + autorização. |
| `cegid_primavera_v8` | Cegid Primavera V8 | Cegid Primavera | V8.0, V8.15 | `SDK_LICENSED` | `N2` | catalog.inspect, file.import_staging, file.export_structured | Licença SDK legado ou agente local V8. |
| `cegid_primavera_v9` | Cegid Primavera V9 | Cegid Primavera | V9.0, V9.15, V9.25 | `SDK_LICENSED` | `N2` | catalog.inspect, file.import_staging, file.export_structured | Licença SDK V9 ou agente local. |
| `cegid_primavera_v10` | Cegid Primavera V10 | Cegid Primavera | V10.0, V10.00.10+ | `OAUTH2` | `N3` | catalog.inspect, file.import_staging, file.export_structured | Licença WebAPI/SDK oficial para validação N4. |
| `cegid_primavera_cloud` | Cegid Primavera Cloud | Cegid Primavera | Cloud SaaS | `OAUTH2` | `N1` | catalog.inspect, file.import_staging, file.export_structured | Tenant sandbox oficial Cegid Cloud. |
| `m365_graph` | Microsoft 365 (Suite) | Microsoft | Graph v1.0 | `OAUTH2` | `N2` | catalog.inspect, file.import_staging, file.export_structured, outlook.draft_email, outlook.list_messages (+10) | App Entra ID e consentimento OAuth 2.0. |
| `google_workspace` | Google Workspace (Suite) | Google | v1–v4 | `OAUTH2` | `N2` | catalog.inspect, file.import_staging, file.export_structured, gmail.search, gmail.prepare_reply (+10) | Projecto Google Cloud verificado + OAuth 2.0. |
| `whatsapp_business` | WhatsApp Business Platform | Meta | Cloud API v21 | `REST_TOKEN` | `N2` | catalog.inspect, file.import_staging, file.export_structured | Credenciais oficiais Meta Cloud API. |
| `smtp_generic` | SMTP (Correio de Saída) | RFC 5321 | TLS/STARTTLS | `SMTP_IMAP_TLS` | `N2` | catalog.inspect, file.import_staging, file.export_structured | Host/credenciais SMTP autorizadas. |
| `imap_generic` | IMAP (Correio de Entrada) | RFC 3501 | IMAPS | `SMTP_IMAP_TLS` | `N2` | catalog.inspect, file.import_staging, file.export_structured | Host/credenciais IMAP autorizadas. |
| `angola_banking_payments` | Bancos & Meios de Pagamento (Angola) | Multi-Banco / Adaptador Testes | 1.0.0 | `FILE_IMPORT_EXPORT` | `ADAPTADOR_IMPLEMENTADO` | statements.import_csv, statements.import_ofx, statements.import_excel, movements.classify, movements.reconcile (+3) | Sem APIs bancárias públicas assumidas; liquidação real desactivada (adaptador de testes). |
| `emis` | EMIS (Rede Multicaixa) | EMIS | Referências / TPA | `REST_TOKEN` | `N1` | catalog.inspect, file.import_staging, file.export_structured | Credenciação oficial EMIS / banco adquirente. |
| `multicaixa_express` | Multicaixa Express | EMIS | Referências / Webhooks | `REST_TOKEN` | `N1` | catalog.inspect, file.import_staging, file.export_structured | Contrato comercial EMIS/GPO. |
| `pharmaprime` | PharmaPrime | Ecossistema Parceiro | 0.1.0 | `REST_TOKEN` | `INTERFACE_PREPARADA` | contract.read_manifest, export.structured_json | Aguarda contrato OpenAPI oficial do PharmaPrime. |

## Garantias Transversais de Contrato
- **Idempotência obrigatória:** 1 execução `EXECUTED` por pedido aprovado (`conn_exec_<productKey>_<approvalId>`).
- **Isolamento multiempresa:** aprovação e execução validadas estritamente para o mesmo `tenantId` (`403 CROSS_TENANT_ACCESS_FORBIDDEN`).
- **Falhas ensaiadas localmente:** `EXPIRED_TOKEN` (`401`), `LATE_RESPONSE` (`504 RECONCILIATION_REQUIRED`), `UNAVAILABLE` (`503` fail-closed), `DUPLICATE` (`200 duplicatePrevented: true`).
- **Proibições fixas:** `direct_proprietary_db_write`, `raw_sql_write`, `real_external_submission_without_approval`, `real_funds_transfer_without_authorization`, `shell_exec`, `bypass_rls`.
