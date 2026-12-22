import { Router } from 'express';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { ApprovalGateway } from '@ai-employee/approvals';
import { ModelGateway } from '@ai-employee/runtime';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  activateSectorPack,
  listSectorPacksForTenant,
  seedAngolaKnowledgePack,
  seedCommercialDemoShowcase
} from '../services/sectorPackService.js';
import {
  computeNextRunAt,
  executeScheduledRoutine,
  RoutineCadence,
  ScheduledRoutineRecord
} from '../services/routineSchedulerService.js';
import { buildEmployeeExecutionContext } from '../services/employeeContextBuilder.js';

const USD_TO_AOA_RATE = 920;

const VALID_CADENCES = new Set<RoutineCadence>(['DAILY', 'WEEKDAYS', 'WEEKLY', 'MONTHLY']);
const VALID_FORMATS = new Set(['PDF', 'DOCX', 'XLSX', 'TXT']);
const VALID_CHANNELS = new Set(['IN_APP', 'EMAIL', 'WHATSAPP']);

function estimateHumanHoursForTask(task: Record<string, any>): number {
  const ctxMeta = task.contextMetadata && typeof task.contextMetadata === 'object' ? task.contextMetadata : {};
  if (ctxMeta.isComplexDocument || Number(ctxMeta.sectionsCount || 0) >= 3) return 4.5;
  if (ctxMeta.deterministicEngine === 'ENGINEERING_BOQ' || ctxMeta.deterministicEngine === 'EVEF') return 3.5;
  if (task.isDemoShowcase) return 2.5;
  const outLen = String(task.output || '').length;
  if (outLen > 3500) return 2.0;
  if (outLen > 1200) return 1.1;
  return 0.65;
}

