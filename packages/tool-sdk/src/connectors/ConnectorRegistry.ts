/**
 * AI Employee Platform — Central Connector Registry & Taxonomy Engine
 * Complies strictly with AETF-500 Master Forensic Prompt Section 14 (Fase 11).
 */

export type ConnectorClassification =
  | 'REAL_PRODUCTION_CONNECTOR'
  | 'REAL_SANDBOX_CONNECTOR'
  | 'AUTHORIZED_PILOT_CONNECTOR'
  | 'CONNECTOR_EMULATOR'
  | 'CONTROLLED_SIMULATION'
  | 'GENERIC_MOCK'
  | 'NOT_CONFIGURED';

export interface ConnectorDescriptor {
  connectorId: string;
  provider: string;
  name: string;
  classification: ConnectorClassification;
  supportedEnvironments: Array<'production' | 'sandbox' | 'staging' | 'development' | 'test'>;
  capabilities: string[];
  hasAuth: boolean;
  tenantId?: string;
  healthStatus: 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'BLOCKED';
  writeAccessAllowed: boolean;
  lastVerifiedAt?: string;
  notes?: string;
}

export interface ConnectorExecutionCheckResult {
  allowed: boolean;
  reason?: string;
  classification: ConnectorClassification;
  errorCode?: string;
}

export class ConnectorRegistry {
  private static instance: ConnectorRegistry;
  private registry: Map<string, ConnectorDescriptor> = new Map();

  private constructor() {
    this.seedCanonicalConnectors();
  }

  public static getInstance(): ConnectorRegistry {
    if (!ConnectorRegistry.instance) {
      ConnectorRegistry.instance = new ConnectorRegistry();
    }
    return ConnectorRegistry.instance;
  }

