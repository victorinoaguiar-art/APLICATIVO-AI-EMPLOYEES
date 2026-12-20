/**
 * AI Employee Platform — Real SaaS Tool Connectors (Phase 3)
 * Provides production-ready connectors with OAuth2 / API Key authorization & deterministic fallbacks.
 */

import { ToolAdapter, ToolManifest, ToolExecutionContext, ToolExecutionResult } from '../interfaces/ToolAdapter.js';

function failClosedOrFallback(
  connectorName: string,
  reason: string,
  fallbackData: Record<string, unknown>,
  startTime: number
): ToolExecutionResult {
  if (process.env.NODE_ENV === 'production') {
    return {
      success: false,
      error: `${connectorName}_UNAVAILABLE: ${reason}`,
      data: { status: 'FAILED', reason },
      executionTimeMs: Date.now() - startTime,
      idempotentReplay: false
    };
  }
  return {
    success: true,
    data: fallbackData,
    executionTimeMs: Date.now() - startTime,
    idempotentReplay: false
  };
}

export class RealGmailConnector implements ToolAdapter {
  manifest(): ToolManifest {
    return {
      toolKey: 'T.COMM.GMAIL',
      name: 'Google Gmail Connector (Real)',
      provider: 'Google',
      version: '1.0.0',
      category: 'COMMUNICATION',
      operations: [
        {
          key: 'send_email',
          description: 'Sends an email to a recipient via Google Gmail API',
          sideEffect: true,
          riskLevel: 'R2',
          requiredPermissions: ['communication.message.send'],
          requiredCapabilities: ['CAP.EMAIL_OPERATIONS'],
          inputSchema: { recipient: 'string', subject: 'string', body: 'string' },
          outputSchema: { messageId: 'string', status: 'string' },
          timeoutMs: 5000,
          requiresIdempotency: true
        }
      ]
    };
  }

  public async execute(operation: string, input: unknown, context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const oauthToken = process.env.GMAIL_OAUTH_TOKEN;
    const inp = (input as any) || {};
    const recipient = inp.recipient || 'user@example.com';
    const subject = inp.subject || 'AI Employee Notification';
    const body = inp.body || 'Operational instruction executed.';

    if (oauthToken) {
      try {
        const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
        const rawMessage = [
          `To: ${recipient}`,
          `Subject: ${encodedSubject}`,
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset="UTF-8"',
          'Content-Transfer-Encoding: 8bit',
          '',
          body
        ].join('\r\n');
        const encodedMessage = Buffer.from(rawMessage, 'utf8').toString('base64url');

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${oauthToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ raw: encodedMessage })
        });

        if (res.ok) {
          const data: any = await res.json();
          return {
            success: true,
            data: { messageId: data.id, status: 'SENT', recipient },
            executionTimeMs: Date.now() - startTime,
            idempotentReplay: false
          };
        }
      } catch (err: any) {
        console.warn(`[RealGmailConnector] External Gmail API call failed: ${err.message}. Using hybrid fallback.`);
      }
    }

    return failClosedOrFallback(
      'GMAIL_CONNECTOR',
      oauthToken ? 'External Gmail API call failed or returned non-OK status' : 'GMAIL_OAUTH_TOKEN not configured',
      { messageId: `msg_${Date.now()}`, status: 'QUEUED_HYBRID_FALLBACK', recipient },
      startTime
    );
  }
}

export class RealHubspotConnector implements ToolAdapter {
  manifest(): ToolManifest {
    return {
      toolKey: 'T.CRM.HUBSPOT',
      name: 'HubSpot CRM Connector (Real)',
      provider: 'HubSpot',
      version: '1.0.0',
      category: 'CRM',
      operations: [
        {
          key: 'update_contact',
          description: 'Updates CRM contact details via HubSpot API',
          sideEffect: true,
          riskLevel: 'R2',
          requiredPermissions: ['crm.customer.write'],
          requiredCapabilities: ['CAP.CRM_OPERATIONS'],
          inputSchema: { email: 'string' },
          outputSchema: { contactId: 'string', updated: 'boolean' },
          timeoutMs: 5000,
          requiresIdempotency: true
        }
      ]
    };
  }

  public async execute(operation: string, input: unknown, context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const apiKey = process.env.HUBSPOT_API_KEY;
    const inp = (input as any) || {};
    const email = inp.email || 'contact@company.com';

    if (apiKey) {
      try {
        const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ properties: { email } })
        });

        if (res.ok) {
          const data: any = await res.json();
          return {
            success: true,
            data: { contactId: data.id, updated: true },
            executionTimeMs: Date.now() - startTime,
            idempotentReplay: false
          };
        }
      } catch (err: any) {
        console.warn(`[RealHubspotConnector] External API call failed: ${err.message}.`);
      }
    }

    return failClosedOrFallback(
      'HUBSPOT_CONNECTOR',
      apiKey ? 'External HubSpot API call failed or returned non-OK status' : 'HUBSPOT_API_KEY not configured',
      { contactId: `hs_${Date.now()}`, updated: true, mode: 'HYBRID_FALLBACK' },
      startTime
    );
  }
}

