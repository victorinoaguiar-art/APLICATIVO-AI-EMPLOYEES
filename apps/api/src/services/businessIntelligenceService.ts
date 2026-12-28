import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { buildStructuredWorkbookXlsx, exportTaskDocument } from './documentExportService.js';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE');
  return pool;
}

// === M25 — Proactive Rules & Deduped Events ===
export async function createProactiveRule(params: {
  tenantId: string;
  name: string;
  eventType: string;
  roleKey: string;
  department?: string;
  frequency?: string;
  priority?: string;
  requiresApproval?: boolean;
  maxCostCentimos?: number;
  channel?: string;
}) {
  const pool = getPool();
  const id = `prul_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO proactive_rules_rel (id, tenant_id, name, event_type, role_key, department, frequency, priority, requires_approval, max_cost_centimos, channel, enabled)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE) RETURNING *`,
    [
      id, params.tenantId, params.name.trim(), params.eventType, params.roleKey,
      params.department || null, params.frequency || 'DAILY', params.priority || 'MEDIA',
      Boolean(params.requiresApproval), Number(params.maxCostCentimos || 0), params.channel || 'IN_APP'
    ]
  );
  return r.rows[0];
}

export async function emitProactiveEvent(params: {
  tenantId: string;
  ruleId?: string | null;
  eventType: string;
  dedupKey: string;
  priority?: string;
  summary: string;
  linkedEntityRef?: string | null;
}) {
  const pool = getPool();
  const id = `pevt_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO proactive_events_rel (id, tenant_id, rule_id, event_type, dedup_key, occurrences_count, priority, summary, linked_entity_ref, status)
     VALUES ($1,$2,$3,$4,$5,1,$6,$7,$8,'OPEN')
     ON CONFLICT (tenant_id, dedup_key) DO UPDATE SET
       occurrences_count = proactive_events_rel.occurrences_count + 1,
       summary = EXCLUDED.summary,
       updated_at = NOW()
     RETURNING *`,
    [id, params.tenantId, params.ruleId || null, params.eventType, params.dedupKey, params.priority || 'MEDIA', params.summary, params.linkedEntityRef || null]
  );
  return { event: r.rows[0], groupedDuplicate: Number(r.rows[0].occurrences_count) > 1 };
}

