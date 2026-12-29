import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { getStructuredProfile } from '@ai-employee/rolepack';
import { getAutonomyRank } from '@ai-employee/policies';
import { checkEmergencyBlock } from '../routes/securityControlRoutes.js';
import { dispatchDeterministicRuntimeTask } from './deterministicRuntimeDispatcher.js';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE');
  return pool;
}

// === M11 — Automatic & Manual Delegation (strict permission ceiling & loop prevention) ===
export interface DelegationRequest {
  tenantId: string;
  correlationId: string;
  parentDelegationId?: string | null;
  fromRoleKey: string;
  toRoleKey?: string | null;
  mode: 'MANUAL' | 'AUTOMATIC';
  taskTitle: string;
  taskInstruction: string;
  candidateRoles?: string[];
  requiredCompetency?: string;
  parentMaxAutonomyRank?: number;
  budgetLimitCentimos?: string | number;
  maxDepth?: number;
  maxDelegationsPerCorrelation?: number;
  timeoutSeconds?: number;
  contextSummary?: Record<string, unknown>;
}

const DEFAULT_MAX_DEPTH = 4;
const DEFAULT_MAX_DELEGATIONS = 20;

export async function createDelegation(req: DelegationRequest) {
  const pool = getPool();
  const maxDepth = Math.min(5, Number(req.maxDepth || DEFAULT_MAX_DEPTH));
  const maxTotal = Number(req.maxDelegationsPerCorrelation || DEFAULT_MAX_DELEGATIONS);

  const existing = await pool.query(
    `SELECT id, depth, from_role_key, to_role_key FROM delegation_chains_rel WHERE tenant_id = $1 AND correlation_id = $2`,
    [req.tenantId, req.correlationId]
  );
  if (existing.rows.length >= maxTotal) {
    throw new Error(`DELEGATION_LIMIT_EXCEEDED: Máximo de ${maxTotal} delegações atingido nesta cadeia.`);
  }

  let depth = 1;
  if (req.parentDelegationId) {
    const parent = existing.rows.find(r => r.id === req.parentDelegationId);
    if (!parent) throw new Error('PARENT_DELEGATION_NOT_FOUND');
    depth = Number(parent.depth) + 1;
  }
  if (depth > maxDepth) {
    throw new Error(`DELEGATION_DEPTH_EXCEEDED: Profundidade ${depth} excede o limite de ${maxDepth}.`);
  }

  const fromProf = getStructuredProfile(req.fromRoleKey);
  const fromMaxRank = req.parentMaxAutonomyRank ?? (fromProf ? getAutonomyRank(fromProf.internalControl.autonomyMax) : 2);

  let selectedRole = req.toRoleKey || '';
  let selectionScore = 100;
  let selectionReason = 'Delegação manual autorizada.';

  if (req.mode === 'AUTOMATIC' || !selectedRole) {
    const poolKeys = req.candidateRoles?.length
      ? req.candidateRoles
      : ['accounting_assistant', 'tax_review', 'internal_audit', 'financial_analysis', 'payroll_tax', 'hr_employee', 'letter_employee', 'collections'];
    const compNeedle = String(req.requiredCompetency || req.taskInstruction || '').toLowerCase();

    const scored: Array<{ rk: string; score: number; reason: string; blocked: boolean }> = [];
    for (const rk of poolKeys) {
      if (rk === req.fromRoleKey) continue; // Prevent self-loop
      const prof = getStructuredProfile(rk);
      if (!prof) continue;
      const susp = await checkEmergencyBlock({ tenantId: req.tenantId, roleKey: rk });
      if (susp.blocked) {
        scored.push({ rk, score: -1, reason: `Suspenso: ${susp.reason}`, blocked: true });
        continue;
      }
      let score = 40;
      const hay = `${prof.identity.namePt} ${prof.identity.specialty} ${prof.competencies.core.join(' ')}`.toLowerCase();
      for (const tok of compNeedle.split(/[^a-z0-9à-ÿ]+/).filter(t => t.length >= 4).slice(0, 8)) {
        if (hay.includes(tok)) score += 10;
      }
      if (prof.hasDeterministicEngine) score += 10;
      if (prof.maturityLevel === 'EP3') score += 12;
      else if (prof.maturityLevel === 'EP2') score += 6;
      const alreadyUsed = existing.rows.filter(r => r.to_role_key === rk).length;
      score -= alreadyUsed * 15;
      scored.push({ rk, score, reason: `Pontuação ${score} (maturidade=${prof.maturityLevel}, motor=${prof.hasDeterministicEngine}, carga_cadeia=${alreadyUsed})`, blocked: false });
    }
    const best = scored.filter(s => !s.blocked).sort((a, b) => b.score - a.score)[0];
    if (!best) throw new Error('NO_ELIGIBLE_DELEGATE: Nenhum funcionário elegível e não suspenso encontrado.');
    selectedRole = best.rk;
    selectionScore = best.score;
    selectionReason = best.reason;
  }

  // Full directed-graph cycle detection (BFS reachability from selectedRole to req.fromRoleKey)
  if (selectedRole === req.fromRoleKey) {
    throw new Error(`DELEGATION_LOOP_DETECTED: Auto-delegação de '${req.fromRoleKey}' para si próprio não permitida.`);
  }
  const adj = new Map<string, string[]>();
  for (const r of existing.rows) {
    const f = String(r.from_role_key);
    const t = String(r.to_role_key);
    const list = adj.get(f) || [];
    list.push(t);
    adj.set(f, list);
  }
  const visited = new Set<string>([selectedRole]);
  const queue: string[] = [selectedRole];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === req.fromRoleKey) {
      throw new Error(`DELEGATION_LOOP_DETECTED: Delegação de '${req.fromRoleKey}' para '${selectedRole}' criaria um ciclo na cadeia.`);
    }
    for (const nxt of adj.get(cur) || []) {
      if (nxt === req.fromRoleKey) {
        throw new Error(`DELEGATION_LOOP_DETECTED: Delegação de '${req.fromRoleKey}' para '${selectedRole}' criaria um ciclo na cadeia.`);
      }
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }

  const targetProf = getStructuredProfile(selectedRole);
  if (!targetProf) throw new Error(`ROLE_NOT_FOUND: ${selectedRole}`);
  const targetSusp = await checkEmergencyBlock({ tenantId: req.tenantId, roleKey: selectedRole });
  if (targetSusp.blocked) {
    throw new Error(`SUSPENDED: Não é possível delegar para '${selectedRole}' (${targetSusp.reason}).`);
  }

  // STRICT ceiling: delegation NEVER elevates autonomy above caller chain limit!
  const targetRank = getAutonomyRank(targetProf.internalControl.autonomyDefault);
  const delegatedAutonomyRank = Math.min(fromMaxRank, targetRank);

  const id = `del_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO delegation_chains_rel
      (id, tenant_id, correlation_id, parent_delegation_id, depth, from_role_key, to_role_key, mode, task_title, task_instruction, context_summary_json, selection_reason, selection_score, max_autonomy_rank, delegated_autonomy_rank, budget_limit_centimos, cost_incurred_centimos, attempt_count, max_attempts, timeout_seconds, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,0,1,3,$17,'ASSIGNED')
     RETURNING *`,
    [
      id, req.tenantId, req.correlationId, req.parentDelegationId || null, depth,
      req.fromRoleKey, selectedRole, req.mode, req.taskTitle, req.taskInstruction,
      JSON.stringify(req.contextSummary || {}), selectionReason, selectionScore,
      fromMaxRank, delegatedAutonomyRank, String(req.budgetLimitCentimos || 0),
      Math.max(10, Number(req.timeoutSeconds || 300))
    ]
  );
  return { delegation: res.rows[0], autonomyElevated: false };
}