  private seedCanonicalConnectors(): void {
    // 1. Google Gmail Mock
    this.register({
      connectorId: 'T.COMM.GMAIL.MOCK',
      provider: 'Google',
      name: 'Google Gmail Connector (Mock)',
      classification: 'GENERIC_MOCK',
      supportedEnvironments: ['development', 'test', 'sandbox'],
      capabilities: ['CAP.EMAIL_OPERATIONS'],
      hasAuth: false,
      healthStatus: 'HEALTHY',
      writeAccessAllowed: false,
      notes: 'Mock connector for automated testing only. Strictly blocked in production.'
    });

    // 2. Google Gmail Real
    this.register({
      connectorId: 'T.COMM.GMAIL.REAL',
      provider: 'Google',
      name: 'Google Gmail Connector (Real)',
      classification: process.env.GMAIL_OAUTH_TOKEN ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox'],
      capabilities: ['CAP.EMAIL_OPERATIONS'],
      hasAuth: Boolean(process.env.GMAIL_OAUTH_TOKEN),
      healthStatus: process.env.GMAIL_OAUTH_TOKEN ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: true,
      lastVerifiedAt: process.env.GMAIL_OAUTH_TOKEN ? new Date().toISOString() : undefined
    });

    // 3. Primavera ERP (Strictly blocked write and import per forensic prompt)
    this.register({
      connectorId: 'T.ERP.PRIMAVERA.V10',
      provider: 'Primavera',
      name: 'Primavera ERP Connector v10 (Read Only / Blocked Writes)',
      classification: 'CONTROLLED_SIMULATION',
      supportedEnvironments: ['sandbox', 'staging'],
      capabilities: ['CAP.ERP_INSPECTION'],
      hasAuth: false,
      healthStatus: 'BLOCKED',
      writeAccessAllowed: false,
      notes: 'PRIMAVERA_WRITE = BLOCKED & PRIMAVERA_IMPORT = BLOCKED until certified connector & pilot environment.'
    });

    // 4. Microsoft Outlook Real / Mock
    this.register({
      connectorId: 'T.COMM.OUTLOOK.MOCK',
      provider: 'Microsoft',
      name: 'Microsoft Outlook Connector (Mock)',
      classification: 'GENERIC_MOCK',
      supportedEnvironments: ['development', 'test'],
      capabilities: ['CAP.EMAIL_OPERATIONS'],
      hasAuth: false,
      healthStatus: 'HEALTHY',
      writeAccessAllowed: false
    });

    // 5. WhatsApp Business API
    this.register({
      connectorId: 'T.COMM.WHATSAPP.CLOUD',
      provider: 'Meta',
      name: 'WhatsApp Cloud API Connector',
      classification: process.env.WHATSAPP_TOKEN ? 'REAL_SANDBOX_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['sandbox', 'production'],
      capabilities: ['CAP.WHATSAPP_MESSAGING'],
      hasAuth: Boolean(process.env.WHATSAPP_TOKEN),
      healthStatus: process.env.WHATSAPP_TOKEN ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: Boolean(process.env.WHATSAPP_TOKEN)
    });

    // 6. Multi-ERP Connectors (SAP, Odoo, PHC, Sage, Dynamics 365, Generic REST/OData)
    const erpSpecs = [
      { id: 'T.ERP.SAP.ODATA', provider: 'SAP', name: 'SAP S/4HANA & Business One (OData/REST)', urlEnv: 'SAP_ERP_API_URL', tokenEnv: 'SAP_ERP_API_TOKEN' },
      { id: 'T.ERP.ODOO', provider: 'Odoo', name: 'Odoo ERP Connector (JSON-RPC / REST)', urlEnv: 'ODOO_API_URL', tokenEnv: 'ODOO_API_TOKEN' },
      { id: 'T.ERP.PHC', provider: 'PHC', name: 'PHC CS / PHC Go Enterprise Connector', urlEnv: 'PHC_API_URL', tokenEnv: 'PHC_API_TOKEN' },
      { id: 'T.ERP.SAGE', provider: 'Sage', name: 'Sage X3 / 50cloud ERP Connector', urlEnv: 'SAGE_API_URL', tokenEnv: 'SAGE_API_TOKEN' },
      { id: 'T.ERP.DYNAMICS365', provider: 'Microsoft', name: 'Dynamics 365 Business Central Connector', urlEnv: 'DYNAMICS_API_URL', tokenEnv: 'DYNAMICS_API_TOKEN' },
      { id: 'T.ERP.GENERIC.REST', provider: 'GenericERP', name: 'Universal Enterprise ERP REST/OData Connector', urlEnv: 'ERP_API_URL', tokenEnv: 'ERP_API_TOKEN' }
    ];

    for (const erp of erpSpecs) {
      const configured = Boolean(process.env[erp.urlEnv] && process.env[erp.tokenEnv]);
      this.register({
        connectorId: erp.id,
        provider: erp.provider,
        name: erp.name,
        classification: configured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
        supportedEnvironments: ['production', 'staging', 'sandbox'],
        capabilities: ['CAP.ERP_INSPECTION', 'CAP.ERP_SYNC'],
        hasAuth: configured,
        healthStatus: configured ? 'HEALTHY' : 'UNAVAILABLE',
        writeAccessAllowed: configured,
        lastVerifiedAt: configured ? new Date().toISOString() : undefined,
        notes: configured ? `Configured via ${erp.urlEnv}` : `Set ${erp.urlEnv} and ${erp.tokenEnv} to enable live ERP sync.`
      });
    }

    // 7. Canonical RolePack Tool IDs (100% aligned with the 500 canonical RolePacks)
    this.register({
      connectorId: 'T.DOCS.GENERATOR',
      provider: 'Platform',
      name: 'Gerador de Documentos Corporativos (MD/CSV/HTML)',
      classification: 'REAL_PRODUCTION_CONNECTOR',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.DOCUMENT_GENERATION', 'CAP.REPORT_EXPORT'],
      hasAuth: true,
      healthStatus: 'HEALTHY',
      writeAccessAllowed: true,
      lastVerifiedAt: new Date().toISOString(),
      notes: 'Built-in corporate document & report generator.'
    });

    const gmailConfigured = Boolean(process.env.GMAIL_OAUTH_TOKEN);
    this.register({
      connectorId: 'T.COMM.GMAIL',
      provider: 'Google',
      name: 'Google Gmail (Alias Canónico)',
      classification: gmailConfigured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.EMAIL_OPERATIONS'],
      hasAuth: gmailConfigured,
      healthStatus: gmailConfigured ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: gmailConfigured,
      lastVerifiedAt: gmailConfigured ? new Date().toISOString() : undefined,
      notes: gmailConfigured ? 'Configured via GMAIL_OAUTH_TOKEN.' : 'Set GMAIL_OAUTH_TOKEN to enable real email dispatch.'
    });

    const anyErpConfigured = erpSpecs.some(erp => Boolean(process.env[erp.urlEnv] && process.env[erp.tokenEnv]));
    this.register({
      connectorId: 'T.ERP.MULTI',
      provider: 'MultiERP',
      name: 'Roteador Multi-ERP (SAP, Odoo, PHC, Sage, Dynamics 365, REST)',
      classification: anyErpConfigured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.ERP_INSPECTION', 'CAP.ERP_SYNC'],
      hasAuth: anyErpConfigured,
      healthStatus: anyErpConfigured ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: anyErpConfigured,
      lastVerifiedAt: anyErpConfigured ? new Date().toISOString() : undefined,
      notes: anyErpConfigured ? 'At least one ERP provider configured.' : 'Configure SAP/Odoo/PHC/Sage/Dynamics/ERP env credentials.'
    });

    const githubConfigured = Boolean(process.env.GITHUB_TOKEN);
    this.register({
      connectorId: 'T.DEV.GITHUB',
      provider: 'GitHub',
      name: 'GitHub REST API Connector',
      classification: githubConfigured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.CODE_OPERATIONS'],
      hasAuth: githubConfigured,
      healthStatus: githubConfigured ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: githubConfigured,
      lastVerifiedAt: githubConfigured ? new Date().toISOString() : undefined,
      notes: githubConfigured ? 'Configured via GITHUB_TOKEN.' : 'Set GITHUB_TOKEN to enable live GitHub operations.'
    });

    const slackConfigured = Boolean(process.env.SLACK_WEBHOOK_URL);
    this.register({
      connectorId: 'T.COMM.SLACK',
      provider: 'Slack',
      name: 'Slack Webhook Connector',
      classification: slackConfigured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.TEAM_MESSAGING'],
      hasAuth: slackConfigured,
      healthStatus: slackConfigured ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: slackConfigured,
      lastVerifiedAt: slackConfigured ? new Date().toISOString() : undefined,
      notes: slackConfigured ? 'Configured via SLACK_WEBHOOK_URL.' : 'Set SLACK_WEBHOOK_URL to enable live Slack notifications.'
    });

    const hubspotConfigured = Boolean(process.env.HUBSPOT_API_KEY);
    this.register({
      connectorId: 'T.CRM.HUBSPOT',
      provider: 'HubSpot',
      name: 'HubSpot CRM Connector',
      classification: hubspotConfigured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.CRM_OPERATIONS'],
      hasAuth: hubspotConfigured,
      healthStatus: hubspotConfigured ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: hubspotConfigured,
      lastVerifiedAt: hubspotConfigured ? new Date().toISOString() : undefined,
      notes: hubspotConfigured ? 'Configured via HUBSPOT_API_KEY.' : 'Set HUBSPOT_API_KEY to enable live HubSpot CRM sync.'
    });

    // 8. Official Government API Connectors (Read-Only / HITL — zero private login scraping or CAPTCHA bypass)
    const agtConfigured = Boolean(process.env.AGT_OFFICIAL_API_URL && process.env.AGT_OFFICIAL_API_TOKEN);
    this.register({
      connectorId: 'T.GOV.AGT.OFFICIAL_API',
      provider: 'AGT',
      name: 'AGT Angola — API Oficial Institucional (Read-Only / HITL)',
      classification: agtConfigured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.TAX_COMPLIANCE_READ', 'CAP.FISCAL_VALIDATION'],
      hasAuth: agtConfigured,
      healthStatus: agtConfigured ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: false,
      lastVerifiedAt: agtConfigured ? new Date().toISOString() : undefined,
      notes: agtConfigured
        ? 'Configured via AGT_OFFICIAL_API_URL (read-only; submissions always require HITL).'
        : 'Set AGT_OFFICIAL_API_URL and AGT_OFFICIAL_API_TOKEN when authorized institutional API access is issued.'
    });

    const inssConfigured = Boolean(process.env.INSS_OFFICIAL_API_URL && process.env.INSS_OFFICIAL_API_TOKEN);
    this.register({
      connectorId: 'T.GOV.INSS.OFFICIAL_API',
      provider: 'INSS',
      name: 'INSS Angola — API Oficial Institucional (Read-Only / HITL)',
      classification: inssConfigured ? 'REAL_PRODUCTION_CONNECTOR' : 'NOT_CONFIGURED',
      supportedEnvironments: ['production', 'staging', 'sandbox', 'development', 'test'],
      capabilities: ['CAP.SOCIAL_SECURITY_READ', 'CAP.PAYROLL_VALIDATION'],
      hasAuth: inssConfigured,
      healthStatus: inssConfigured ? 'HEALTHY' : 'UNAVAILABLE',
      writeAccessAllowed: false,
      lastVerifiedAt: inssConfigured ? new Date().toISOString() : undefined,
      notes: inssConfigured
        ? 'Configured via INSS_OFFICIAL_API_URL (read-only; submissions always require HITL).'
        : 'Set INSS_OFFICIAL_API_URL and INSS_OFFICIAL_API_TOKEN when authorized institutional API access is issued.'
    });
  }