export async function listProactiveEventsAndRules(tenantId: string) {
  const pool = getPool();
  const [rules, events] = await Promise.all([
    pool.query(`SELECT * FROM proactive_rules_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId]),
    pool.query(`SELECT * FROM proactive_events_rel WHERE tenant_id = $1 ORDER BY updated_at DESC LIMIT 100`, [tenantId])
  ]);
  return { rules: rules.rows, events: events.rows };
}

// === M26 — Periodic Enterprise Diagnostics (formula-grounded, NO arbitrary scores) ===
export async function generateBusinessDiagnostic(params: {
  tenantId: string;
  area: string;
  periodLabel: string;
  comparisonMode?: 'MENSAL' | 'TRIMESTRAL' | 'ANUAL';
  metrics: {
    revenueCentimos?: number;
    costsCentimos?: number;
    receivablesCentimos?: number;
    overdueReceivablesCentimos?: number;
    payablesCentimos?: number;
    stockUnits?: number;
    minStockUnits?: number;
  };
  actorId: string;
}) {
  const pool = getPool();
  const rev = Number(params.metrics.revenueCentimos ?? 0);
  const cst = Number(params.metrics.costsCentimos ?? 0);
  const rec = Number(params.metrics.receivablesCentimos ?? 0);
  const ovr = Number(params.metrics.overdueReceivablesCentimos ?? 0);
  const indicators = [];

  if (rev > 0) {
    indicators.push({
      name: 'Margem Operacional',
      valuePct: Number((((rev - cst) / rev) * 100).toFixed(2)),
      period: params.periodLabel,
      source: 'Dados fornecidos pelo tenant',
      formula: '(Receita - Custos) / Receita × 100',
      trend: rev - cst >= 0 ? 'POSITIVA' : 'NEGATIVA',
      confidence: 'ALTA_SE_CONCILIADO',
      limitations: 'Não substitui demonstração de resultados auditada.',
      action: rev - cst < 0 ? 'Rever estrutura de custos e preços.' : 'Monitorizar evolução mensal.'
    });
  }
  if (rec > 0) {
    indicators.push({
      name: 'Taxa de Inadimplência (Mora)',
      valuePct: Number(((ovr / rec) * 100).toFixed(2)),
      period: params.periodLabel,
      source: 'Contas a receber fornecidas',
      formula: 'Facturas vencidas / Total a receber × 100',
      trend: ovr / rec > 0.2 ? 'ALERTA' : 'CONTROLADA',
      confidence: 'ALTA',
      limitations: 'Baseada na data de corte informada.',
      action: ovr / rec > 0.2 ? 'Activar plano prioritário de cobranças.' : 'Manter régua de cobrança preventiva.'
    });
  }
  const id = `diag_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO business_diagnostics_rel (id, tenant_id, area, period_label, comparison_mode, indicators_json, limitations_pt, created_by)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING *`,
    [
      id, params.tenantId, params.area, params.periodLabel, params.comparisonMode || 'MENSAL',
      JSON.stringify(indicators),
      indicators.length === 0 ? 'Informação insuficiente para calcular indicadores sem inventar valores.' : 'Cálculo baseado exclusivamente em dados autorizados fornecidos.',
      params.actorId
    ]
  );
  return r.rows[0];
}

// === M27 — Waste Detection (deduped fingerprint, 4 savings stages) ===
export async function recordWasteOpportunity(params: {
  tenantId: string;
  category: string;
  description: string;
  amountCentimos: number;
  savingsStage?: 'ESTIMATED' | 'POTENTIAL' | 'APPROVED' | 'REALIZED';
  evidenceRef?: string;
}) {
  const pool = getPool();
  const fp = createHash('sha256').update(`${params.tenantId}|${params.category}|${params.description.toLowerCase().trim()}`).digest('hex').slice(0, 24);
  const id = `wst_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO waste_opportunities_rel (id, tenant_id, category, description, dedup_fingerprint, amount_centimos, currency, savings_stage, evidence_ref, status)
     VALUES ($1,$2,$3,$4,$5,$6,'AOA',$7,$8,'OPEN')
     ON CONFLICT (tenant_id, dedup_fingerprint) DO NOTHING
     RETURNING *`,
    [id, params.tenantId, params.category, params.description.trim(), fp, Math.max(0, Math.round(params.amountCentimos)), params.savingsStage || 'ESTIMATED', params.evidenceRef || null]
  );
  if (r.rows.length === 0) {
    const existing = await pool.query(`SELECT * FROM waste_opportunities_rel WHERE tenant_id = $1 AND dedup_fingerprint = $2`, [params.tenantId, fp]);
    return { waste: existing.rows[0], duplicatePrevented: true };
  }
  return { waste: r.rows[0], duplicatePrevented: false };
}

export async function listWasteOpportunities(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM waste_opportunities_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M28 — Treasury Forecast (7/15/30/60/90d & 12m, 3 scenarios, XLSX + PDF export) ===
export async function generateTreasuryForecast(params: {
  tenantId: string;
  horizonDays: number;
  scenario: 'CONSERVADOR' | 'BASE' | 'FAVORAVEL';
  openingBalanceCentimos: number;
  expectedInflows: Array<{ dayOffset: number; label: string; amountCentimos: number }>;
  expectedOutflows: Array<{ dayOffset: number; label: string; amountCentimos: number }>;
  lateCustomerFactorPct?: number;
  actorId: string;
}) {
  const pool = getPool();
  const inflowMult = params.scenario === 'CONSERVADOR' ? 0.8 : params.scenario === 'FAVORAVEL' ? 1.15 : 1.0;
  const outflowMult = params.scenario === 'CONSERVADOR' ? 1.1 : params.scenario === 'FAVORAVEL' ? 0.95 : 1.0;
  const delayDays = params.scenario === 'CONSERVADOR' ? Math.round((params.lateCustomerFactorPct || 15) / 3) : 0;

  const baseDate = new Date();
  let bal = Math.round(params.openingBalanceCentimos);
  let shortfallDate: string | null = null;
  let maxDeficit = 0;
  const causes: string[] = [];
  const series: Array<{ day: number; date: string; inflowCentimos: number; outflowCentimos: number; balanceCentimos: number }> = [];

  const checkpoints = params.horizonDays <= 30 ? [1, 7, 15, params.horizonDays] : [7, 15, 30, 60, 90, params.horizonDays].filter((v, i, a) => v <= params.horizonDays && a.indexOf(v) === i);
  let cursor = 0;
  for (const targetDay of checkpoints) {
    let dayIn = 0;
    let dayOut = 0;
    for (const inf of params.expectedInflows || []) {
      const eff = inf.dayOffset + delayDays;
      if (eff > cursor && eff <= targetDay) dayIn += Math.round(inf.amountCentimos * inflowMult);
    }
    for (const out of params.expectedOutflows || []) {
      if (out.dayOffset > cursor && out.dayOffset <= targetDay) {
        dayOut += Math.round(out.amountCentimos * outflowMult);
        if (out.amountCentimos > 0 && causes.length < 5) causes.push(`${out.label} (dia ${out.dayOffset})`);
      }
    }
    bal += dayIn - dayOut;
    const dStr = new Date(baseDate.getTime() + targetDay * 86_400_000).toISOString().slice(0, 10);
    if (bal < 0) {
      if (!shortfallDate) shortfallDate = dStr;
      if (Math.abs(bal) > maxDeficit) maxDeficit = Math.abs(bal);
    }
    series.push({ day: targetDay, date: dStr, inflowCentimos: dayIn, outflowCentimos: dayOut, balanceCentimos: bal });
    cursor = targetDay;
  }

  const id = `trf_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO treasury_forecasts_rel (id, tenant_id, horizon_days, scenario, opening_balance_centimos, projected_series_json, shortfall_date, deficit_centimos, currency, causes_json, created_by)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,'AOA',$9::jsonb,$10) RETURNING *`,
    [id, params.tenantId, params.horizonDays, params.scenario, Math.round(params.openingBalanceCentimos), JSON.stringify(series), shortfallDate, maxDeficit, JSON.stringify(causes), params.actorId]
  );

  const fmtKz = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} Kz`;
  const xlsxBuf = buildStructuredWorkbookXlsx([
    {
      name: `Tesouraria_${params.scenario}`,
      headers: ['Dia', 'Data', 'Entradas (AOA)', 'Saídas (AOA)', 'Saldo Projectado (AOA)'],
      rows: series.map(s => [s.day, s.date, s.inflowCentimos / 100, s.outflowCentimos / 100, s.balanceCentimos / 100])
    }
  ]);
  const pdfRes = exportTaskDocument(
    {
      id,
      title: `Previsão de Tesouraria — Cenário ${params.scenario}`,
      department: 'Financeiro',
      output: `# Previsão de Tesouraria (${params.scenario})\n- Horizonte: ${params.horizonDays} dias\n- Saldo inicial: ${fmtKz(params.openingBalanceCentimos)}\n- Data de insuficiência: ${shortfallDate || 'Sem ruptura prevista'}\n- Montante necessário: ${fmtKz(maxDeficit)}`,
      completedAt: new Date().toISOString()
    },
    'pdf',
    { companyName: 'AI Employees Platform (AO)', city: 'Luanda', country: 'Angola', primaryColor: '#1e3a8a' }
  );

  return { forecast: r.rows[0], series, shortfallDate, deficitCentimos: maxDeficit, xlsxSizeBytes: xlsxBuf.length, pdfSizeBytes: pdfRes.sizeBytes };
}

export async function listTreasuryForecasts(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM treasury_forecasts_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId])).rows;
}

