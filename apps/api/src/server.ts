import './config/loadEnv.js';
import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { ModelGateway, RedisQueueProvider } from '@ai-employee/runtime';
import { ConnectorRegistry } from '@ai-employee/tool-sdk';
import { DatabaseDriver, runWithDbContext } from '@ai-employee/shared';
import {
  isTokenRevokedPg,
  verifyActiveMembershipPg,
  registerAuthSessionPg,
  revokeTokenPg
} from './services/pgAuthRevocationService.js';
import { enforceStartupConfigGate } from './config/envValidator.js';
import { tokenService } from './auth/tokenService.js';
import { createRateLimiter } from './middleware/rateLimiter.js';
import { structuredLoggerMiddleware } from './middleware/structuredLogger.js';
import { createAuthRouter, createPublicAuthRouter } from './routes/authRoutes.js';
import { createCompanyRouter } from './routes/companyRoutes.js';
import { createEmployeeRouter } from './routes/employeeRoutes.js';
import { createApprovalRouter } from './routes/approvalRoutes.js';
import { createBillingRouter } from './routes/billingRoutes.js';
import { createConnectorRouter } from './routes/connectorRoutes.js';
import { createLegacyEnginesRouter } from './routes/legacyEnginesRoutes.js';
import { createMultimodalRouter } from './routes/multimodalRoutes.js';
import { createTelephonyRouter } from './routes/telephonyRoutes.js';
import { createEngineeringRouter } from './routes/engineeringRoutes.js';
import { createRegulatoryRouter } from './routes/regulatoryRoutes.js';
import { createFeasibilityRouter } from './routes/feasibilityRoutes.js';
import { createGrowthRouter, createPublicWhatsAppWebhookRouter } from './routes/growthRoutes.js';
import { createSecurityControlRouter, ensureSecurityControlReady } from './routes/securityControlRoutes.js';
import { createDataAdminRouter } from './routes/dataAdminRoutes.js';
import { createDocumentRouter } from './routes/documentRoutes.js';
import { createProfessionalCompetencyRouter } from './routes/professionalCompetencyRoutes.js';
import { createIntelligenceRouter } from './routes/intelligenceRoutes.js';
import { createDigitalOrgRouter } from './routes/digitalOrgRoutes.js';
import { createEnterpriseExecutionRouter } from './routes/enterpriseExecutionRoutes.js';
import { createBusinessIntelligenceRouter } from './routes/businessIntelligenceRoutes.js';
import { createIntegrationHubRouter } from './routes/integrationHubRoutes.js';
import { createUniversalIntegrationRouter } from './routes/universalIntegrationRoutes.js';
import { createCommercialProductRouter } from './routes/commercialProductRoutes.js';
import { startRoutineScheduler } from './services/routineSchedulerService.js';
import { getDeliveryChannelsStatus } from './services/taskDeliveryService.js';
import { getMultimodalChannelsStatus } from './services/multimodalIntakeService.js';
import { getTelephonyStatus } from './services/telephonyService.js';

const app = express();

// Security Headers (Prompt Mestre Secção 13)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', "default-src 'self'");
  const correlationId = req.headers['x-correlation-id'] || randomUUID();
  res.setHeader('x-correlation-id', correlationId);
  (req as any).correlationId = correlationId;
  next();
});

// Structured JSON logging & Prometheus metrics collection
app.use(structuredLoggerMiddleware);

// Production Tenant Security Gate: Rejects demo identities in production environment
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    const forbiddenDefaults = ['org-demo', 'org_default', 'tenant_demo', 'user@example.com', 'supervisor_user'];
    const tenantHeader = (req.headers['x-tenant-id'] as string) || '';
    const bodyStr = JSON.stringify(req.body || {});

    for (const def of forbiddenDefaults) {
      if (tenantHeader.includes(def) || bodyStr.includes(`"${def}"`)) {
        return res.status(403).json({
          error: `SECURITY_VIOLATION: Demo default identity '${def}' is strictly forbidden in production.`,
          correlationId: (req as any).correlationId
        });
      }
    }
  }
  next();
});

