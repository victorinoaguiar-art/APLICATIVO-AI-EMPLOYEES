/**
 * Catálogo Universal de Integrações Empresariais (AE-C02 §§2–19)
 *
 * Arquitectura extensível via contratos versionados. Adicionar um novo programa
 * não exige reescrever o núcleo da plataforma (ver registerUniversalProduct).
 *
 * HONESTIDADE N0–N5:
 *   N0 — Produto identificado no catálogo
 *   N1 — Especificações técnicas confirmadas
 *   N2 — Conector/adaptador desenvolvido
 *   N3 — Testado localmente com dados simulados
 *   N4 — Validado em ambiente externo de homologação (EXIGE evidência externa)
 *   N5 — Validado operacionalmente com autorização (EXIGE evidência externa)
 *
 * Nenhum produto neste módulo declara N4 ou N5 sem evidência externa verificada.
 */

export type ValidationLevel = 'N0' | 'N1' | 'N2' | 'N3' | 'N4' | 'N5';
export type IntegrationPriority = 'P0' | 'P1' | 'P2' | 'P3';
export type IntegrationCategory =
  | 'ECOSYSTEM_OWN'
  | 'ERP_ACCOUNTING'
  | 'FINANCE_BI_OCR'
  | 'DATABASES'
  | 'BANKING_PAYMENTS'
  | 'PUBLIC_PORTALS_AO'
  | 'HR_PAYROLL'
  | 'PRODUCTIVITY_CLOUD'
  | 'COMMS_CRM_PM_ECOM_AUTO';

export type SupportedProtocol =
  | 'REST' | 'GraphQL' | 'SOAP' | 'SDK' | 'Webhook' | 'OAuth2' | 'OIDC'
  | 'ODBC' | 'JDBC' | 'SFTP' | 'CSV' | 'Excel' | 'XML' | 'JSON'
  | 'SAF-T' | 'OFX' | 'MT940' | 'CAMT.053' | 'OCR' | 'MCP'
  | 'LOCAL_AGENT' | 'ASSISTED_UI' | 'SMTP' | 'IMAP';

export interface UniversalProductCatalogEntry {
  productKey: string;
  name: string;
  vendor: string;
  category: IntegrationCategory;
  priority: IntegrationPriority;
  versions: string[];
  protocols: SupportedProtocol[];
  modules: string[];
  operationsAvailable: string[];
  operationsUnavailable: string[];
  licensingNotes: string;
  officialDocsNote: string;
  validationLevel: ValidationLevel;
  externalDependency: string;
  supportsLocalAgent?: boolean;
  isOwnEcosystem?: boolean;
}

export interface PrimaveraVersionFamily {
  familyKey: string;
  label: string;
  versions: string[];
  editionNotes: string;
  integrationMode: 'LEGACY_V6_V8_FILE_AGENT' | 'V9_V10_SDK_WEBAPI_AGENT' | 'CEGID_CLOUD_REST';
  supportsSdk: boolean;
  supportsWebApi: boolean;
  supportsLocalAgent: boolean;
  supportedModules: string[];
  fileFallbacks: SupportedProtocol[];
  licensingRequirements: string;
  testedLocallyOnly: boolean;
  untestedExternalWarning: string;
}

const ALL_PRIMAVERA_MODULES = [
  'Contabilidade', 'Compras', 'Vendas', 'Stocks', 'Facturação', 'Clientes',
  'Fornecedores', 'Tesouraria', 'Bancos', 'Contas Correntes', 'Recursos Humanos',
  'Salários', 'Imobilizado', 'Centros de Custos', 'Orçamentos', 'Relatórios', 'Obrigações Fiscais'
];

export const PRIMAVERA_MULTIVERSION_FAMILIES: PrimaveraVersionFamily[] = [
  {
    familyKey: 'primavera_v6_v7',
    label: 'Primavera V6 / V7 (Legado Desktop/SQL)',
    versions: ['V6.x', 'V7.0', 'V7.5'],
    editionNotes: 'Edições locais antigas (Express/Professional/Executive). Sem WebAPI moderna.',
    integrationMode: 'LEGACY_V6_V8_FILE_AGENT',
    supportsSdk: false,
    supportsWebApi: false,
    supportsLocalAgent: true,
    supportedModules: ['Contabilidade', 'Clientes', 'Fornecedores', 'Vendas', 'Compras', 'Stocks', 'Tesouraria', 'Contas Correntes'],
    fileFallbacks: ['CSV', 'Excel', 'XML', 'SAF-T'],
    licensingRequirements: 'Exportações oficiais ou agente local de leitura autorizada. Nunca escrever em tabelas proprietárias.',
    testedLocallyOnly: true,
    untestedExternalWarning: 'Sem instância externa V6/V7 neste ambiente — compatibilidade limitada a contratos e ficheiros até homologação.'
  },
  {
    familyKey: 'primavera_v8',
    label: 'Primavera V8 (On-Premise)',
    versions: ['V8.0', 'V8.15'],
    editionNotes: 'Edições locais empresariais; integração via SDK licenciado legado ou ficheiros estruturados.',
    integrationMode: 'LEGACY_V6_V8_FILE_AGENT',
    supportsSdk: true,
    supportsWebApi: false,
    supportsLocalAgent: true,
    supportedModules: ALL_PRIMAVERA_MODULES.slice(0, 14),
    fileFallbacks: ['CSV', 'Excel', 'XML', 'SAF-T'],
    licensingRequirements: 'Requer licença de extensibilidade/SDK e agente local controlado.',
    testedLocallyOnly: true,
    untestedExternalWarning: 'Sem licença/instância externa V8 neste ambiente.'
  },
  {
    familyKey: 'primavera_v9',
    label: 'Primavera V9 (On-Premise)',
    versions: ['V9.0', 'V9.15', 'V9.25'],
    editionNotes: 'Amplamente instalada em PMEs em Angola. Suporta SDK oficial e exportações SAF-T (AO).',
    integrationMode: 'V9_V10_SDK_WEBAPI_AGENT',
    supportsSdk: true,
    supportsWebApi: false,
    supportsLocalAgent: true,
    supportedModules: ALL_PRIMAVERA_MODULES,
    fileFallbacks: ['CSV', 'Excel', 'XML', 'SAF-T'],
    licensingRequirements: 'Requer SDK oficial licenciado ou agente local seguro.',
    testedLocallyOnly: true,
    untestedExternalWarning: 'Aguarda ambiente de homologação externo Primavera V9.'
  },
  {
    familyKey: 'primavera_v10',
    label: 'Primavera V10 (On-Premise / WebAPI)',
    versions: ['V10.0', 'V10.00.10+'],
    editionNotes: 'Suporta WebAPI oficial (OAuth2), SDK licenciado e SAF-T (AO).',
    integrationMode: 'V9_V10_SDK_WEBAPI_AGENT',
    supportsSdk: true,
    supportsWebApi: true,
    supportsLocalAgent: true,
    supportedModules: ALL_PRIMAVERA_MODULES,
    fileFallbacks: ['CSV', 'Excel', 'XML', 'SAF-T', 'JSON'],
    licensingRequirements: 'Licença WebAPI/SDK Cegid Primavera activa e credenciais de serviço por empresa.',
    testedLocallyOnly: true,
    untestedExternalWarning: 'Staging e descoberta testados localmente; validação externa N4 pendente de licença/sandbox.'
  },
  {
    familyKey: 'cegid_primavera_cloud',
    label: 'Cegid Primavera Cloud (Jasmin / ERP Cloud)',
    versions: ['Cloud / SaaS Actual'],
    editionNotes: 'Plataforma cloud com REST API oficial e OAuth 2.0 (conforme plano/país).',
    integrationMode: 'CEGID_CLOUD_REST',
    supportsSdk: false,
    supportsWebApi: true,
    supportsLocalAgent: false,
    supportedModules: ['Contabilidade', 'Compras', 'Vendas', 'Stocks', 'Facturação', 'Clientes', 'Fornecedores', 'Tesouraria', 'Bancos', 'Relatórios', 'Obrigações Fiscais'],
    fileFallbacks: ['CSV', 'Excel', 'JSON', 'SAF-T'],
    licensingRequirements: 'Subscrição Cegid Cloud com acesso API e credenciais OAuth 2.0.',
    testedLocallyOnly: true,
    untestedExternalWarning: 'Aguarda tenant sandbox oficial Cegid Primavera Cloud.'
  }
];