// === M29 — Anomaly Detection (NEVER confirmed fraud!) ===
export async function recordAnomalyAlert(params: {
  tenantId: string;
  anomalyType: string;
  severity: 'BAIXA' | 'MEDIA' | 'ALTA' | 'CRITICA';
  entityRef?: string;
  amountCentimos?: number | null;
  reason: string;
  evidence?: Record<string, unknown>;
  ownerRoleKey?: string;
}) {
  const pool = getPool();
  const id = `anom_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO anomaly_alerts_rel (id, tenant_id, anomaly_type, severity, entity_ref, amount_centimos, currency, reason, evidence_json, is_confirmed_fraud, owner_role_key, investigation_status)
     VALUES ($1,$2,$3,$4,$5,$6,'AOA',$7,$8::jsonb,FALSE,$9,'OPEN') RETURNING *`,
    [id, params.tenantId, params.anomalyType, params.severity, params.entityRef || null, params.amountCentimos ?? null, params.reason, JSON.stringify(params.evidence || {}), params.ownerRoleKey || 'internal_audit']
  );
  return r.rows[0];
}

export async function updateAnomalyInvestigation(tenantId: string, anomalyId: string, status: 'INVESTIGATING' | 'JUSTIFIED' | 'CLOSED', note: string, actorId: string) {
  const pool = getPool();
  const r = await pool.query(
    `UPDATE anomaly_alerts_rel SET investigation_status = $1, resolution_note = $2, resolved_by = $3, updated_at = NOW()
     WHERE tenant_id = $4 AND id = $5 RETURNING *`,
    [status, note, actorId, tenantId, anomalyId]
  );
  if (!r.rows.length) throw new Error('ANOMALY_NOT_FOUND');
  return r.rows[0];
}