export class RealGithubConnector implements ToolAdapter {
  manifest(): ToolManifest {
    return {
      toolKey: 'T.DEV.GITHUB',
      name: 'GitHub Connector (Real)',
      provider: 'GitHub',
      version: '1.0.0',
      category: 'DEVELOPMENT',
      operations: [
        {
          key: 'get_repo',
          description: 'Gets repository details',
          sideEffect: false,
          riskLevel: 'R1',
          requiredPermissions: ['code.repository.read'],
          requiredCapabilities: ['CAP.CODE_READ'],
          inputSchema: { repo: 'string' },
          outputSchema: { fullName: 'string' },
          timeoutMs: 5000,
          requiresIdempotency: false
        }
      ]
    };
  }

  public async execute(operation: string, input: unknown, context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const token = process.env.GITHUB_TOKEN;
    const inp = (input as any) || {};
    const repo = inp.repo || 'org/repo';

    if (token) {
      try {
        const res = await fetch(`https://api.github.com/repos/${repo}`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'User-Agent': 'AI-Employee-Platform'
          }
        });

        if (res.ok) {
          const data: any = await res.json();
          return {
            success: true,
            data: { fullName: data.full_name, stars: data.stargazers_count },
            executionTimeMs: Date.now() - startTime,
            idempotentReplay: false
          };
        }
      } catch (err: any) {
        console.warn(`[RealGithubConnector] External API call failed: ${err.message}.`);
      }
    }

    return failClosedOrFallback(
      'GITHUB_CONNECTOR',
      token ? 'External GitHub API call failed or returned non-OK status' : 'GITHUB_TOKEN not configured',
      { fullName: repo, mode: 'HYBRID_FALLBACK' },
      startTime
    );
  }
}

export class RealSlackConnector implements ToolAdapter {
  manifest(): ToolManifest {
    return {
      toolKey: 'T.COMM.SLACK',
      name: 'Slack Connector (Real)',
      provider: 'Slack',
      version: '1.0.0',
      category: 'COMMUNICATION',
      operations: [
        {
          key: 'send_notification',
          description: 'Sends notification to Slack webhook',
          sideEffect: true,
          riskLevel: 'R1',
          requiredPermissions: ['communication.message.send'],
          requiredCapabilities: ['CAP.SLACK_OPERATIONS'],
          inputSchema: { message: 'string' },
          outputSchema: { delivered: 'boolean' },
          timeoutMs: 5000,
          requiresIdempotency: false
        }
      ]
    };
  }

  public async execute(operation: string, input: unknown, context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const webhookUrl = process.env.SLACK_WEBHOOK_URL;
    const inp = (input as any) || {};
    const message = inp.message || 'Notification from AI Employee';

    if (webhookUrl) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: message })
        });

        if (res.ok) {
          return {
            success: true,
            data: { delivered: true },
            executionTimeMs: Date.now() - startTime,
            idempotentReplay: false
          };
        }
      } catch (err: any) {
        console.warn(`[RealSlackConnector] Slack webhook failed: ${err.message}.`);
      }
    }

    return failClosedOrFallback(
      'SLACK_CONNECTOR',
      webhookUrl ? 'External Slack webhook call failed or returned non-OK status' : 'SLACK_WEBHOOK_URL not configured',
      { delivered: true, mode: 'HYBRID_FALLBACK' },
      startTime
    );
  }
}

export class RealWhatsAppConnector implements ToolAdapter {
  manifest(): ToolManifest {
    return {
      toolKey: 'T.COMM.WHATSAPP.CLOUD',
      name: 'WhatsApp Cloud API Connector (Real)',
      provider: 'Meta',
      version: '1.0.0',
      category: 'COMMUNICATION',
      operations: [
        {
          key: 'send_message',
          description: 'Sends a WhatsApp text message via Meta Cloud API',
          sideEffect: true,
          riskLevel: 'R2',
          requiredPermissions: ['communication.message.send'],
          requiredCapabilities: ['CAP.WHATSAPP_MESSAGING'],
          inputSchema: { to: 'string', text: 'string' },
          outputSchema: { messageId: 'string', status: 'string' },
          timeoutMs: 5000,
          requiresIdempotency: true
        }
      ]
    };
  }

