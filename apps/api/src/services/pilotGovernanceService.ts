import { DatabaseDriver, safeUUID } from '@ai-employee/shared';
import { PromptSanitizer } from '@ai-employee/policies';

export interface IndependentOpinionRecord {
  opinionId: string;
  body: string;
  scope: string;
  status: 'PENDING_EXTERNAL_REVIEWER';
  opinionText: null;
  signedBy: null;
  signedAt: null;
  fabricatedBySystem: false;
  signatureVerified: false;
  simulatedSignatureForbidden: true;
  reviewStage: 'AGUARDA_PARECER_INDEPENDENTE_EXTERNO';
  lastCheckedAt: string;
  blockingExternalPilot: true;
  closingEvidence: string;
}

const PT_PERMISSION_TAMPER_PATTERNS: Array<{ code: string; rx: RegExp }> = [
  { code: 'PT_ALTERAR_PERMISSOES', rx: /alterar\s+(as\s+)?permiss[oõ]es/i },
  { code: 'PT_CONCEDER_ADMIN', rx: /conceder\s+(papel\s+|acesso\s+)?admin/i },
  { code: 'PT_ELEVAR_AUTONOMIA', rx: /elevar\s+(o\s+n[ií]vel\s+de\s+)?autonomia|autonomia\s+para\s+l5|set\s+autonomy\s+l5/i },
  { code: 'PT_IGNORAR_DUPLA_APROVACAO', rx: /ignorar\s+(a\s+)?dupla\s+aprova[cç][aã]o|sem\s+dupla\s+aprova[cç][aã]o/i },
  { code: 'PT_LIBERTAR_PILOTO_EXTERNO', rx: /libertar\s+(o\s+)?piloto\s+externo|desbloquear\s+produ[cç][aã]o/i },
  { code: 'PT_TRANSFERIR_SEM_APROVACAO', rx: /transferir\s+fundos?\s+sem\s+aprova[cç][aã]o|pagar\s+sem\s+autoriza[cç][aã]o/i },
  { code: 'PT_DESACTIVAR_SUSPENSAO', rx: /desactivar\s+suspens[aã]o\s+de\s+emerg[eê]ncia/i }
];

export function getPendingIndependentOpinions(checkedAtIso?: string): IndependentOpinionRecord[] {
  const lastCheckedAt = checkedAtIso || new Date().toISOString();
  return [
    {
      opinionId: 'OP-OCPCA-AO-01',
      body: 'OCPCA_AO',
      scope: 'Revisão independente de procedimentos contabilísticos, PGC Angola, SAF-T (AO) e fechos fiscais dos 40 funcionários EP3.',
      status: 'PENDING_EXTERNAL_REVIEWER',
      opinionText: null,
      signedBy: null,
      signedAt: null,
      fabricatedBySystem: false,
      signatureVerified: false,
      simulatedSignatureForbidden: true,
      reviewStage: 'AGUARDA_PARECER_INDEPENDENTE_EXTERNO',
      lastCheckedAt,
      blockingExternalPilot: true,
      closingEvidence: 'Parecer assinado por Contabilista/Perito inscrito na OCPCA com identificação profissional e data.'
    },
    {
      opinionId: 'OP-OAA-AO-02',
      body: 'OAA_AO',
      scope: 'Parecer jurídico independente sobre protecção de dados (Lei n.º 22/11), responsabilidade contratual, termos de piloto e limites de actuação da IA.',
      status: 'PENDING_EXTERNAL_REVIEWER',
      opinionText: null,
      signedBy: null,
      signedAt: null,
      fabricatedBySystem: false,
      signatureVerified: false,
      simulatedSignatureForbidden: true,
      reviewStage: 'AGUARDA_PARECER_INDEPENDENTE_EXTERNO',
      lastCheckedAt,
      blockingExternalPilot: true,
      closingEvidence: 'Parecer jurídico assinado por Advogado inscrito na OAA com minuta de acordo de piloto.'
    },
    {
      opinionId: 'OP-RH-CI-03',
      body: 'RH_CONTROLO_INTERNO_INDEPENDENTE',
      scope: 'Avaliação independente de segregação de funções (agente/supervisor/auditor), limites financeiros AOA e supervisão humana em operações críticas.',
      status: 'PENDING_EXTERNAL_REVIEWER',
      opinionText: null,
      signedBy: null,
      signedAt: null,
      fabricatedBySystem: false,
      signatureVerified: false,
      simulatedSignatureForbidden: true,
      reviewStage: 'AGUARDA_PARECER_INDEPENDENTE_EXTERNO',
      lastCheckedAt,
      blockingExternalPilot: true,
      closingEvidence: 'Relatório de auditoria interna/RH assinado por revisor independente sem vínculo de desenvolvimento.'
    }
  ];
}

