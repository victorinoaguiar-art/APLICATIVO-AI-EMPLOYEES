import { createHash, randomUUID } from 'node:crypto';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { DatabaseDriver } from '@ai-employee/shared';
import { executeMultimodalIntake } from './multimodalIntakeService.js';
import { resolveEmployeeCustomName } from './employeeContextBuilder.js';

export type CallDirection = 'INBOUND' | 'OUTBOUND' | 'BROWSER_VOICE';

export interface CallTurn {
  turnId: string;
  speaker: 'CLIENT' | 'AI_EMPLOYEE' | 'SYSTEM';
  text: string;
  taskId?: string;
  approvalId?: string;
  status?: string;
  timestamp: string;
}

export interface PhoneCallRecord {
  callId: string;
  tenantId: string;
  direction: CallDirection;
  clientPhone: string;
  roleKey: string;
  displayName: string;
  provider: string;
  externalCallSid?: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'QUEUED_PENDING_PROVIDER_CONFIG' | 'PENDING_HUMAN_APPROVAL' | 'FAILED';
  turns: CallTurn[];
  transcriptSha256: string;
  reason?: string;
  actor: string;
  startedAt: string;
  updatedAt: string;
  endedAt?: string;
}

export interface TelephonyStatus {
  twilioConfigured: boolean;
  inboundWebhookConfigured: boolean;
  outboundWebhookConfigured: boolean;
  provider: string;
  inboundPath: string;
  gatherPath: string;
  requiredEnvVars: string[];
}

function escapeXml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizePhoneDigits(raw?: string): string {
  return String(raw || '').replace(/\D/g, '');
}

function computeTranscriptHash(turns: CallTurn[]): string {
  const payload = turns.map(t => `${t.timestamp}|${t.speaker}|${t.text}`).join('\n');
  return `sha256:${createHash('sha256').update(payload, 'utf8').digest('hex')}`;
}

export function getTelephonyStatus(): TelephonyStatus {
  const hasTwilio = Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE_NUMBER
  );
  const hasInboundSecret = Boolean(process.env.TELEPHONY_WEBHOOK_SECRET);
  const hasOutboundWebhook = Boolean(process.env.TELEPHONY_OUTBOUND_WEBHOOK_URL);

  const provider = hasTwilio
    ? 'TWILIO_VOICE'
    : hasOutboundWebhook
      ? 'OUTBOUND_WEBHOOK'
      : hasInboundSecret
        ? 'GENERIC_IVR_WEBHOOK'
        : 'BROWSER_VOICE_ONLY';

  return {
    twilioConfigured: hasTwilio,
    inboundWebhookConfigured: hasInboundSecret,
    outboundWebhookConfigured: hasOutboundWebhook || hasTwilio,
    provider,
    inboundPath: '/api/v1/telephony/inbound',
    gatherPath: '/api/v1/telephony/gather',
    requiredEnvVars: [
      'TWILIO_ACCOUNT_SID',
      'TWILIO_AUTH_TOKEN',
      'TWILIO_PHONE_NUMBER',
      'TELEPHONY_WEBHOOK_SECRET',
      'TELEPHONY_OUTBOUND_WEBHOOK_URL (alternativa SIP/Webhook)'
    ]
  };
}

export function buildInboundGreetingTwiml(gatherUrl: string): string {
  const safeUrl = escapeXml(gatherUrl);
  const greeting = escapeXml(
    'Bem-vindo à Plataforma de Funcionários de IA. Para contabilidade prima um, para recursos humanos prima dois, para comercial prima três, ou fale directamente o seu pedido após o sinal.'
  );
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Gather input="speech dtmf" language="pt-PT" timeout="6" numDigits="1" action="${safeUrl}" method="POST"><Say language="pt-PT">${greeting}</Say></Gather><Say language="pt-PT">Não detectámos resposta. Obrigado por ligar.</Say></Response>`;
}

export function buildGatherResponseTwiml(spokenReply: string, gatherUrl: string): string {
  const safeUrl = escapeXml(gatherUrl);
  const clipped = spokenReply.length > 600 ? `${spokenReply.slice(0, 600)}...` : spokenReply;
  const safeReply = escapeXml(clipped);
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="pt-PT">${safeReply}</Say><Gather input="speech dtmf" language="pt-PT" timeout="6" numDigits="1" action="${safeUrl}" method="POST"><Say language="pt-PT">Deseja mais alguma coisa? Pode falar agora ou desligar.</Say></Gather><Say language="pt-PT">Obrigado por contactar a Plataforma de Funcionários de IA.</Say></Response>`;
}