function mk(
  productKey: string,
  name: string,
  vendor: string,
  category: IntegrationCategory,
  priority: IntegrationPriority,
  versions: string[],
  protocols: SupportedProtocol[],
  validationLevel: ValidationLevel,
  externalDependency: string,
  extra: Partial<UniversalProductCatalogEntry> = {}
): UniversalProductCatalogEntry {
  return {
    productKey,
    name,
    vendor,
    category,
    priority,
    versions,
    protocols,
    modules: extra.modules || ['Consulta', 'Importação', 'Exportação', 'Auditoria'],
    operationsAvailable: extra.operationsAvailable || ['catalog.inspect', 'file.import_staging', 'file.export_structured'],
    operationsUnavailable: extra.operationsUnavailable || ['direct_proprietary_db_write', 'real_external_submission_without_approval'],
    licensingNotes: extra.licensingNotes || 'Conforme licenciamento oficial do fornecedor.',
    officialDocsNote: extra.officialDocsNote || 'Consultar documentação oficial actualizada do fornecedor.',
    validationLevel,
    externalDependency,
    supportsLocalAgent: extra.supportsLocalAgent ?? protocols.includes('LOCAL_AGENT'),
    isOwnEcosystem: extra.isOwnEcosystem ?? (category === 'ECOSYSTEM_OWN')
  };
}