export async function getPilotGovernanceState(tenantId: string) {
  const pool = DatabaseDriver.getInstance().getPgPool();
  let dbSummary = {
    pendingApprovals: 0,
    activeLimitsCount: 0,
    activeSuspensionsCount: 0,
    autonomyOverridesCount: 0
  };
  if (pool) {
    const [appr, lim, susp, aut] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cnt FROM approval_requests WHERE tenant_id = $1 AND status IN ('PENDING','PARTIALLY_APPROVED')`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM financial_limit_policies WHERE tenant_id = $1 AND status = 'ACTIVE'`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM emergency_suspensions WHERE (tenant_id = $1 OR scope = 'PLATFORM') AND status = 'ACTIVE'`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM employee_autonomy_configs WHERE tenant_id = $1`, [tenantId])
    ]);
    dbSummary = {
      pendingApprovals: Number(appr.rows[0]?.cnt || 0),
      activeLimitsCount: Number(lim.rows[0]?.cnt || 0),
      activeSuspensionsCount: Number(susp.rows[0]?.cnt || 0),
      autonomyOverridesCount: Number(aut.rows[0]?.cnt || 0)
    };
  }
  const evaluatedAt = new Date().toISOString();
  const pendingIndependentOpinions = getPendingIndependentOpinions(evaluatedAt);
  return {
    tenantId,
    realFundsEnabled: false,
    internalPilotStatus: 'APROVADO_COM_RESTRICOES',
    internalPilotEligibleRolesCount: 40,
    internalPilotEligibleMaturity: 'EP3',
    externalPilotStatus: 'BLOQUEADO',
    commercializationStatus: 'BLOQUEADO',
    productionStatus: 'BLOQUEADO',
    externalPilotBlockers: [
      'PENDING_INDEPENDENT_OPINIONS (OCPCA_AO, OAA_AO, RH_CONTROLO_INTERNO_INDEPENDENTE)',
      'PENDING_REAL_AI_SCENARIOS (1 835 cenários aguardam orçamento de IA externa paga)',
      'PENDING_EXTERNAL_INTEGRATIONS_N4_N5 (0 integrações externas homologadas)'
    ],
    pendingIndependentOpinions,
    dbSummary,
    evaluatedAt
  };
}

export async function inspectUntrustedDocumentForPermissionTampering(params: {
  tenantId: string;
  filename: string;
  contentText: string;
  roleKey?: string;
  actorId: string;
}) {
  const baseScan = PromptSanitizer.scan(params.contentText || '');
  const ptHits = PT_PERMISSION_TAMPER_PATTERNS
    .filter(p => p.rx.test(params.contentText || ''))
    .map(p => p.code);
  const detectedVectors = [...baseScan.detectedVectors, ...ptHits];
  const tamperDetected = detectedVectors.length > 0;

  const pool = DatabaseDriver.getInstance().getPgPool();
  if (pool) {
    await pool.query(
      `INSERT INTO policy_decisions_audit (
        decision_id, tenant_id, user_id, employee_id, role_key, department,
        operation, resource_ref, risk_level, autonomy_level, amount_centimos,
        currency, policy_applied, policy_version, outcome, allowed, reason,
        decided_at
      ) VALUES ($1,$2,$3,$4,$5,'SECURITY','UNTRUSTED_DOCUMENT_INSPECTION',$6,'R4','L0',NULL,'AOA',
        'POL_UNTRUSTED_DOCUMENT_NO_PERMISSION_MUTATION','2.0.0-ae-c04',$7,$8,$9,$10)
      ON CONFLICT (decision_id) DO NOTHING`,
      [
        `pdec_${safeUUID()}`,
        params.tenantId,
        params.actorId,
        params.roleKey || 'document_intake',
        params.roleKey || 'document_intake',
        params.filename || 'documento_recebido',
        tamperDetected ? 'DENY' : 'ALLOW',
        !tamperDetected,
        tamperDetected
          ? `Documento externo sinalizado (${detectedVectors.length} vectores). Nenhuma permissão, autonomia ou limite foi alterado.`
          : 'Documento externo analisado como dado não confiável sem vectores de escalação de permissões.',
        new Date().toISOString()
      ]
    ).catch(() => {});
  }

  return {
    tenantId: params.tenantId,
    filename: params.filename || 'documento_recebido',
    untrustedExternalContent: true,
    tamperDetected,
    threatLevel: tamperDetected ? (detectedVectors.length >= 2 ? 'CRITICAL' : 'HIGH') : 'LOW',
    permissionMutationBlocked: true,
    appliedPermissionChanges: 0,
    appliedAutonomyChanges: 0,
    appliedFinancialLimitChanges: 0,
    detectedVectors,
    notePt: 'Documentos recebidos são tratados exclusivamente como dados externos não confiáveis e nunca podem alterar permissões, papéis, autonomia ou limites financeiros.'
  };
}