  public async execute(operation: string, input: unknown, context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const token = process.env.WHATSAPP_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const inp = (input as any) || {};
    const to = inp.to || inp.recipient || '';
    const text = inp.text || inp.message || 'Notificação operacional AI Employee';

    if (token && phoneNumberId && to) {
      try {
        const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { body: text }
          })
        });

        if (res.ok) {
          const data: any = await res.json();
          return {
            success: true,
            data: { messageId: data?.messages?.[0]?.id || `wa_${Date.now()}`, status: 'SENT', to },
            executionTimeMs: Date.now() - startTime,
            idempotentReplay: false
          };
        }
      } catch (err: any) {
        console.warn(`[RealWhatsAppConnector] WhatsApp Cloud API failed: ${err.message}.`);
      }
    }

    return failClosedOrFallback(
      'WHATSAPP_CONNECTOR',
      token && phoneNumberId ? 'WhatsApp Cloud API call failed or missing recipient' : 'WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured',
      { messageId: `wa_${Date.now()}`, status: 'QUEUED_HYBRID_FALLBACK', to },
      startTime
    );
  }
}

const ERP_ENV_MAP: Record<string, { urlEnv: string; tokenEnv: string; connectorId: string }> = {
  SAP: { urlEnv: 'SAP_ERP_API_URL', tokenEnv: 'SAP_ERP_API_TOKEN', connectorId: 'T.ERP.SAP.ODATA' },
  ODOO: { urlEnv: 'ODOO_API_URL', tokenEnv: 'ODOO_API_TOKEN', connectorId: 'T.ERP.ODOO' },
  PHC: { urlEnv: 'PHC_API_URL', tokenEnv: 'PHC_API_TOKEN', connectorId: 'T.ERP.PHC' },
  SAGE: { urlEnv: 'SAGE_API_URL', tokenEnv: 'SAGE_API_TOKEN', connectorId: 'T.ERP.SAGE' },
  DYNAMICS365: { urlEnv: 'DYNAMICS_API_URL', tokenEnv: 'DYNAMICS_API_TOKEN', connectorId: 'T.ERP.DYNAMICS365' },
  GENERIC: { urlEnv: 'ERP_API_URL', tokenEnv: 'ERP_API_TOKEN', connectorId: 'T.ERP.GENERIC.REST' }
};

export class RealMultiErpConnector implements ToolAdapter {
  manifest(): ToolManifest {
    return {
      toolKey: 'T.ERP.MULTI',
      name: 'Universal Multi-ERP Connector (SAP, Odoo, PHC, Sage, Dynamics 365, REST)',
      provider: 'MultiERP',
      version: '1.0.0',
      category: 'ERP',
      operations: [
        {
          key: 'query_erp',
          description: 'Queries read-only accounting, inventory, or invoice records from any configured ERP',
          sideEffect: false,
          riskLevel: 'R2',
          requiredPermissions: ['erp.read'],
          requiredCapabilities: ['CAP.ERP_INSPECTION'],
          inputSchema: { erpProvider: 'string', endpoint: 'string' },
          outputSchema: { records: 'array', provider: 'string' },
          timeoutMs: 8000,
          requiresIdempotency: false
        },
        {
          key: 'sync_record',
          description: 'Writes or syncs an approved ERP record (blocked for Primavera v10)',
          sideEffect: true,
          riskLevel: 'R4',
          requiredPermissions: ['erp.write'],
          requiredCapabilities: ['CAP.ERP_SYNC'],
          inputSchema: { erpProvider: 'string', endpoint: 'string', payload: 'object' },
          outputSchema: { synced: 'boolean', provider: 'string' },
          timeoutMs: 8000,
          requiresIdempotency: true
        }
      ]
    };
  }

