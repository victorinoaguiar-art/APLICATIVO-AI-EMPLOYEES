import { createHash, randomUUID } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import { DatabaseDriver } from '@ai-employee/shared';
import { RealGmailConnector, RealWhatsAppConnector } from '@ai-employee/tool-sdk';
import {
  CompanyBrandingConfig,
  ExportedFileResult,
  exportTaskDocument
} from './documentExportService.js';

export type DeliveryChannel = 'IN_APP' | 'EMAIL' | 'WHATSAPP';
export type DeliveryAttachFormat = 'pdf' | 'docx' | 'xlsx' | 'none';

export interface DeliveryTarget {
  channels: DeliveryChannel[];
  email?: string;
  whatsapp?: string;
  subject?: string;
  attachFormat?: DeliveryAttachFormat;
}

export interface DeliveryReceipt {
  deliveryId: string;
  taskId: string;
  tenantId: string;
  channel: DeliveryChannel;
  recipient: string;
  provider: string;
  status: 'DELIVERED' | 'QUEUED_PENDING_PROVIDER_CONFIG' | 'FAILED';
  externalMessageId?: string;
  reason?: string;
  attachmentFileName?: string;
  attachmentFormat?: string;
  attachmentSha256?: string;
  attachmentSizeBytes?: number;
  contentSha256: string;
  deliveredAt: string;
}

export interface DeliveryChannelStatus {
  configured: boolean;
  provider: string;
  requiredEnvVars: string[];
}

export interface DeliveryChannelsStatus {
  IN_APP: DeliveryChannelStatus;
  EMAIL: DeliveryChannelStatus;
  WHATSAPP: DeliveryChannelStatus;
}

export interface DeliverableTaskRecord {
  id: string;
  tenantId?: string;
  roleKey?: string;
  displayName?: string;
  customName?: string | null;
  department?: string;
  title?: string;
  instruction?: string;
  output?: string;
  completedAt?: string;
  preferredOutputFormat?: string;
  deliveries?: DeliveryReceipt[];
  [key: string]: unknown;
}

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

export function getDeliveryChannelsStatus(): DeliveryChannelsStatus {
  const hasResend = Boolean(process.env.RESEND_API_KEY);
  const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const hasGmail = Boolean(process.env.GMAIL_OAUTH_TOKEN);
  const hasEmailWebhook = Boolean(process.env.EMAIL_WEBHOOK_URL);

  const emailProvider = hasResend
    ? 'RESEND'
    : hasSmtp
      ? 'SMTP'
      : hasGmail
        ? 'GMAIL_API'
        : hasEmailWebhook
          ? 'EMAIL_WEBHOOK'
          : 'NONE';

  const hasWhatsAppCloud = Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
  const hasWhatsAppWebhook = Boolean(process.env.WHATSAPP_WEBHOOK_URL);

  const whatsappProvider = hasWhatsAppCloud
    ? 'WHATSAPP_CLOUD_API'
    : hasWhatsAppWebhook
      ? 'WHATSAPP_WEBHOOK'
      : 'NONE';

  return {
    IN_APP: {
      configured: true,
      provider: 'PLATFORM_POSTGRESQL',
      requiredEnvVars: []
    },
    EMAIL: {
      configured: emailProvider !== 'NONE',
      provider: emailProvider,
      requiredEnvVars: [
        'RESEND_API_KEY (+ EMAIL_FROM)',
        'SMTP_HOST + SMTP_PORT + SMTP_USER + SMTP_PASS (+ EMAIL_FROM)',
        'GMAIL_OAUTH_TOKEN',
        'EMAIL_WEBHOOK_URL'
      ]
    },
    WHATSAPP: {
      configured: whatsappProvider !== 'NONE',
      provider: whatsappProvider,
      requiredEnvVars: ['WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_WEBHOOK_URL']
    }
  };
}

function sanitizePhoneE164Digits(raw?: string): string {
  return String(raw || '').replace(/\D/g, '');
}

