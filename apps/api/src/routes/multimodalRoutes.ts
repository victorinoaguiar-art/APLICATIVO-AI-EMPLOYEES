import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { DatabaseDriver } from '@ai-employee/shared';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  executeMultimodalIntake,
  getMultimodalChannelsStatus,
  IntakeChannel
} from '../services/multimodalIntakeService.js';

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function escapeXml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function createMultimodalRouter(): Router {
  const router = Router();

  router.get('/api/v1/intake/channels', (_req, res) => {
    res.json(getMultimodalChannelsStatus());
  });

  router.get('/api/v1/intake/history', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere(
      'multimodal_intakes',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const intakes = rows
      .map(r => r.data as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.json({
      count: intakes.length,
      intakes
    });
  });

  router.post('/api/v1/intake/multimodal', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const actorId = auth?.user_id || 'operator';

    const { channel, roleKey, title, transcript, callerPhone, returnViaWhatsapp, delivery, media, approvalId } = req.body || {};
    const validChannel: IntakeChannel | null =
      channel === 'VOICE' || channel === 'VIDEO' || channel === 'PHONE_CALL' ? channel : null;

    if (!validChannel) {
      return res.status(400).json({ error: 'channel must be VOICE, VIDEO, or PHONE_CALL' });
    }

    try {
      const result = await executeMultimodalIntake({
        channel: validChannel,
        tenantId,
        actorId,
        roleKey,
        title,
        transcript,
        callerPhone,
        returnViaWhatsapp: Boolean(returnViaWhatsapp),
        delivery,
        media,
        approvalId
      });
      return res.status(result.httpStatus).json(result);
    } catch (err: any) {
      const status = err?.statusCode === 422 ? 422 : 503;
      return res.status(status).json({
        error: err?.message || 'Falha ao processar entrada multimodal',
        code: err?.code || 'MULTIMODAL_INTAKE_FAILED'
      });
    }
  });

  router.post('/api/v1/intake/phone/webhook', async (req, res) => {
    const expectedSecret = process.env.TELEPHONY_WEBHOOK_SECRET;
    if (!expectedSecret) {
      return res.status(503).json({
        error: 'TELEPHONY_WEBHOOK_NOT_CONFIGURED: Defina TELEPHONY_WEBHOOK_SECRET no ficheiro .env.',
        code: 'TELEPHONY_WEBHOOK_NOT_CONFIGURED'
      });
    }

    const headerSecret = String(req.headers['x-telephony-secret'] || '');
    const querySecret = String(req.query.secret || '');
    const provided = headerSecret || querySecret;
    if (!provided || !secretsMatch(provided, expectedSecret)) {
      return res.status(401).json({
        error: 'INVALID_TELEPHONY_SECRET',
        code: 'INVALID_TELEPHONY_SECRET'
      });
    }

    const body = req.body || {};
    const callerPhone = String(body.callerPhone || body.From || '').trim();
    const transcript = String(body.transcript || body.SpeechResult || body.TranscriptionText || '').trim();
    const recordingUrl = typeof (body.recordingUrl || body.RecordingUrl) === 'string'
      ? String(body.recordingUrl || body.RecordingUrl)
      : undefined;
    const tenantId = String(body.tenantId || process.env.TELEPHONY_DEFAULT_TENANT_ID || 'tenant_local_demo');
    const roleKey = typeof body.roleKey === 'string' ? body.roleKey : undefined;
    const returnViaWhatsapp = body.returnViaWhatsapp !== false;
    const wantsTwiml =
      req.query.format === 'twiml' ||
      String(req.headers.accept || '').includes('xml') ||
      Boolean(body.CallSid);

    try {
      const result = await executeMultimodalIntake({
        channel: 'PHONE_CALL',
        tenantId,
        actorId: callerPhone ? `phone:${callerPhone}` : 'phone:inbound',
        roleKey,
        transcript,
        callerPhone: callerPhone || undefined,
        returnViaWhatsapp,
        ...(recordingUrl ? { media: { recordingUrl, fileName: `call_${body.CallSid || Date.now()}.wav` } } : {})
      });

      if (wantsTwiml) {
        const spoken = result.status === 'PENDING_HUMAN_APPROVAL'
          ? `A sua tarefa foi registada com referência ${result.taskId} e aguarda aprovação humana.`
          : `A sua tarefa foi recebida e executada com sucesso. Referência ${result.taskId}.`;
        res.setHeader('Content-Type', 'text/xml; charset=utf-8');
        return res.status(200).send(`<Response><Say language="pt-PT">${escapeXml(spoken)}</Say></Response>`);
      }

      return res.status(result.httpStatus).json(result);
    } catch (err: any) {
      if (wantsTwiml) {
        res.setHeader('Content-Type', 'text/xml; charset=utf-8');
        return res.status(200).send(
          `<Response><Say language="pt-PT">${escapeXml('Não foi possível processar a instrução telefónica. Tente novamente.')}</Say></Response>`
        );
      }
      const status = err?.statusCode === 422 ? 422 : 503;
      return res.status(status).json({
        error: err?.message || 'Falha no webhook telefónico',
        code: err?.code || 'TELEPHONY_WEBHOOK_FAILED'
      });
    }
  });

  return router;
}
