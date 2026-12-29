import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { RolePackRegistry } from '@ai-employee/rolepack';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: Este serviço requer PostgreSQL.');
  return pool;
}

// === M55 — Contratação por Entrevista ===
export async function createHiringInterview(params: {
  tenantId: string;
  roleKey: string;
  department?: string;
  businessContext: string;
  actor: string;
}) {
  const pool = getPool();
  const reg = RolePackRegistry.getInstance();
  const role = reg.get(params.roleKey);
  const displayName = role?.display_name || params.roleKey;
  const dept = params.department || role?.department || 'Geral';
  const maturity = role ? 'EP2' : 'EP1';
  const questions = [
    { id: 'q1', topic: 'Contexto', prompt: `Que dados iniciais precisa para assumir a função de ${displayName} neste negócio (${params.businessContext.slice(0, 80)})?` },
    { id: 'q2', topic: 'Ferramentas', prompt: `Que integrações e documentos são indispensáveis para executar com rigor em ${dept}?` },
    { id: 'q3', topic: 'Risco', prompt: 'Que operações exigem obrigatoriamente aprovação humana prévia?' },
    { id: 'q4', topic: 'Excepções', prompt: 'Como actua perante informação insuficiente ou contraditória?' }
  ];
  const answers = [
    { id: 'q1', response: `Manuais internos, histórico recente, plano de contas/processos e metas da empresa (${params.businessContext.slice(0, 60)}).` },
    { id: 'q2', response: 'Documentação autorizada no Centro Documental, modelos Excel AOA e conectores com consentimento por operação.' },
    { id: 'q3', response: 'Pagamentos, submissões fiscais definitivas, alteração de permissões e envio externo de dados confidenciais.' },
    { id: 'q4', response: 'Suspende conclusão definitiva, sinaliza lacunas em AGUARDA_INFORMACAO e solicita validação humana.' }
  ];
  const id = `intv_${randomUUID().slice(0, 12)}`;
  const ins = await pool.query(
    `INSERT INTO hiring_interviews_rel
      (id, tenant_id, role_key, department, business_context, questions_json, answers_json, maturity_snapshot,
       estimated_monthly_cost_centimos, is_simulated_interview, certified_assessment_flag, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,1850000,TRUE,FALSE,'INTERVIEWING',$9) RETURNING *`,
    [id, params.tenantId, params.roleKey, dept, params.businessContext, JSON.stringify(questions), JSON.stringify(answers), maturity, params.actor]
  );
  return {
    interview: ins.rows[0],
    disclaimer: 'Entrevista simulada de apoio à contratação: não substitui avaliação profissional certificada nem revisão humana.'
  };
}

export async function updateHiringInterviewLifecycle(params: {
  tenantId: string;
  interviewId: string;
  action: 'ASSIGN_TRIAL' | 'EVALUATE' | 'HIRE' | 'SUSPEND' | 'REPLACE' | 'TERMINATE';
  trialTaskPrompt?: string;
  trialTaskOutput?: string;
  trialScoreNumeric?: number;
  replacedByRoleKey?: string;
}) {
  const pool = getPool();
  const cur = await pool.query(`SELECT * FROM hiring_interviews_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.interviewId]);
  if (cur.rows.length === 0) throw Object.assign(new Error('INTERVIEW_NOT_FOUND'), { statusCode: 404 });

  if (params.action === 'ASSIGN_TRIAL') {
    const r = await pool.query(
      `UPDATE hiring_interviews_rel SET trial_task_prompt = $1, status = 'TRIAL_ASSIGNED', updated_at = NOW() WHERE id = $2 RETURNING *`,
      [params.trialTaskPrompt || 'Elaborar plano de execução inicial com identificação de riscos e dados em falta.', params.interviewId]
    );
    return r.rows[0];
  }
  if (params.action === 'EVALUATE') {
    const score = Math.max(0, Math.min(100, Number(params.trialScoreNumeric ?? 82)));
    const r = await pool.query(
      `UPDATE hiring_interviews_rel SET trial_task_output = $1, trial_score_numeric = $2, status = 'EVALUATED', updated_at = NOW() WHERE id = $3 RETURNING *`,
      [params.trialTaskOutput || 'Resposta experimental registada com identificação de limitações e necessidade de aprovação humana.', score, params.interviewId]
    );
    return r.rows[0];
  }
  const map: Record<string, string> = { HIRE: 'HIRED', SUSPEND: 'SUSPENDED', REPLACE: 'REPLACED', TERMINATE: 'TERMINATED' };
  const r = await pool.query(
    `UPDATE hiring_interviews_rel SET status = $1, replaced_by_role_key = COALESCE($2, replaced_by_role_key), updated_at = NOW() WHERE id = $3 RETURNING *`,
    [map[params.action], params.replacedByRoleKey || null, params.interviewId]
  );
  return r.rows[0];
}

export async function listHiringInterviews(tenantId: string) {
  const pool = getPool();
  const res = await pool.query(`SELECT * FROM hiring_interviews_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId]);
  return res.rows;
}