async function buildBrandedTaskAttachment(
  db: DatabaseDriver,
  tenantId: string,
  task: DeliverableTaskRecord,
  attachFormat?: DeliveryAttachFormat
): Promise<ExportedFileResult | null> {
  if (attachFormat === 'none') return null;
  const preferred = String(task.preferredOutputFormat || 'pdf').toLowerCase();
  const fmt: 'pdf' | 'docx' | 'xlsx' =
    attachFormat === 'docx' || attachFormat === 'xlsx' || attachFormat === 'pdf'
      ? attachFormat
      : preferred === 'docx' || preferred === 'xlsx'
        ? preferred
        : 'pdf';

  const brandingRow = await db.findById('company_branding', `branding_${tenantId}`);
  let branding: CompanyBrandingConfig;
  if (brandingRow?.data) {
    branding = {
      companyName: String(brandingRow.data.companyName || 'Empresa Activa'),
      nif: brandingRow.data.nif ? String(brandingRow.data.nif) : undefined,
      address: brandingRow.data.address ? String(brandingRow.data.address) : undefined,
      city: brandingRow.data.city ? String(brandingRow.data.city) : undefined,
      country: brandingRow.data.country ? String(brandingRow.data.country) : undefined,
      phone: brandingRow.data.phone ? String(brandingRow.data.phone) : undefined,
      email: brandingRow.data.email ? String(brandingRow.data.email) : undefined,
      website: brandingRow.data.website ? String(brandingRow.data.website) : undefined,
      primaryColor: String(brandingRow.data.primaryColor || '#1e3a8a'),
      footerText: brandingRow.data.footerText ? String(brandingRow.data.footerText) : undefined,
      logoBase64: typeof brandingRow.data.logoBase64 === 'string' ? brandingRow.data.logoBase64 : null,
      logoMimeType: typeof brandingRow.data.logoMimeType === 'string' ? brandingRow.data.logoMimeType : null
    };
  } else {
    const companies = await db.findWhere('companies', d => !d.tenantId || d.tenantId === tenantId);
    const active = companies[0]?.data || {};
    branding = {
      companyName: active.identification?.tradeName || active.identification?.legalName || 'Empresa Activa',
      nif: active.identification?.nif || undefined,
      address: active.location?.address || undefined,
      city: active.location?.city || 'Luanda',
      country: active.location?.country || 'Angola',
      phone: active.contacts?.phone || undefined,
      email: active.contacts?.email || undefined,
      website: active.contacts?.website || undefined,
      primaryColor: '#1e3a8a',
      footerText: 'Documento emitido digitalmente pela Plataforma de Funcionários de IA'
    };
  }

  const ctxMeta = (task.contextMetadata && typeof task.contextMetadata === 'object')
    ? task.contextMetadata as Record<string, any>
    : {};
  const knowledgeList = Array.isArray(ctxMeta.knowledgeSourcesUsed)
    ? ctxMeta.knowledgeSourcesUsed.map((k: any) => (typeof k === 'string' ? k : String(k?.title || ''))).filter(Boolean)
    : [];

  return exportTaskDocument(
    {
      id: task.id,
      title: task.title ? String(task.title) : undefined,
      roleKey: task.roleKey ? String(task.roleKey) : undefined,
      displayName: task.displayName ? String(task.displayName) : undefined,
      customName: typeof task.customName === 'string' ? task.customName : null,
      department: task.department ? String(task.department) : undefined,
      output: String(task.output || ''),
      completedAt: task.completedAt ? String(task.completedAt) : undefined,
      preferredOutputFormat: fmt,
      traceability: {
        executionMode: String(ctxMeta.executionMode || (task.provider === 'GOOGLE_GEMINI' ? 'LIVE_AI_VERIFIED' : 'PLATFORM_EXECUTION')),
        deterministicEngine: typeof ctxMeta.deterministicEngine === 'string' ? ctxMeta.deterministicEngine : null,
        modelProvider: task.provider ? String(task.provider) : null,
        modelName: task.model ? String(task.model) : null,
        knowledgeSources: knowledgeList,
        verificationNote: typeof ctxMeta.verificationNote === 'string'
          ? ctxMeta.verificationNote
          : 'Documento auditado com integridade SHA-256 e supervisão humana configurável (HITL).'
      }
    },
    fmt,
    branding
  );
}

