import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { DatabaseDriver } from '@ai-employee/shared';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  appendCallTurn,
  buildGatherResponseTwiml,
  buildInboundGreetingTwiml,
  endCallSession,
  getTelephonyStatus,
  initiateOutboundCall,
  startCallSession
} from '../services/telephonyService.js';

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function mapDtmfToRoleKey(digits?: string): string | undefined {
  switch (String(digits || '').trim()) {
    case '1':
      return 'closing';
    case '2':
      return 'recruitment';
    case '3':
      return 'lead_generation';
    case '0':
      return 'ceo_assistant';
    default:
      return undefined;
  }
}

export function createTelephonyRouter(): Router {
  const router = Router();

  router.get('/api/v1/telephony/status', (_req, res) => {
    res.json(getTelephonyStatus());
  });

  router.get('/api/v1/telephony/calls', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'phone_calls',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const calls = rows
      .map(r => r.data as Record<string, any>)
      .sort((a, b) => String(b.updatedAt || b.startedAt || '').localeCompare(String(a.updatedAt || a.startedAt || '')));
    res.json({ count: calls.length, calls });
  });

  router.post('/api/v1/telephony/calls/start', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const actorId = auth?.user_id || 'operator';
    const { direction, clientPhone, roleKey } = req.body || {};
    const safeDirection = direction === 'INBOUND' || direction === 'OUTBOUND' ? direction : 'BROWSER_VOICE';

    const call = await startCallSession({
      tenantId,
      actorId,
      direction: safeDirection,
      clientPhone,
      roleKey
    });
    res.status(201).json(call);
  });

  router.post('/api/v1/telephony/calls/:callId/turn', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const actorId = auth?.user_id || 'operator';
    const { clientText, roleKey, returnViaWhatsapp } = req.body || {};

    try {
      const result = await appendCallTurn({
        callId: req.params.callId,
        tenantId,
        actorId,
        clientText,
        roleKey,
        returnViaWhatsapp: Boolean(returnViaWhatsapp)
      });
      return res.status(result.httpStatus).json(result);
    } catch (err: any) {
      const status = err?.statusCode || 500;
      return res.status(status).json({ error: err?.message || 'Falha ao processar fala na chamada' });
    }
  });

  router.post('/api/v1/telephony/calls/:callId/end', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const actorId = auth?.user_id || 'operator';

    try {
      const call = await endCallSession({
        callId: req.params.callId,
        tenantId,
        actorId
      });
      return res.json(call);
    } catch (err: any) {
      const status = err?.statusCode || 500;
      return res.status(status).json({ error: err?.message || 'Falha ao encerrar chamada' });
    }
  });

  router.post('/api/v1/telephony/calls/outbound', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const actorId = auth?.user_id || 'operator';
    const { toPhone, roleKey, message, taskId, allowClientReply } = req.body || {};

    try {
      const call = await initiateOutboundCall({
        tenantId,
        actorId,
        toPhone,
        roleKey,
        message,
        taskId,
        allowClientReply: Boolean(allowClientReply)
      });
      return res.status(call.status === 'FAILED' ? 502 : 201).json(call);
    } catch (err: any) {
      const status = err?.statusCode || 500;
      return res.status(status).json({ error: err?.message || 'Falha ao iniciar chamada' });
    }
  });

  // Public secured Twilio/IVR inbound webhook
  router.post('/api/v1/telephony/inbound', async (req, res) => {
    const expectedSecret = process.env.TELEPHONY_WEBHOOK_SECRET;
    if (!expectedSecret) {
      return res.status(503).json({
        error: 'TELEPHONY_WEBHOOK_NOT_CONFIGURED: Defina TELEPHONY_WEBHOOK_SECRET no ficheiro .env.',
        code: 'TELEPHONY_WEBHOOK_NOT_CONFIGURED'
      });
    }

    const provided = String(req.headers['x-telephony-secret'] || req.query.secret || '');
    if (!provided || !secretsMatch(provided, expectedSecret)) {
      return res.status(401).json({ error: 'INVALID_TELEPHONY_SECRET', code: 'INVALID_TELEPHONY_SECRET' });
    }

    const body = req.body || {};
    const fromPhone = String(body.From || body.callerPhone || 'inbound').trim();
    const callSid = typeof body.CallSid === 'string' ? body.CallSid : undefined;
    const tenantId = String(body.tenantId || process.env.TELEPHONY_DEFAULT_TENANT_ID || 'tenant_local_demo');

    const call = await startCallSession({
      tenantId,
      actorId: `phone:${fromPhone}`,
      direction: 'INBOUND',
      clientPhone: fromPhone,
      externalCallSid: callSid,
      provider: callSid ? 'TWILIO_VOICE' : 'GENERIC_IVR_WEBHOOK'
    });

    const gatherUrl = `/api/v1/telephony/gather?callId=${encodeURIComponent(call.callId)}&secret=${encodeURIComponent(expectedSecret)}`;
    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    return res.status(200).send(buildInboundGreetingTwiml(gatherUrl));
  });

  // Public secured Twilio/IVR multi-turn gather webhook
  router.post('/api/v1/telephony/gather', async (req, res) => {
    const expectedSecret = process.env.TELEPHONY_WEBHOOK_SECRET;
    if (!expectedSecret) {
      return res.status(503).json({
        error: 'TELEPHONY_WEBHOOK_NOT_CONFIGURED: Defina TELEPHONY_WEBHOOK_SECRET no ficheiro .env.',
        code: 'TELEPHONY_WEBHOOK_NOT_CONFIGURED'
      });
    }

    const provided = String(req.headers['x-telephony-secret'] || req.query.secret || '');
    if (!provided || !secretsMatch(provided, expectedSecret)) {
      return res.status(401).json({ error: 'INVALID_TELEPHONY_SECRET', code: 'INVALID_TELEPHONY_SECRET' });
    }

    const body = req.body || {};
    const digits = String(body.Digits || '').trim();
    const speech = String(body.SpeechResult || body.transcript || body.TranscriptionText || '').trim();
    const mappedRole = mapDtmfToRoleKey(digits);
    const tenantId = String(body.tenantId || process.env.TELEPHONY_DEFAULT_TENANT_ID || 'tenant_local_demo');
    const fromPhone = String(body.From || body.callerPhone || 'inbound').trim();
    let callId = String(req.query.callId || body.callId || '').trim();

    if (!callId) {
      const created = await startCallSession({
        tenantId,
        actorId: `phone:${fromPhone}`,
        direction: 'INBOUND',
        clientPhone: fromPhone,
        roleKey: mappedRole,
        externalCallSid: typeof body.CallSid === 'string' ? body.CallSid : undefined,
        provider: body.CallSid ? 'TWILIO_VOICE' : 'GENERIC_IVR_WEBHOOK'
      });
      callId = created.callId;
    }

    const gatherUrl = `/api/v1/telephony/gather?callId=${encodeURIComponent(callId)}&secret=${encodeURIComponent(expectedSecret)}`;
    if (!speech && mappedRole) {
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(
        buildGatherResponseTwiml(`Ligado ao departamento seleccionado (${mappedRole}). Fale agora o seu pedido.`, gatherUrl)
      );
    }

    if (!speech) {
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(
        buildGatherResponseTwiml('Não compreendi o pedido. Por favor repita de forma clara.', gatherUrl)
      );
    }

    try {
      const outcome = await appendCallTurn({
        callId,
        tenantId,
        actorId: `phone:${fromPhone}`,
        clientText: speech,
        roleKey: mappedRole,
        returnViaWhatsapp: true
      });
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(buildGatherResponseTwiml(outcome.replyText, gatherUrl));
    } catch {
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(
        buildGatherResponseTwiml('Ocorreu um erro ao processar o seu pedido. Tente novamente.', gatherUrl)
      );
    }
  });

  return router;
}