// === M56 — Criação de Funcionários Digitais Personalizados ===
const FORBIDDEN_UNAUTHORIZED_TOOLS = ['raw_shell', 'root_sql', 'direct_bank_transfer', 'bypass_hitl', 'admin_iam_grant'];

export async function createCustomEmployee(params: {
  tenantId: string;
  name: string;
  profession: string;
  specialty: string;
  department: string;
  originMode: 'EXISTING_PROFILE' | 'SECTOR_TEMPLATE' | 'ROLE_DESCRIPTION' | 'SOP_MANUAL' | 'MANUAL_CONFIG';
  mission: string;
  responsibilities?: string[];
  competencies?: string[];
  procedures?: string[];
  knowledgeSources?: string[];
  tools?: string[];
  personality?: string;
  language?: string;
  autonomyLevel?: string;
  financialLimitCentimos?: number;
  approvalPolicy?: string;
  kpis?: string[];
  actor: string;
}) {
  const tools = params.tools || [];
  const forbidden = tools.filter(t => FORBIDDEN_UNAUTHORIZED_TOOLS.includes(t.toLowerCase()));
  if (forbidden.length > 0) {
    throw Object.assign(
      new Error(`UNAUTHORIZED_CAPABILITY_ESCALATION: Ferramentas não autorizadas bloqueadas (${forbidden.join(', ')}).`),
      { statusCode: 403 }
    );
  }
  const validationErrors: string[] = [];
  if (!params.name?.trim()) validationErrors.push('Nome obrigatório.');
  if (!params.mission?.trim() || params.mission.trim().length < 15) validationErrors.push('Missão deve descrever objectivo concreto (>=15 caracteres).');

  const pool = getPool();
  const slug = `${params.profession}`.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32) || 'custom';
  const customRoleKey = `custom_${slug}_${randomUUID().slice(0, 6)}`;
  const id = `cemp_${randomUUID().slice(0, 12)}`;
  const autonomy = ['L0', 'L1', 'L2'].includes(params.autonomyLevel || '') ? params.autonomyLevel! : 'L1';

  const conflicts: string[] = [];
  if ((params.financialLimitCentimos || 0) > 0 && params.approvalPolicy === 'AP.NONE') {
    conflicts.push('Limite financeiro positivo exige aprovação humana (AP.HUMAN_REQUIRED aplicada por segurança).');
  }
  const effectivePolicy = (params.financialLimitCentimos || 0) > 0 ? 'AP.HUMAN_REQUIRED' : (params.approvalPolicy || 'AP.HUMAN_REQUIRED');

  const ins = await pool.query(
    `INSERT INTO custom_employees_rel
      (id, tenant_id, custom_role_key, name, profession, specialty, department, owner_user_id, origin_mode, mission,
       responsibilities_json, competencies_json, procedures_json, knowledge_sources_json, tools_json, personality, language,
       autonomy_level, financial_limit_centimos, approval_policy, kpis_json, grants_unauthorized_permissions,
       validation_errors_json, conflicts_json, current_version, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,$16,$17,$18,$19,$20,$21::jsonb,FALSE,$22::jsonb,$23::jsonb,1,'DRAFT',$8)
     RETURNING *`,
    [
      id, params.tenantId, customRoleKey, params.name.trim(), params.profession.trim(), params.specialty.trim(),
      params.department.trim(), params.actor, params.originMode, params.mission.trim(),
      JSON.stringify(params.responsibilities || []), JSON.stringify(params.competencies || []),
      JSON.stringify(params.procedures || []), JSON.stringify(params.knowledgeSources || []),
      JSON.stringify(tools), params.personality || 'FORMAL_EXECUTIVO', params.language || 'pt-PT',
      autonomy, String(params.financialLimitCentimos || 0), effectivePolicy, JSON.stringify(params.kpis || []),
      JSON.stringify(validationErrors), JSON.stringify(conflicts)
    ]
  );

  await pool.query(
    `INSERT INTO custom_employee_versions_rel (id, tenant_id, custom_employee_id, version_number, snapshot_json, change_note, created_by)
     VALUES ($1,$2,$3,1,$4::jsonb,'Versão inicial',$5)`,
    [`cempv_${randomUUID().slice(0, 12)}`, params.tenantId, id, JSON.stringify(ins.rows[0]), params.actor]
  );
  return ins.rows[0];
}