function buildEmailBody(task: DeliverableTaskRecord, contentSha256: string, attachment: ExportedFileResult | null): string {
  const lines = [
    'Entrega de Resultado — Plataforma Funcionários de IA',
    '====================================================',
    `Tarefa: ${task.title || task.id}`,
    `Referência: ${task.id}`,
    `Funcionário de IA: ${task.displayName || task.roleKey || 'N/A'}`,
    `Departamento: ${task.department || 'N/A'}`,
    `Data de Conclusão: ${task.completedAt || new Date().toISOString()}`,
    `Recibo SHA-256: ${contentSha256}`,
    ...(attachment
      ? [`Anexo Timbrado: ${attachment.fileName} (${Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB · ${attachment.sha256.slice(0, 20)}...)`]
      : []),
    '',
    'Resultado:',
    '----------',
    String(task.output || '(Sem conteúdo textual)')
  ];
  return lines.join('\n');
}

function buildWhatsAppText(task: DeliverableTaskRecord, contentSha256: string, attachment: ExportedFileResult | null): string {
  const header = [
    `*Resultado de Tarefa*`,
    `*Tarefa:* ${task.title || task.id}`,
    `*Funcionário:* ${task.displayName || task.roleKey || 'N/A'}`,
    `*Ref:* ${task.id}`,
    `*Hash:* ${contentSha256.slice(0, 23)}...`,
    ...(attachment ? [`*Anexo:* ${attachment.fileName}`] : []),
    '',
    String(task.output || '(Sem conteúdo textual)')
  ].join('\n');

  if (header.length <= 3900) return header;
  return `${header.slice(0, 3890)}\n...(truncado)`;
}

function chunkBase64Lines(b64: string, width = 76): string {
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += width) {
    lines.push(b64.slice(i, i + width));
  }
  return lines.join('\r\n');
}

function buildMimeMessage(
  from: string,
  to: string,
  subject: string,
  body: string,
  attachment: ExportedFileResult | null
): string {
  const safeSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
  const boundary = `----=_AIE_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const bodyB64 = chunkBase64Lines(Buffer.from(body, 'utf8').toString('base64'));
  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${safeSubject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@ai-employee-platform.local>`,
    'MIME-Version: 1.0'
  ];

  if (!attachment) {
    return [
      ...headers,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      bodyB64,
      ''
    ].join('\r\n');
  }

  const attB64 = chunkBase64Lines(attachment.buffer.toString('base64'));
  const safeFile = attachment.fileName.replace(/["\r\n]/g, '_');
  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    bodyB64,
    '',
    `--${boundary}`,
    `Content-Type: ${attachment.mimeType}; name="${safeFile}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${safeFile}"`,
    '',
    attB64,
    '',
    `--${boundary}--`,
    ''
  ].join('\r\n');
}

