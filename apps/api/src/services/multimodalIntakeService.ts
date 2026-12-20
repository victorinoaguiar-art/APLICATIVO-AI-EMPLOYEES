import { createHash, randomUUID } from 'node:crypto';
import { ApprovalGateway } from '@ai-employee/approvals';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { ModelGateway } from '@ai-employee/runtime';
import { DatabaseDriver, RolePack } from '@ai-employee/shared';
import { buildEmployeeExecutionContext, resolveEmployeeCustomName } from './employeeContextBuilder.js';
import { deliverTaskResult, DeliveryChannel, DeliveryTarget } from './taskDeliveryService.js';

export type IntakeChannel = 'VOICE' | 'VIDEO' | 'PHONE_CALL';

export interface MultimodalMediaInput {
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  durationSeconds?: number;
  base64Data?: string;
  keyframeBase64?: string;
  recordingUrl?: string;
}

export interface MultimodalIntakeRecord {
  intakeId: string;
  tenantId: string;
  channel: IntakeChannel;
  roleKey: string;
  displayName: string;
  callerPhone?: string;
  transcript: string;
  transcriptionProvider: string;
  mediaFileName?: string;
  mediaMimeType?: string;
  mediaSizeBytes?: number;
  durationSeconds?: number;
  mediaSha256: string;
  status: 'COMPLETED' | 'PENDING_HUMAN_APPROVAL';
  taskId: string;
  approvalId?: string;
  actor: string;
  createdAt: string;
}

export interface MultimodalChannelsStatus {
  VOICE: {
    configured: boolean;
    browserDictationSupported: boolean;
    serverSttProvider: string;
    requiredEnvVars: string[];
  };
  VIDEO: {
    configured: boolean;
    browserCaptureSupported: boolean;
    serverSttProvider: string;
    requiredEnvVars: string[];
  };
  PHONE_CALL: {
    configured: boolean;
    webhookPath: string;
    provider: string;
    requiredEnvVars: string[];
  };
}

export function getMultimodalChannelsStatus(): MultimodalChannelsStatus {
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasTelephonySecret = Boolean(process.env.TELEPHONY_WEBHOOK_SECRET);
  const hasTwilio = Boolean(process.env.TWILIO_ACCOUNT_SID);

  const sttProvider = hasOpenAi ? 'OPENAI_WHISPER' : hasGemini ? 'GEMINI_MULTIMODAL' : 'BROWSER_OR_TRANSCRIPT';
  const telephonyProvider = hasTelephonySecret
    ? (hasTwilio ? 'TWILIO_WEBHOOK' : 'GENERIC_TELEPHONY_WEBHOOK')
    : 'NONE';

  return {
    VOICE: {
      configured: hasOpenAi || hasGemini,
      browserDictationSupported: true,
      serverSttProvider: sttProvider,
      requiredEnvVars: ['OPENAI_API_KEY', 'GEMINI_API_KEY']
    },
    VIDEO: {
      configured: hasGemini,
      browserCaptureSupported: true,
      serverSttProvider: hasGemini ? 'GEMINI_MULTIMODAL' : sttProvider,
      requiredEnvVars: ['GEMINI_API_KEY']
    },
    PHONE_CALL: {
      configured: hasTelephonySecret,
      webhookPath: '/api/v1/intake/phone/webhook',
      provider: telephonyProvider,
      requiredEnvVars: ['TELEPHONY_WEBHOOK_SECRET', 'TWILIO_ACCOUNT_SID (opcional)']
    }
  };
}