export async function updateCustomEmployeeVersion(params: {
  tenantId: string;
  customEmployeeId: string;
  mission?: string;
  specialty?: string;
  procedures?: string[];
  status?: 'DRAFT' | 'TESTING' | 'PUBLISHED_INTERNAL' | 'DISABLED';
  changeNote: string;
  actor: string;
}) {
  const pool = getPool();
  const cur = await pool.query(`SELECT * FROM custom_employees_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.customEmployeeId]);
  if (cur.rows.length === 0) throw Object.assign(new Error('CUSTOM_EMPLOYEE_NOT_FOUND'), { statusCode: 404 });
  const row = cur.rows[0];
  const nextVer = Number(row.current_version) + 1;
  const upd = await pool.query(
    `UPDATE custom_employees_rel
     SET mission = COALESCE($1, mission),
         specialty = COALESCE($2, specialty),
         procedures_json = COALESCE($3::jsonb, procedures_json),
         status = COALESCE($4, status),
         current_version = $5,
         updated_at = NOW()
     WHERE tenant_id = $6 AND id = $7 RETURNING *`,
    [params.mission || null, params.specialty || null, params.procedures ? JSON.stringify(params.procedures) : null, params.status || null, nextVer, params.tenantId, params.customEmployeeId]
  );
  await pool.query(
    `INSERT INTO custom_employee_versions_rel (id, tenant_id, custom_employee_id, version_number, snapshot_json, change_note, created_by)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)`,
    [`cempv_${randomUUID().slice(0, 12)}`, params.tenantId, params.customEmployeeId, nextVer, JSON.stringify(upd.rows[0]), params.changeNote, params.actor]
  );
  return upd.rows[0];
}

export async function rollbackCustomEmployeeVersion(params: {
  tenantId: string;
  customEmployeeId: string;
  targetVersion: number;
  actor: string;
}) {
  const pool = getPool();
  const ver = await pool.query(
    `SELECT * FROM custom_employee_versions_rel WHERE tenant_id = $1 AND custom_employee_id = $2 AND version_number = $3`,
    [params.tenantId, params.customEmployeeId, params.targetVersion]
  );
  if (ver.rows.length === 0) throw Object.assign(new Error('VERSION_NOT_FOUND'), { statusCode: 404 });
  const snap = ver.rows[0].snapshot_json as { mission: string; specialty: string; procedures_json: string[] };
  return updateCustomEmployeeVersion({
    tenantId: params.tenantId,
    customEmployeeId: params.customEmployeeId,
    mission: snap.mission,
    specialty: snap.specialty,
    procedures: snap.procedures_json || [],
    changeNote: `Rollback para v${params.targetVersion}`,
    actor: params.actor
  });
}

export async function listCustomEmployees(tenantId: string) {
  const pool = getPool();
  const res = await pool.query(`SELECT * FROM custom_employees_rel WHERE tenant_id = $1 ORDER BY updated_at DESC`, [tenantId]);
  return res.rows;
}

// === M57 — Comunicação por Voz ===
export async function createVoiceSession(params: {
  tenantId: string;
  userId: string;
  roleKey?: string;
  transcriptText: string;
  transcriptConfidence?: number;
  voiceLocale?: string;
  selectedVoiceId?: string;
  beneficiary?: string;
  amountCentimos?: number;
  documentRef?: string;
  visualConfirmed?: boolean;
}) {
  const txt = params.transcriptText.toLowerCase();
  const sensitive = /transfer|pagar|pagamento|aprovar|submeter|eliminar|apagar|iban|kz|aoa/.test(txt) || (params.amountCentimos || 0) > 0;
  const conf = Number(params.transcriptConfidence ?? 0.91);
  const visualPayload = sensitive ? {
    operation: txt.includes('pagar') || txt.includes('transfer') ? 'PAGAMENTO_SUPERVISIONADO' : 'OPERACAO_SENSIVEL',
    amountFormatted: params.amountCentimos ? `${(params.amountCentimos / 100).toFixed(2)} Kz` : 'Confirmar valor',
    beneficiary: params.beneficiary || 'Confirmar beneficiário',
    date: new Date().toISOString().slice(0, 10),
    document: params.documentRef || 'Associar documento',
    approvalRequired: true
  } : null;

  const pool = getPool();
  const id = `vox_${randomUUID().slice(0, 12)}`;
  const initialStatus = sensitive && !params.visualConfirmed ? 'AWAITING_VISUAL_CONFIRMATION' : 'TRANSCRIBED';
  const ins = await pool.query(
    `INSERT INTO voice_sessions_rel
      (id, tenant_id, user_id, role_key, voice_locale, voice_provider_mode, selected_voice_id, transcript_text, transcript_confidence,
       response_text, sensitive_operation_detected, visual_confirmation_required, visual_confirmation_payload_json, playback_state, status)
     VALUES ($1,$2,$3,$4,$5,'TEST_ADAPTER',$6,$7,$8,$9,$10,$10,$11::jsonb,'STOPPED',$12) RETURNING *`,
    [
      id, params.tenantId, params.userId, params.roleKey || 'ceo_assistant',
      params.voiceLocale || 'pt-PT', params.selectedVoiceId || 'pt-ao-executivo-neutro',
      params.transcriptText, conf,
      sensitive ? 'Operação sensível detectada por voz. Confirme visualmente valor, beneficiário, data e documento antes de prosseguir.' : 'Transcrição registada em modo de teste.',
      sensitive, visualPayload ? JSON.stringify(visualPayload) : null, initialStatus
    ]
  );

  if (sensitive && !params.visualConfirmed) {
    return { session: ins.rows[0], requiresVisualConfirmation: true, httpStatus: 428 };
  }
  return { session: ins.rows[0], requiresVisualConfirmation: false, httpStatus: 201 };
}

export async function confirmVoiceSessionVisual(params: {
  tenantId: string;
  sessionId: string;
  actor: string;
}) {
  const pool = getPool();
  const res = await pool.query(
    `UPDATE voice_sessions_rel SET status = 'CONFIRMED', visual_confirmed_by = $1, visual_confirmed_at = NOW()
     WHERE tenant_id = $2 AND id = $3 RETURNING *`,
    [params.actor, params.tenantId, params.sessionId]
  );
  if (res.rows.length === 0) throw Object.assign(new Error('VOICE_SESSION_NOT_FOUND'), { statusCode: 404 });
  return res.rows[0];
}

export async function listVoiceSessions(tenantId: string) {
  const pool = getPool();
  const res = await pool.query(`SELECT * FROM voice_sessions_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId]);
  return res.rows;
}

