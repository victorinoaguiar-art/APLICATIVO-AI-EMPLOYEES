import { Router } from 'express';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  createProactiveRule,
  emitProactiveEvent,
  listProactiveEventsAndRules,
  generateBusinessDiagnostic,
  recordWasteOpportunity,
  listWasteOpportunities,
  generateTreasuryForecast,
  listTreasuryForecasts,
  recordAnomalyAlert,
  updateAnomalyInvestigation,
  listAnomalies,
  recordOpportunity,
  listOpportunities,
  runDecisionSimulation,
  listDecisionSimulations,
  generateDailyAdminReport,
  listDailyAdminReports
} from '../services/businessIntelligenceService.js';
import {
  computeAndSaveEmployeePerformance,
  listPerformanceSnapshots,
  createImprovementPlan,
  listImprovementPlans
} from '../services/performanceAndRoiService.js';

function getActor(req: unknown): string {
  return (req as { auth?: { user_id?: string } }).auth?.user_id || 'authenticated_user';
}

function isApproverOrAdmin(roles: string[]): boolean {
  const up = roles.map(r => String(r).toUpperCase());
  return up.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'APPROVER', 'MANAGER', 'PLATFORM_ADMIN'].includes(r));
}

export function createBusinessIntelligenceRouter(): Router {
  const router = Router();

  // M25 — Proactive Rules & Events
  router.get('/api/v1/bi/proactive', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json(await listProactiveEventsAndRules(tenantId)); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'PROACTIVE_LIST_ERROR' }); }
  });
  router.post('/api/v1/bi/proactive/rules', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN: Apenas APPROVER/ADMIN criam regras proactivas.' });
    try { return res.status(201).json({ rule: await createProactiveRule({ tenantId, ...req.body }) }); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'RULE_ERROR' }); }
  });
  router.post('/api/v1/bi/proactive/events', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json(await emitProactiveEvent({ tenantId, ...req.body })); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'EVENT_ERROR' }); }
  });

  // M26 — Diagnostics
  router.post('/api/v1/bi/diagnostics', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json({ diagnostic: await generateBusinessDiagnostic({ tenantId, ...req.body, actorId: getActor(req) }) }); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'DIAG_ERROR' }); }
  });

  // M27 — Waste Detection
  router.get('/api/v1/bi/waste', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ items: await listWasteOpportunities(tenantId) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'WASTE_LIST_ERROR' }); }
  });
  router.post('/api/v1/bi/waste', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json(await recordWasteOpportunity({ tenantId, ...req.body })); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'WASTE_ERROR' }); }
  });

  // M28 — Treasury Forecast
  router.get('/api/v1/bi/treasury', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ forecasts: await listTreasuryForecasts(tenantId) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'TREASURY_LIST_ERROR' }); }
  });
  router.post('/api/v1/bi/treasury', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json(await generateTreasuryForecast({ tenantId, ...req.body, actorId: getActor(req) })); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'TREASURY_ERROR' }); }
  });

  // M29 — Anomaly Detection
  router.get('/api/v1/bi/anomalies', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ anomalies: await listAnomalies(tenantId) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'ANOMALY_LIST_ERROR' }); }
  });
  router.post('/api/v1/bi/anomalies', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json({ anomaly: await recordAnomalyAlert({ tenantId, ...req.body }) }); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'ANOMALY_ERROR' }); }
  });
  router.post('/api/v1/bi/anomalies/:id/resolve', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) return res.status(403).json({ error: 'FORBIDDEN' });
    try { return res.json({ anomaly: await updateAnomalyInvestigation(tenantId, req.params.id, req.body?.status || 'CLOSED', String(req.body?.note || ''), getActor(req)) }); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'ANOMALY_RESOLVE_ERROR' }); }
  });

  // M30 — Opportunities
  router.get('/api/v1/bi/opportunities', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ opportunities: await listOpportunities(tenantId) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'OPP_LIST_ERROR' }); }
  });
  router.post('/api/v1/bi/opportunities', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json({ opportunity: await recordOpportunity({ tenantId, ...req.body }) }); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'OPP_ERROR' }); }
  });

  // M31 — Decision Simulator
  router.get('/api/v1/bi/simulations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ simulations: await listDecisionSimulations(tenantId) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'SIM_LIST_ERROR' }); }
  });
  router.post('/api/v1/bi/simulations', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json(await runDecisionSimulation({ tenantId, ...req.body, actorId: getActor(req) })); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'SIM_ERROR' }); }
  });

  // M32 — Daily Admin Report
  router.get('/api/v1/bi/daily-reports', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ reports: await listDailyAdminReports(tenantId) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'DAILY_LIST_ERROR' }); }
  });
  router.post('/api/v1/bi/daily-reports/generate', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json(await generateDailyAdminReport(tenantId, getActor(req))); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'DAILY_REPORT_ERROR' }); }
  });

  // M33–M40 — Performance, ROI & Improvement Plans
  router.get('/api/v1/performance/snapshots', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ snapshots: await listPerformanceSnapshots(tenantId, req.query.roleKey ? String(req.query.roleKey) : undefined) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'PERF_LIST_ERROR' }); }
  });
  router.post('/api/v1/performance/snapshots', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json(await computeAndSaveEmployeePerformance({ tenantId, ...req.body })); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'PERF_ERROR' }); }
  });
  router.get('/api/v1/performance/improvement-plans', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.json({ plans: await listImprovementPlans(tenantId, req.query.roleKey ? String(req.query.roleKey) : undefined) }); }
    catch (err) { return res.status(503).json({ error: err instanceof Error ? err.message : 'PLAN_LIST_ERROR' }); }
  });
  router.post('/api/v1/performance/improvement-plans', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try { return res.status(201).json({ plan: await createImprovementPlan({ tenantId, ...req.body, actorId: getActor(req) }) }); }
    catch (err) { return res.status(400).json({ error: err instanceof Error ? err.message : 'PLAN_ERROR' }); }
  });

  return router;
}