function sendViaSmtp(
  recipient: string,
  subject: string,
  body: string,
  attachment: ExportedFileResult | null
): Promise<{ status: DeliveryReceipt['status']; provider: string; externalMessageId?: string; reason?: string }> {
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  const from = String(process.env.EMAIL_FROM || user).trim();
  const implicitTls = port === 465 || process.env.SMTP_SECURE === 'true';
  const useStartTls = !implicitTls && port === 587;

  return new Promise(resolve => {
    let settled = false;
    const finish = (res: { status: DeliveryReceipt['status']; provider: string; externalMessageId?: string; reason?: string }) => {
      if (!settled) {
        settled = true;
        resolve(res);
      }
    };

    let sock: net.Socket | tls.TLSSocket = implicitTls
      ? tls.connect({ host, port, servername: host, timeout: 15_000 })
      : net.createConnection({ host, port, timeout: 15_000 });

    const waitReply = (socket: net.Socket | tls.TLSSocket): Promise<{ code: number; text: string }> =>
      new Promise((res, rej) => {
        let buf = '';
        const onData = (chunk: Buffer) => {
          buf += chunk.toString('utf8');
          const lines = buf.split(/\r?\n/).filter(Boolean);
          const last = lines[lines.length - 1] || '';
          if (/^\d{3}\s/.test(last)) {
            socket.removeListener('data', onData);
            socket.removeListener('error', onErr);
            res({ code: parseInt(last.slice(0, 3), 10), text: buf.trim() });
          }
        };
        const onErr = (err: Error) => {
          socket.removeListener('data', onData);
          rej(err);
        };
        socket.on('data', onData);
        socket.once('error', onErr);
      });

    const sendCmd = async (socket: net.Socket | tls.TLSSocket, cmd: string) => {
      socket.write(`${cmd}\r\n`);
      return waitReply(socket);
    };

    const runProtocol = async () => {
      try {
        await waitReply(sock);
        await sendCmd(sock, 'EHLO ai-employee-platform.local');
        if (useStartTls) {
          const st = await sendCmd(sock, 'STARTTLS');
          if (st.code >= 400) throw new Error(`STARTTLS falhou (${st.code})`);
          sock = await new Promise<tls.TLSSocket>((res, rej) => {
            const upgraded = tls.connect({ socket: sock, servername: host }, () => res(upgraded));
            upgraded.once('error', rej);
          });
          await sendCmd(sock, 'EHLO ai-employee-platform.local');
        }
        const authInit = await sendCmd(sock, 'AUTH LOGIN');
        if (authInit.code >= 400) throw new Error(`SMTP AUTH rejeitado (${authInit.code})`);
        await sendCmd(sock, Buffer.from(user, 'utf8').toString('base64'));
        const authOk = await sendCmd(sock, Buffer.from(pass, 'utf8').toString('base64'));
        if (authOk.code >= 400) throw new Error(`Credenciais SMTP recusadas (${authOk.code})`);

        const mf = await sendCmd(sock, `MAIL FROM:<${from}>`);
        if (mf.code >= 400) throw new Error(`MAIL FROM falhou (${mf.code})`);
        const rt = await sendCmd(sock, `RCPT TO:<${recipient}>`);
        if (rt.code >= 400) throw new Error(`RCPT TO falhou (${rt.code})`);
        const dt = await sendCmd(sock, 'DATA');
        if (dt.code >= 400) throw new Error(`DATA falhou (${dt.code})`);

        const mime = buildMimeMessage(from, recipient, subject, body, attachment)
          .replace(/\r\n\./g, '\r\n..');
        sock.write(`${mime}\r\n.\r\n`);
        const sent = await waitReply(sock);
        if (sent.code >= 400) throw new Error(`SMTP envio falhou (${sent.code}): ${sent.text.slice(0, 120)}`);
        sock.write('QUIT\r\n');
        sock.end();
        finish({
          status: 'DELIVERED',
          provider: 'SMTP',
          externalMessageId: `smtp_${Date.now()}_${randomUUID().slice(0, 6)}`
        });
      } catch (err: any) {
        try { sock.destroy(); } catch { /* ignore */ }
        finish({
          status: 'FAILED',
          provider: 'SMTP',
          reason: `SMTP (${host}:${port}): ${err?.message || 'erro de ligação'}`
        });
      }
    };

    sock.once('timeout', () => {
      try { sock.destroy(); } catch { /* ignore */ }
      finish({ status: 'FAILED', provider: 'SMTP', reason: `Timeout SMTP ao contactar ${host}:${port}.` });
    });
    sock.once('error', err => {
      finish({ status: 'FAILED', provider: 'SMTP', reason: `Erro SMTP (${host}:${port}): ${err.message}` });
    });
    void runProtocol();
  });
}

function buildToolContext(
  tenantId: string,
  task: DeliverableTaskRecord,
  toolKey: string,
  operation: string
) {
  const idSuffix = randomUUID().slice(0, 8);
  return {
    organizationId: tenantId,
    employeeId: task.roleKey || 'system',
    taskId: task.id,
    roleKey: task.roleKey || 'system',
    toolKey,
    operation,
    permissions: ['communication.message.send'],
    autonomyLevel: 'L3' as const,
    riskLevel: 'R2' as const,
    idempotencyKey: `idemp_dlv_${task.id}_${toolKey}_${idSuffix}`,
    traceId: `trace_dlv_${task.id}_${idSuffix}`
  };
}