// CORS seguro com fail-closed (Prompt Mestre Secção 3 & Patch AETF-500)
const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS
  ? process.env.CORS_ALLOWED_ORIGINS.split(',').map(o => o.trim())
  : ['http://localhost:3000', 'http://localhost:3001'];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }
    return callback(new Error('CORS_FAIL_CLOSED: Origin not permitted'), false);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-id', 'x-correlation-id', 'x-idempotency-key'],
  exposedHeaders: ['Content-Disposition', 'X-Export-Sha256', 'X-Export-Format', 'X-Document-Sha256', 'X-Document-Version', 'X-Document-Tenant'],
  credentials: true
}));

app.use(express.json({
  limit: '25mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf.toString('utf8');
  }
}));
app.use(express.urlencoded({ extended: false, limit: '2mb' }));

// Configuração de ambiente e Fail-Fast Security Gate
if (process.env.NODE_ENV !== 'test' && !process.env.SKIP_STARTUP_CONFIG_CHECK) {
  enforceStartupConfigGate();
}

// Rotas públicas que não exigem Authorization Bearer JWT
const PUBLIC_PATHS = [
  '/api/v1/health',
  '/api/v1/catalog/integrity',
  '/api/v1/security/threat-report',
  '/api/v1/auth/sso/config',
  '/api/v1/auth/sso/exchange',
  '/api/v1/auth/register',
  '/api/v1/auth/login',
  '/api/v1/auth/password/reset-request',
  '/api/v1/auth/password/reset',
  '/api/v1/auth/accept-invite',
  '/api/v1/webhooks/whatsapp',
  '/api/v1/billing/webhook',
  '/api/v1/intake/phone/webhook',
  '/api/v1/telephony/inbound',
  '/api/v1/telephony/gather'
];

// Rate Limiters (geral, autenticação e webhooks)
const generalRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: Number(process.env.RATE_LIMIT_MAX || 120),
  keyPrefix: 'api'
});
const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: Number(process.env.RATE_LIMIT_AUTH_MAX || 20),
  keyPrefix: 'auth'
});
const webhookRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: Number(process.env.RATE_LIMIT_WEBHOOK_MAX || 60),
  keyPrefix: 'webhook'
});

app.use('/api/v1/auth', authRateLimiter);
app.use('/api/v1/billing/webhook', webhookRateLimiter);
app.use('/api/v1/intake/phone/webhook', webhookRateLimiter);
app.use('/api/v1/telephony/inbound', webhookRateLimiter);
app.use('/api/v1/telephony/gather', webhookRateLimiter);
app.use('/api/v1/webhooks/whatsapp', webhookRateLimiter);
app.use('/api/v1', generalRateLimiter);

// Routers públicos (SSO, Auth email/senha, Convites, WhatsApp-First Webhook) — montados antes do middleware JWT
app.use('/api/v1/auth/login', (req, _res, next) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
  runWithDbContext({ userId: email, isPlatformAdmin: false }, () => next());
});
app.use('/api/v1/auth/register', (req, _res, next) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
  const tenantHint = typeof req.body?.companyName === 'string' ? null : null;
  runWithDbContext({ userId: email, tenantId: tenantHint, isPlatformAdmin: false }, () => next());
});
app.use(createPublicAuthRouter());
app.use(createPublicWhatsAppWebhookRouter());
const authRouter = createAuthRouter();

// Endpoint público de emissão arbitrária: ELIMINADO (Rejeita com 403)
app.post('/api/v1/auth/token', (_req, res) => {
  return res.status(403).json({
    error: 'PUBLIC_TOKEN_ISSUER_DISABLED: Arbitrary public token issuance has been eliminated. Integrate with verified IdP or authenticated enterprise SSO.',
    code: 'PUBLIC_TOKEN_ISSUANCE_FORBIDDEN'
  });
});