// === M58 — Sincronização Offline Móvel Idempotente ===
export async function enqueueMobileOfflineAction(params: {
  tenantId: string;
  userId: string;
  deviceId: string;
  idempotencyKey: string;
  actionType: string;
  payload: Record<string, unknown>;
}) {
  const forbidden = ['PAYMENT', 'APPROVAL_DECISION', 'BANK_TRANSFER', 'TAX_SUBMISSION', 'DELETE_DATA', 'PERMISSION_CHANGE'];
  if (forbidden.includes(params.actionType.toUpperCase())) {
    throw Object.assign(
      new Error(`OFFLINE_SENSITIVE_ACTION_FORBIDDEN: Acção '${params.actionType}' não pode ser executada offline.`),
      { statusCode: 403 }
    );
  }
  const allowed = ['DRAFT_NOTE', 'DOCUMENT_CAPTURE', 'TASK_DRAFT', 'CACHE_REFRESH'];
  const normalizedType = allowed.includes(params.actionType.toUpperCase()) ? params.actionType.toUpperCase() : 'DRAFT_NOTE';

  const pool = getPool();
  const dup = await pool.query(
    `SELECT * FROM mobile_sync_queue_rel WHERE tenant_id = $1 AND idempotency_key = $2`,
    [params.tenantId, params.idempotencyKey]
  );
  if (dup.rows.length > 0) return { item: dup.rows[0], duplicatePrevented: true };

  const ins = await pool.query(
    `INSERT INTO mobile_sync_queue_rel
      (id, tenant_id, user_id, device_id, idempotency_key, action_type, payload_json, is_sensitive_financial, sync_status, synced_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,FALSE,'SYNCED',NOW()) RETURNING *`,
    [`mob_${randomUUID().slice(0, 12)}`, params.tenantId, params.userId, params.deviceId, params.idempotencyKey, normalizedType, JSON.stringify(params.payload || {})]
  );
  return { item: ins.rows[0], duplicatePrevented: false };
}