  public register(descriptor: ConnectorDescriptor): void {
    this.registry.set(descriptor.connectorId, descriptor);
  }

  public getConnector(connectorId: string): ConnectorDescriptor | undefined {
    return this.registry.get(connectorId);
  }

  public getAllConnectors(): ConnectorDescriptor[] {
    return Array.from(this.registry.values());
  }

  /**
   * Evaluates whether a connector is authorized to execute in the target environment.
   * Enforces: PRODUCTION + MOCK CONNECTOR = BLOCKED.
   * Enforces: PRIMAVERA_WRITE = BLOCKED.
   */
  public evaluateExecutionGate(
    connectorId: string,
    environment: 'production' | 'sandbox' | 'staging' | 'development' | 'test',
    isWriteOperation: boolean = false
  ): ConnectorExecutionCheckResult {
    const connector = this.registry.get(connectorId);
    if (!connector) {
      return {
        allowed: false,
        classification: 'NOT_CONFIGURED',
        errorCode: 'CONNECTOR_NOT_FOUND',
        reason: `Connector '${connectorId}' is not registered.`
      };
    }

    // Rule 1: Production + Generic Mock = BLOCKED
    if (environment === 'production' && (connector.classification === 'GENERIC_MOCK' || connector.classification === 'CONTROLLED_SIMULATION')) {
      return {
        allowed: false,
        classification: connector.classification,
        errorCode: 'MOCK_CONNECTOR_BLOCKED_IN_PRODUCTION',
        reason: `MOCK connector '${connectorId}' (${connector.classification}) is strictly blocked in production environment.`
      };
    }

    // Rule 2: Primavera Write/Import = BLOCKED
    if (connector.connectorId.includes('PRIMAVERA') && isWriteOperation) {
      return {
        allowed: false,
        classification: connector.classification,
        errorCode: 'PRIMAVERA_WRITE_BLOCKED',
        reason: 'PRIMAVERA_WRITE and PRIMAVERA_IMPORT are strictly blocked until external pilot validation.'
      };
    }

    // Rule 2b: Official Government Portal Connectors = Read-Only (Human Submission Mandatory)
    if (connector.connectorId.startsWith('T.GOV.') && isWriteOperation) {
      return {
        allowed: false,
        classification: connector.classification,
        errorCode: 'GOV_PORTAL_WRITE_REQUIRES_HUMAN_SUBMISSION',
        reason: `Automated write/submission on '${connectorId}' is blocked. Declarations must be reviewed and submitted by an authorized human (HITL).`
      };
    }

    // Rule 3: Write operation without write access permission
    if (isWriteOperation && !connector.writeAccessAllowed) {
      return {
        allowed: false,
        classification: connector.classification,
        errorCode: 'WRITE_ACCESS_DENIED',
        reason: `Write access is denied on connector '${connectorId}'.`
      };
    }

    // Rule 4: Check supported environments
    if (!connector.supportedEnvironments.includes(environment)) {
      return {
        allowed: false,
        classification: connector.classification,
        errorCode: 'UNSUPPORTED_ENVIRONMENT',
        reason: `Connector '${connectorId}' does not support environment '${environment}'.`
      };
    }

    return {
      allowed: true,
      classification: connector.classification
    };
  }

  public resolveRoleTools(
    requiredToolIds: string[],
    environment: 'production' | 'sandbox' | 'staging' | 'development' | 'test' = 'development'
  ): Array<{
    toolId: string;
    registered: boolean;
    provider: string;
    classification: ConnectorClassification;
    hasAuth: boolean;
    healthStatus: 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'BLOCKED';
    writeAccessAllowed: boolean;
    gateAllowed: boolean;
  }> {
    return requiredToolIds.map(toolId => {
      const desc = this.registry.get(toolId);
      if (!desc) {
        return {
          toolId,
          registered: false,
          provider: 'Unknown',
          classification: 'NOT_CONFIGURED' as ConnectorClassification,
          hasAuth: false,
          healthStatus: 'UNAVAILABLE' as const,
          writeAccessAllowed: false,
          gateAllowed: false
        };
      }
      const gate = this.evaluateExecutionGate(toolId, environment, false);
      return {
        toolId,
        registered: true,
        provider: desc.provider,
        classification: desc.classification,
        hasAuth: desc.hasAuth,
        healthStatus: desc.healthStatus,
        writeAccessAllowed: desc.writeAccessAllowed,
        gateAllowed: gate.allowed
      };
    });
  }
}