// Emissor de teste estritamente desativado fisicamente em produção (B6)
if (process.env.NODE_ENV !== 'production') {
  app.post('/api/v1/auth/test-token', (req, res) => {
    const allowTestIssuer = process.env.ALLOW_TEST_TOKEN_ISSUER === 'true' || process.env.NODE_ENV === 'test';

    if (!allowTestIssuer) {
      return res.status(404).json({
        error: 'NOT_FOUND: Test token issuer is disabled in this environment.',
        code: 'TEST_ISSUER_DISABLED'
      });
    }

    const { tenantId, userId, roles, permissions, adminAuthKey } = req.body;
    if (!tenantId || !userId) {
      return res.status(400).json({ error: 'tenantId and userId are required' });
    }

    const requestedRoles = roles || ['USER'];
    if (requestedRoles.includes('SUPER_ADMIN')) {
      const expectedAdminKey = process.env.TEST_ADMIN_AUTHORIZATION_KEY;
      if (!expectedAdminKey || !adminAuthKey || adminAuthKey !== expectedAdminKey) {
        return res.status(403).json({
          error: 'FORBIDDEN: Self-declared SUPER_ADMIN role rejected without valid admin authorization key',
          code: 'UNAUTHORIZED_ROLE_ESCALATION'
        });
      }
    }

    tokenService.upsertAccount({
      user_id: userId,
      tenant_id: tenantId,
      roles: requestedRoles,
      permissions: permissions || ['READ'],
      status: 'ACTIVE'
    });

    const token = tokenService.signToken({
      tenant_id: tenantId,
      user_id: userId,
      roles: requestedRoles,
      permissions: permissions || ['READ']
    });
    const pgPool = DatabaseDriver.getInstance().getPgPool();
    if (pgPool) {
      const dec = tokenService.verifyToken(token);
      if (dec.valid && dec.payload?.jti) {
        const expIso = new Date((dec.payload.exp || (Math.floor(Date.now() / 1000) + 3600)) * 1000).toISOString();
        void runWithDbContext({ tenantId, userId, isPlatformAdmin: requestedRoles.includes('SUPER_ADMIN') }, () =>
          registerAuthSessionPg(pgPool, {
            jti: dec.payload!.jti!,
            userId,
            tenantId,
            roles: requestedRoles,
            permissions: permissions || ['READ'],
            expiresAt: expIso
          })
        ).catch(() => {});
      }
    }
    res.json({ token, token_type: 'Bearer', expires_in: 3600 });
  });
}