// === M59 — Marketplace de Profissionais Digitais ===
export async function registerMarketplaceCreator(params: {
  tenantId: string;
  creatorUserId: string;
  displayName: string;
  bio?: string;
  commissionPct?: number;
}) {
  const pool = getPool();
  const commission = Math.max(0, Math.min(80, Number(params.commissionPct ?? 30)));
  const payout = Number((100 - commission).toFixed(2));
  const id = `mcr_${createHash('sha256').update(`${params.tenantId}|${params.creatorUserId}`).digest('hex').slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO marketplace_creators_rel (id, tenant_id, creator_user_id, display_name, bio, payout_share_pct, platform_commission_pct, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE')
     ON CONFLICT (tenant_id, creator_user_id) DO UPDATE SET display_name = EXCLUDED.display_name, bio = EXCLUDED.bio, payout_share_pct = EXCLUDED.payout_share_pct, platform_commission_pct = EXCLUDED.platform_commission_pct
     RETURNING *`,
    [id, params.tenantId, params.creatorUserId, params.displayName, params.bio || '', payout, commission]
  );
  return res.rows[0];
}

export async function createMarketplaceListing(params: {
  tenantId: string;
  creatorUserId: string;
  title: string;
  category: string;
  summary: string;
  roleSpec?: Record<string, unknown>;
  declaredTools?: string[];
  monthlyPriceCentimos: number;
  version?: string;
}) {
  const pool = getPool();
  const creator = await registerMarketplaceCreator({
    tenantId: params.tenantId,
    creatorUserId: params.creatorUserId,
    displayName: params.creatorUserId
  });
  const slug = `${params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${randomUUID().slice(0, 5)}`;
  const id = `mlst_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO marketplace_listings_rel
      (id, tenant_id, creator_id, slug, title, category, summary, role_spec_json, declared_tools_json,
       monthly_price_centimos, currency, version, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,'AOA',$11,'RASCUNHO') RETURNING *`,
    [id, params.tenantId, creator.id, slug, params.title, params.category, params.summary, JSON.stringify(params.roleSpec || {}), JSON.stringify(params.declaredTools || []), String(Math.round(params.monthlyPriceCentimos || 0)), params.version || '1.0.0']
  );
  return res.rows[0];
}

export async function transitionMarketplaceListing(params: {
  tenantId: string;
  listingId: string;
  targetStatus: 'RASCUNHO' | 'EM_VALIDACAO' | 'AGUARDA_CORRECCAO' | 'APROVADO' | 'PUBLICADO' | 'SUSPENSO' | 'DESCONTINUADO';
  actor: string;
  isAdminOrApprover: boolean;
  reviewNotes?: string;
  qualityScore?: number;
}) {
  if (['APROVADO', 'PUBLICADO', 'SUSPENSO', 'DESCONTINUADO'].includes(params.targetStatus) && !params.isAdminOrApprover) {
    throw Object.assign(new Error('FORBIDDEN: Apenas ADMIN/APPROVER pode aprovar, publicar ou suspender itens no Marketplace.'), { statusCode: 403 });
  }
  const pool = getPool();
  const res = await pool.query(
    `UPDATE marketplace_listings_rel
     SET status = $1,
         review_notes = COALESCE($2, review_notes),
         reviewed_by = $3,
         privacy_reviewed = CASE WHEN $1 IN ('APROVADO','PUBLICADO') THEN TRUE ELSE privacy_reviewed END,
         permissions_reviewed = CASE WHEN $1 IN ('APROVADO','PUBLICADO') THEN TRUE ELSE permissions_reviewed END,
         quality_score = COALESCE($4, quality_score),
         updated_at = NOW()
     WHERE tenant_id = $5 AND id = $6 RETURNING *`,
    [params.targetStatus, params.reviewNotes || null, params.actor, params.qualityScore ?? null, params.tenantId, params.listingId]
  );
  if (res.rows.length === 0) throw Object.assign(new Error('LISTING_NOT_FOUND'), { statusCode: 404 });
  return res.rows[0];
}