export async function listAnomalies(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM anomaly_alerts_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M30 — Grounded Business Opportunities (NO invented external market data) ===
export async function recordOpportunity(params: {
  tenantId: string;
  category: string;
  title: string;
  economicPotentialCentimos: number;
  investmentCentimos: number;
  riskLevel?: string;
  timeframe: string;
  groundedSourceRef: string;
  dependencies?: string[];
}) {
  if (!params.groundedSourceRef?.trim()) {
    throw new Error('VALIDATION_ERROR: Toda oportunidade exige fonte interna autorizada (groundedSourceRef).');
  }
  const pool = getPool();
  const id = `opp_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO business_opportunities_rel (id, tenant_id, category, title, economic_potential_centimos, investment_centimos, risk_level, timeframe, grounded_source_ref, dependencies_json, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,'IDENTIFIED') RETURNING *`,
    [id, params.tenantId, params.category, params.title, Math.round(params.economicPotentialCentimos), Math.round(params.investmentCentimos), params.riskLevel || 'MEDIO', params.timeframe, params.groundedSourceRef.trim(), JSON.stringify(params.dependencies || [])]
  );
  return r.rows[0];
}

export async function listOpportunities(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM business_opportunities_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`, [tenantId])).rows;
}

// === M31 — Isolated Decision Simulator (NEVER mutates official books!) ===
export async function runDecisionSimulation(params: {
  tenantId: string;
  name: string;
  priceUnit: number;
  quantity: number;
  variableCostUnit: number;
  fixedCosts: number;
  salaries: number;
  financingCost?: number;
  fxRate?: number;
  confirmedTaxRatePct?: number;
  actorId: string;
}) {
  const pool = getPool();
  const revenue = params.priceUnit * params.quantity;
  const varCosts = params.variableCostUnit * params.quantity;
  const contrib = revenue - varCosts;
  const totalFixed = params.fixedCosts + params.salaries + (params.financingCost || 0);
  const ebit = contrib - totalFixed;
  const marginPct = revenue > 0 ? Number(((ebit / revenue) * 100).toFixed(2)) : null;
  const contribUnit = params.priceUnit - params.variableCostUnit;
  const breakevenUnits = contribUnit > 0 ? Math.ceil(totalFixed / contribUnit) : null;
  const taxEst = ebit > 0 && params.confirmedTaxRatePct ? ebit * (params.confirmedTaxRatePct / 100) : 0;
  const netResult = ebit - taxEst;
  const impact = { revenue, varCosts, contributionMargin: contrib, totalFixed, ebit, marginPct, breakevenUnits, taxEst, netResult, mutatesOfficialBooks: false };

  const id = `sim_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO decision_simulations_rel (id, tenant_id, name, parameters_json, impact_json, mutates_official_books, created_by)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,FALSE,$6) RETURNING *`,
    [id, params.tenantId, params.name.trim(), JSON.stringify(params), JSON.stringify(impact), params.actorId]
  );
  return { simulation: r.rows[0], impact };
}

export async function listDecisionSimulations(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM decision_simulations_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId])).rows;
}

// === M32 — Daily Administrator Report (real DB metrics ONLY) ===
export async function generateDailyAdminReport(tenantId: string, actorId: string) {
  const pool = getPool();
  const [wp, an, op, ev, tr, em, doc] = await Promise.all([
    pool.query(`SELECT status, COUNT(*)::int AS c FROM work_processes_rel WHERE tenant_id = $1 GROUP BY status`, [tenantId]),
    pool.query(`SELECT COUNT(*)::int AS c FROM anomaly_alerts_rel WHERE tenant_id = $1 AND investigation_status IN ('OPEN','INVESTIGATING')`, [tenantId]),
    pool.query(`SELECT COUNT(*)::int AS c FROM business_opportunities_rel WHERE tenant_id = $1 AND status = 'IDENTIFIED'`, [tenantId]),
    pool.query(`SELECT COUNT(*)::int AS c FROM proactive_events_rel WHERE tenant_id = $1 AND status = 'OPEN'`, [tenantId]),
    pool.query(`SELECT opening_balance_centimos, deficit_centimos, shortfall_date, scenario FROM treasury_forecasts_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1`, [tenantId]),
    pool.query(`SELECT COUNT(*)::int AS c FROM smart_emails_rel WHERE tenant_id = $1 AND reply_status IN ('DRAFT','AWAITING_APPROVAL')`, [tenantId]),
    pool.query(`SELECT COUNT(*)::int AS c FROM enterprise_documents_v2_rel WHERE tenant_id = $1 AND status = 'ACTIVE'`, [tenantId])
  ]);
  const wpCounts: Record<string, number> = {};
  for (const row of wp.rows) wpCounts[String(row.status)] = Number(row.c);

  const summary = {
    reportDate: new Date().toISOString().slice(0, 10),
    timezone: 'Africa/Luanda',
    processesCompleted: wpCounts.CONCLUIDA || 0,
    processesPending: (wpCounts.RECEBIDA || 0) + (wpCounts.EM_EXECUCAO || 0) + (wpCounts.INTERROMPIDA || 0),
    processesAwaitingApproval: wpCounts.AGUARDA_APROVACAO || 0,
    processesSuspended: wpCounts.SUSPENSA || 0,
    openAnomalies: Number(an.rows[0]?.c || 0),
    openOpportunities: Number(op.rows[0]?.c || 0),
    openProactiveEvents: Number(ev.rows[0]?.c || 0),
    pendingEmails: Number(em.rows[0]?.c || 0),
    activeDocuments: Number(doc.rows[0]?.c || 0),
    latestTreasury: tr.rows[0] || null,
    paidAiCostKz: '0,00 Kz',
    realFinancialDataOnly: true
  };
  const evidenceLinks = [
    { area: 'PROCESSOS', endpoint: '/api/v1/enterprise/processes' },
    { area: 'ANOMALIAS', endpoint: '/api/v1/bi/anomalies' },
    { area: 'TESOURARIA', endpoint: '/api/v1/bi/treasury' },
    { area: 'OPORTUNIDADES', endpoint: '/api/v1/bi/opportunities' }
  ];
  const id = `dar_${randomUUID().slice(0, 12)}`;
  const r = await pool.query(
    `INSERT INTO daily_admin_reports_rel (id, tenant_id, report_date, summary_json, evidence_links_json, real_financial_data_only, created_by)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,TRUE,$6) RETURNING *`,
    [id, tenantId, summary.reportDate, JSON.stringify(summary), JSON.stringify(evidenceLinks), actorId]
  );
  return { report: r.rows[0], summary, evidenceLinks };
}

export async function listDailyAdminReports(tenantId: string) {
  const pool = getPool();
  return (await pool.query(`SELECT * FROM daily_admin_reports_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 30`, [tenantId])).rows;
}