// Middleware de Autenticação e Autorização Multi-Tenant Rigoroso
app.use(async (req, res, next) => {
  const reqPath = req.path;
  const isPublic = PUBLIC_PATHS.some(p => reqPath === p || reqPath.startsWith(`${p}/`));
  if (isPublic) {
    return next();
  }

  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'UNAUTHORIZED: Missing or invalid Authorization header. Expected Bearer <token>.',
      code: 'MISSING_TOKEN',
      correlationId: (req as any).correlationId
    });
  }

  const token = authHeader.slice(7).trim();
  const verifyResult = tokenService.verifyToken(token);
  if (!verifyResult.valid || !verifyResult.payload) {
    const isServiceUnavailable = verifyResult.code === 'REVOCATION_CHECK_UNAVAILABLE';
    return res.status(isServiceUnavailable ? 503 : 401).json({
      error: `UNAUTHORIZED: ${verifyResult.error}`,
      code: verifyResult.code,
      correlationId: (req as any).correlationId
    });
  }

  const payload = verifyResult.payload;
  const pgPool = DatabaseDriver.getInstance().getPgPool();

  // AE-01.2.1: Centralized PostgreSQL revocation check (eliminates operational SQLite dependency)
  if (pgPool && payload.jti) {
    try {
      const pgRev = await isTokenRevokedPg(pgPool, payload.jti);
      if (pgRev.revoked) {
        return res.status(401).json({
          error: `UNAUTHORIZED: Token revogado centralmente (${pgRev.reason || 'REVOKED'}).`,
          code: 'TOKEN_REVOKED',
          correlationId: (req as any).correlationId
        });
      }
    } catch {
      return res.status(503).json({
        error: 'REVOCATION_CHECK_UNAVAILABLE: Verificação centralizada de revogação em PostgreSQL indisponível.',
        code: 'REVOCATION_CHECK_UNAVAILABLE',
        correlationId: (req as any).correlationId
      });
    }
  }

  let effectiveRoles = payload.roles;
  let effectivePermissions = payload.permissions || [];
  let pgVerifiedActive = false;

  // AE-01.2.1: Multi-company membership & user status checked directly in PostgreSQL
  if (pgPool && payload.user_id && payload.tenant_id) {
    try {
      const memCheck = await runWithDbContext(
        { tenantId: String(payload.tenant_id), userId: String(payload.user_id).toLowerCase(), isPlatformAdmin: payload.roles.includes('SUPER_ADMIN') || payload.roles.includes('PLATFORM_ADMIN') },
        () => verifyActiveMembershipPg(pgPool, String(payload.user_id), String(payload.tenant_id))
      );
      if (memCheck.userFound && memCheck.globalStatus !== 'ACTIVE') {
        return res.status(403).json({
          error: `FORBIDDEN: Conta '${payload.user_id}' encontra-se ${memCheck.globalStatus}.`,
          code: 'ACCOUNT_DISABLED',
          correlationId: (req as any).correlationId
        });
      }
      if (memCheck.membershipFound) {
        if (memCheck.membershipStatus !== 'ACTIVE') {
          return res.status(403).json({
            error: `FORBIDDEN: Associação do utilizador '${payload.user_id}' à empresa '${payload.tenant_id}' está ${memCheck.membershipStatus}.`,
            code: 'MEMBERSHIP_REVOKED',
            correlationId: (req as any).correlationId
          });
        }
        effectiveRoles = memCheck.roles;
        if (memCheck.permissions.length > 0) {
          effectivePermissions = memCheck.permissions;
        }
        pgVerifiedActive = true;
      }
    } catch {
      // Allow fallback before migration 003/005 is applied
    }
  }

  // Fallback to local SQLite account store ONLY when PostgreSQL did not authoritatively verify the membership
  if (!pgVerifiedActive) {
    let account: any = null;
    try {
      account = tokenService.getAccount(payload.user_id);
    } catch {
      return res.status(503).json({
        error: 'IDENTITY_STORE_UNAVAILABLE: Identity verification service is temporarily unavailable.',
        code: 'IDENTITY_STORE_UNAVAILABLE',
        correlationId: (req as any).correlationId
      });
    }

    if (process.env.NODE_ENV === 'production' && !account && !pgPool) {
      return res.status(401).json({
        error: `UNAUTHORIZED: User '${payload.user_id}' does not exist in persistent identity store.`,
        code: 'USER_NOT_REGISTERED',
        correlationId: (req as any).correlationId
      });
    }

    if (account) {
      if (account.status !== 'ACTIVE') {
        return res.status(403).json({
          error: `FORBIDDEN: Account for user '${payload.user_id}' is ${account.status}.`,
          code: 'ACCOUNT_DISABLED',
          correlationId: (req as any).correlationId
        });
      }
      if (account.tenant_id !== payload.tenant_id) {
        return res.status(403).json({
          error: `CROSS_TENANT_ACCESS_FORBIDDEN: Authenticated account belongs to '${account.tenant_id}', but token requested '${payload.tenant_id}'.`,
          code: 'TENANT_MISMATCH',
          correlationId: (req as any).correlationId
        });
      }
      effectiveRoles = account.roles;
    }
  }

  const headerTenantId = req.headers['x-tenant-id'] as string;
  if (headerTenantId && headerTenantId !== payload.tenant_id) {
    return res.status(403).json({
      error: `CROSS_TENANT_ACCESS_FORBIDDEN: Header x-tenant-id '${headerTenantId}' does not match authenticated token tenant '${payload.tenant_id}'.`,
      code: 'TENANT_MISMATCH',
      correlationId: (req as any).correlationId
    });
  }

  if (reqPath !== '/api/v1/auth/switch-company' && req.body && typeof req.body === 'object' && req.body.tenantId && req.body.tenantId !== payload.tenant_id) {
    return res.status(403).json({
      error: `CROSS_TENANT_ACCESS_FORBIDDEN: Body tenantId '${req.body.tenantId}' does not match authenticated token tenant '${payload.tenant_id}'.`,
      code: 'TENANT_MISMATCH',
      correlationId: (req as any).correlationId
    });
  }

  const adminRoutes = ['/api/v1/apcatos/provision', '/api/v1/companies'];
  if (req.method === 'POST' && adminRoutes.some(r => reqPath.startsWith(r))) {
    const hasAdmin = effectiveRoles.includes('ADMIN') || effectiveRoles.includes('SUPER_ADMIN');
    if (!hasAdmin) {
      return res.status(403).json({
        error: 'FORBIDDEN: Administrative role required for this resource.',
        code: 'INSUFFICIENT_PERMISSIONS',
        correlationId: (req as any).correlationId
      });
    }
  }

  const enrichedAuth = { ...payload, roles: effectiveRoles, permissions: effectivePermissions };
  (req as any).auth = enrichedAuth;
  (req as any).tenantId = payload.tenant_id;
  (req as any).userId = payload.user_id;

  // AE-C04 GAP-C04-02: Perfil AUDITOR estritamente read-only em métodos mutáveis HTTP
  const upperRoles = effectiveRoles.map((r: string) => String(r).toUpperCase());
  const isAuditorOnly =
    upperRoles.includes('AUDITOR') &&
    !upperRoles.some((r: string) =>
      ['ADMIN', 'SUPER_ADMIN', 'PLATFORM_ADMIN', 'APPROVER', 'SUPERVISOR', 'OPERATOR', 'AGENT', 'OWNER', 'MANAGER', 'TREASURY'].includes(r)
    );
  const isReadMethod = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
  const isLogout = req.method === 'POST' && reqPath === '/api/v1/auth/logout';
  if (isAuditorOnly && !isReadMethod && !isLogout) {
    return res.status(403).json({
      error: 'AUDITOR_READ_ONLY_FORBIDDEN: O perfil AUDITOR tem acesso estritamente de leitura.',
      code: 'AUDITOR_READ_ONLY_FORBIDDEN',
      correlationId: (req as any).correlationId
    });
  }

  const isPlatformAdmin = effectiveRoles.includes('SUPER_ADMIN') || effectiveRoles.includes('PLATFORM_ADMIN');
  return runWithDbContext(
    {
      tenantId: String(payload.tenant_id),
      userId: String(payload.user_id).toLowerCase(),
      isPlatformAdmin
    },
    () => next()
  );
});