export async function recordMarketplaceSettlement(params: {
  tenantId: string;
  listingId: string;
  referencePeriod: string;
}) {
  const pool = getPool();
  const lst = await pool.query(`SELECT * FROM marketplace_listings_rel WHERE id = $1 AND status = 'PUBLICADO'`, [params.listingId]);
  if (lst.rows.length === 0) throw Object.assign(new Error('PUBLISHED_LISTING_NOT_FOUND'), { statusCode: 404 });
  const listing = lst.rows[0];
  const crt = await pool.query(`SELECT * FROM marketplace_creators_rel WHERE id = $1`, [listing.creator_id]);
  const commPct = Number(crt.rows[0]?.platform_commission_pct ?? 30);
  const gross = Number(listing.monthly_price_centimos || 0);
  const commission = Math.round(gross * (commPct / 100));
  const net = gross - commission;
  const ins = await pool.query(
    `INSERT INTO marketplace_settlements_rel
      (id, tenant_id, listing_id, creator_id, gross_centimos, commission_centimos, creator_net_centimos, settlement_type, currency, reference_period, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'SUBSCRIPTION','AOA',$8,'CALCULATED') RETURNING *`,
    [`mset_${randomUUID().slice(0, 12)}`, listing.tenant_id, listing.id, listing.creator_id, String(gross), String(commission), String(net), params.referencePeriod]
  );
  await pool.query(`UPDATE marketplace_listings_rel SET install_count = install_count + 1 WHERE id = $1`, [listing.id]);
  return ins.rows[0];
}

export async function listMarketplaceListings(tenantId: string) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT * FROM marketplace_listings_rel WHERE tenant_id = $1 OR status = 'PUBLICADO' ORDER BY updated_at DESC LIMIT 100`,
    [tenantId]
  );
  return res.rows;
}

// === AE-C02 M57 — Catálogo de Vozes, Custo AOA & Interrupção ===
export const VOICE_CATALOG_AO = [
  { voiceId: 'pt-ao-executivo-neutro', label: 'Executivo PT-AO (Local / Teste)', locale: 'pt-AO', providerMode: 'LOCAL_WEB_SPEECH', costPerMinCentimos: 0 },
  { voiceId: 'pt-pt-executiva-clara', label: 'Executiva PT-PT (Web Speech)', locale: 'pt-PT', providerMode: 'LOCAL_WEB_SPEECH', costPerMinCentimos: 0 },
  { voiceId: 'ext-cloud-neural-pt', label: 'Voz Neural Externa (Requer Fornecedor)', locale: 'pt-PT', providerMode: 'TEST_ADAPTER', costPerMinCentimos: 2500 }
];

export async function interruptVoiceSession(params: { tenantId: string; sessionId: string; actor: string }) {
  const pool = getPool();
  const res = await pool.query(
    `UPDATE voice_sessions_rel SET playback_state = 'INTERRUPTED', status = CASE WHEN status = 'AWAITING_VISUAL_CONFIRMATION' THEN status ELSE 'INTERRUPTED' END
     WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [params.tenantId, params.sessionId]
  );
  if (!res.rows.length) throw Object.assign(new Error('VOICE_SESSION_NOT_FOUND'), { statusCode: 404 });
  return { interrupted: true, by: params.actor, session: res.rows[0] };
}