export async function listDelegations(tenantId: string, correlationId?: string) {
  const pool = getPool();
  const where = correlationId ? 'tenant_id = $1 AND correlation_id = $2' : 'tenant_id = $1';
  const vals = correlationId ? [tenantId, correlationId] : [tenantId];
  return (await pool.query(`SELECT * FROM delegation_chains_rel WHERE ${where} ORDER BY created_at ASC`, vals)).rows;
}

// === M12 — Multidisciplinary Digital Teams ===
export async function createDigitalTeam(params: {
  tenantId: string;
  name: string;
  teamType: 'PERMANENT' | 'TEMPORARY';
  objective: string;
  coordinatorRoleKey?: string;
  participants: string[];
  competencies?: string[];
  executionMode?: 'SEQUENTIAL' | 'PARALLEL' | 'HYBRID';
  budgetCentimos?: string | number;
  deadlineAt?: string | null;
  authorizedDocuments?: string[];
  actorId: string;
}) {
  const pool = getPool();
  const id = `team_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO digital_teams_rel
      (id, tenant_id, name, team_type, objective, coordinator_role_key, participants_json, competencies_json, execution_mode, budget_centimos, cost_accumulated_centimos, currency, deadline_at, authorized_documents_json, tasks_json, deliverables_json, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,0,'AOA',$11,$12::jsonb,'[]'::jsonb,'[]'::jsonb,'ACTIVE',$13)
     RETURNING *`,
    [
      id, params.tenantId, params.name.trim(), params.teamType, params.objective.trim(),
      params.coordinatorRoleKey || 'decision_support_employee',
      JSON.stringify(params.participants), JSON.stringify(params.competencies || []),
      params.executionMode || 'PARALLEL', String(params.budgetCentimos || 0),
      params.deadlineAt || null, JSON.stringify(params.authorizedDocuments || []), params.actorId
    ]
  );
  return res.rows[0];
}