const BASE_CATALOG: UniversalProductCatalogEntry[] = [
  // ================= 1. ECOSSISTEMA PRÓPRIO (14 apps) =================
  mk('contaai', 'ContaAI (Integração Prioritária P0)', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P0', ['1.0', 'API v1 (contrato)'], ['REST', 'JSON', 'CSV', 'Excel', 'SAF-T', 'LOCAL_AGENT'], 'N3', 'Acesso ao repositório/API externa ContaAI para validação N4.', {
    modules: ['Plano de Contas', 'Contas e Subcontas', 'Recepção Documental', 'Classificação', 'Propostas de Lançamentos', 'Validação D/C', 'Terceiros', 'Clientes', 'Fornecedores', 'Diários', 'Reconciliações Bancárias', 'Extractos', 'Balancete', 'Balanço', 'Demonstração de Resultados', 'Fluxos de Caixa', 'Imobilizado', 'Inventários', 'Centros de Custos', 'Apuramentos', 'Relatórios Fiscais', 'Aprovações', 'Auditoria'],
    operationsAvailable: ['accounts.list', 'accounts.create', 'entries.propose', 'entries.validate_balance', 'entries.approve_and_post_test', 'reports.trial_balance', 'reports.balance_sheet', 'reports.pnl', 'reports.cash_flow']
  }),
  mk('marvine_fiscal', 'Marvine Suite Fiscal', 'Marvine Angola', 'ECOSYSTEM_OWN', 'P0', ['API v1 (contrato)'], ['REST', 'JSON', 'SAF-T', 'CSV'], 'N2', 'Acesso à API oficial e credenciais de sandbox Marvine Suite Fiscal.'),
  mk('kwanzacontrol_erp', 'KwanzaControl ERP', 'KwanzaControl', 'ECOSYSTEM_OWN', 'P0', ['API v1 (contrato)'], ['REST', 'JSON', 'CSV', 'Excel'], 'N2', 'Endpoints oficiais versionados KwanzaControl ERP.'),
  mk('fincore_360', 'FinCore 360', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P0', ['0.1 (contrato)'], ['REST', 'JSON', 'CSV'], 'N2', 'Contrato OpenAPI oficial FinCore 360.'),
  mk('finlar_360', 'FinLar 360', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'JSON'], 'N1', 'Acesso ao repositório/API FinLar 360.'),
  mk('finanprime', 'Finanprime', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'JSON'], 'N2', 'Contrato OpenAPI oficial Finanprime.'),
  mk('gestao_custos_app', 'Aplicativo de Gestão de Custos', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'JSON', 'Excel', 'CSV'], 'N1', 'Acesso à API/esquema de dados do Aplicativo de Gestão de Custos.'),
  mk('marvine_platform', 'Marvine Platform', 'Marvine Angola', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'JSON', 'Webhook'], 'N1', 'Acesso autorizado à Marvine Platform.'),
  mk('bella360', 'Bella360', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'JSON'], 'N2', 'Contrato OpenAPI oficial Bella360.'),
  mk('mercadopro_360', 'MercadoPro 360', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'JSON'], 'N2', 'Contrato OpenAPI oficial MercadoPro 360.'),
  mk('socialflow', 'Socialflow', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'Webhook', 'JSON'], 'N1', 'Acesso à API/repositório Socialflow.'),
  mk('obras_publicas_tracker', 'Obras Públicas Tracker', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'JSON', 'Excel'], 'N1', 'Acesso à API Obras Públicas Tracker.'),
  mk('nexus_platform', 'Nexus Platform', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'Webhook', 'JSON'], 'N1', 'Acesso à API Nexus Platform.'),
  mk('processador_salarios_eco', 'Processador de Salários (Ecossistema)', 'Ecossistema Proprietário', 'ECOSYSTEM_OWN', 'P1', ['0.1 (contrato)'], ['REST', 'Excel', 'CSV', 'JSON'], 'N1', 'Acesso à API do Processador de Salários.'),

  // ================= 2. ERP E CONTABILIDADE (49 entradas incl. Primavera multiversão) =================
  mk('cegid_primavera_v6', 'Cegid Primavera V6', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P0', ['V6.x'], ['CSV', 'Excel', 'XML', 'LOCAL_AGENT'], 'N2', 'Instância local V6 + autorização.', { supportsLocalAgent: true }),
  mk('cegid_primavera_v7', 'Cegid Primavera V7', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P0', ['V7.0', 'V7.5'], ['CSV', 'Excel', 'XML', 'SAF-T', 'LOCAL_AGENT'], 'N2', 'Instância local V7 + autorização.', { supportsLocalAgent: true }),
  mk('cegid_primavera_v8', 'Cegid Primavera V8', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P0', ['V8.0', 'V8.15'], ['SDK', 'CSV', 'Excel', 'XML', 'SAF-T', 'LOCAL_AGENT'], 'N2', 'Licença SDK legado ou agente local V8.', { supportsLocalAgent: true }),
  mk('cegid_primavera_v9', 'Cegid Primavera V9', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P0', ['V9.0', 'V9.15', 'V9.25'], ['SDK', 'CSV', 'Excel', 'XML', 'SAF-T', 'LOCAL_AGENT'], 'N2', 'Licença SDK V9 ou agente local.', { supportsLocalAgent: true }),
  mk('cegid_primavera_v10', 'Cegid Primavera V10', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P0', ['V10.0', 'V10.00.10+'], ['REST', 'OAuth2', 'SDK', 'CSV', 'Excel', 'XML', 'SAF-T', 'JSON', 'LOCAL_AGENT'], 'N3', 'Licença WebAPI/SDK oficial para validação N4.', { supportsLocalAgent: true }),
  mk('cegid_primavera_cloud', 'Cegid Primavera Cloud', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P0', ['Cloud SaaS'], ['REST', 'OAuth2', 'JSON', 'CSV', 'SAF-T'], 'N1', 'Tenant sandbox oficial Cegid Cloud.'),
  mk('primavera_express', 'Primavera Express', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P2', ['Express'], ['CSV', 'Excel', 'SAF-T', 'LOCAL_AGENT'], 'N1', 'Exportação SAF-T/CSV ou agente local.', { supportsLocalAgent: true }),
  mk('cegid_phc', 'Cegid PHC CS / FX', 'Cegid PHC', 'ERP_ACCOUNTING', 'P2', ['CS v2024', 'FX Cloud'], ['REST', 'OAuth2', 'CSV', 'Excel', 'SAF-T', 'LOCAL_AGENT'], 'N1', 'Licença PHC WebService/API.'),
  mk('eticadata', 'Eticadata ERP', 'Eticadata', 'ERP_ACCOUNTING', 'P2', ['V19', 'V20+'], ['REST', 'SDK', 'CSV', 'SAF-T', 'LOCAL_AGENT'], 'N1', 'Licença SDK/API Eticadata.'),
  mk('sage_50', 'Sage 50', 'Sage', 'ERP_ACCOUNTING', 'P2', ['50c / Desktop'], ['REST', 'CSV', 'Excel', 'SAF-T', 'LOCAL_AGENT'], 'N1', 'API/SDK Sage 50.'),
  mk('sage_100', 'Sage 100', 'Sage', 'ERP_ACCOUNTING', 'P2', ['100c'], ['REST', 'CSV', 'Excel', 'SAF-T', 'LOCAL_AGENT'], 'N1', 'WebAPI/SDK Sage 100.'),
  mk('sage_200', 'Sage 200', 'Sage', 'ERP_ACCOUNTING', 'P2', ['200c / Standard'], ['REST', 'OAuth2', 'CSV', 'Excel', 'SAF-T'], 'N1', 'Credenciais OAuth Sage 200.'),
  mk('sage_x3', 'Sage X3', 'Sage', 'ERP_ACCOUNTING', 'P2', ['V12'], ['REST', 'GraphQL', 'SOAP', 'JSON'], 'N1', 'Endpoint Sage X3 + licença.'),
  mk('sage_intacct', 'Sage Intacct', 'Sage', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'XML', 'JSON', 'OAuth2'], 'N1', 'Web Services credentials Sage Intacct.'),
  mk('sage_pastel', 'Sage Pastel', 'Sage', 'ERP_ACCOUNTING', 'P2', ['Partner', 'Xpress'], ['SDK', 'CSV', 'Excel', 'LOCAL_AGENT'], 'N1', 'SDK/agente local Sage Pastel.'),
  mk('sap_b1', 'SAP Business One', 'SAP', 'ERP_ACCOUNTING', 'P2', ['9.3', '10.0'], ['REST', 'ODBC', 'JSON', 'LOCAL_AGENT'], 'N1', 'Service Layer REST + licença SAP B1.'),
  mk('sap_ecc', 'SAP ECC', 'SAP', 'ERP_ACCOUNTING', 'P2', ['6.0'], ['SOAP', 'REST', 'CSV', 'XML'], 'N0', 'RFC/OData Gateway autorizado.'),
  mk('sap_s4hana', 'SAP S/4HANA', 'SAP', 'ERP_ACCOUNTING', 'P2', ['Cloud', 'On-Prem'], ['REST', 'OAuth2', 'JSON', 'SOAP'], 'N1', 'OData APIs e tenant sandbox SAP.'),
  mk('ms_d365_finance', 'Microsoft Dynamics 365 Finance', 'Microsoft', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N1', 'App Entra ID + licença D365 Finance.'),
  mk('ms_business_central', 'Microsoft Dynamics 365 Business Central', 'Microsoft', 'ERP_ACCOUNTING', 'P2', ['Cloud', 'On-Prem'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N1', 'Tenant sandbox Business Central.'),
  mk('ms_dynamics_nav', 'Microsoft Dynamics NAV', 'Microsoft', 'ERP_ACCOUNTING', 'P2', ['2016–2018'], ['SOAP', 'REST', 'CSV', 'LOCAL_AGENT'], 'N0', 'Web Services NAV.'),
  mk('ms_dynamics_ax', 'Microsoft Dynamics AX', 'Microsoft', 'ERP_ACCOUNTING', 'P2', ['2012 R3'], ['SOAP', 'CSV', 'XML', 'LOCAL_AGENT'], 'N0', 'AIF/OData AX.'),
  mk('oracle_netsuite', 'Oracle NetSuite', 'Oracle', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'SOAP', 'OAuth2', 'JSON'], 'N1', 'Token-based auth / sandbox NetSuite.'),
  mk('oracle_fusion_erp', 'Oracle Fusion Cloud ERP', 'Oracle', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'SOAP', 'OAuth2', 'JSON'], 'N0', 'Credenciais REST Oracle Cloud.'),
  mk('oracle_ebs', 'Oracle E-Business Suite', 'Oracle', 'ERP_ACCOUNTING', 'P2', ['12.2'], ['REST', 'SOAP', 'XML', 'JDBC'], 'N0', 'Gateway ISG autorizado.'),
  mk('quickbooks', 'QuickBooks Online', 'Intuit', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N1', 'App Intuit Developer OAuth 2.0.'),
  mk('xero', 'Xero', 'Xero', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N1', 'App Xero OAuth 2.0.'),
  mk('freshbooks', 'FreshBooks', 'FreshBooks', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'OAuth 2.0 FreshBooks.'),
  mk('wave', 'Wave Accounting', 'Wave', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['GraphQL', 'OAuth2', 'JSON'], 'N0', 'GraphQL token Wave.'),
  mk('zoho_books', 'Zoho Books', 'Zoho', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N1', 'OAuth 2.0 Zoho Books.'),
  mk('tallyprime', 'TallyPrime', 'Tally Solutions', 'ERP_ACCOUNTING', 'P2', ['4.x', '5.x'], ['XML', 'CSV', 'LOCAL_AGENT'], 'N0', 'Agente local HTTP/XML Tally.'),
  mk('odoo', 'Odoo ERP', 'Odoo', 'ERP_ACCOUNTING', 'P2', ['16', '17', '18'], ['REST', 'XML', 'JSON', 'CSV'], 'N1', 'API key JSON-RPC/REST Odoo.'),
  mk('erpnext', 'ERPNext', 'Frappe', 'ERP_ACCOUNTING', 'P2', ['14', '15'], ['REST', 'Webhook', 'JSON'], 'N1', 'API key/secret ERPNext.'),
  mk('dolibarr', 'Dolibarr', 'Dolibarr', 'ERP_ACCOUNTING', 'P2', ['19', '20'], ['REST', 'JSON', 'CSV'], 'N1', 'DOLAPIKEY Dolibarr.'),
  mk('tryton', 'Tryton', 'Tryton', 'ERP_ACCOUNTING', 'P2', ['7.x'], ['JSON', 'CSV'], 'N0', 'Credenciais RPC Tryton.'),
  mk('idempiere', 'iDempiere', 'iDempiere', 'ERP_ACCOUNTING', 'P2', ['11', '12'], ['REST', 'SOAP', 'JSON'], 'N0', 'API REST iDempiere.'),
  mk('infor', 'Infor CloudSuite', 'Infor', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'ION API Infor.'),
  mk('epicor', 'Epicor Kinetic', 'Epicor', 'ERP_ACCOUNTING', 'P2', ['Cloud', 'On-Prem'], ['REST', 'OAuth2', 'JSON'], 'N0', 'API key Epicor Kinetic.'),
  mk('acumatica', 'Acumatica', 'Acumatica', 'ERP_ACCOUNTING', 'P2', ['2024 R1+'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'OAuth 2.0 Acumatica.'),
  mk('ifs', 'IFS Cloud', 'IFS', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'OData/OAuth2 IFS.'),
  mk('moloni', 'Moloni', 'Moloni', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'SAF-T', 'JSON'], 'N1', 'App OAuth2 Moloni.'),
  mk('invoicexpress', 'InvoiceXpress', 'InvoiceXpress', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'JSON', 'SAF-T'], 'N1', 'API key InvoiceXpress.'),
  mk('vendus', 'Vendus', 'Vendus', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'JSON', 'SAF-T'], 'N0', 'API key Vendus.'),
  mk('jasmin', 'Jasmin (Cegid)', 'Cegid Primavera', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON', 'SAF-T'], 'N1', 'Client ID/Secret Jasmin.'),
  mk('totvs', 'TOTVS Protheus', 'TOTVS', 'ERP_ACCOUNTING', 'P2', ['12.x'], ['REST', 'SOAP', 'JSON'], 'N0', 'API REST TOTVS.'),
  mk('omie', 'Omie ERP', 'Omie', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'JSON', 'Webhook'], 'N0', 'App Key/Secret Omie.'),
  mk('conta_azul', 'Conta Azul', 'Conta Azul', 'ERP_ACCOUNTING', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'OAuth2 Conta Azul.'),
  mk('bling', 'Bling ERP', 'Bling', 'ERP_ACCOUNTING', 'P2', ['API v3'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'OAuth2 Bling v3.'),
  mk('alterdata', 'Alterdata', 'Alterdata', 'ERP_ACCOUNTING', 'P2', ['Cloud', 'Desktop'], ['REST', 'CSV', 'LOCAL_AGENT'], 'N0', 'API/exportação Alterdata.'),
  mk('facturafacil_agt', 'Software Certificado AGT (Referência SAF-T AO)', 'Ecossistema AGT', 'ERP_ACCOUNTING', 'P1', ['SAF-T AO 1.01_01'], ['SAF-T', 'XML', 'CSV'], 'N2', 'Lista oficial actualizada AGT e ficheiro SAF-T (AO) do cliente.'),

  // ================= 3. APLICATIVOS FINANCEIROS E BI (23) =================
  mk('ms_excel', 'Microsoft Excel', 'Microsoft', 'FINANCE_BI_OCR', 'P0', ['365', '2019–2024'], ['Excel', 'CSV', 'OAuth2', 'REST'], 'N3', 'OAuth Graph para OneDrive/SharePoint (local OOXML já validado).'),
  mk('google_sheets', 'Google Sheets', 'Google', 'FINANCE_BI_OCR', 'P1', ['API v4'], ['REST', 'OAuth2', 'Excel', 'CSV'], 'N2', 'OAuth 2.0 Google Cloud.'),
  mk('libreoffice_calc', 'LibreOffice Calc', 'The Document Foundation', 'FINANCE_BI_OCR', 'P1', ['7.x', '24.x'], ['Excel', 'CSV', 'LOCAL_AGENT'], 'N1', 'Conversão/agente local LibreOffice.'),
  mk('power_bi', 'Power BI', 'Microsoft', 'FINANCE_BI_OCR', 'P1', ['Cloud', 'Desktop'], ['REST', 'OAuth2', 'JSON'], 'N1', 'Workspace Power BI + Entra ID.'),
  mk('tableau', 'Tableau', 'Salesforce', 'FINANCE_BI_OCR', 'P2', ['Cloud', 'Server'], ['REST', 'JSON', 'CSV'], 'N0', 'PAT Tableau.'),
  mk('looker_studio', 'Looker Studio', 'Google', 'FINANCE_BI_OCR', 'P2', ['Cloud'], ['REST', 'OAuth2', 'CSV'], 'N0', 'Conector Google Cloud.'),
  mk('qlik_sense', 'Qlik Sense', 'Qlik', 'FINANCE_BI_OCR', 'P2', ['Cloud', 'Enterprise'], ['REST', 'JSON'], 'N0', 'API Key Qlik.'),
  mk('anaplan', 'Anaplan', 'Anaplan', 'FINANCE_BI_OCR', 'P3', ['Cloud'], ['REST', 'OAuth2', 'CSV'], 'N0', 'OAuth Anaplan.'),
  mk('workday_adaptive', 'Workday Adaptive Planning', 'Workday', 'FINANCE_BI_OCR', 'P3', ['Cloud'], ['REST', 'XML', 'CSV'], 'N0', 'API Workday Adaptive.'),
  mk('oracle_epm', 'Oracle EPM', 'Oracle', 'FINANCE_BI_OCR', 'P3', ['Cloud'], ['REST', 'JSON', 'CSV'], 'N0', 'API Oracle EPM.'),
  mk('planful', 'Planful', 'Planful', 'FINANCE_BI_OCR', 'P3', ['Cloud'], ['REST', 'CSV'], 'N0', 'API Planful.'),
  mk('sap_concur', 'SAP Concur', 'SAP', 'FINANCE_BI_OCR', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'OAuth Concur.'),
  mk('expensify', 'Expensify', 'Expensify', 'FINANCE_BI_OCR', 'P2', ['Cloud'], ['REST', 'CSV', 'JSON'], 'N0', 'API Expensify.'),
  mk('zoho_expense', 'Zoho Expense', 'Zoho', 'FINANCE_BI_OCR', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'OAuth Zoho Expense.'),
  mk('pleo', 'Pleo', 'Pleo', 'FINANCE_BI_OCR', 'P3', ['Cloud'], ['REST', 'Webhook', 'JSON'], 'N0', 'API Pleo.'),
  mk('kyriba', 'Kyriba', 'Kyriba', 'FINANCE_BI_OCR', 'P3', ['Cloud'], ['REST', 'OAuth2', 'MT940', 'CAMT.053'], 'N0', 'Credenciais Kyriba.'),
  mk('sap_treasury', 'SAP Treasury', 'SAP', 'FINANCE_BI_OCR', 'P3', ['S/4HANA'], ['REST', 'MT940', 'CAMT.053'], 'N0', 'Gateway SAP Treasury.'),
  mk('caseware', 'Caseware Working Papers / Cloud', 'Caseware', 'FINANCE_BI_OCR', 'P2', ['Cloud', 'Desktop'], ['CSV', 'Excel', 'JSON'], 'N0', 'Exportação/API Caseware.'),
  mk('idea_audit', 'Caseware IDEA', 'Caseware', 'FINANCE_BI_OCR', 'P2', ['12.x'], ['CSV', 'Excel', 'LOCAL_AGENT'], 'N0', 'Exportação estruturada IDEA.'),
  mk('acl_analytics', 'Diligent ACL Analytics', 'Diligent', 'FINANCE_BI_OCR', 'P2', ['Desktop', 'Cloud'], ['CSV', 'Excel', 'REST'], 'N0', 'Exportação/API ACL.'),
  mk('dext', 'Dext Prepare', 'Dext', 'FINANCE_BI_OCR', 'P2', ['Cloud'], ['OCR', 'CSV', 'REST'], 'N0', 'API/exportação Dext.'),
  mk('hubdoc', 'Hubdoc', 'Xero', 'FINANCE_BI_OCR', 'P2', ['Cloud'], ['OCR', 'CSV', 'JSON'], 'N0', 'Integração Xero/Hubdoc.'),
  mk('abbyy', 'ABBYY FlexiCapture / Vantage', 'ABBYY', 'FINANCE_BI_OCR', 'P2', ['Cloud', 'On-Prem'], ['OCR', 'REST', 'JSON', 'XML'], 'N0', 'API ABBYY.'),

  // ================= 4. BASES DE DADOS (9) =================
  mk('postgresql', 'PostgreSQL', 'PostgreSQL Global', 'DATABASES', 'P0', ['14', '15', '16', '17'], ['ODBC', 'JDBC', 'LOCAL_AGENT'], 'N3', 'Credencial read-only externa quando ligado a BD de cliente.'),
  mk('sql_server', 'Microsoft SQL Server', 'Microsoft', 'DATABASES', 'P1', ['2017–2022'], ['ODBC', 'JDBC', 'LOCAL_AGENT'], 'N1', 'Credencial read-only + agente local.'),
  mk('mysql', 'MySQL', 'Oracle', 'DATABASES', 'P2', ['8.0', '8.4'], ['ODBC', 'JDBC', 'LOCAL_AGENT'], 'N1', 'Credencial read-only.'),
  mk('mariadb', 'MariaDB', 'MariaDB Foundation', 'DATABASES', 'P2', ['10.11', '11.x'], ['ODBC', 'JDBC', 'LOCAL_AGENT'], 'N1', 'Credencial read-only.'),
  mk('oracle_db', 'Oracle Database', 'Oracle', 'DATABASES', 'P2', ['19c', '23ai'], ['ODBC', 'JDBC', 'LOCAL_AGENT'], 'N0', 'Instant Client + vista read-only.'),
  mk('sqlite', 'SQLite', 'SQLite Consortium', 'DATABASES', 'P2', ['3.x'], ['LOCAL_AGENT', 'CSV'], 'N2', 'Apenas leitura via agente local autorizado.'),
  mk('firebird', 'Firebird', 'Firebird Project', 'DATABASES', 'P2', ['3.0', '4.0', '5.0'], ['ODBC', 'JDBC', 'LOCAL_AGENT'], 'N0', 'Driver ODBC/agente local read-only.'),
  mk('supabase', 'Supabase', 'Supabase', 'DATABASES', 'P2', ['Cloud / Self-hosted'], ['REST', 'OAuth2', 'ODBC', 'JSON'], 'N1', 'Project URL + chave com RLS estrito.'),
  mk('firebase_firestore', 'Firebase / Firestore', 'Google', 'DATABASES', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'Service account com privilégio mínimo.'),

  // ================= 5. BANCOS E MEIOS DE PAGAMENTO (19) =================
  mk('bank_bai', 'BAI — Banco Angolano de Investimentos', 'BAI', 'BANKING_PAYMENTS', 'P0', ['Extractos / Corporate'], ['CSV', 'OFX', 'MT940', 'CAMT.053', 'Excel'], 'N3', 'API corporativa privada (sem API pública assumida; importadores validados localmente).'),
  mk('bank_bfa', 'BFA — Banco de Fomento Angola', 'BFA', 'BANKING_PAYMENTS', 'P0', ['Extractos / Corporate'], ['CSV', 'OFX', 'MT940', 'CAMT.053', 'Excel'], 'N3', 'API corporativa privada.'),
  mk('bank_bic', 'Banco BIC', 'Banco BIC', 'BANKING_PAYMENTS', 'P1', ['Extractos'], ['CSV', 'OFX', 'MT940', 'Excel'], 'N3', 'API corporativa privada.'),
  mk('bank_atlantico', 'Banco Millennium Atlântico', 'Atlântico', 'BANKING_PAYMENTS', 'P1', ['Extractos'], ['CSV', 'OFX', 'MT940', 'CAMT.053', 'Excel'], 'N3', 'API corporativa privada.'),
  mk('bank_sol', 'Banco Sol', 'Banco Sol', 'BANKING_PAYMENTS', 'P2', ['Extractos'], ['CSV', 'OFX', 'Excel'], 'N2', 'API corporativa privada.'),
  mk('bank_economico', 'Banco Económico', 'Banco Económico', 'BANKING_PAYMENTS', 'P2', ['Extractos'], ['CSV', 'OFX', 'Excel'], 'N2', 'API corporativa privada.'),
  mk('bank_keve', 'Banco Keve', 'Banco Keve', 'BANKING_PAYMENTS', 'P2', ['Extractos'], ['CSV', 'OFX', 'Excel'], 'N2', 'API corporativa privada.'),
  mk('bank_yetu', 'Banco Yetu', 'Banco Yetu', 'BANKING_PAYMENTS', 'P2', ['Extractos'], ['CSV', 'OFX', 'Excel'], 'N2', 'API corporativa privada.'),
  mk('bank_bcga', 'Banco Caixa Geral Angola', 'BCGA', 'BANKING_PAYMENTS', 'P2', ['Extractos'], ['CSV', 'OFX', 'MT940', 'Excel'], 'N2', 'API corporativa privada.'),
  mk('bank_standard_ao', 'Standard Bank Angola', 'Standard Bank', 'BANKING_PAYMENTS', 'P1', ['Corporate / Host-to-Host'], ['CSV', 'OFX', 'MT940', 'CAMT.053', 'SFTP'], 'N3', 'Contrato Host-to-Host / SFTP oficial.'),
  mk('emis', 'EMIS (Rede Multicaixa)', 'EMIS', 'BANKING_PAYMENTS', 'P1', ['Referências / TPA'], ['CSV', 'XML', 'REST'], 'N1', 'Credenciação oficial EMIS / banco adquirente.'),
  mk('multicaixa_express', 'Multicaixa Express', 'EMIS', 'BANKING_PAYMENTS', 'P1', ['Referências / Webhooks'], ['REST', 'Webhook', 'JSON'], 'N1', 'Contrato comercial EMIS/GPO.'),
  mk('stripe', 'Stripe', 'Stripe', 'BANKING_PAYMENTS', 'P2', ['API v2024'], ['REST', 'Webhook', 'OAuth2', 'JSON'], 'N1', 'Conta Stripe e chaves sandbox.'),
  mk('paypal', 'PayPal', 'PayPal', 'BANKING_PAYMENTS', 'P2', ['REST v2'], ['REST', 'Webhook', 'OAuth2', 'JSON'], 'N1', 'Client ID/Secret sandbox PayPal.'),
  mk('wise', 'Wise Business', 'Wise', 'BANKING_PAYMENTS', 'P2', ['v3'], ['REST', 'Webhook', 'JSON'], 'N0', 'Token Wise Business.'),
  mk('payoneer', 'Payoneer', 'Payoneer', 'BANKING_PAYMENTS', 'P2', ['API'], ['REST', 'OAuth2', 'JSON'], 'N0', 'Contrato Payoneer API.'),
  mk('revolut_business', 'Revolut Business', 'Revolut', 'BANKING_PAYMENTS', 'P2', ['v1'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'Certificado API Revolut Business.'),
  mk('flutterwave', 'Flutterwave', 'Flutterwave', 'BANKING_PAYMENTS', 'P2', ['v3'], ['REST', 'Webhook', 'JSON'], 'N0', 'Chave sandbox Flutterwave.'),
  mk('paystack', 'Paystack', 'Paystack', 'BANKING_PAYMENTS', 'P2', ['v1'], ['REST', 'Webhook', 'JSON'], 'N0', 'Chave sandbox Paystack.'),

  // ================= 6. PORTAIS PÚBLICOS ANGOLA (10) =================
  mk('portal_agt', 'AGT — Administração Geral Tributária', 'Governo de Angola / AGT', 'PUBLIC_PORTALS_AO', 'P1', ['SAF-T / FE'], ['SAF-T', 'XML', 'JSON', 'ASSISTED_UI'], 'N2', 'Credenciais oficiais e autorização do contribuinte.'),
  mk('portal_contribuinte', 'Portal do Contribuinte', 'AGT', 'PUBLIC_PORTALS_AO', 'P1', ['Web'], ['XML', 'PDF' as SupportedProtocol, 'ASSISTED_UI'].filter(x => x !== ('PDF' as SupportedProtocol)), 'N1', 'Autenticação pessoal/MFA do contribuinte (nunca contornar).'),
  mk('portal_inss', 'INSS — Instituto Nacional de Segurança Social', 'INSS Angola', 'PUBLIC_PORTALS_AO', 'P1', ['Web / Folha'], ['CSV', 'Excel', 'ASSISTED_UI'], 'N1', 'Submissão exige validação humana autenticada.'),
  mk('portal_gue', 'Guiché Único da Empresa (GUE)', 'GUE Angola', 'PUBLIC_PORTALS_AO', 'P2', ['Web'], ['ASSISTED_UI'], 'N0', 'Sem API pública documentada.'),
  mk('portal_sepe', 'SEPE — Serviços Públicos Electrónicos', 'Governo de Angola', 'PUBLIC_PORTALS_AO', 'P2', ['Web'], ['ASSISTED_UI'], 'N0', 'Sem API pública documentada.'),
  mk('portal_bna', 'BNA — Banco Nacional de Angola', 'BNA', 'PUBLIC_PORTALS_AO', 'P1', ['Câmbios / Normativos'], ['REST', 'JSON', 'CSV'], 'N1', 'Consulta pública de taxas e avisos.'),
  mk('portal_ine', 'INE — Instituto Nacional de Estatística', 'INE Angola', 'PUBLIC_PORTALS_AO', 'P2', ['Dados abertos'], ['CSV', 'Excel', 'JSON'], 'N0', 'Exportações públicas.'),
  mk('portal_contratacao_publica', 'Portal da Contratação Pública (SNCP)', 'SNCP Angola', 'PUBLIC_PORTALS_AO', 'P2', ['Web'], ['CSV', 'ASSISTED_UI'], 'N0', 'Consulta controlada e concursos.'),
  mk('portal_sigfe', 'SIGFE', 'MINFIN Angola', 'PUBLIC_PORTALS_AO', 'P3', ['Restrito'], ['ASSISTED_UI'], 'N0', 'Apenas mediante autorização legal expressa.'),
  mk('portal_imprensa_nacional', 'Imprensa Nacional / Diário da República', 'Governo de Angola', 'PUBLIC_PORTALS_AO', 'P2', ['Publicações'], ['JSON', 'CSV'], 'N1', 'Indexação pública de legislação.'),

  // ================= 7. RECURSOS HUMANOS E SALÁRIOS (14) =================
  mk('primavera_rh', 'Primavera Recursos Humanos', 'Cegid Primavera', 'HR_PAYROLL', 'P1', ['V9', 'V10', 'Cloud'], ['SDK', 'REST', 'CSV', 'Excel', 'LOCAL_AGENT'], 'N1', 'Licença Primavera RH.'),
  mk('phc_rh', 'PHC Recursos Humanos', 'Cegid PHC', 'HR_PAYROLL', 'P2', ['CS / FX'], ['REST', 'CSV', 'Excel'], 'N0', 'API PHC RH.'),
  mk('sage_payroll', 'Sage Payroll', 'Sage', 'HR_PAYROLL', 'P2', ['50 / 100 / Cloud'], ['REST', 'CSV', 'Excel'], 'N0', 'API/exportação Sage Payroll.'),
  mk('sap_successfactors', 'SAP SuccessFactors', 'SAP', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'OData SuccessFactors.'),
  mk('workday_hcm', 'Workday HCM', 'Workday', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'SOAP', 'OAuth2'], 'N0', 'API Workday HCM.'),
  mk('factorial', 'Factorial HR', 'Factorial', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'Token Factorial.'),
  mk('bamboohr', 'BambooHR', 'BambooHR', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'JSON', 'Webhook'], 'N0', 'API key BambooHR.'),
  mk('zoho_people', 'Zoho People', 'Zoho', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'OAuth Zoho People.'),
  mk('personio', 'Personio', 'Personio', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'API Personio.'),
  mk('deel', 'Deel', 'Deel', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'Token Deel.'),
  mk('adp', 'ADP Payroll', 'ADP', 'HR_PAYROLL', 'P2', ['Cloud'], ['REST', 'OAuth2', 'JSON'], 'N0', 'Contrato API ADP.'),
  mk('odoo_hr', 'Odoo Recursos Humanos', 'Odoo', 'HR_PAYROLL', 'P2', ['16–18'], ['REST', 'JSON', 'CSV'], 'N1', 'API Odoo HR.'),
  mk('salarios_locais_ao', 'Aplicativos Locais de Salários (AO)', 'Multi-fornecedor', 'HR_PAYROLL', 'P1', ['CSV / Excel'], ['CSV', 'Excel', 'LOCAL_AGENT'], 'N2', 'Layout oficial INSS/IRT do cliente.'),
  mk('biometricos_assiduidade', 'Sistemas Biométricos / Assiduidade', 'Multi-fornecedor', 'HR_PAYROLL', 'P2', ['ZKTeco / CSV'], ['CSV', 'Excel', 'LOCAL_AGENT'], 'N0', 'Exportação/agente local autorizado.'),

  // ================= 8. MICROSOFT, GOOGLE E PRODUTIVIDADE (19) =================
  mk('m365_graph', 'Microsoft 365 (Suite)', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P1', ['Graph v1.0'], ['REST', 'OAuth2', 'OIDC', 'Webhook', 'JSON'], 'N2', 'App Entra ID e consentimento OAuth 2.0.'),
  mk('ms_graph_api', 'Microsoft Graph API', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P1', ['v1.0', 'beta'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N2', 'App Entra ID.'),
  mk('ms_outlook', 'Microsoft Outlook', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P0', ['Graph / M365'], ['REST', 'OAuth2', 'SMTP', 'IMAP'], 'N2', 'OAuth 2.0 Microsoft.'),
  mk('ms_excel_online', 'Microsoft Excel Online', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P0', ['Graph Workbook'], ['REST', 'OAuth2', 'Excel'], 'N2', 'OAuth 2.0 Microsoft.'),
  mk('ms_word', 'Microsoft Word', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P1', ['DOCX / Graph'], ['REST', 'OAuth2', 'Excel'], 'N3', 'OOXML DOCX local validado; Graph pendente de OAuth.'),
  mk('ms_powerpoint', 'Microsoft PowerPoint', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P1', ['PPTX / Graph'], ['REST', 'OAuth2'], 'N3', 'OOXML PPTX local validado; Graph pendente de OAuth.'),
  mk('ms_onedrive', 'Microsoft OneDrive', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P1', ['Graph'], ['REST', 'OAuth2', 'Webhook'], 'N2', 'OAuth 2.0 Microsoft.'),
  mk('ms_sharepoint', 'Microsoft SharePoint', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P1', ['Graph'], ['REST', 'OAuth2', 'Webhook'], 'N2', 'Sites.Selected OAuth 2.0.'),
  mk('ms_teams', 'Microsoft Teams', 'Microsoft', 'PRODUCTIVITY_CLOUD', 'P1', ['Graph'], ['REST', 'OAuth2', 'Webhook'], 'N2', 'OAuth 2.0 Microsoft Teams.'),
  mk('google_workspace', 'Google Workspace (Suite)', 'Google', 'PRODUCTIVITY_CLOUD', 'P1', ['v1–v4'], ['REST', 'OAuth2', 'OIDC', 'Webhook', 'JSON'], 'N2', 'Projecto Google Cloud verificado + OAuth 2.0.'),
  mk('gmail', 'Gmail', 'Google', 'PRODUCTIVITY_CLOUD', 'P0', ['v1'], ['REST', 'OAuth2', 'SMTP', 'IMAP'], 'N2', 'OAuth 2.0 Google.'),
  mk('google_drive', 'Google Drive', 'Google', 'PRODUCTIVITY_CLOUD', 'P1', ['v3'], ['REST', 'OAuth2', 'Webhook'], 'N2', 'OAuth 2.0 Google.'),
  mk('google_docs', 'Google Docs', 'Google', 'PRODUCTIVITY_CLOUD', 'P1', ['v1'], ['REST', 'OAuth2', 'JSON'], 'N2', 'OAuth 2.0 Google.'),
  mk('google_sheets_online', 'Google Sheets Online', 'Google', 'PRODUCTIVITY_CLOUD', 'P1', ['v4'], ['REST', 'OAuth2', 'JSON'], 'N2', 'OAuth 2.0 Google.'),
  mk('google_calendar', 'Google Calendar', 'Google', 'PRODUCTIVITY_CLOUD', 'P1', ['v3'], ['REST', 'OAuth2', 'Webhook'], 'N2', 'OAuth 2.0 Google.'),
  mk('google_meet', 'Google Meet', 'Google', 'PRODUCTIVITY_CLOUD', 'P2', ['REST v2'], ['REST', 'OAuth2'], 'N1', 'OAuth 2.0 Google Meet.'),
  mk('dropbox', 'Dropbox', 'Dropbox', 'PRODUCTIVITY_CLOUD', 'P2', ['API v2'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'App OAuth 2.0 Dropbox.'),
  mk('box', 'Box', 'Box', 'PRODUCTIVITY_CLOUD', 'P2', ['v2.0'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'App OAuth 2.0 Box.'),
  mk('libreoffice_suite', 'LibreOffice', 'TDF', 'PRODUCTIVITY_CLOUD', 'P2', ['24.x'], ['LOCAL_AGENT', 'CSV', 'Excel'], 'N1', 'Instalação/agente local.'),

  // ================= 9. COMUNICAÇÃO, CRM, PROJECTOS, E-COMMERCE & AUTOMAÇÃO (33) =================
  mk('whatsapp_business', 'WhatsApp Business Platform', 'Meta', 'COMMS_CRM_PM_ECOM_AUTO', 'P1', ['Cloud API v21'], ['REST', 'Webhook', 'JSON'], 'N2', 'Credenciais oficiais Meta Cloud API.'),
  mk('telegram', 'Telegram Bot / Business', 'Telegram', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Bot API'], ['REST', 'Webhook', 'JSON'], 'N0', 'Bot Token autorizado.'),
  mk('ms_exchange', 'Microsoft Exchange', 'Microsoft', 'COMMS_CRM_PM_ECOM_AUTO', 'P1', ['EWS / Graph'], ['SOAP', 'REST', 'OAuth2'], 'N1', 'Credenciais tenant Exchange.'),
  mk('smtp_generic', 'SMTP (Correio de Saída)', 'RFC 5321', 'COMMS_CRM_PM_ECOM_AUTO', 'P0', ['TLS/STARTTLS'], ['SMTP'], 'N2', 'Host/credenciais SMTP autorizadas.'),
  mk('imap_generic', 'IMAP (Correio de Entrada)', 'RFC 3501', 'COMMS_CRM_PM_ECOM_AUTO', 'P0', ['IMAPS'], ['IMAP'], 'N2', 'Host/credenciais IMAP autorizadas.'),
  mk('slack', 'Slack', 'Salesforce', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Web API'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'Slack App OAuth.'),
  mk('zoom', 'Zoom', 'Zoom', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v2'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'Server-to-Server OAuth Zoom.'),
  mk('salesforce', 'Salesforce CRM', 'Salesforce', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['REST v60'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'Connected App OAuth Salesforce.'),
  mk('hubspot', 'HubSpot CRM', 'HubSpot', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v3'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'Private App / OAuth HubSpot.'),
  mk('zoho_crm', 'Zoho CRM', 'Zoho', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v6'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'OAuth Zoho CRM.'),
  mk('pipedrive', 'Pipedrive', 'Pipedrive', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v1/v2'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'API token Pipedrive.'),
  mk('bitrix24', 'Bitrix24', 'Bitrix', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['REST'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'Webhook/OAuth Bitrix24.'),
  mk('trello', 'Trello', 'Atlassian', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v1'], ['REST', 'Webhook', 'JSON'], 'N0', 'API Key/Token Trello.'),
  mk('asana', 'Asana', 'Asana', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v1.0'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'PAT/OAuth Asana.'),
  mk('clickup', 'ClickUp', 'ClickUp', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v2'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'OAuth ClickUp.'),
  mk('monday', 'Monday.com', 'monday.com', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['GraphQL v2'], ['GraphQL', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'API Token Monday.'),
  mk('jira', 'Jira', 'Atlassian', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Cloud v3'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'API Token/OAuth Jira.'),
  mk('notion', 'Notion', 'Notion', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['2022-06-28'], ['REST', 'OAuth2', 'JSON'], 'N0', 'Internal Integration Token Notion.'),
  mk('shopify', 'Shopify', 'Shopify', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Admin API'], ['REST', 'GraphQL', 'OAuth2', 'Webhook'], 'N0', 'App OAuth Shopify.'),
  mk('woocommerce', 'WooCommerce', 'Automattic', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['REST v3'], ['REST', 'Webhook', 'JSON'], 'N0', 'Consumer Key/Secret WooCommerce.'),
  mk('magento', 'Adobe Commerce / Magento', 'Adobe', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['2.4'], ['REST', 'GraphQL', 'JSON'], 'N0', 'Integration Token Magento.'),
  mk('prestashop', 'PrestaShop', 'PrestaShop', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['8.x'], ['REST', 'XML', 'JSON'], 'N0', 'Webservice Key PrestaShop.'),
  mk('docusign', 'DocuSign', 'DocuSign', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['eSign v2.1'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'OAuth JWT DocuSign.'),
  mk('adobe_sign', 'Adobe Acrobat Sign', 'Adobe', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v6'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'OAuth Adobe Sign.'),
  mk('dropbox_sign', 'Dropbox Sign', 'Dropbox', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['v3'], ['REST', 'OAuth2', 'Webhook', 'JSON'], 'N0', 'API key Dropbox Sign.'),
  mk('power_automate', 'Microsoft Power Automate', 'Microsoft', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Cloud'], ['REST', 'Webhook', 'OAuth2'], 'N0', 'HTTP Trigger/Connector Power Automate.'),
  mk('make_com', 'Make', 'Make', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Cloud'], ['REST', 'Webhook', 'JSON'], 'N0', 'Custom App/Webhook Make.'),
  mk('zapier', 'Zapier', 'Zapier', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Cloud'], ['REST', 'Webhook', 'JSON'], 'N0', 'REST Hook/API Zapier.'),
  mk('n8n', 'n8n', 'n8n', 'COMMS_CRM_PM_ECOM_AUTO', 'P2', ['Self-hosted / Cloud'], ['REST', 'Webhook', 'MCP', 'JSON'], 'N1', 'URL/API key instância n8n.'),
  mk('zendesk', 'Zendesk', 'Zendesk', 'COMMS_CRM_PM_ECOM_AUTO', 'P3', ['v2'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'Token/OAuth Zendesk.'),
  mk('intercom', 'Intercom', 'Intercom', 'COMMS_CRM_PM_ECOM_AUTO', 'P3', ['v2.11'], ['REST', 'OAuth2', 'Webhook'], 'N0', 'Access Token Intercom.'),
  mk('freshdesk', 'Freshdesk', 'Freshworks', 'COMMS_CRM_PM_ECOM_AUTO', 'P3', ['v2'], ['REST', 'Webhook', 'JSON'], 'N0', 'API Key Freshdesk.'),
  mk('mcp_generic', 'Servidor MCP (Model Context Protocol)', 'Open Standard', 'COMMS_CRM_PM_ECOM_AUTO', 'P1', ['MCP 2025'], ['MCP', 'JSON', 'REST'], 'N2', 'Endpoint MCP explicitamente autorizado pelo tenant.')
];

const EXTRA_PRODUCTS: UniversalProductCatalogEntry[] = [];

export function registerUniversalProduct(entry: UniversalProductCatalogEntry): void {
  if (entry.validationLevel === 'N4' || entry.validationLevel === 'N5') {
    throw new Error('VALIDATION_LEVEL_POLICY: N4/N5 exigem evidência externa verificada.');
  }
  const idx = EXTRA_PRODUCTS.findIndex(p => p.productKey === entry.productKey);
  if (idx >= 0) EXTRA_PRODUCTS[idx] = entry;
  else EXTRA_PRODUCTS.push(entry);
}

export function getUniversalCatalog(): UniversalProductCatalogEntry[] {
  return [...BASE_CATALOG, ...EXTRA_PRODUCTS];
}

export function searchUniversalCatalog(filter: {
  q?: string;
  vendor?: string;
  category?: string;
  priority?: string;
  version?: string;
  validationLevel?: string;
}): UniversalProductCatalogEntry[] {
  const q = String(filter.q || '').trim().toLowerCase();
  const vendor = String(filter.vendor || '').trim().toLowerCase();
  const category = String(filter.category || '').trim().toUpperCase();
  const priority = String(filter.priority || '').trim().toUpperCase();
  const version = String(filter.version || '').trim().toLowerCase();
  const level = String(filter.validationLevel || '').trim().toUpperCase();

  return getUniversalCatalog().filter(item => {
    if (category && item.category !== category) return false;
    if (priority && item.priority !== priority) return false;
    if (level && item.validationLevel !== level) return false;
    if (vendor && !item.vendor.toLowerCase().includes(vendor)) return false;
    if (version && !item.versions.some(v => v.toLowerCase().includes(version))) return false;
    if (q) {
      const hay = `${item.productKey} ${item.name} ${item.vendor} ${item.category} ${item.modules.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getUniversalProductByKey(productKey: string): UniversalProductCatalogEntry | undefined {
  return getUniversalCatalog().find(p => p.productKey === productKey);
}