// === AE-C02 M59 — Pesquisa, Trial Sandbox, Checkout de Teste com Sandbox de Ferramentas e Avaliações ===
export async function searchMarketplaceListings(tenantId: string, filter: { q?: string; category?: string; status?: string }) {
  const pool = getPool();
  const where: string[] = [`(tenant_id = $1 OR status = 'PUBLICADO')`];
  const vals: unknown[] = [tenantId];
  if (filter.category) { vals.push(filter.category); where.push(`LOWER(category) = LOWER($${vals.length})`); }
  if (filter.status) { vals.push(filter.status.toUpperCase()); where.push(`status = $${vals.length}`); }
  if (filter.q) { vals.push(`%${filter.q}%`); where.push(`(title ILIKE $${vals.length} OR summary ILIKE $${vals.length})`); }
  const res = await pool.query(
    `SELECT * FROM marketplace_listings_rel WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 100`,
    vals
  );
  return res.rows;
}

export async function tryMarketplaceListing(params: { tenantId: string; listingId: string; userId: string; prompt: string }) {
  const pool = getPool();
  const lst = await pool.query(
    `SELECT * FROM marketplace_listings_rel WHERE id = $1 AND (tenant_id = $2 OR status = 'PUBLICADO')`,
    [params.listingId, params.tenantId]
  );
  if (!lst.rows.length) throw Object.assign(new Error('LISTING_NOT_FOUND'), { statusCode: 404 });
  const l = lst.rows[0];
  return {
    sandboxMode: true,
    listingId: l.id,
    title: l.title,
    declaredTools: l.declared_tools_json || [],
    sampleOutput: `[DEMO SANDBOX] ${l.title}: pedido recebido ("${params.prompt.slice(0, 120)}"). Sem acesso a dados privados nem cobrança real.`,
    realDataAccessed: false
  };
}

export async function checkoutTestMarketplaceListing(params: {
  tenantId: string;
  listingId: string;
  buyerUserId: string;
  requestedTools?: string[];
}) {
  const pool = getPool();
  const lst = await pool.query(
    `SELECT * FROM marketplace_listings_rel WHERE id = $1 AND status = 'PUBLICADO'`,
    [params.listingId]
  );
  if (!lst.rows.length) throw Object.assign(new Error('PUBLISHED_LISTING_NOT_FOUND'), { statusCode: 404 });
  const listing = lst.rows[0];
  const declared: string[] = Array.isArray(listing.declared_tools_json) ? listing.declared_tools_json.map(String) : [];
  const requested = (params.requestedTools || []).map(String);
  const unauthorized = requested.filter(t => !declared.includes(t));
  if (unauthorized.length > 0) {
    throw Object.assign(
      new Error(`THIRD_PARTY_SANDBOX_VIOLATION: Ferramentas não autorizadas fora do manifesto (${unauthorized.join(', ')}).`),
      { statusCode: 403 }
    );
  }
  const checkoutRef = `CHK-TEST-${randomUUID().slice(0, 8).toUpperCase()}`;
  const licId = `mlic_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO marketplace_licenses_rel
      (id, tenant_id, listing_id, buyer_user_id, license_mode, granted_tools_json, monthly_price_centimos, checkout_ref, reconciled, status)
     VALUES ($1,$2,$3,$4,'TEST_CHECKOUT',$5::jsonb,$6,$7,TRUE,'ACTIVE') RETURNING *`,
    [licId, params.tenantId, listing.id, params.buyerUserId, JSON.stringify(declared), String(listing.monthly_price_centimos || 0), checkoutRef]
  );
  return { license: res.rows[0], realChargeExecuted: false, checkoutRef };
}

export async function addMarketplaceReview(params: {
  tenantId: string;
  listingId: string;
  reviewerUserId: string;
  rating: number;
  reviewType?: 'RATING' | 'COMPLAINT';
  comment: string;
}) {
  const r = Math.max(1, Math.min(5, Math.round(Number(params.rating || 5))));
  const pool = getPool();
  const id = `mrev_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO marketplace_reviews_rel (id, tenant_id, listing_id, reviewer_user_id, rating, review_type, comment, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'OPEN') RETURNING *`,
    [id, params.tenantId, params.listingId, params.reviewerUserId, r, params.reviewType || 'RATING', params.comment]
  );
  return res.rows[0];
}

export async function listMarketplaceReviews(listingId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM marketplace_reviews_rel WHERE listing_id = $1 ORDER BY created_at DESC LIMIT 50`, [listingId])).rows;
}