export function resolveRoleKeyFromTranscript(transcript: string, explicitRoleKey?: string): RolePack {
  const registry = RolePackRegistry.getInstance();
  if (explicitRoleKey && explicitRoleKey.trim()) {
    const found = registry.get(explicitRoleKey.trim());
    if (found) return found;
  }

  const text = String(transcript || '').toLowerCase();
  if (/(contabil|balancete|pgc|fecho|fechar contas|raz[aã]o|lan[cç]amento)/.test(text)) {
    const closing = registry.get('closing');
    if (closing) return closing;
  }
  if (/(recrut|vaga|candidat|cv|entrevista|contrata[cç][aã]o)/.test(text)) {
    const rec = registry.get('recruitment');
    if (rec) return rec;
  }
  if (/(iva|fiscal|agt|irt|imposto|tribut|saf-t|saft)/.test(text)) {
    const taxRole = registry.list({ department: 'Tax & Compliance' })[0];
    if (taxRole) return taxRole;
  }
  if (/(contrato|jur[ií]d|advog|cl[aá]usula|nda|parecer legal)/.test(text)) {
    const legalRole = registry.list({ department: 'Legal' })[0];
    if (legalRole) return legalRole;
  }
  if (/(venda|proposta|cliente|crm|cota[cç][aã]o|lead)/.test(text)) {
    const salesRole = registry.list({ department: 'Sales' })[0];
    if (salesRole) return salesRole;
  }

  return registry.get('ceo_assistant') || registry.list()[0];
}

async function transcribeWithOpenAi(media: MultimodalMediaInput): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !media.base64Data) return null;
  try {
    const buffer = Buffer.from(media.base64Data, 'base64');
    const blob = new Blob([buffer], { type: media.mimeType || 'audio/webm' });
    const formData = new FormData();
    formData.append('file', blob, media.fileName || 'audio.webm');
    formData.append('model', 'whisper-1');
    formData.append('language', 'pt');

    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { text?: string };
    return data.text?.trim() || null;
  } catch {
    return null;
  }
}

async function transcribeWithGemini(media: MultimodalMediaInput, channel: IntakeChannel): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !media.base64Data) return null;
  const candidates = Array.from(
    new Set(
      [process.env.GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest']
        .map(m => (typeof m === 'string' ? m.trim() : ''))
        .filter(Boolean)
    )
  );
  const prompt = channel === 'VIDEO'
    ? 'Transcreve fielmente em português a fala e descreve em 2 frases a instrução de trabalho mostrada neste vídeo.'
    : 'Transcreve fielmente em português a instrução falada neste áudio.';

  for (const model of candidates) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: media.mimeType || (channel === 'VIDEO' ? 'video/webm' : 'audio/webm'),
                    data: media.base64Data
                  }
                }
              ]
            }]
          })
        }
      );
      if (!res.ok) continue;
      const data = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text?.trim()) return text.trim();
    } catch {
      continue;
    }
  }
  return null;
}

function computeMediaHash(channel: IntakeChannel, callerPhone: string | undefined, media: MultimodalMediaInput | undefined, transcript: string): string {
  const hasher = createHash('sha256');
  if (media?.base64Data) {
    hasher.update(Buffer.from(media.base64Data, 'base64'));
  } else {
    hasher.update(JSON.stringify({
      channel,
      callerPhone: callerPhone || null,
      fileName: media?.fileName || null,
      transcript
    }));
  }
  return `sha256:${hasher.digest('hex')}`;
}

function formatChannelPt(channel: IntakeChannel): string {
  if (channel === 'VOICE') return 'Voz';
  if (channel === 'VIDEO') return 'Vídeo';
  return 'Telefone';
}

export interface ExecuteMultimodalParams {
  channel: IntakeChannel;
  tenantId: string;
  actorId: string;
  roleKey?: string;
  title?: string;
  transcript?: string;
  callerPhone?: string;
  returnViaWhatsapp?: boolean;
  delivery?: DeliveryTarget;
  media?: MultimodalMediaInput;
  approvalId?: string;
}

export interface ExecuteMultimodalResult {
  httpStatus: 200 | 202;
  status: 'COMPLETED' | 'PENDING_HUMAN_APPROVAL';
  intake: MultimodalIntakeRecord;
  taskId: string;
  approvalId?: string;
  roleKey?: string;
  riskLevel?: string;
  approvalPolicy?: string;
  message?: string;
  employee?: {
    id: number;
    role_key: string;
    display_name: string;
    customName?: string | null;
    department: string;
    risk: string;
    approval_policy: string;
  };
  execution?: unknown;
  contextMetadata?: Record<string, unknown>;
  deliveries?: unknown[];
}