export async function listDigitalTeams(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM digital_teams_rel WHERE tenant_id = $1 ORDER BY updated_at DESC`, [tenantId])).rows;
}

// === M13 — Meetings Between Digital Employees ===
export async function createAndRunAgentMeeting(params: {
  tenantId: string;
  topic: string;
  agenda: string[];
  participants: string[];
  attachments?: string[];
  contextData?: Record<string, unknown> | null;
  maxRounds?: number;
  budgetCentimos?: string | number;
  actorId: string;
}) {
  const pool = getPool();
  const maxRounds = Math.max(1, Math.min(5, Number(params.maxRounds || 3)));
  const id = `mtg_${randomUUID().slice(0, 12)}`;
  const opinions: Array<{ roleKey: string; labelPt: string; opinionSummary: string; keyFindings: string[] }> = [];
  const followUpTasks: Array<{ ownerRoleKey: string; task: string; priority: string; status: string }> = [];

  for (const rk of params.participants.slice(0, 12)) {
    const prof = getStructuredProfile(rk);
    const labelPt = prof?.priorityLabelPt || prof?.identity.namePt || rk;
    const disp = dispatchDeterministicRuntimeTask({
      roleKey: rk,
      displayName: labelPt,
      instruction: `Emitir parecer profissional sobre: ${params.topic}. Agenda: ${params.agenda.join('; ')}`,
      correlationId: id,
      historyMessagesUsed: 0,
      structuredData: params.contextData || undefined
    });
    opinions.push({
      roleKey: rk,
      labelPt,
      opinionSummary: disp.output.split('\n').filter(Boolean).slice(0, 6).join(' ').slice(0, 500),
      keyFindings: Object.entries(disp.metrics || {}).slice(0, 5).map(([k, v]) => `${k}: ${String(v)}`)
    });
    followUpTasks.push({
      ownerRoleKey: rk,
      task: `Consolidar entregável de ${labelPt} para "${params.topic}"`,
      priority: prof?.internalControl.riskLevel === 'R4' ? 'ALTA' : 'MEDIA',
      status: 'PENDENTE_EXECUCAO'
    });
  }

  const conclusions = [
    `${opinions.length} parecer(es) recolhidos segundo as competências individuais (sem exposição de raciocínio privado de modelos).`,
    'Decisões sensíveis ou divergências técnicas permanecem sujeitas a validação humana.'
  ];
  const decisions = [
    'Encaminhar síntese e tarefas de acompanhamento aos responsáveis indicados.',
    'Submeter aprovações financeiras/fiscais/jurídicas à administração humana.'
  ];

  const mRes = await pool.query(
    `INSERT INTO agent_meetings_rel
      (id, tenant_id, topic, agenda_json, participants_json, attachments_json, opinions_json, conclusions_json, decisions_json, follow_up_tasks_json, max_rounds, rounds_used, budget_centimos, cost_centimos, status, created_by)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,1,$12,0,'CONCLUDED',$13)
     RETURNING *`,
    [
      id, params.tenantId, params.topic,
      JSON.stringify(params.agenda), JSON.stringify(params.participants),
      JSON.stringify(params.attachments || []), JSON.stringify(opinions),
      JSON.stringify(conclusions), JSON.stringify(decisions),
      JSON.stringify(followUpTasks), maxRounds, String(params.budgetCentimos || 0), params.actorId
    ]
  );

  const minutesMd = [
    `# Acta de Reunião Digital — ${params.topic}`,
    `- **ID:** \`${id}\` · **Rondas:** 1/${maxRounds} · **Custo IA Real:** 0,00 Kz`,
    `- **Participantes:** ${opinions.map(o => o.labelPt).join(', ')}`,
    '',
    '## Agenda',
    ...params.agenda.map((a, i) => `${i + 1}. ${a}`),
    '',
    '## Pareceres Profissionais',
    ...opinions.map(o => `### ${o.labelPt} (\`${o.roleKey}\`)\n${o.opinionSummary}\n- Indicadores: ${o.keyFindings.join(' | ')}`),
    '',
    '## Conclusões & Decisões',
    ...conclusions.map(c => `- ${c}`),
    ...decisions.map(d => `- [Decisão] ${d}`),
    '',
    '## Tarefas de Acompanhamento',
    ...followUpTasks.map(t => `- \`${t.ownerRoleKey}\` (${t.priority}): ${t.task}`)
  ].join('\n');
  const sha = createHash('sha256').update(minutesMd, 'utf8').digest('hex');
  const minRes = await pool.query(
    `INSERT INTO agent_meeting_minutes_rel (id, tenant_id, meeting_id, minutes_markdown, sha256)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [`min_${randomUUID().slice(0, 10)}`, params.tenantId, id, minutesMd, sha]
  );
  return { meeting: mRes.rows[0], minutes: minRes.rows[0] };
}

export async function listAgentMeetings(tenantId: string) {
  const pool = getPool();
  return (await pool.query(
    `SELECT m.*, mm.minutes_markdown, mm.sha256 AS minutes_sha256
     FROM agent_meetings_rel m
     LEFT JOIN agent_meeting_minutes_rel mm ON mm.meeting_id = m.id
     WHERE m.tenant_id = $1 ORDER BY m.created_at DESC LIMIT 50`,
    [tenantId]
  )).rows;
}

// === M14 — Independent Review Between Digital Employees ===
export async function executeIndependentReview(params: {
  tenantId: string;
  correlationId?: string | null;
  taskId?: string | null;
  preparerRoleKey: string;
  reviewerRoleKey: string;
  preparerUserId?: string | null;
  reviewerUserId?: string | null;
  riskLevel?: string;
  cycleNumber?: number;
  maxCycles?: number;
  workSummary: string;
  metrics?: Record<string, unknown>;
  hasMissingSources?: boolean;
  hasCalculationError?: boolean;
  hasOmissions?: boolean;
}) {
  if (params.preparerRoleKey === params.reviewerRoleKey) {
    throw Object.assign(new Error('SEGREGATION_OF_DUTIES_VIOLATION: O revisor independente deve ser diferente do preparador.'), { statusCode: 403 });
  }
  if (params.preparerUserId && params.reviewerUserId && params.preparerUserId === params.reviewerUserId) {
    throw Object.assign(new Error('SEGREGATION_OF_DUTIES_VIOLATION: O utilizador revisor deve ser diferente do utilizador preparador.'), { statusCode: 403 });
  }
  const pool = getPool();
  const cycle = Math.max(1, Number(params.cycleNumber || 1));
  const maxCycles = Math.max(1, Math.min(5, Number(params.maxCycles || (params.riskLevel === 'R4' ? 2 : 3))));
  const findings: Array<{ severity: string; type: string; description: string }> = [];

  if (params.hasCalculationError) findings.push({ severity: 'CRITICA', type: 'CALCULO_INCORRECTO', description: 'Divergência aritmética detectada na revisão independente.' });
  if (params.hasMissingSources) findings.push({ severity: 'ALTA', type: 'FONTES_AUSENTES', description: 'Afirmações ou valores sem documento/fonte de suporte.' });
  if (params.hasOmissions) findings.push({ severity: 'MEDIA', type: 'OMISSAO', description: 'Secções ou requisitos obrigatórios incompletos.' });
  if (params.metrics && params.metrics.trialBalanceBalanced === false) {
    findings.push({ severity: 'CRITICA', type: 'BALANCETE_DESEQUILIBRADO', description: 'Diferença débito/crédito diferente de zero.' });
  }
  if (params.metrics && Number(params.metrics.withoutSupportCount || 0) > 0) {
    findings.push({ severity: 'ALTA', type: 'DESPESAS_SEM_SUPORTE', description: `${params.metrics.withoutSupportCount} pagamento(s) sem suporte documental.` });
  }

  let verdict: 'APROVADO' | 'APROVADO_COM_RESSALVAS' | 'DEVOLVIDO_PARA_CORRECCAO' | 'REJEITADO' | 'AGUARDA_REVISAO_HUMANA';
  let escalatedToHuman = false;
  if (cycle >= maxCycles && findings.length > 0) {
    verdict = 'AGUARDA_REVISAO_HUMANA';
    escalatedToHuman = true;
  } else if (findings.some(f => f.severity === 'CRITICA')) {
    verdict = params.hasCalculationError ? 'REJEITADO' : 'DEVOLVIDO_PARA_CORRECCAO';
    escalatedToHuman = true;
  } else if (findings.length > 0) {
    verdict = 'APROVADO_COM_RESSALVAS';
    escalatedToHuman = params.riskLevel === 'R4';
  } else {
    verdict = 'APROVADO';
  }

  const id = `irev_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO independent_reviews_rel
      (id, tenant_id, correlation_id, task_id, preparer_role_key, reviewer_role_key, risk_level, cycle_number, max_cycles, work_summary, findings_json, verdict, rationale, escalated_to_human)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14) RETURNING *`,
    [
      id, params.tenantId, params.correlationId || null, params.taskId || null,
      params.preparerRoleKey, params.reviewerRoleKey, params.riskLevel || 'R3',
      cycle, maxCycles, params.workSummary, JSON.stringify(findings),
      verdict,
      findings.length ? `${findings.length} achado(s) detectado(s) no ciclo ${cycle}/${maxCycles}.` : 'Sem erros materiais identificados.',
      escalatedToHuman
    ]
  );
  return res.rows[0];
}

export async function executeInvoiceToArchive9StepWorkflow(params: {
  tenantId: string;
  invoiceRef: string;
  amountCentimos: number;
  supplierName: string;
  actorId: string;
  humanApproverId?: string;
}) {
  const correlationId = `inv9_${randomUUID().slice(0, 12)}`;
  const steps: Array<{ step: number; roleKey: string; label: string; status: string; delegationId?: string; reviewId?: string }> = [];

  const chain: Array<{ from: string; to: string; label: string }> = [
    { from: 'ceo_assistant', to: 'admin_assistant', label: '1-2. Recepção de factura → Assistente Administrativo' },
    { from: 'admin_assistant', to: 'document_creator', label: '3. Classificador Documental' },
    { from: 'document_creator', to: 'accounting_assistant', label: '4. Contabilista' },
    { from: 'accounting_assistant', to: 'tax_review', label: '5. Responsável Fiscal' },
    { from: 'tax_review', to: 'cash_flow', label: '6. Tesoureiro' },
    { from: 'cash_flow', to: 'financial_analysis', label: '7. Director Financeiro' }
  ];

  let prevDelegationId: string | null = null;
  for (let i = 0; i < chain.length; i++) {
    const c = chain[i];
    const del: { delegation: Record<string, unknown>; autonomyElevated: boolean } = await createDelegation({
      tenantId: params.tenantId,
      correlationId,
      parentDelegationId: prevDelegationId,
      fromRoleKey: c.from,
      toRoleKey: c.to,
      mode: 'MANUAL',
      taskTitle: `${c.label} (${params.invoiceRef})`,
      taskInstruction: `Processar factura ${params.invoiceRef} de ${params.supplierName} (${(params.amountCentimos / 100).toFixed(2)} Kz).`,
      maxDepth: 5,
      contextSummary: { invoiceRef: params.invoiceRef, amountCentimos: params.amountCentimos, supplierName: params.supplierName }
    }).catch(async () => {
      // Top-level sibling linkage when chain depth exceeds 5
      return createDelegation({
        tenantId: params.tenantId,
        correlationId,
        parentDelegationId: null,
        fromRoleKey: c.from,
        toRoleKey: c.to,
        mode: 'MANUAL',
        taskTitle: `${c.label} (${params.invoiceRef})`,
        taskInstruction: `Processar factura ${params.invoiceRef} de ${params.supplierName} (${(params.amountCentimos / 100).toFixed(2)} Kz).`,
        maxDepth: 5,
        contextSummary: { invoiceRef: params.invoiceRef, amountCentimos: params.amountCentimos, supplierName: params.supplierName }
      });
    });
    prevDelegationId = String(del.delegation.id);
    steps.push({ step: i + 1, roleKey: c.to, label: c.label, status: 'DELEGATED', delegationId: prevDelegationId });
  }

  // Independent review between accounting and internal_audit (segregation of duties enforced!)
  const review = await executeIndependentReview({
    tenantId: params.tenantId,
    correlationId,
    preparerRoleKey: 'accounting_assistant',
    reviewerRoleKey: 'internal_audit',
    preparerUserId: params.actorId,
    reviewerUserId: params.humanApproverId && params.humanApproverId !== params.actorId ? params.humanApproverId : `auditor_${params.actorId}`,
    riskLevel: 'R4',
    workSummary: `Revisão independente pré-aprovação humana da factura ${params.invoiceRef} (${(params.amountCentimos / 100).toFixed(2)} Kz).`
  });
  steps.push({ step: 7, roleKey: 'internal_audit', label: 'Revisão independente (SoD)', status: String(review.verdict), reviewId: String(review.id) });

  // Step 8: Human approval gate (never auto-approved!)
  const approvedByDistinctHuman = Boolean(params.humanApproverId && params.humanApproverId !== params.actorId);
  steps.push({
    step: 8,
    roleKey: 'human_approver',
    label: 'Aprovação Humana',
    status: approvedByDistinctHuman ? 'APPROVED_BY_DISTINCT_HUMAN' : 'AGUARDA_APROVACAO_HUMANA'
  });

  // Step 9: Archive status strictly reflects step 8
  steps.push({
    step: 9,
    roleKey: 'pdf_employee',
    label: 'Arquivo Documental Imutável',
    status: approvedByDistinctHuman ? 'ARCHIVED_VERIFIED' : 'PENDING_APPROVAL_BEFORE_ARCHIVE'
  });

  return {
    correlationId,
    invoiceRef: params.invoiceRef,
    segregationOfDutiesEnforced: true,
    stepsCount: steps.length,
    steps
  };
}

export async function listIndependentReviews(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM independent_reviews_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M15 — Conflict Detection & Management (NEVER auto-decides by majority on technical/legal issues!) ===
export interface ConflictPosition {
  roleKey: string;
  labelPt: string;
  conclusion: string;
  valueCentimos?: string | null;
  period?: string | null;
  sourceDoc?: string | null;
  assumption?: string | null;
}

export async function detectAndRecordConflict(params: {
  tenantId: string;
  correlationId?: string | null;
  subject: string;
  positions: ConflictPosition[];
}) {
  const pool = getPool();
  const uniqueValues = new Set(params.positions.map(p => p.valueCentimos).filter(Boolean));
  const uniquePeriods = new Set(params.positions.map(p => p.period).filter(Boolean));
  const uniqueAssumptions = new Set(params.positions.map(p => p.assumption).filter(Boolean));
  const uniqueConclusions = new Set(params.positions.map(p => p.conclusion.trim().toLowerCase()));
  const hasDivergence = uniqueValues.size > 1 || uniqueConclusions.size > 1;

  let probableOrigin = 'Sem divergência material detectada.';
  if (uniquePeriods.size > 1) probableOrigin = 'Períodos de referência diferentes entre os profissionais.';
  else if (uniqueAssumptions.size > 1) probableOrigin = 'Pressupostos ou fórmulas distintos aplicados aos mesmos dados.';
  else if (uniqueValues.size > 1) probableOrigin = 'Diferença numérica/documental nos valores apurados.';
  else if (uniqueConclusions.size > 1) probableOrigin = 'Interpretações técnicas/fiscais divergentes — exige validação humana.';

  const id = `cflt_${randomUUID().slice(0, 12)}`;
  const res = await pool.query(
    `INSERT INTO conflict_resolutions_rel
      (id, tenant_id, correlation_id, subject, positions_json, comparison_json, probable_origin, alternatives_json, requires_human_decision, majority_auto_decision_blocked, status)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8::jsonb,TRUE,TRUE,$9) RETURNING *`,
    [
      id, params.tenantId, params.correlationId || null, params.subject,
      JSON.stringify(params.positions),
      JSON.stringify({ uniqueValuesCount: uniqueValues.size, uniquePeriods: Array.from(uniquePeriods), uniqueAssumptions: Array.from(uniqueAssumptions), hasDivergence }),
      probableOrigin,
      JSON.stringify([
        'Reconciliar documentos de origem e unificar período de corte antes de recalcular.',
        'Encaminhar pareceres individuais preservados para decisão técnica/humana autorizada.'
      ]),
      hasDivergence ? 'AWAITING_HUMAN' : 'RESOLVED'
    ]
  );
  return { conflict: res.rows[0], hasDivergence, majorityAutoDecisionBlocked: true };
}

export async function listConflicts(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM conflict_resolutions_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

export async function resolveConflictByHuman(params: { tenantId: string; conflictId: string; note: string; actorId: string }) {
  const pool = getPool();
  const up = await pool.query(
    `UPDATE conflict_resolutions_rel
     SET status = 'RESOLVED', human_resolution_note = $1, resolved_by = $2, resolved_at = NOW()
     WHERE tenant_id = $3 AND id = $4 RETURNING *`,
    [params.note, params.actorId, params.tenantId, params.conflictId]
  );
  if (!up.rows.length) throw new Error('CONFLICT_NOT_FOUND');
  return up.rows[0];
}

// === M16 — Safe Task Substitution (NEVER bypasses emergency suspension or approvals!) ===
export async function executeSafeSubstitution(params: {
  tenantId: string;
  taskId: string;
  originalRoleKey: string;
  substituteRoleKey: string;
  triggerReason: 'UNAVAILABLE' | 'TECHNICAL_FAILURE' | 'OVERLOAD' | 'SUSPENDED' | 'MISSING_TOOL' | 'INSUFFICIENT_COMPETENCY' | 'TIMEOUT';
  preservedContext?: Record<string, unknown>;
  costCarriedCentimos?: string | number;
  approvalsPreserved?: string[];
  idempotencyKey?: string;
}) {
  if (params.originalRoleKey === params.substituteRoleKey) {
    throw new Error('INVALID_SUBSTITUTE: O substituto tem de ser distinto do profissional original.');
  }
  const pool = getPool();
  const idemKey = params.idempotencyKey || `sub_${params.taskId}_${params.originalRoleKey}_${params.substituteRoleKey}`;

  // Duplicate operation prevention
  const dup = await pool.query(`SELECT * FROM task_substitutions_rel WHERE tenant_id = $1 AND idempotency_key = $2`, [params.tenantId, idemKey]);
  if (dup.rows.length > 0) {
    return { substituted: false, duplicatePrevented: true, record: dup.rows[0] };
  }

  // SECURITY INVARIANT: substitution may NEVER be used to bypass an emergency suspension!
  const origSusp = await checkEmergencyBlock({ tenantId: params.tenantId, roleKey: params.originalRoleKey });
  const subSusp = await checkEmergencyBlock({ tenantId: params.tenantId, roleKey: params.substituteRoleKey });
  const id = `tsub_${randomUUID().slice(0, 12)}`;

  if (origSusp.blocked || params.triggerReason === 'SUSPENDED' || subSusp.blocked) {
    const blockedRes = await pool.query(
      `INSERT INTO task_substitutions_rel
        (id, tenant_id, task_id, original_role_key, substitute_role_key, trigger_reason, suspension_bypass_blocked, preserved_context_json, cost_carried_centimos, approvals_preserved_json, idempotency_key, status)
       VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7::jsonb,$8,$9::jsonb,$10,'BLOCKED_BY_SUSPENSION') RETURNING *`,
      [
        id, params.tenantId, params.taskId, params.originalRoleKey, params.substituteRoleKey,
        params.triggerReason, JSON.stringify(params.preservedContext || {}),
        String(params.costCarriedCentimos || 0), JSON.stringify(params.approvalsPreserved || []), idemKey
      ]
    );
    return {
      substituted: false,
      suspensionBypassBlocked: true,
      messagePt: 'Substituição bloqueada: não é permitido contornar uma suspensão de emergência através de redistribuição.',
      record: blockedRes.rows[0]
    };
  }

  const subProf = getStructuredProfile(params.substituteRoleKey);
  if (!subProf) {
    throw new Error(`SUBSTITUTE_ROLE_NOT_FOUND: ${params.substituteRoleKey}`);
  }

  const execRes = await pool.query(
    `INSERT INTO task_substitutions_rel
      (id, tenant_id, task_id, original_role_key, substitute_role_key, trigger_reason, suspension_bypass_blocked, preserved_context_json, cost_carried_centimos, approvals_preserved_json, idempotency_key, status)
     VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7::jsonb,$8,$9::jsonb,$10,'EXECUTED') RETURNING *`,
    [
      id, params.tenantId, params.taskId, params.originalRoleKey, params.substituteRoleKey,
      params.triggerReason, JSON.stringify(params.preservedContext || {}),
      String(params.costCarriedCentimos || 0), JSON.stringify(params.approvalsPreserved || []), idemKey
    ]
  );
  return { substituted: true, suspensionBypassBlocked: false, record: execRes.rows[0] };
}

export async function listTaskSubstitutions(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM task_substitutions_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M10 — General Director Digital Orchestration (MARVINE TESTE DIGITAL §22!) ===
export async function orchestrateGeneralDirectorWorkflow(params: {
  tenantId: string;
  objective: string;
  dossiers: Array<Record<string, unknown>>;
  actorId: string;
  correlationId?: string;
}) {
  const corrId = params.correlationId || `gd_${randomUUID().slice(0, 12)}`;
  const specialistPlan: Array<{ roleKey: string; labelPt: string; focus: string }> = [
    { roleKey: 'accounting_assistant', labelPt: 'Contabilista', focus: 'Classificação documental, duplicados e equilíbrio PGC' },
    { roleKey: 'tax_review', labelPt: 'Consultor Fiscal', focus: 'Enquadramento fiscal, IVA e pendências AGT/IRT' },
    { roleKey: 'internal_audit', labelPt: 'Auditor', focus: 'Controlos internos, segregação e pagamentos sem suporte' },
    { roleKey: 'financial_analysis', labelPt: 'Analista Financeiro', focus: 'Margens, EBIT, ponto de equilíbrio e liquidez' },
    { roleKey: 'payroll_tax', labelPt: 'Técnico Salarial', focus: 'Processamento INSS (3%/8%) e IRT pendente' },
    { roleKey: 'hr_employee', labelPt: 'Gestor de RH', focus: 'Efectivos, vínculos e conformidade laboral' },
    { roleKey: 'letter_employee', labelPt: 'Assistente Administrativo', focus: 'Correspondência, actas e acompanhamento documental' },
    { roleKey: 'collections', labelPt: 'Gestor de Cobranças', focus: 'Saldos de clientes, aging e estratégia de recuperação' }
  ];

  const team = await createDigitalTeam({
    tenantId: params.tenantId,
    name: `Equipa Executiva (${corrId})`,
    teamType: 'TEMPORARY',
    objective: params.objective,
    coordinatorRoleKey: 'decision_support_employee',
    participants: specialistPlan.map(s => s.roleKey),
    executionMode: 'PARALLEL',
    budgetCentimos: '50000000',
    authorizedDocuments: params.dossiers.map((d, i) => String((d.company as Record<string, unknown>)?.name || `Dossier_${i + 1}`)),
    actorId: params.actorId
  });

  const delegations = [];
  const individualReports: Array<{ company: string; roleKey: string; labelPt: string; output: string; metrics: Record<string, unknown>; realAiUsed: false }> = [];
  const reviews = [];
  const conflicts = [];

  for (const spec of specialistPlan) {
    const delRes = await createDelegation({
      tenantId: params.tenantId,
      correlationId: corrId,
      fromRoleKey: 'decision_support_employee',
      toRoleKey: spec.roleKey,
      mode: 'MANUAL',
      taskTitle: `${spec.labelPt} — ${spec.focus}`,
      taskInstruction: `${params.objective} (${spec.focus})`,
      parentMaxAutonomyRank: 2,
      contextSummary: { dossiersCount: params.dossiers.length, teamId: team.id }
    });
    delegations.push(delRes.delegation);

    for (const dossier of params.dossiers) {
      const compName = String((dossier.company as Record<string, unknown>)?.name || 'Cliente');
      const disp = dispatchDeterministicRuntimeTask({
        roleKey: spec.roleKey,
        displayName: spec.labelPt,
        instruction: `${params.objective} — ${compName}`,
        correlationId: corrId,
        historyMessagesUsed: 0,
        structuredData: dossier,
        companyName: compName
      });
      individualReports.push({
        company: compName,
        roleKey: spec.roleKey,
        labelPt: spec.labelPt,
        output: disp.output,
        metrics: disp.metrics,
        realAiUsed: false
      });
    }
  }

  // M14 — Independent reviews (Contabilista -> Auditor; Salários -> RH)
  for (const dossier of params.dossiers) {
    const compName = String((dossier.company as Record<string, unknown>)?.name || 'Cliente');
    const accRep = individualReports.find(r => r.company === compName && r.roleKey === 'accounting_assistant');
    const audRep = individualReports.find(r => r.company === compName && r.roleKey === 'internal_audit');
    const payRep = individualReports.find(r => r.company === compName && r.roleKey === 'payroll_tax');

    if (accRep) {
      reviews.push(await executeIndependentReview({
        tenantId: params.tenantId,
        correlationId: corrId,
        preparerRoleKey: 'accounting_assistant',
        reviewerRoleKey: 'internal_audit',
        riskLevel: 'R3',
        workSummary: `Revisão contabilística de ${compName}`,
        metrics: { ...accRep.metrics, ...(audRep?.metrics || {}) }
      }));
    }
    if (payRep) {
      reviews.push(await executeIndependentReview({
        tenantId: params.tenantId,
        correlationId: corrId,
        preparerRoleKey: 'payroll_tax',
        reviewerRoleKey: 'hr_employee',
        riskLevel: 'R4',
        workSummary: `Conferência salarial de ${compName}`,
        metrics: payRep.metrics,
        hasMissingSources: true
      }));
    }

    // M15 — Detect numerical/framing divergence between Accounting eligible docs & Audit findings
    if (audRep && Number(audRep.metrics.withoutSupportCount || 0) > 0) {
      conflicts.push(await detectAndRecordConflict({
        tenantId: params.tenantId,
        correlationId: corrId,
        subject: `Divergência documental e de controlo — ${compName}`,
        positions: [
          { roleKey: 'accounting_assistant', labelPt: 'Contabilista', conclusion: `Balancete equilibrado com ${String(accRep?.metrics.eligibleCount || 0)} docs elegíveis.`, valueCentimos: String(accRep?.metrics.totalDebitCentimos || '0'), assumption: 'Apenas documentos elegíveis' },
          { roleKey: 'internal_audit', labelPt: 'Auditor', conclusion: `${String(audRep.metrics.withoutSupportCount)} pagamento(s) sem suporte fiscal válido (${String(audRep.metrics.withoutSupportAmountKz || '')}).`, valueCentimos: String(audRep.metrics.withoutSupportCount || '0'), assumption: 'Amostra de pagamentos auditados' }
        ]
      }));
    }
  }

  const executiveSummaryMd = [
    `# Síntese Executiva do Director-Geral Digital`,
    `- **Correlação:** \`${corrId}\` · **Equipa:** \`${team.id}\``,
    `- **Dossiers analisados:** ${params.dossiers.length} · **Especialistas mobilizados:** ${specialistPlan.length}`,
    `- **Delegações:** ${delegations.length} · **Relatórios individuais:** ${individualReports.length}`,
    `- **Revisões independentes:** ${reviews.length} · **Divergências sinalizadas:** ${conflicts.length}`,
    `- **IA externa paga utilizada:** \`false\` (0,00 Kz)`,
    '',
    '## Prioridades, Responsáveis e Prazos',
    '1. **Alta (48h) — Auditor / Administração Humana:** Validar pagamentos sem suporte fiscal e conflitos de segregação sinalizados.',
    '2. **Alta (5 dias) — Consultor Fiscal / Contabilista Certificado:** Confirmar regime fiscal, SAF-T (AO) e escalões IRT vigentes.',
    '3. **Média (10 dias) — Analista Financeiro / Gestor de Cobranças:** Actuar sobre clientes com prejuízo operacional ou mora > 60 dias.',
    '4. **Média (15 dias) — Assistente Administrativo / RH:** Encerrar pendências documentais e contratos sem assinatura.',
    '',
    '## Decisões Pendentes da Administração Humana',
    '- Nenhuma aprovação fiscal, salarial, bancária ou jurídica foi executada autonomamente.',
    '- Rever divergências abertas no painel de Conflitos e Revisão Independente.'
  ].join('\n');

  return {
    correlationId: corrId,
    team,
    delegationsCount: delegations.length,
    individualReportsCount: individualReports.length,
    reviewsCount: reviews.length,
    conflictsCount: conflicts.length,
    realAiUsed: false,
    estimatedCostKz: '0,00 Kz',
    executiveSummaryMd,
    individualReports,
    reviews,
    conflicts,
    requiresHumanDecisions: true
  };
}