export async function startCallSession(params: {
  tenantId: string;
  actorId: string;
  direction: CallDirection;
  clientPhone?: string;
  roleKey?: string;
  externalCallSid?: string;
  provider?: string;
}): Promise<PhoneCallRecord> {
  const registry = RolePackRegistry.getInstance();
  const role = (params.roleKey && registry.get(params.roleKey)) || registry.get('ceo_assistant') || registry.list()[0];
  const customName = await resolveEmployeeCustomName(params.tenantId, role.role_key);
  const effectiveDisplayName = customName ? `${customName} (${role.display_name})` : role.display_name;
  const now = new Date().toISOString();
  const callId = `call_${Date.now()}_${randomUUID().slice(0, 8)}`;

  const initialTurn: CallTurn = {
    turnId: `turn_${randomUUID().slice(0, 8)}`,
    speaker: 'SYSTEM',
    text: `Chamada iniciada com ${effectiveDisplayName} (${params.direction}).`,
    timestamp: now
  };

  const record: PhoneCallRecord = {
    callId,
    tenantId: params.tenantId,
    direction: params.direction,
    clientPhone: params.clientPhone?.trim() || 'browser-voice',
    roleKey: role.role_key,
    displayName: effectiveDisplayName,
    provider: params.provider || (params.direction === 'BROWSER_VOICE' ? 'BROWSER_WEB_SPEECH' : 'TELEPHONY_IVR'),
    ...(params.externalCallSid ? { externalCallSid: params.externalCallSid } : {}),
    status: 'IN_PROGRESS',
    turns: [initialTurn],
    transcriptSha256: computeTranscriptHash([initialTurn]),
    actor: params.actorId,
    startedAt: now,
    updatedAt: now
  };

  const db = DatabaseDriver.getInstance();
  await db.insert('phone_calls', callId, record);
  await db.insert('audit_events', `audit_call_start_${callId}`, {
    tenantId: params.tenantId,
    callId,
    direction: record.direction,
    clientPhone: record.clientPhone,
    roleKey: record.roleKey,
    actor: params.actorId,
    eventType: 'PHONE_CALL_STARTED',
    timestamp: now
  });

  return record;
}