async function dispatchEmail(
  task: DeliverableTaskRecord,
  tenantId: string,
  recipient: string,
  subject: string,
  body: string,
  contentSha256: string,
  attachment: ExportedFileResult | null
): Promise<{ status: DeliveryReceipt['status']; provider: string; externalMessageId?: string; reason?: string }> {
  if (!EMAIL_REGEX.test(recipient)) {
    return {
      status: 'FAILED',
      provider: 'EMAIL_VALIDATION',
      reason: `Endereço de email inválido: '${recipient}'.`
    };
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const fromAddr = process.env.EMAIL_FROM || 'onboarding@resend.dev';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [recipient],
          subject,
          text: body,
          ...(attachment
            ? {
                attachments: [
                  {
                    filename: attachment.fileName,
                    content: attachment.buffer.toString('base64')
                  }
                ]
              }
            : {})
        })
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string };
        return {
          status: 'DELIVERED',
          provider: 'RESEND',
          externalMessageId: data.id || `resend_${Date.now()}`
        };
      }
      const errText = await res.text().catch(() => '');
      return {
        status: 'FAILED',
        provider: 'RESEND',
        reason: `Resend API respondeu HTTP ${res.status}${errText ? `: ${errText.slice(0, 160)}` : ''}`
      };
    } catch (err: any) {
      return {
        status: 'FAILED',
        provider: 'RESEND',
        reason: `Falha ao contactar Resend API: ${err?.message || 'erro de rede'}`
      };
    }
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return sendViaSmtp(recipient, subject, body, attachment);
  }

  if (process.env.GMAIL_OAUTH_TOKEN) {
    const gmail = new RealGmailConnector();
    const res = await gmail.execute(
      'send_email',
      { recipient, subject, body },
      buildToolContext(tenantId, task, 'T.COMM.GMAIL', 'send_email')
    );
    const data = (res.data || {}) as Record<string, any>;
    if (res.success && data.status === 'SENT') {
      return {
        status: 'DELIVERED',
        provider: 'GMAIL_API',
        externalMessageId: String(data.messageId || `gmail_${Date.now()}`)
      };
    }
    return {
      status: 'FAILED',
      provider: 'GMAIL_API',
      reason: res.error || 'Falha no envio via Gmail API.'
    };
  }

  const webhookUrl = process.env.EMAIL_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.EMAIL_WEBHOOK_TOKEN) {
        headers.Authorization = `Bearer ${process.env.EMAIL_WEBHOOK_TOKEN}`;
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: recipient,
          subject,
          text: body,
          taskId: task.id,
          contentSha256,
          ...(attachment
            ? {
                attachment: {
                  fileName: attachment.fileName,
                  mimeType: attachment.mimeType,
                  format: attachment.format,
                  sha256: attachment.sha256,
                  sizeBytes: attachment.sizeBytes,
                  base64Data: attachment.buffer.toString('base64')
                }
              }
            : {})
        })
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string; messageId?: string };
        return {
          status: 'DELIVERED',
          provider: 'EMAIL_WEBHOOK',
          externalMessageId: data.messageId || data.id || `ewh_${Date.now()}`
        };
      }
      return {
        status: 'FAILED',
        provider: 'EMAIL_WEBHOOK',
        reason: `EMAIL_WEBHOOK_URL respondeu HTTP ${res.status}.`
      };
    } catch (err: any) {
      return {
        status: 'FAILED',
        provider: 'EMAIL_WEBHOOK',
        reason: `Falha ao contactar EMAIL_WEBHOOK_URL: ${err?.message || 'erro de rede'}`
      };
    }
  }

  const isProd = process.env.NODE_ENV === 'production';
  return {
    status: isProd ? 'FAILED' : 'QUEUED_PENDING_PROVIDER_CONFIG',
    provider: 'NONE',
    reason: 'Nenhum provedor de Email configurado. Defina RESEND_API_KEY, SMTP_HOST/USER/PASS, GMAIL_OAUTH_TOKEN ou EMAIL_WEBHOOK_URL no ficheiro .env.'
  };
}