const registry = RolePackRegistry.getInstance();

// Health Check & Manifest (Includes Real Database Healthcheck + Readiness Subsystems)
app.get('/api/v1/health', async (_req, res) => {
  const manifest = registry.manifest();
  const dbHealth = await DatabaseDriver.getInstance().healthCheck();
  const queueStatus = RedisQueueProvider.getInstance().getStatus();
  const modelKeys = ModelGateway.getInstance().getApiKeysConfig();
  const hasLiveLlm = modelKeys.gemini.configured || modelKeys.openai.configured || modelKeys.anthropic.configured;
  const erpConnectors = ConnectorRegistry.getInstance().getAllConnectors().filter(c => c.connectorId.startsWith('T.ERP.'));
  const govConnectors = ConnectorRegistry.getInstance().getAllConnectors().filter(c => c.connectorId.startsWith('T.GOV.'));
  const deliveryStatus = getDeliveryChannelsStatus();
  const multimodalStatus = getMultimodalChannelsStatus();
  const telephonyStatus = getTelephonyStatus();

  res.status(dbHealth.ok ? 200 : 503).json({
    status: dbHealth.ok ? 'HEALTHY' : 'DEGRADED',
    system: 'AI Employee Platform — Digital Workforce OS',
    environment: process.env.NODE_ENV || 'development',
    manifest,
    readiness: {
      database: {
        isConnected: dbHealth.ok,
        ok: dbHealth.ok,
        driver: dbHealth.driver,
        mode: dbHealth.mode,
        latencyMs: dbHealth.latencyMs,
        tablesCount: dbHealth.tablesCount,
        ...(dbHealth.error ? { error: dbHealth.error } : {})
      },
      queue: queueStatus,
      llmConfigured: hasLiveLlm,
      rateLimiterActive: true,
      structuredLoggingActive: true,
      erpConnectors: {
        total: erpConnectors.length,
        configured: erpConnectors.filter(c => c.hasAuth).length,
        providers: erpConnectors.map(c => c.provider)
      },
      govConnectors: {
        total: govConnectors.length,
        configured: govConnectors.filter(c => c.hasAuth).length,
        providers: govConnectors.map(c => c.provider),
        readOnly: true
      },
      deliveryChannels: {
        emailConfigured: deliveryStatus.EMAIL.configured,
        whatsappConfigured: deliveryStatus.WHATSAPP.configured,
        emailProvider: deliveryStatus.EMAIL.provider,
        whatsappProvider: deliveryStatus.WHATSAPP.provider
      },
      multimodalChannels: {
        voiceConfigured: multimodalStatus.VOICE.configured,
        videoConfigured: multimodalStatus.VIDEO.configured,
        phoneWebhookConfigured: multimodalStatus.PHONE_CALL.configured,
        voiceSttProvider: multimodalStatus.VOICE.serverSttProvider,
        phoneProvider: multimodalStatus.PHONE_CALL.provider
      },
      telephony: {
        twilioConfigured: telephonyStatus.twilioConfigured,
        inboundWebhookConfigured: telephonyStatus.inboundWebhookConfigured,
        outboundWebhookConfigured: telephonyStatus.outboundWebhookConfigured,
        provider: telephonyStatus.provider
      },
      uptimeSeconds: Math.round(process.uptime())
    },
    timestamp: new Date().toISOString()
  });
});