export async function appendCallTurn(params: {
  callId: string;
  tenantId: string;
  actorId: string;
  clientText: string;
  roleKey?: string;
  returnViaWhatsapp?: boolean;
}): Promise<{
  httpStatus: 200 | 202;
  call: PhoneCallRecord;
  replyText: string;
  status: 'COMPLETED' | 'PENDING_HUMAN_APPROVAL';
  taskId: string;
  approvalId?: string;
  deliveries?: unknown[];
}> {
  const db = DatabaseDriver.getInstance();
  const stored = await db.findById('phone_calls', params.callId);
  if (!stored) {
    const err = new Error(`Chamada '${params.callId}' não encontrada.`) as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const call = { ...(stored.data as unknown as PhoneCallRecord), callId: params.callId };
  if (params.tenantId && call.tenantId && call.tenantId !== params.tenantId) {
    const err = new Error('CROSS_TENANT_ACCESS_FORBIDDEN') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const cleanText = String(params.clientText || '').trim();
  if (!cleanText) {
    const err = new Error('clientText é obrigatório') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const nowClient = new Date().toISOString();
  const clientTurn: CallTurn = {
    turnId: `turn_${randomUUID().slice(0, 8)}`,
    speaker: 'CLIENT',
    text: cleanText,
    timestamp: nowClient
  };

  const execResult = await executeMultimodalIntake({
    channel: 'PHONE_CALL',
    tenantId: call.tenantId,
    actorId: params.actorId,
    roleKey: params.roleKey || call.roleKey,
    transcript: cleanText,
    callerPhone: call.clientPhone !== 'browser-voice' ? call.clientPhone : undefined,
    returnViaWhatsapp: Boolean(params.returnViaWhatsapp && call.clientPhone !== 'browser-voice')
  });

  const nowReply = new Date().toISOString();
  const executionObj = (execResult.execution || {}) as { output?: string };
  const replyText = execResult.status === 'PENDING_HUMAN_APPROVAL'
    ? execResult.message || 'Pedido registado e retido para aprovação humana obrigatória.'
    : String(executionObj.output || `Tarefa ${execResult.taskId} concluída com sucesso.`);

  const replyTurn: CallTurn = {
    turnId: `turn_${randomUUID().slice(0, 8)}`,
    speaker: execResult.status === 'PENDING_HUMAN_APPROVAL' ? 'SYSTEM' : 'AI_EMPLOYEE',
    text: replyText,
    taskId: execResult.taskId,
    ...(execResult.approvalId ? { approvalId: execResult.approvalId } : {}),
    status: execResult.status,
    timestamp: nowReply
  };

  const updatedTurns = [...(Array.isArray(call.turns) ? call.turns : []), clientTurn, replyTurn];
  const updatedStatus = execResult.status === 'PENDING_HUMAN_APPROVAL'
    ? 'PENDING_HUMAN_APPROVAL'
    : 'IN_PROGRESS';
  const transcriptSha256 = computeTranscriptHash(updatedTurns);

  const updatedCall: PhoneCallRecord = {
    ...call,
    roleKey: execResult.employee?.role_key || call.roleKey,
    displayName: execResult.employee
      ? (execResult.employee.customName
          ? `${execResult.employee.customName} (${execResult.employee.display_name})`
          : execResult.employee.display_name)
      : call.displayName,
    turns: updatedTurns,
    status: updatedStatus,
    transcriptSha256,
    updatedAt: nowReply
  };

  await db.update('phone_calls', call.callId, {
    roleKey: updatedCall.roleKey,
    displayName: updatedCall.displayName,
    turns: updatedTurns,
    status: updatedStatus,
    transcriptSha256,
    updatedAt: nowReply
  });

  return {
    httpStatus: execResult.httpStatus,
    call: updatedCall,
    replyText,
    status: execResult.status,
    taskId: execResult.taskId,
    approvalId: execResult.approvalId,
    deliveries: execResult.deliveries
  };
}

export async function endCallSession(params: {
  callId: string;
  tenantId: string;
  actorId: string;
}): Promise<PhoneCallRecord> {
  const db = DatabaseDriver.getInstance();
  const stored = await db.findById('phone_calls', params.callId);
  if (!stored) {
    const err = new Error(`Chamada '${params.callId}' não encontrada.`) as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const call = { ...(stored.data as unknown as PhoneCallRecord), callId: params.callId };
  if (params.tenantId && call.tenantId && call.tenantId !== params.tenantId) {
    const err = new Error('CROSS_TENANT_ACCESS_FORBIDDEN') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const now = new Date().toISOString();
  const endTurn: CallTurn = {
    turnId: `turn_${randomUUID().slice(0, 8)}`,
    speaker: 'SYSTEM',
    text: 'Chamada encerrada.',
    timestamp: now
  };
  const updatedTurns = [...(Array.isArray(call.turns) ? call.turns : []), endTurn];
  const finalStatus = call.status === 'PENDING_HUMAN_APPROVAL' ? 'PENDING_HUMAN_APPROVAL' : 'COMPLETED';
  const transcriptSha256 = computeTranscriptHash(updatedTurns);

  const updatedCall: PhoneCallRecord = {
    ...call,
    turns: updatedTurns,
    status: finalStatus,
    transcriptSha256,
    updatedAt: now,
    endedAt: now
  };

  await db.update('phone_calls', call.callId, {
    turns: updatedTurns,
    status: finalStatus,
    transcriptSha256,
    updatedAt: now,
    endedAt: now
  });

  await db.insert('audit_events', `audit_call_end_${call.callId}`, {
    tenantId: call.tenantId,
    callId: call.callId,
    status: finalStatus,
    turnsCount: updatedTurns.length,
    transcriptSha256,
    actor: params.actorId,
    eventType: 'PHONE_CALL_ENDED',
    timestamp: now
  });

  return updatedCall;
}

export async function initiateOutboundCall(params: {
  tenantId: string;
  actorId: string;
  toPhone: string;
  roleKey?: string;
  message: string;
  taskId?: string;
  allowClientReply?: boolean;
}): Promise<PhoneCallRecord> {
  const cleanPhone = sanitizePhoneDigits(params.toPhone);
  if (cleanPhone.length < 8 || cleanPhone.length > 15) {
    const err = new Error('Número de telefone inválido (use formato internacional, ex: +244923111222).') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const cleanMessage = String(params.message || '').trim();
  if (!cleanMessage) {
    const err = new Error('A mensagem a transmitir na chamada é obrigatória.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const registry = RolePackRegistry.getInstance();
  const role = (params.roleKey && registry.get(params.roleKey)) || registry.get('ceo_assistant') || registry.list()[0];
  const customName = await resolveEmployeeCustomName(params.tenantId, role.role_key);
  const effectiveDisplayName = customName ? `${customName} (${role.display_name})` : role.display_name;
  const now = new Date().toISOString();
  const callId = `call_out_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const formattedTo = `+${cleanPhone}`;

  const outboundTurn: CallTurn = {
    turnId: `turn_${randomUUID().slice(0, 8)}`,
    speaker: 'AI_EMPLOYEE',
    text: cleanMessage,
    ...(params.taskId ? { taskId: params.taskId } : {}),
    timestamp: now
  };

  let status: PhoneCallRecord['status'] = 'QUEUED_PENDING_PROVIDER_CONFIG';
  let provider = 'NONE';
  let externalCallSid: string | undefined;
  let reason: string | undefined;

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromPhone = process.env.TWILIO_PHONE_NUMBER;
  const outboundWebhook = process.env.TELEPHONY_OUTBOUND_WEBHOOK_URL;

  if (sid && authToken && fromPhone) {
    provider = 'TWILIO_VOICE';
    const twiml = params.allowClientReply && process.env.TELEPHONY_WEBHOOK_SECRET
      ? buildGatherResponseTwiml(
          cleanMessage,
          `/api/v1/telephony/gather?callId=${encodeURIComponent(callId)}&secret=${encodeURIComponent(process.env.TELEPHONY_WEBHOOK_SECRET)}`
        )
      : `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="pt-PT">${escapeXml(cleanMessage)}</Say></Response>`;

    try {
      const body = new URLSearchParams({
        To: formattedTo,
        From: fromPhone,
        Twiml: twiml
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: body.toString()
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { sid?: string };
        status = 'IN_PROGRESS';
        externalCallSid = data.sid;
      } else {
        status = 'FAILED';
        reason = `Twilio respondeu HTTP ${res.status}.`;
      }
    } catch (err: any) {
      status = 'FAILED';
      reason = `Falha ao contactar Twilio: ${err?.message || 'erro de rede'}`;
    }
  } else if (outboundWebhook) {
    provider = 'OUTBOUND_WEBHOOK';
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.TELEPHONY_OUTBOUND_WEBHOOK_TOKEN) {
        headers.Authorization = `Bearer ${process.env.TELEPHONY_OUTBOUND_WEBHOOK_TOKEN}`;
      }
      const res = await fetch(outboundWebhook, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          callId,
          to: formattedTo,
          message: cleanMessage,
          roleKey: role.role_key,
          taskId: params.taskId || null,
          allowClientReply: Boolean(params.allowClientReply)
        })
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { sid?: string; callSid?: string; id?: string };
        status = 'IN_PROGRESS';
        externalCallSid = data.callSid || data.sid || data.id;
      } else {
        status = 'FAILED';
        reason = `TELEPHONY_OUTBOUND_WEBHOOK_URL respondeu HTTP ${res.status}.`;
      }
    } catch (err: any) {
      status = 'FAILED';
      reason = `Falha ao contactar TELEPHONY_OUTBOUND_WEBHOOK_URL: ${err?.message || 'erro de rede'}`;
    }
  } else {
    status = process.env.NODE_ENV === 'production' ? 'FAILED' : 'QUEUED_PENDING_PROVIDER_CONFIG';
    reason = 'Nenhum provedor de chamadas configurado. Defina TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_PHONE_NUMBER (ou TELEPHONY_OUTBOUND_WEBHOOK_URL) no ficheiro .env.';
  }

  const record: PhoneCallRecord = {
    callId,
    tenantId: params.tenantId,
    direction: 'OUTBOUND',
    clientPhone: formattedTo,
    roleKey: role.role_key,
    displayName: effectiveDisplayName,
    provider,
    ...(externalCallSid ? { externalCallSid } : {}),
    status,
    turns: [outboundTurn],
    transcriptSha256: computeTranscriptHash([outboundTurn]),
    ...(reason ? { reason } : {}),
    actor: params.actorId,
    startedAt: now,
    updatedAt: now
  };

  const db = DatabaseDriver.getInstance();
  await db.insert('phone_calls', callId, record);
  await db.insert('audit_events', `audit_call_out_${callId}`, {
    tenantId: params.tenantId,
    callId,
    clientPhone: formattedTo,
    roleKey: role.role_key,
    provider,
    status,
    externalCallSid: externalCallSid || null,
    actor: params.actorId,
    eventType: 'OUTBOUND_PHONE_CALL_INITIATED',
    timestamp: now
  });

  return record;
}