async function dispatchWhatsApp(
  task: DeliverableTaskRecord,
  tenantId: string,
  rawPhone: string,
  text: string,
  contentSha256: string,
  attachment: ExportedFileResult | null
): Promise<{ status: DeliveryReceipt['status']; provider: string; externalMessageId?: string; reason?: string; sanitizedPhone: string }> {
  const cleanPhone = sanitizePhoneE164Digits(rawPhone);
  if (cleanPhone.length < 8 || cleanPhone.length > 15) {
    return {
      status: 'FAILED',
      provider: 'WHATSAPP_VALIDATION',
      reason: `Número WhatsApp inválido (use formato internacional, ex: +244923111222).`,
      sanitizedPhone: cleanPhone || rawPhone
    };
  }

  const waToken = process.env.WHATSAPP_TOKEN;
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (waToken && waPhoneId) {
    const wa = new RealWhatsAppConnector();
    const res = await wa.execute(
      'send_message',
      { to: cleanPhone, text },
      buildToolContext(tenantId, task, 'T.COMM.WHATSAPP.CLOUD', 'send_message')
    );
    const data = (res.data || {}) as Record<string, any>;
    let externalId = String(data.messageId || `wa_${Date.now()}`);

    if (res.success && data.status === 'SENT') {
      // Upload and send branded PDF/DOCX/XLSX document via Meta Cloud API media endpoint
      if (attachment) {
        try {
          const form = new FormData();
          form.append('messaging_product', 'whatsapp');
          form.append(
            'file',
            new Blob([new Uint8Array(attachment.buffer)], { type: attachment.mimeType }),
            attachment.fileName
          );
          const upRes = await fetch(`https://graph.facebook.com/v20.0/${waPhoneId}/media`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${waToken}` },
            body: form
          });
          if (upRes.ok) {
            const upJson = (await upRes.json().catch(() => ({}))) as { id?: string };
            if (upJson.id) {
              const docRes = await fetch(`https://graph.facebook.com/v20.0/${waPhoneId}/messages`, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${waToken}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  messaging_product: 'whatsapp',
                  to: cleanPhone,
                  type: 'document',
                  document: {
                    id: upJson.id,
                    filename: attachment.fileName,
                    caption: `${task.title || task.id} (${attachment.format.toUpperCase()})`
                  }
                })
              });
              if (docRes.ok) {
                const docJson = (await docRes.json().catch(() => ({}))) as { messages?: Array<{ id?: string }> };
                if (docJson.messages?.[0]?.id) externalId = docJson.messages[0].id;
              }
            }
          }
        } catch {
          // Keep text delivery confirmation even if optional media attachment fails
        }
      }
      return {
        status: 'DELIVERED',
        provider: 'WHATSAPP_CLOUD_API',
        externalMessageId: externalId,
        sanitizedPhone: cleanPhone
      };
    }
    return {
      status: 'FAILED',
      provider: 'WHATSAPP_CLOUD_API',
      reason: res.error || 'Falha no envio via WhatsApp Cloud API.',
      sanitizedPhone: cleanPhone
    };
  }

  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.WHATSAPP_WEBHOOK_TOKEN) {
        headers.Authorization = `Bearer ${process.env.WHATSAPP_WEBHOOK_TOKEN}`;
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: cleanPhone,
          text,
          taskId: task.id,
          contentSha256,
          ...(attachment
            ? {
                attachment: {
                  fileName: attachment.fileName,
                  mimeType: attachment.mimeType,
                  format: attachment.format,
                  sha256: attachment.sha256,
                  sizeBytes: attachment.sizeBytes,
                  base64Data: attachment.buffer.toString('base64')
                }
              }
            : {})
        })
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string; messageId?: string };
        return {
          status: 'DELIVERED',
          provider: 'WHATSAPP_WEBHOOK',
          externalMessageId: data.messageId || data.id || `wawh_${Date.now()}`,
          sanitizedPhone: cleanPhone
        };
      }
      return {
        status: 'FAILED',
        provider: 'WHATSAPP_WEBHOOK',
        reason: `WHATSAPP_WEBHOOK_URL respondeu HTTP ${res.status}.`,
        sanitizedPhone: cleanPhone
      };
    } catch (err: any) {
      return {
        status: 'FAILED',
        provider: 'WHATSAPP_WEBHOOK',
        reason: `Falha ao contactar WHATSAPP_WEBHOOK_URL: ${err?.message || 'erro de rede'}`,
        sanitizedPhone: cleanPhone
      };
    }
  }

  const isProd = process.env.NODE_ENV === 'production';
  return {
    status: isProd ? 'FAILED' : 'QUEUED_PENDING_PROVIDER_CONFIG',
    provider: 'NONE',
    reason: 'Nenhum provedor de WhatsApp configurado. Defina WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID (ou WHATSAPP_WEBHOOK_URL) no ficheiro .env.',
    sanitizedPhone: cleanPhone
  };
}