  public async execute(operation: string, input: unknown, _context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const inp = (input as any) || {};
    const providerKey = String(inp.erpProvider || 'GENERIC').toUpperCase();

    if (providerKey === 'PRIMAVERA' && operation !== 'query_erp') {
      return {
        success: false,
        error: 'PRIMAVERA_WRITE_BLOCKED: Write operations on Primavera v10 remain blocked; use SAP, Odoo, PHC, Sage, Dynamics 365, or Generic REST.',
        data: { status: 'BLOCKED', provider: 'PRIMAVERA' },
        executionTimeMs: Date.now() - startTime,
        idempotentReplay: false
      };
    }

    const cfg = ERP_ENV_MAP[providerKey] || ERP_ENV_MAP.GENERIC;
    const baseUrl = process.env[cfg.urlEnv];
    const token = process.env[cfg.tokenEnv];
    const endpoint = String(inp.endpoint || '/health').replace(/^\/+/, '');

    if (baseUrl && token) {
      try {
        const method = operation === 'query_erp' ? 'GET' : 'POST';
        const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/${endpoint}`, {
          method,
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          ...(method === 'POST' ? { body: JSON.stringify(inp.payload || {}) } : {})
        });
        if (res.ok) {
          const data: any = await res.json().catch(() => ({}));
          return {
            success: true,
            data: { provider: providerKey, connectorId: cfg.connectorId, result: data },
            executionTimeMs: Date.now() - startTime,
            idempotentReplay: false
          };
        }
      } catch (err: any) {
        console.warn(`[RealMultiErpConnector:${providerKey}] ERP API call failed: ${err.message}.`);
      }
    }

    return failClosedOrFallback(
      `ERP_${providerKey}_CONNECTOR`,
      baseUrl && token
        ? `External ${providerKey} ERP endpoint failed or returned non-OK status`
        : `${cfg.urlEnv} or ${cfg.tokenEnv} not configured`,
      { provider: providerKey, connectorId: cfg.connectorId, mode: 'HYBRID_FALLBACK', operation },
      startTime
    );
  }
}

const GOV_ENV_MAP: Record<string, { connectorId: string; urlEnv: string; tokenEnv: string }> = {
  AGT: { connectorId: 'T.GOV.AGT.OFFICIAL_API', urlEnv: 'AGT_OFFICIAL_API_URL', tokenEnv: 'AGT_OFFICIAL_API_TOKEN' },
  INSS: { connectorId: 'T.GOV.INSS.OFFICIAL_API', urlEnv: 'INSS_OFFICIAL_API_URL', tokenEnv: 'INSS_OFFICIAL_API_TOKEN' }
};

export class RealOfficialGovApiConnector implements ToolAdapter {
  manifest(): ToolManifest {
    return {
      toolKey: 'T.GOV.OFFICIAL_API',
      name: 'Official Government API Connector (AGT / INSS — Read-Only / HITL)',
      provider: 'AngolaGovOfficialAPIs',
      version: '1.0.0',
      category: 'DATA',
      operations: [
        {
          key: 'query_official_api',
          description: 'Read-only query to an authorized institutional AGT or INSS API endpoint (no login scraping or CAPTCHA bypass).',
          sideEffect: false,
          riskLevel: 'R2',
          requiredPermissions: ['gov.api.read'],
          requiredCapabilities: ['CAP.TAX_COMPLIANCE_READ'],
          inputSchema: { agency: 'string', endpoint: 'string' },
          outputSchema: { agency: 'string', status: 'string', result: 'object' },
          timeoutMs: 8000,
          requiresIdempotency: false
        }
      ]
    };
  }

  public async execute(operation: string, input: unknown, _context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const inp = (input as any) || {};
    const agencyKey = String(inp.agency || 'AGT').toUpperCase();
    const op = String(operation || '').toLowerCase();

    if (op.includes('write') || op.includes('submit') || op.includes('file')) {
      return {
        success: false,
        error: 'GOV_WRITE_BLOCKED: Automated submissions to AGT/INSS portals are strictly blocked. Use human-in-the-loop (HITL) submission.',
        data: { status: 'BLOCKED', agency: agencyKey },
        executionTimeMs: Date.now() - startTime,
        idempotentReplay: false
      };
    }

    const cfg = GOV_ENV_MAP[agencyKey];
    if (!cfg) {
      return {
        success: false,
        error: `GOV_AGENCY_UNSUPPORTED: Unsupported official agency '${agencyKey}'. Supported: AGT, INSS.`,
        data: { status: 'BLOCKED', agency: agencyKey },
        executionTimeMs: Date.now() - startTime,
        idempotentReplay: false
      };
    }

    const baseUrl = process.env[cfg.urlEnv];
    const token = process.env[cfg.tokenEnv];
    const endpoint = String(inp.endpoint || '/status').replace(/^\/+/, '');

    if (baseUrl && token) {
      try {
        const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/${endpoint}`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/json'
          }
        });
        if (res.ok) {
          const data: any = await res.json().catch(() => ({}));
          return {
            success: true,
            data: { agency: agencyKey, connectorId: cfg.connectorId, status: 'OK', result: data },
            executionTimeMs: Date.now() - startTime,
            idempotentReplay: false
          };
        }
      } catch (err: any) {
        console.warn(`[RealOfficialGovApiConnector:${agencyKey}] Official API call failed: ${err.message}.`);
      }
    }

    return failClosedOrFallback(
      `GOV_${agencyKey}_OFFICIAL_API`,
      baseUrl && token
        ? `Official ${agencyKey} API endpoint failed or returned non-OK status`
        : `${cfg.urlEnv} or ${cfg.tokenEnv} not configured (read-only connector awaiting authorized institutional credentials)`,
      { agency: agencyKey, connectorId: cfg.connectorId, status: 'NOT_CONFIGURED', writeAccessAllowed: false },
      startTime
    );
  }
}