export async function executeMultimodalIntake(params: ExecuteMultimodalParams): Promise<ExecuteMultimodalResult> {
  const { channel, tenantId, actorId, media, callerPhone, delivery, returnViaWhatsapp, approvalId } = params;
  let finalTranscript = String(params.transcript || '').trim();
  let transcriptionProvider = finalTranscript ? 'PROVIDED_OR_BROWSER_STT' : 'NONE';

  if (!finalTranscript && media?.base64Data) {
    const isAudio = channel === 'VOICE' || channel === 'PHONE_CALL' || String(media.mimeType || '').startsWith('audio/');
    if (isAudio) {
      const whisper = await transcribeWithOpenAi(media);
      if (whisper) {
        finalTranscript = whisper;
        transcriptionProvider = 'OPENAI_WHISPER';
      }
    }
    if (!finalTranscript) {
      const gemini = await transcribeWithGemini(media, channel);
      if (gemini) {
        finalTranscript = gemini;
        transcriptionProvider = 'GEMINI_MULTIMODAL';
      }
    }
  }

  if (!finalTranscript) {
    const err = new Error(
      'Transcrição necessária: use o ditado/notas no browser ou configure OPENAI_API_KEY / GEMINI_API_KEY no ficheiro .env para transcrição automática de áudio e vídeo.'
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'TRANSCRIPTION_REQUIRED';
    err.statusCode = 422;
    throw err;
  }

  const role = resolveRoleKeyFromTranscript(finalTranscript, params.roleKey);
  const customName = await resolveEmployeeCustomName(tenantId, role.role_key);
  const effectiveDisplayName = customName ? `${customName} (${role.display_name})` : role.display_name;
  const mediaSha256 = computeMediaHash(channel, callerPhone, media, finalTranscript);
  const db = DatabaseDriver.getInstance();
  const now = new Date().toISOString();
  const intakeId = `mm_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const taskId = `emp_task_${Date.now()}_${randomUUID().slice(0, 8)}`;

  const intake: MultimodalIntakeRecord = {
    intakeId,
    tenantId,
    channel,
    roleKey: role.role_key,
    displayName: effectiveDisplayName,
    ...(callerPhone ? { callerPhone: callerPhone.trim() } : {}),
    transcript: finalTranscript,
    transcriptionProvider,
    ...(media?.fileName ? { mediaFileName: media.fileName } : {}),
    ...(media?.mimeType ? { mediaMimeType: media.mimeType } : {}),
    ...(typeof media?.sizeBytes === 'number' ? { mediaSizeBytes: media.sizeBytes } : {}),
    ...(typeof media?.durationSeconds === 'number' ? { durationSeconds: media.durationSeconds } : {}),
    mediaSha256,
    status: 'COMPLETED',
    taskId,
    actor: actorId,
    createdAt: now
  };

  await db.insert('multimodal_intakes', intakeId, intake);
  await db.insert('audit_events', `audit_mm_${intakeId}`, {
    tenantId,
    intakeId,
    taskId,
    roleKey: role.role_key,
    channel,
    callerPhone: callerPhone || null,
    mediaSha256,
    transcriptionProvider,
    actor: actorId,
    eventType: 'MULTIMODAL_INTAKE_RECEIVED',
    timestamp: now
  });

  const channelPt = formatChannelPt(channel);
  const metaHeader = [
    `[Entrada via ${channelPt}]`,
    callerPhone ? `Telefone: ${callerPhone.trim()}` : '',
    media?.fileName ? `Ficheiro: ${media.fileName}` : '',
    `Recibo: ${mediaSha256.slice(0, 23)}...`
  ].filter(Boolean).join(' · ');

  const enrichedInstruction = `${metaHeader}\n${finalTranscript}`;

  await db.insert('chat_messages', `msg_in_${taskId}`, {
    id: `msg_in_${taskId}`,
    tenantId,
    roleKey: role.role_key,
    sender: 'user',
    author: actorId,
    text: enrichedInstruction,
    taskId,
    createdAt: now
  });

  // Strict HITL gate enforcement before execution or external delivery
  if (role.approval_policy === 'AP.HUMAN_REQUIRED') {
    let approved = false;
    if (approvalId && typeof approvalId === 'string') {
      const storedApproval = await db.findById('approvals', approvalId);
      if (
        storedApproval &&
        storedApproval.data.tenantId === tenantId &&
        storedApproval.data.roleKey === role.role_key &&
        storedApproval.data.status === 'APPROVED'
      ) {
        approved = true;
      } else {
        const gwApproval = ApprovalGateway.getApproval(approvalId);
        if (gwApproval && gwApproval.organizationId === tenantId && gwApproval.status === 'APPROVED') {
          approved = true;
        }
      }
    }

    if (!approved) {
      const pendingApprovalId = `appr_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const approvalRecord = {
        id: pendingApprovalId,
        tenantId,
        organizationId: tenantId,
        taskId,
        intakeId,
        roleKey: role.role_key,
        riskLevel: role.risk.level,
        approvalPolicy: role.approval_policy,
        title: params.title || `${channelPt}: ${role.display_name}`,
        instruction: enrichedInstruction,
        requestedBy: actorId,
        requestedDelivery: delivery || null,
        status: 'PENDING',
        createdAt: now
      };
      await db.insert('approvals', pendingApprovalId, approvalRecord);
      ApprovalGateway.createPendingApproval(
        {
          intentId: `intent_${taskId}`,
          organizationId: tenantId,
          employeeId: String(role.id),
          taskId,
          roleKey: role.role_key,
          toolKey: role.tools.required[0] || 'T.RUNTIME.LLM',
          operation: 'execute',
          arguments: { instruction: enrichedInstruction, intakeId, channel },
          reason: `Execução multimodal (${channelPt}) de cargo ${role.risk.level} requer aprovação humana`,
          confidence: 1,
          idempotencyKey: `idemp_${taskId}`,
          requestedAt: now
        },
        role.risk.level,
        `Execução de ${role.display_name} (${role.risk.level})`,
        `Política ${role.approval_policy} exige revisão humana`
      );

      intake.status = 'PENDING_HUMAN_APPROVAL';
      intake.approvalId = pendingApprovalId;
      await db.update('multimodal_intakes', intakeId, {
        status: 'PENDING_HUMAN_APPROVAL',
        approvalId: pendingApprovalId
      });

      return {
        httpStatus: 202,
        status: 'PENDING_HUMAN_APPROVAL',
        intake,
        approvalId: pendingApprovalId,
        taskId,
        roleKey: role.role_key,
        riskLevel: role.risk.level,
        approvalPolicy: role.approval_policy,
        message: `Entrada por ${channelPt} registada (${mediaSha256.slice(0, 18)}...), mas a execução foi retida: aprovação humana obrigatória (${role.risk.level} / ${role.approval_policy}).`
      };
    }
  }

  const syntheticAttachments = media?.fileName || media?.recordingUrl
    ? [{
        name: media.fileName || `gravacao_${channel.toLowerCase()}.meta`,
        content: [
          `Canal: ${channelPt}`,
          callerPhone ? `Origem Telefónica: ${callerPhone}` : '',
          media.mimeType ? `MIME: ${media.mimeType}` : '',
          typeof media.sizeBytes === 'number' ? `Tamanho: ${media.sizeBytes} bytes` : '',
          typeof media.durationSeconds === 'number' ? `Duração: ${media.durationSeconds}s` : '',
          media.recordingUrl ? `URL Gravação: ${media.recordingUrl}` : '',
          `Hash SHA-256: ${mediaSha256}`
        ].filter(Boolean).join('\n'),
        mimeType: 'text/plain'
      }]
    : [];

  const execCtx = await buildEmployeeExecutionContext(role, tenantId, finalTranscript, {
    attachments: syntheticAttachments,
    excludeTaskId: taskId
  });
  const finalDisplayName = execCtx.customName
    ? `${execCtx.customName} (${role.display_name})`
    : role.display_name;

  const llmResponse = await ModelGateway.getInstance().generate({
    taskId,
    roleKey: role.role_key,
    employeeName: finalDisplayName,
    systemPrompt: execCtx.systemPrompt,
    userInstruction: enrichedInstruction
  });

  const contextMetadata = {
    customName: execCtx.customName,
    sopTitle: execCtx.sopTitle,
    regulatoryFramework: execCtx.regulatoryFramework,
    companyName: execCtx.companyName,
    intakeChannel: channel,
    intakeId,
    mediaSha256,
    transcriptionProvider,
    knowledgeSourcesUsed: execCtx.knowledgeSourcesUsed.map(k => ({
      id: k.id,
      title: k.title,
      category: k.category,
      sha256: k.sha256,
      score: k.score
    })),
    resolvedTools: execCtx.resolvedTools,
    historyMessagesUsed: execCtx.historyMessagesUsed,
    attachmentsUsed: execCtx.attachmentsUsed,
    systemPromptChars: execCtx.systemPromptChars
  };

  const completedAt = new Date().toISOString();
  const completedTask = {
    id: taskId,
    tenantId,
    roleKey: role.role_key,
    displayName: finalDisplayName,
    customName: execCtx.customName,
    department: role.department,
    riskLevel: role.risk.level,
    approvalPolicy: role.approval_policy,
    approvalId: approvalId || null,
    intakeId,
    intakeChannel: channel,
    title: params.title?.trim() || `${channelPt}: ${finalTranscript.slice(0, 60)}`,
    instruction: enrichedInstruction,
    status: 'COMPLETED',
    provider: llmResponse.provider,
    modelUsed: llmResponse.modelUsed,
    output: llmResponse.output,
    contextMetadata,
    executedBy: actorId,
    completedAt
  };

  await db.insert('tasks', taskId, completedTask);

  const channels = new Set<DeliveryChannel>(['IN_APP']);
  let effectiveEmail = delivery?.email;
  let effectiveWhatsapp = delivery?.whatsapp;

  if (delivery?.channels) {
    for (const c of delivery.channels) {
      if (c === 'IN_APP' || c === 'EMAIL' || c === 'WHATSAPP') channels.add(c);
    }
  }
  if (effectiveEmail?.trim()) channels.add('EMAIL');
  if (returnViaWhatsapp && callerPhone?.trim()) {
    effectiveWhatsapp = effectiveWhatsapp?.trim() || callerPhone.trim();
    channels.add('WHATSAPP');
  } else if (effectiveWhatsapp?.trim()) {
    channels.add('WHATSAPP');
  }

  const deliveries = await deliverTaskResult(
    completedTask,
    {
      channels: Array.from(channels),
      ...(effectiveEmail ? { email: effectiveEmail } : {}),
      ...(effectiveWhatsapp ? { whatsapp: effectiveWhatsapp } : {}),
      ...(delivery?.subject ? { subject: delivery.subject } : {})
    },
    actorId
  );

  await db.insert('chat_messages', `msg_out_${taskId}`, {
    id: `msg_out_${taskId}`,
    tenantId,
    roleKey: role.role_key,
    sender: 'ai',
    author: finalDisplayName,
    text: llmResponse.output,
    taskId,
    provider: llmResponse.provider,
    createdAt: completedAt
  });

  await db.insert('audit_events', `audit_${taskId}`, {
    tenantId,
    taskId,
    intakeId,
    channel,
    roleKey: role.role_key,
    actor: actorId,
    riskLevel: role.risk.level,
    approvalId: approvalId || null,
    provider: llmResponse.provider,
    sopTitle: execCtx.sopTitle,
    knowledgeCount: execCtx.knowledgeSourcesUsed.length,
    mediaSha256,
    eventType: 'EMPLOYEE_EXECUTION_COMPLETED',
    timestamp: completedAt
  });

  return {
    httpStatus: 200,
    status: 'COMPLETED',
    intake,
    taskId,
    employee: {
      id: role.id,
      role_key: role.role_key,
      display_name: role.display_name,
      customName: execCtx.customName,
      department: role.department,
      risk: role.risk.level,
      approval_policy: role.approval_policy
    },
    execution: llmResponse,
    contextMetadata,
    deliveries
  };
}
