import { Router } from 'express';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  createHiringInterview,
  updateHiringInterviewLifecycle,
  listHiringInterviews,
  createCustomEmployee,
  updateCustomEmployeeVersion,
  rollbackCustomEmployeeVersion,
  listCustomEmployees,
  createVoiceSession,
  confirmVoiceSessionVisual,
  listVoiceSessions,
  interruptVoiceSession,
  VOICE_CATALOG_AO,
  enqueueMobileOfflineAction,
  registerMarketplaceCreator,
  createMarketplaceListing,
  transitionMarketplaceListing,
  recordMarketplaceSettlement,
  listMarketplaceListings,
  searchMarketplaceListings,
  tryMarketplaceListing,
  checkoutTestMarketplaceListing,
  addMarketplaceReview,
  listMarketplaceReviews
} from '../services/productExperienceService.js';
import {
  TWENTY_SECTOR_PACKAGES,
  createDigitalCompanyBlueprint,
  confirmDigitalCompanyBlueprint,
  listDigitalCompanyBlueprints,
  listCommercialPlans,
  upsertTenantSubscription,
  getCommercialMetricsAndProjections
} from '../services/digitalCompanyAndCommerceService.js';

function getActor(req: unknown): string {
  return (req as { auth?: { user_id?: string } }).auth?.user_id || 'authenticated_user';
}

function isApproverOrAdmin(roles: string[]): boolean {
  const up = roles.map(r => String(r).toUpperCase());
  return up.some(r => ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'APPROVER', 'MANAGER', 'PLATFORM_ADMIN'].includes(r));
}

function errStatus(err: unknown): number {
  const sc = (err as { statusCode?: number })?.statusCode;
  return typeof sc === 'number' ? sc : 500;
}