export function createGrowthRouter(): Router {
  const router = Router();
  const registry = RolePackRegistry.getInstance();

  // ======================== 1. SECTOR PACKS, ANGOLA PACK & 60S DEMO ========================

  router.get('/api/v1/packs', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const data = await listSectorPacksForTenant(callerTenant);
    return res.json(data);
  });

  router.post('/api/v1/packs/:packId/activate', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const result = await activateSectorPack(req.params.packId, {
        tenantId: callerTenant,
        companyId: typeof req.body?.companyId === 'string' ? req.body.companyId : undefined,
        actor: auth?.user_id || 'operator',
        seedKnowledge: req.body?.seedKnowledge !== false
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(404).json({ error: err?.message || 'Falha ao activar pacote sectorial.' });
    }
  });

  router.post('/api/v1/packs/knowledge/angola-cplp/seed', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const result = await seedAngolaKnowledgePack(callerTenant, auth?.user_id || 'operator');
    return res.status(201).json(result);
  });

  router.post('/api/v1/demo/seed-showcase', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const result = await seedCommercialDemoShowcase({
      tenantId: callerTenant,
      actor: auth?.user_id || 'operator'
    });
    return res.status(201).json(result);
  });

  // ======================== 2. SCHEDULED ROUTINES (REAL PERSISTENT ENGINE) ========================

  router.get('/api/v1/routines', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const routineRows = await db.findWhere(
      'scheduled_routines',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const runRows = await db.findWhere(
      'routine_runs',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );

    const routines = routineRows
      .map(r => r.data as ScheduledRoutineRecord)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const runs = runRows
      .map(r => r.data as Record<string, any>)
      .sort((a, b) => String(b.executedAt || '').localeCompare(String(a.executedAt || '')))
      .slice(0, 30);

    return res.json({ count: routines.length, routines, runs });
  });

  router.post('/api/v1/routines', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const body = req.body || {};

    const roleKey = String(body.roleKey || '').trim();
    const role = registry.get(roleKey);
    if (!role) {
      return res.status(404).json({ error: `RolePack '${roleKey}' não encontrado.` });
    }
    const title = String(body.title || '').trim();
    const instruction = String(body.instruction || '').trim();
    if (!title || !instruction) {
      return res.status(400).json({ error: 'Campos obrigatórios: title e instruction.' });
    }

    const rawCadence = String(body.cadence || 'WEEKLY').toUpperCase() as RoutineCadence;
    const cadence: RoutineCadence = VALID_CADENCES.has(rawCadence) ? rawCadence : 'WEEKLY';
    const hourUtc = Math.max(0, Math.min(23, Number(body.hourUtc ?? 8)));
    const minuteUtc = Math.max(0, Math.min(59, Number(body.minuteUtc ?? 0)));
    const dayOfWeek = typeof body.dayOfWeek === 'number' ? body.dayOfWeek : 1;
    const dayOfMonth = typeof body.dayOfMonth === 'number' ? body.dayOfMonth : 1;

    const rawFormat = String(body.outputFormat || 'PDF').toUpperCase();
    const outputFormat = (VALID_FORMATS.has(rawFormat) ? rawFormat : 'PDF') as 'PDF' | 'DOCX' | 'XLSX' | 'TXT';

    const rawChannel = String(body.deliveryChannel || 'IN_APP').toUpperCase();
    const deliveryChannel = (VALID_CHANNELS.has(rawChannel) ? rawChannel : 'IN_APP') as 'IN_APP' | 'EMAIL' | 'WHATSAPP';
    const deliveryRecipient = typeof body.deliveryRecipient === 'string' && body.deliveryRecipient.trim()
      ? body.deliveryRecipient.trim()
      : null;

    const now = new Date().toISOString();
    const id = `rtn_${Date.now()}_${randomUUID().slice(0, 6)}`;
    const record: ScheduledRoutineRecord = {
      id,
      tenantId: callerTenant,
      title,
      roleKey: role.role_key,
      displayName: role.display_name,
      department: role.department,
      instruction,
      cadence,
      hourUtc,
      minuteUtc,
      dayOfWeek: cadence === 'WEEKLY' ? dayOfWeek : null,
      dayOfMonth: cadence === 'MONTHLY' ? dayOfMonth : null,
      outputFormat,
      deliveryChannel,
      deliveryRecipient,
      active: body.active !== false,
      nextRunAt: computeNextRunAt({ cadence, hourUtc, minuteUtc, dayOfWeek, dayOfMonth }),
      lastRunAt: null,
      lastTaskId: null,
      lastStatus: null,
      runCount: 0,
      createdBy: auth?.user_id || 'operator',
      createdAt: now,
      updatedAt: now
    };

    const db = DatabaseDriver.getInstance();
    await db.insert('scheduled_routines', id, record);
    return res.status(201).json(record);
  });

  router.put('/api/v1/routines/:id', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('scheduled_routines', req.params.id);
    if (!stored) return res.status(404).json({ error: `Rotina '${req.params.id}' não encontrada.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const current = stored.data as ScheduledRoutineRecord;
    const body = req.body || {};
    const cadence = (body.cadence && VALID_CADENCES.has(String(body.cadence).toUpperCase() as RoutineCadence)
      ? String(body.cadence).toUpperCase()
      : current.cadence) as RoutineCadence;
    const hourUtc = body.hourUtc !== undefined ? Math.max(0, Math.min(23, Number(body.hourUtc))) : current.hourUtc;
    const minuteUtc = body.minuteUtc !== undefined ? Math.max(0, Math.min(59, Number(body.minuteUtc))) : current.minuteUtc;
    const dayOfWeek = body.dayOfWeek !== undefined ? Number(body.dayOfWeek) : current.dayOfWeek;
    const dayOfMonth = body.dayOfMonth !== undefined ? Number(body.dayOfMonth) : current.dayOfMonth;

    const patch: Partial<ScheduledRoutineRecord> = {
      ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
      ...(typeof body.instruction === 'string' && body.instruction.trim() ? { instruction: body.instruction.trim() } : {}),
      ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
      ...(body.outputFormat && VALID_FORMATS.has(String(body.outputFormat).toUpperCase())
        ? { outputFormat: String(body.outputFormat).toUpperCase() as 'PDF' | 'DOCX' | 'XLSX' | 'TXT' }
        : {}),
      ...(body.deliveryChannel && VALID_CHANNELS.has(String(body.deliveryChannel).toUpperCase())
        ? { deliveryChannel: String(body.deliveryChannel).toUpperCase() as 'IN_APP' | 'EMAIL' | 'WHATSAPP' }
        : {}),
      ...(body.deliveryRecipient !== undefined ? { deliveryRecipient: body.deliveryRecipient ? String(body.deliveryRecipient).trim() : null } : {}),
      cadence,
      hourUtc,
      minuteUtc,
      dayOfWeek: cadence === 'WEEKLY' ? dayOfWeek : null,
      dayOfMonth: cadence === 'MONTHLY' ? dayOfMonth : null,
      nextRunAt: computeNextRunAt({ cadence, hourUtc, minuteUtc, dayOfWeek, dayOfMonth }),
      updatedAt: new Date().toISOString()
    };

    const updated = await db.update('scheduled_routines', req.params.id, patch);
    return res.json(updated?.data || { ...current, ...patch });
  });

  router.delete('/api/v1/routines/:id', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('scheduled_routines', req.params.id);
    if (!stored) return res.status(404).json({ error: `Rotina '${req.params.id}' não encontrada.` });
    if (callerTenant && stored.data.tenantId && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    await db.delete('scheduled_routines', req.params.id);
    return res.json({ deleted: true, id: req.params.id });
  });

  router.post('/api/v1/routines/:id/run-now', async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    try {
      const run = await executeScheduledRoutine(req.params.id, callerTenant, auth?.user_id || 'operator', 'MANUAL');
      return res.json(run);
    } catch (err: any) {
      const code = err?.message === 'CROSS_TENANT_ACCESS_FORBIDDEN' ? 403 : 404;
      return res.status(code).json({ error: err?.message || 'Erro ao executar rotina.' });
    }
  });

  // ======================== 3. REAL ROI & UNIT ECONOMICS ANALYTICS ========================

  router.get('/api/v1/analytics/roi', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();

    const [tasksRows, instancesRows, approvalsRows, routinesRows, knowledgeRows] = await Promise.all([
      db.findWhere('tasks', d => !callerTenant || !d.tenantId || d.tenantId === callerTenant),
      db.findWhere('company_instances', d => (!callerTenant || !d.tenantId || d.tenantId === callerTenant) && d.status !== 'REMOVED'),
      db.findWhere('approvals', d => !callerTenant || !d.tenantId || d.tenantId === callerTenant),
      db.findWhere('scheduled_routines', d => !callerTenant || !d.tenantId || d.tenantId === callerTenant),
      db.findWhere('knowledge_sources', d => !callerTenant || !d.tenantId || d.tenantId === callerTenant)
    ]);

    const tasks = tasksRows.map(r => r.data as Record<string, any>);
    const tasksCompleted = tasks.filter(t => String(t.status || 'COMPLETED').toUpperCase() === 'COMPLETED');
    const liveGeminiTasks = tasks.filter(t => String(t.provider || '').includes('GEMINI') && !t.isFallback).length;

    let totalTokens = 0;
    let totalLlmCostUsd = 0;
    let estimatedHumanHoursSaved = 0;
    let latencySum = 0;
    let latencyCount = 0;

    const empMap = new Map<string, { roleKey: string; displayName: string; department: string; tasks: number; hoursSaved: number; costUsd: number }>();
    const deptMap = new Map<string, { department: string; tasks: number; hoursSaved: number; costUsd: number }>();
    const provMap = new Map<string, { provider: string; count: number; costUsd: number; tokens: number }>();

    for (const t of tasksCompleted) {
      const tokens = Number(t.totalTokens ?? t.tokensUsed?.total ?? 0) || 0;
      const costUsd = Number(t.estimatedCostUsd ?? (tokens * 0.0000025)) || 0;
      const hours = estimateHumanHoursForTask(t);
      const latency = Number(t.latencyMs || 0);

      totalTokens += tokens;
      totalLlmCostUsd += costUsd;
      estimatedHumanHoursSaved += hours;
      if (latency > 0) {
        latencySum += latency;
        latencyCount++;
      }

      const rk = String(t.roleKey || 'general');
      const dn = String(t.customName || t.displayName || rk);
      const dept = String(t.department || 'Geral');
      const prov = String(t.provider || 'GOOGLE_GEMINI');

      const prevEmp = empMap.get(rk) || { roleKey: rk, displayName: dn, department: dept, tasks: 0, hoursSaved: 0, costUsd: 0 };
      prevEmp.tasks += 1;
      prevEmp.hoursSaved += hours;
      prevEmp.costUsd += costUsd;
      empMap.set(rk, prevEmp);

      const prevDept = deptMap.get(dept) || { department: dept, tasks: 0, hoursSaved: 0, costUsd: 0 };
      prevDept.tasks += 1;
      prevDept.hoursSaved += hours;
      prevDept.costUsd += costUsd;
      deptMap.set(dept, prevDept);

      const prevProv = provMap.get(prov) || { provider: prov, count: 0, costUsd: 0, tokens: 0 };
      prevProv.count += 1;
      prevProv.costUsd += costUsd;
      prevProv.tokens += tokens;
      provMap.set(prov, prevProv);
    }

    // Blended mid-level specialist hourly rate benchmark ($12 USD/hour)
    const HOURLY_BENCHMARK_USD = 12;
    const equivalentHumanCostUsd = Number((estimatedHumanHoursSaved * HOURLY_BENCHMARK_USD).toFixed(2));
    const roundedLlmUsd = Number(totalLlmCostUsd.toFixed(4));
    const netSavingsUsd = Number(Math.max(0, equivalentHumanCostUsd - roundedLlmUsd).toFixed(2));
    const savingsPercent = equivalentHumanCostUsd > 0
      ? Number(((netSavingsUsd / equivalentHumanCostUsd) * 100).toFixed(1))
      : 0;
    const roiMultiple = roundedLlmUsd > 0
      ? Number((equivalentHumanCostUsd / roundedLlmUsd).toFixed(1))
      : 0;

    return res.json({
      tenantId: callerTenant,
      generatedAt: new Date().toISOString(),
      fxRateUsdAoa: USD_TO_AOA_RATE,
      tasksTotal: tasks.length,
      tasksCompleted: tasksCompleted.length,
      liveGeminiTasks,
      hiredEmployees: instancesRows.length,
      pendingApprovals: approvalsRows.filter(a => a.data.status === 'PENDING').length,
      approvedApprovals: approvalsRows.filter(a => a.data.status === 'APPROVED').length,
      activeRoutines: routinesRows.filter(r => r.data.active).length,
      knowledgeSources: knowledgeRows.length,
      totalTokens,
      totalLlmCostUsd: roundedLlmUsd,
      totalLlmCostAoa: Number((roundedLlmUsd * USD_TO_AOA_RATE).toFixed(2)),
      estimatedHumanHoursSaved: Number(estimatedHumanHoursSaved.toFixed(1)),
      equivalentHumanCostUsd,
      equivalentHumanCostAoa: Number((equivalentHumanCostUsd * USD_TO_AOA_RATE).toFixed(2)),
      netSavingsUsd,
      netSavingsAoa: Number((netSavingsUsd * USD_TO_AOA_RATE).toFixed(2)),
      savingsPercent,
      roiMultiple,
      avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
      topEmployees: Array.from(empMap.values())
        .sort((a, b) => b.tasks - a.tasks)
        .slice(0, 6)
        .map(e => ({ ...e, hoursSaved: Number(e.hoursSaved.toFixed(1)), costUsd: Number(e.costUsd.toFixed(4)) })),
      topDepartments: Array.from(deptMap.values())
        .sort((a, b) => b.tasks - a.tasks)
        .slice(0, 6)
        .map(d => ({ ...d, hoursSaved: Number(d.hoursSaved.toFixed(1)), costUsd: Number(d.costUsd.toFixed(4)) })),
      providerBreakdown: Array.from(provMap.values())
        .sort((a, b) => b.count - a.count)
        .map(p => ({ ...p, costUsd: Number(p.costUsd.toFixed(4)) }))
    });
  });

  // ======================== 4. WHITE-LABEL PARTNER CONFIG (B2B2B) ========================

  router.get('/api/v1/whitelabel/config', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('whitelabel_configs', callerTenant);
    if (!stored) {
      return res.json({
        configured: false,
        config: {
          tenantId: callerTenant,
          brandName: 'AI Employee Platform',
          tagline: 'Força de Trabalho Digital',
          customDomain: '',
          primaryColor: '#0ea5e9',
          accentColor: '#6366f1',
          logoBase64: null,
          logoMimeType: null,
          supportEmail: '',
          hidePlatformWatermark: false,
          partnerTier: 'STANDARD'
        }
      });
    }
    return res.json({ configured: true, config: stored.data });
  });

  router.put('/api/v1/whitelabel/config', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const body = req.body || {};
    const primaryColor = /^#[0-9a-fA-F]{6}$/.test(String(body.primaryColor || '')) ? String(body.primaryColor) : '#0ea5e9';
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(String(body.accentColor || '')) ? String(body.accentColor) : '#6366f1';

    let logoBase64: string | null = null;
    let logoMimeType: string | null = null;
    if (typeof body.logoBase64 === 'string' && body.logoBase64.trim()) {
      if (body.logoBase64.length > 2_000_000) {
        return res.status(400).json({ error: 'Logótipo excede o tamanho máximo suportado (~1.5 MB).' });
      }
      logoBase64 = body.logoBase64.trim();
      logoMimeType = typeof body.logoMimeType === 'string' ? body.logoMimeType : 'image/png';
    }

    const config = {
      tenantId: callerTenant,
      brandName: String(body.brandName || 'AI Employee Platform').trim().slice(0, 80),
      tagline: String(body.tagline || 'Força de Trabalho Digital').trim().slice(0, 120),
      customDomain: String(body.customDomain || '').trim().slice(0, 120),
      primaryColor,
      accentColor,
      logoBase64,
      logoMimeType,
      supportEmail: String(body.supportEmail || '').trim().slice(0, 120),
      hidePlatformWatermark: Boolean(body.hidePlatformWatermark),
      partnerTier: ['STANDARD', 'PARTNER_PRO', 'ENTERPRISE_RESELLER'].includes(String(body.partnerTier || ''))
        ? String(body.partnerTier)
        : 'STANDARD',
      updatedAt: new Date().toISOString()
    };

    const db = DatabaseDriver.getInstance();
    await db.insert('whitelabel_configs', callerTenant, config);
    return res.json({ configured: true, config });
  });

  return router;
}

// ======================== 5. PUBLIC WHATSAPP-FIRST INBOUND & HITL WEBHOOK ========================

export function createPublicWhatsAppWebhookRouter(): Router {
  const router = Router();
  const registry = RolePackRegistry.getInstance();

  // Meta WhatsApp Cloud API verification challenge
  router.get('/api/v1/webhooks/whatsapp', (req, res) => {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
    if (!verifyToken) {
      return res.status(503).json({
        error: 'WHATSAPP_VERIFY_TOKEN_NOT_CONFIGURED: Defina WHATSAPP_VERIFY_TOKEN nas variáveis de ambiente para activar a verificação Meta.'
      });
    }
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');
    if (mode === 'subscribe' && token === verifyToken) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send('Forbidden');
  });

  // Inbound WhatsApp message or HITL decision ("APROVAR <id>" / "REJEITAR <id>")
  router.post('/api/v1/webhooks/whatsapp', async (req, res) => {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (appSecret) {
      const sigHeader = String(req.headers['x-hub-signature-256'] || '');
      const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
      const expected = 'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex');
      const a = Buffer.from(sigHeader, 'utf8');
      const b = Buffer.from(expected, 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return res.status(401).json({ error: 'INVALID_WHATSAPP_SIGNATURE' });
      }
    }

    const body = req.body || {};
    const metaMsg = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    const fromPhone = String(metaMsg?.from || body.from || '').trim();
    const messageText = String(metaMsg?.text?.body || body.text || '').trim();
    const tenantId = String(body.tenantId || process.env.DEFAULT_WHATSAPP_TENANT_ID || 'tenant_local_demo').trim();
    const requestedRoleKey = String(body.roleKey || 'ceo_assistant').trim();

    if (!fromPhone || !messageText) {
      return res.status(400).json({ error: 'Payload WhatsApp inválido: from e text são obrigatórios.' });
    }

    const db = DatabaseDriver.getInstance();
    const now = new Date().toISOString();

    // Check if message is a HITL Approval/Rejection command
    const hitlMatch = messageText.match(/^(APROVAR|REJEITAR|APPROVE|REJECT)\s+([a-zA-Z0-9_-]{6,80})$/i);
    if (hitlMatch) {
      const isApprove = /^(APROVAR|APPROVE)$/i.test(hitlMatch[1]);
      const approvalId = hitlMatch[2];
      const storedApproval = await db.findById('approvals', approvalId);
      if (!storedApproval) {
        return res.status(404).json({
          handled: true,
          action: 'HITL_NOT_FOUND',
          replyText: `Aprovação ${approvalId} não encontrada.`
        });
      }
      const decision = isApprove ? 'APPROVED' : 'REJECTED';
      await db.update('approvals', approvalId, {
        status: decision,
        decidedBy: `whatsapp:${fromPhone}`,
        decidedVia: 'WHATSAPP_WEBHOOK',
        decidedAt: now
      });
      try {
        ApprovalGateway.decideApproval(approvalId, decision, `whatsapp:${fromPhone}`);
      } catch {
        // Approval may exist solely in PostgreSQL after restart
      }
      await db.insert('audit_events', `audit_wa_hitl_${approvalId}_${Date.now()}`, {
        tenantId: storedApproval.data.tenantId || tenantId,
        approvalId,
        decision,
        actor: `whatsapp:${fromPhone}`,
        eventType: 'WHATSAPP_HITL_DECISION',
        timestamp: now
      });
      return res.json({
        handled: true,
        action: 'HITL_DECIDED',
        approvalId,
        decision,
        replyText: `Decisão registada: ${approvalId} marcado como ${decision}.`
      });
    }

    // Standard task intake via WhatsApp
    const role = registry.get(requestedRoleKey) || registry.get('ceo_assistant');
    if (!role) {
      return res.status(404).json({ error: 'Funcionário de IA padrão não encontrado.' });
    }

    const intakeId = `wa_${Date.now()}_${randomUUID().slice(0, 6)}`;
    await db.insert('multimodal_intakes', intakeId, {
      id: intakeId,
      tenantId,
      channel: 'WHATSAPP',
      sender: fromPhone,
      roleKey: role.role_key,
      rawText: messageText,
      status: 'RECEIVED',
      createdAt: now
    });

    if (role.approval_policy === 'AP.HUMAN_REQUIRED') {
      const approvalId = `appr_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const taskId = `wa_task_${Date.now()}_${randomUUID().slice(0, 6)}`;
      await db.insert('approvals', approvalId, {
        id: approvalId,
        tenantId,
        organizationId: tenantId,
        taskId,
        roleKey: role.role_key,
        riskLevel: role.risk.level,
        approvalPolicy: role.approval_policy,
        title: `[WhatsApp] ${role.display_name}`,
        instruction: messageText,
        requestedBy: `whatsapp:${fromPhone}`,
        status: 'PENDING',
        createdAt: now
      });
      return res.status(202).json({
        handled: true,
        action: 'PENDING_HUMAN_APPROVAL',
        intakeId,
        taskId,
        approvalId,
        replyText: `Esta tarefa exige aprovação humana (${role.risk.level}). Responda: APROVAR ${approvalId} ou REJEITAR ${approvalId}`
      });
    }

    const taskId = `wa_task_${Date.now()}_${randomUUID().slice(0, 6)}`;
    const execCtx = await buildEmployeeExecutionContext(role, tenantId, messageText, {
      excludeTaskId: taskId
    });
    const effectiveDisplayName = execCtx.customName
      ? `${execCtx.customName} (${role.display_name})`
      : role.display_name;
    const llmResponse = await ModelGateway.getInstance().generate({
      taskId,
      roleKey: role.role_key,
      employeeName: effectiveDisplayName,
      systemPrompt: execCtx.systemPrompt,
      userInstruction: messageText
    });

    await db.insert('tasks', taskId, {
      id: taskId,
      tenantId,
      roleKey: role.role_key,
      displayName: role.display_name,
      customName: execCtx.customName,
      department: role.department,
      title: `[WhatsApp] ${messageText.slice(0, 60)}`,
      instruction: messageText,
      output: llmResponse.output,
      status: 'COMPLETED',
      preferredOutputFormat: 'PDF',
      provider: llmResponse.provider,
      model: llmResponse.modelUsed,
      totalTokens: llmResponse.tokensUsed?.totalTokens ?? 0,
      estimatedCostUsd: llmResponse.costs?.usdCost ?? 0,
      latencyMs: llmResponse.latencyMs ?? 0,
      sourceChannel: 'WHATSAPP',
      senderPhone: fromPhone,
      createdAt: now,
      completedAt: new Date().toISOString(),
      executedBy: `whatsapp:${fromPhone}`
    });

    return res.json({
      handled: true,
      action: 'TASK_COMPLETED',
      intakeId,
      taskId,
      roleKey: role.role_key,
      replyText: llmResponse.output.slice(0, 1500)
    });
  });

  return router;
}