// Modular Domain Routers
app.use(authRouter);
app.use(createConnectorRouter());
app.use(createDocumentRouter());
app.use(createEmployeeRouter());
app.use(createApprovalRouter());
app.use(createBillingRouter());
app.use(createCompanyRouter());
app.use(createMultimodalRouter());
app.use(createTelephonyRouter());
app.use(createEngineeringRouter());
app.use(createRegulatoryRouter());
app.use(createFeasibilityRouter());
app.use(createGrowthRouter());
app.use(createSecurityControlRouter());
app.use(createDataAdminRouter());
app.use(createProfessionalCompetencyRouter());
app.use(createIntelligenceRouter());
app.use(createDigitalOrgRouter());
app.use(createEnterpriseExecutionRouter());
app.use(createBusinessIntelligenceRouter());
app.use(createIntegrationHubRouter());
app.use(createUniversalIntegrationRouter());
app.use(createCommercialProductRouter());
app.use(createLegacyEnginesRouter());

const PORT = process.env.PORT || 4000;

export { app };

if (process.env.NODE_ENV !== 'test' && !process.env.SKIP_SERVER_LISTEN) {
  app.listen(PORT, () => {
    console.log(`AI Employee Platform API Server listening on port ${PORT}`);
    if (DatabaseDriver.getInstance().getPgPool()) {
      void ensureSecurityControlReady().catch(err => {
        console.error('[AE-01.1] Operational security migration failed:', err?.message || err);
      });
    }
    startRoutineScheduler();
  });
}