export function createCommercialProductRouter(): Router {
  const router = Router();

  // === M55 — Contratação por Entrevista ===
  router.get('/api/v1/product/interviews', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const interviews = await listHiringInterviews(tenantId);
      return res.json({ count: interviews.length, interviews });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'INTERVIEWS_LIST_ERROR' });
    }
  });

  router.post('/api/v1/product/interviews', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createHiringInterview({
        tenantId,
        roleKey: String(req.body?.roleKey || 'ceo_assistant'),
        department: req.body?.department,
        businessContext: String(req.body?.businessContext || 'Empresa angolana em crescimento'),
        actor: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'INTERVIEW_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/product/interviews/:id/lifecycle', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    const action = String(req.body?.action || '').toUpperCase();
    if (['HIRE', 'SUSPEND', 'REPLACE', 'TERMINATE'].includes(action) && !isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode contratar, suspender, substituir ou encerrar.' });
    }
    try {
      const interview = await updateHiringInterviewLifecycle({
        tenantId,
        interviewId: req.params.id,
        action: req.body?.action,
        trialTaskPrompt: req.body?.trialTaskPrompt,
        trialTaskOutput: req.body?.trialTaskOutput,
        trialScoreNumeric: req.body?.trialScoreNumeric,
        replacedByRoleKey: req.body?.replacedByRoleKey
      });
      return res.json(interview);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'INTERVIEW_LIFECYCLE_ERROR' });
    }
  });

  // === M56 — Funcionários Personalizados ===
  router.get('/api/v1/product/custom-employees', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const employees = await listCustomEmployees(tenantId);
      return res.json({ count: employees.length, employees });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'CUSTOM_EMP_LIST_ERROR' });
    }
  });

  router.post('/api/v1/product/custom-employees', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode criar funcionários personalizados.' });
    }
    try {
      const created = await createCustomEmployee({
        tenantId,
        name: String(req.body?.name || ''),
        profession: String(req.body?.profession || ''),
        specialty: String(req.body?.specialty || ''),
        department: String(req.body?.department || 'Geral'),
        originMode: req.body?.originMode || 'MANUAL_CONFIG',
        mission: String(req.body?.mission || ''),
        responsibilities: req.body?.responsibilities,
        competencies: req.body?.competencies,
        procedures: req.body?.procedures,
        knowledgeSources: req.body?.knowledgeSources,
        tools: req.body?.tools,
        personality: req.body?.personality,
        language: req.body?.language,
        autonomyLevel: req.body?.autonomyLevel,
        financialLimitCentimos: req.body?.financialLimitCentimos,
        approvalPolicy: req.body?.approvalPolicy,
        kpis: req.body?.kpis,
        actor: getActor(req)
      });
      return res.status(201).json(created);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CUSTOM_EMP_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/product/custom-employees/:id/version', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode versionar ou publicar.' });
    }
    try {
      const updated = await updateCustomEmployeeVersion({
        tenantId,
        customEmployeeId: req.params.id,
        mission: req.body?.mission,
        specialty: req.body?.specialty,
        procedures: req.body?.procedures,
        status: req.body?.status,
        changeNote: String(req.body?.changeNote || 'Actualização de versão'),
        actor: getActor(req)
      });
      return res.json(updated);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CUSTOM_EMP_VERSION_ERROR' });
    }
  });

  router.post('/api/v1/product/custom-employees/:id/rollback', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode reverter versões.' });
    }
    try {
      const reverted = await rollbackCustomEmployeeVersion({
        tenantId,
        customEmployeeId: req.params.id,
        targetVersion: Number(req.body?.targetVersion || 1),
        actor: getActor(req)
      });
      return res.json(reverted);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CUSTOM_EMP_ROLLBACK_ERROR' });
    }
  });

  // === M57 — Voz com Confirmação Visual Obrigatória ===
  router.get('/api/v1/product/voice/sessions', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const sessions = await listVoiceSessions(tenantId);
      return res.json({ count: sessions.length, sessions });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'VOICE_LIST_ERROR' });
    }
  });

  router.post('/api/v1/product/voice/sessions', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createVoiceSession({
        tenantId,
        userId: getActor(req),
        roleKey: req.body?.roleKey,
        transcriptText: String(req.body?.transcriptText || ''),
        transcriptConfidence: req.body?.transcriptConfidence,
        voiceLocale: req.body?.voiceLocale,
        selectedVoiceId: req.body?.selectedVoiceId,
        beneficiary: req.body?.beneficiary,
        amountCentimos: req.body?.amountCentimos,
        documentRef: req.body?.documentRef,
        visualConfirmed: Boolean(req.body?.visualConfirmed)
      });
      return res.status(result.httpStatus).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'VOICE_SESSION_ERROR' });
    }
  });

  router.get('/api/v1/product/voice/catalog', (_req, res) => {
    return res.json({ voices: VOICE_CATALOG_AO, note: 'Não afirma reconhecimento de sotaques específicos sem testes efectivos.' });
  });

  router.post('/api/v1/product/voice/sessions/:id/interrupt', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json(await interruptVoiceSession({ tenantId, sessionId: req.params.id, actor: getActor(req) }));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'VOICE_INTERRUPT_ERROR' });
    }
  });

  router.post('/api/v1/product/voice/sessions/:id/confirm-visual', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const confirmed = await confirmVoiceSessionVisual({
        tenantId,
        sessionId: req.params.id,
        actor: getActor(req)
      });
      return res.json(confirmed);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'VOICE_CONFIRM_ERROR' });
    }
  });

  // === M58 — Backend Móvel & Sync Offline ===
  router.get('/api/v1/mobile/bootstrap', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json({
        tenantId,
        userId: getActor(req),
        offlineAllowedActions: ['DRAFT_NOTE', 'DOCUMENT_CAPTURE', 'TASK_DRAFT', 'CACHE_REFRESH'],
        offlineForbiddenActions: ['PAYMENT', 'APPROVAL_DECISION', 'BANK_TRANSFER', 'TAX_SUBMISSION', 'DELETE_DATA'],
        pwaReady: true,
        nativeBuildStatus: 'SOURCE_READY_PENDING_MOBILE_SDK_AND_STORE_ACCOUNTS'
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'MOBILE_BOOTSTRAP_ERROR' });
    }
  });

  router.post('/api/v1/mobile/sync', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await enqueueMobileOfflineAction({
        tenantId,
        userId: getActor(req),
        deviceId: String(req.body?.deviceId || 'device_unknown'),
        idempotencyKey: String(req.body?.idempotencyKey || ''),
        actionType: String(req.body?.actionType || ''),
        payload: req.body?.payload || {}
      });
      return res.status(result.duplicatePrevented ? 200 : 201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'MOBILE_SYNC_ERROR' });
    }
  });

  // === M59 — Marketplace ===
  router.get('/api/v1/marketplace/listings', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const hasFilter = Boolean(req.query.q || req.query.category || req.query.status);
      const listings = hasFilter
        ? await searchMarketplaceListings(tenantId, {
            q: req.query.q ? String(req.query.q) : undefined,
            category: req.query.category ? String(req.query.category) : undefined,
            status: req.query.status ? String(req.query.status) : undefined
          })
        : await listMarketplaceListings(tenantId);
      return res.json({ count: listings.length, listings });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'MARKETPLACE_LIST_ERROR' });
    }
  });

  router.post('/api/v1/marketplace/listings/:id/try', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      return res.json(await tryMarketplaceListing({
        tenantId,
        listingId: req.params.id,
        userId: getActor(req),
        prompt: String(req.body?.prompt || 'Demonstração inicial')
      }));
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'TRY_ERROR' });
    }
  });

  router.post('/api/v1/marketplace/listings/:id/checkout-test', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await checkoutTestMarketplaceListing({
        tenantId,
        listingId: req.params.id,
        buyerUserId: getActor(req),
        requestedTools: Array.isArray(req.body?.requestedTools) ? req.body.requestedTools : []
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CHECKOUT_ERROR' });
    }
  });

  router.get('/api/v1/marketplace/listings/:id/reviews', async (req, res) => {
    try {
      const reviews = await listMarketplaceReviews(req.params.id);
      return res.json({ count: reviews.length, reviews });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'REVIEWS_LIST_ERROR' });
    }
  });

  router.post('/api/v1/marketplace/listings/:id/reviews', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const review = await addMarketplaceReview({
        tenantId,
        listingId: req.params.id,
        reviewerUserId: getActor(req),
        rating: Number(req.body?.rating || 5),
        reviewType: req.body?.reviewType === 'COMPLAINT' ? 'COMPLAINT' : 'RATING',
        comment: String(req.body?.comment || '')
      });
      return res.status(201).json(review);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'REVIEW_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/marketplace/creators', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const creator = await registerMarketplaceCreator({
        tenantId,
        creatorUserId: getActor(req),
        displayName: String(req.body?.displayName || getActor(req)),
        bio: req.body?.bio,
        commissionPct: req.body?.commissionPct
      });
      return res.status(201).json(creator);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'CREATOR_REG_ERROR' });
    }
  });

  router.post('/api/v1/marketplace/listings', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const listing = await createMarketplaceListing({
        tenantId,
        creatorUserId: getActor(req),
        title: String(req.body?.title || ''),
        category: String(req.body?.category || 'Finanças'),
        summary: String(req.body?.summary || ''),
        roleSpec: req.body?.roleSpec,
        declaredTools: req.body?.declaredTools,
        monthlyPriceCentimos: Number(req.body?.monthlyPriceCentimos || 0),
        version: req.body?.version
      });
      return res.status(201).json(listing);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'LISTING_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/marketplace/listings/:id/transition', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const updated = await transitionMarketplaceListing({
        tenantId,
        listingId: req.params.id,
        targetStatus: req.body?.targetStatus,
        actor: getActor(req),
        isAdminOrApprover: isApproverOrAdmin(getAuthenticatedRoles(req)),
        reviewNotes: req.body?.reviewNotes,
        qualityScore: req.body?.qualityScore
      });
      return res.json(updated);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'LISTING_TRANSITION_ERROR' });
    }
  });

  router.post('/api/v1/marketplace/listings/:id/settlement', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode registar liquidações.' });
    }
    try {
      const settlement = await recordMarketplaceSettlement({
        tenantId,
        listingId: req.params.id,
        referencePeriod: String(req.body?.referencePeriod || '2026-12')
      });
      return res.status(201).json(settlement);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'SETTLEMENT_ERROR' });
    }
  });

  // === §17 & M60 — 20 Pacotes Sectoriais & Criar a Minha Empresa Digital ===
  router.get('/api/v1/commerce/sector-packages', async (_req, res) => {
    try {
      return res.json({ count: TWENTY_SECTOR_PACKAGES.length, packages: TWENTY_SECTOR_PACKAGES });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'SECTOR_PACKAGES_ERROR' });
    }
  });

  router.get('/api/v1/commerce/blueprints', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const blueprints = await listDigitalCompanyBlueprints(tenantId);
      return res.json({ count: blueprints.length, blueprints });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'BLUEPRINTS_LIST_ERROR' });
    }
  });

  router.post('/api/v1/commerce/blueprints', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const result = await createDigitalCompanyBlueprint({
        tenantId,
        companyName: String(req.body?.companyName || 'Empresa Digital'),
        country: req.body?.country,
        sectorKey: String(req.body?.sectorKey || 'gabinete_contabilidade'),
        activity: String(req.body?.activity || 'Serviços empresariais'),
        sizeTier: String(req.body?.sizeTier || 'PME'),
        employeesCount: Number(req.body?.employeesCount || 10),
        annualTurnoverCentimos: Number(req.body?.annualTurnoverCentimos || 0),
        selectedTier: req.body?.selectedTier || 'PROFISSIONAL',
        intake: req.body?.intake,
        customRoles: req.body?.customRoles,
        actor: getActor(req)
      });
      return res.status(201).json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'BLUEPRINT_CREATE_ERROR' });
    }
  });

  router.post('/api/v1/commerce/blueprints/:id/confirm', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode confirmar criação da empresa digital.' });
    }
    try {
      const result = await confirmDigitalCompanyBlueprint({
        tenantId,
        blueprintId: req.params.id,
        actor: getActor(req)
      });
      return res.json(result);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'BLUEPRINT_CONFIRM_ERROR' });
    }
  });

  // === §18 & §19 — Planos, Subscrições & Indicadores Comerciais ===
  router.get('/api/v1/commerce/plans', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const plans = await listCommercialPlans(tenantId);
      return res.json({ count: plans.length, plans });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'PLANS_LIST_ERROR' });
    }
  });

  router.post('/api/v1/commerce/subscription', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    if (!isApproverOrAdmin(getAuthenticatedRoles(req))) {
      return res.status(403).json({ error: 'FORBIDDEN: Apenas ADMIN/APPROVER pode gerir a subscrição.' });
    }
    try {
      const sub = await upsertTenantSubscription({
        tenantId,
        planCode: String(req.body?.planCode || 'PROFISSIONAL'),
        status: req.body?.status || 'TRIAL',
        creditsBalance: req.body?.creditsBalance,
        hiredEmployeesCount: req.body?.hiredEmployeesCount,
        monthlyFeeCentimos: req.body?.monthlyFeeCentimos,
        dataProvenance: req.body?.dataProvenance,
        actor: getActor(req)
      });
      return res.status(200).json(sub);
    } catch (err) {
      return res.status(errStatus(err)).json({ error: err instanceof Error ? err.message : 'SUBSCRIPTION_ERROR' });
    }
  });

  router.get('/api/v1/commerce/metrics', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    try {
      const data = await getCommercialMetricsAndProjections({
        tenantId,
        avgArpuKz: req.query.avgArpuKz ? Number(req.query.avgArpuKz) : undefined,
        aiPerCompanyKz: req.query.aiPerCompanyKz ? Number(req.query.aiPerCompanyKz) : undefined,
        voicePerCompanyKz: req.query.voicePerCompanyKz ? Number(req.query.voicePerCompanyKz) : undefined,
        infraPerCompanyKz: req.query.infraPerCompanyKz ? Number(req.query.infraPerCompanyKz) : undefined,
        storagePerCompanyKz: req.query.storagePerCompanyKz ? Number(req.query.storagePerCompanyKz) : undefined,
        supportPerCompanyKz: req.query.supportPerCompanyKz ? Number(req.query.supportPerCompanyKz) : undefined,
        monthlyChurnPct: req.query.monthlyChurnPct ? Number(req.query.monthlyChurnPct) : undefined,
        cacKz: req.query.cacKz ? Number(req.query.cacKz) : undefined
      });
      return res.json(data);
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'COMMERCE_METRICS_ERROR' });
    }
  });

  return router;
}