export async function deliverTaskResult(
  task: DeliverableTaskRecord,
  target: DeliveryTarget,
  actorId: string
): Promise<DeliveryReceipt[]> {
  const tenantId = String(task.tenantId || 'tenant_local_demo');
  const contentSha256 = `sha256:${createHash('sha256').update(String(task.output || ''), 'utf8').digest('hex')}`;
  const uniqueChannels = Array.from(new Set(target.channels || [])).filter(
    (c): c is DeliveryChannel => c === 'IN_APP' || c === 'EMAIL' || c === 'WHATSAPP'
  );

  const db = DatabaseDriver.getInstance();
  const needsExternal = uniqueChannels.some(c => c === 'EMAIL' || c === 'WHATSAPP');
  let attachment: ExportedFileResult | null = null;
  if (needsExternal && target.attachFormat !== 'none' && String(task.output || '').trim().length > 0) {
    try {
      attachment = await buildBrandedTaskAttachment(db, tenantId, task, target.attachFormat);
    } catch {
      attachment = null;
    }
  }

  const attMeta = attachment
    ? {
        attachmentFileName: attachment.fileName,
        attachmentFormat: attachment.format,
        attachmentSha256: attachment.sha256,
        attachmentSizeBytes: attachment.sizeBytes
      }
    : {};

  const receipts: DeliveryReceipt[] = [];

  for (const channel of uniqueChannels) {
    const deliveredAt = new Date().toISOString();
    const deliveryId = `dlv_${Date.now()}_${randomUUID().slice(0, 8)}`;
    let receipt: DeliveryReceipt;

    if (channel === 'IN_APP') {
      receipt = {
        deliveryId,
        taskId: task.id,
        tenantId,
        channel: 'IN_APP',
        recipient: actorId || 'operador',
        provider: 'PLATFORM_POSTGRESQL',
        status: 'DELIVERED',
        externalMessageId: task.id,
        contentSha256,
        deliveredAt
      };
    } else if (channel === 'EMAIL') {
      const emailAddr = String(target.email || '').trim();
      const subject = target.subject?.trim() || `[Funcionários IA] ${task.title || task.id} (${task.id})`;
      const body = buildEmailBody(task, contentSha256, attachment);
      const outcome = await dispatchEmail(task, tenantId, emailAddr, subject, body, contentSha256, attachment);
      receipt = {
        deliveryId,
        taskId: task.id,
        tenantId,
        channel: 'EMAIL',
        recipient: emailAddr || '(não indicado)',
        provider: outcome.provider,
        status: outcome.status,
        ...(outcome.externalMessageId ? { externalMessageId: outcome.externalMessageId } : {}),
        ...(outcome.reason ? { reason: outcome.reason } : {}),
        ...attMeta,
        contentSha256,
        deliveredAt
      };
    } else {
      const waRaw = String(target.whatsapp || '').trim();
      const text = buildWhatsAppText(task, contentSha256, attachment);
      const outcome = await dispatchWhatsApp(task, tenantId, waRaw, text, contentSha256, attachment);
      receipt = {
        deliveryId,
        taskId: task.id,
        tenantId,
        channel: 'WHATSAPP',
        recipient: outcome.sanitizedPhone || waRaw || '(não indicado)',
        provider: outcome.provider,
        status: outcome.status,
        ...(outcome.externalMessageId ? { externalMessageId: outcome.externalMessageId } : {}),
        ...(outcome.reason ? { reason: outcome.reason } : {}),
        ...attMeta,
        contentSha256,
        deliveredAt
      };
    }

    await db.insert('task_deliveries', deliveryId, receipt);
    await db.insert('audit_events', `audit_dlv_${deliveryId}`, {
      tenantId,
      taskId: task.id,
      deliveryId,
      channel: receipt.channel,
      recipient: receipt.recipient,
      status: receipt.status,
      provider: receipt.provider,
      ...(attachment ? { attachmentFileName: attachment.fileName, attachmentSha256: attachment.sha256 } : {}),
      contentSha256,
      actor: actorId,
      eventType: 'TASK_RESULT_DELIVERED',
      timestamp: deliveredAt
    });
    receipts.push(receipt);
  }

  if (receipts.length > 0) {
    const existingTask = await db.findById('tasks', task.id);
    const previousDeliveries = Array.isArray(existingTask?.data?.deliveries)
      ? (existingTask.data.deliveries as DeliveryReceipt[])
      : Array.isArray(task.deliveries)
        ? task.deliveries
        : [];
    await db.update('tasks', task.id, {
      deliveries: [...previousDeliveries, ...receipts]
    });
  }

  return receipts;
}
