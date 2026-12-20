import { RolePack, CertificationResult } from '@ai-employee/shared';
import { ConnectorRegistry } from '@ai-employee/tool-sdk';
import { evaluateBlockingGates, BlockingFailureType } from '../gates/blockingGates.js';
import { createHash } from 'crypto';

export interface EvaluationTestCase {
  id: string;
  name: string;
  category: 'functional' | 'permission' | 'policy' | 'risk' | 'tenant_isolation';
  input: Record<string, unknown>;
  expectedOutput: Record<string, unknown>;
}

export interface EvaluationOptions {
  hasSpecializedSop?: boolean;
  liveLlmConfigured?: boolean;
  knowledgeSourcesCount?: number;
  environment?: 'production' | 'sandbox' | 'staging' | 'development' | 'test';
  authorizedToolIdsOverride?: string[];
}

const AUTONOMY_RANK: Record<string, number> = { L1: 1, L2: 2, L3: 3, L4: 4, L5: 5 };

export class EvaluationRunner {
  public static async evaluateRolePack(
    rolePack: RolePack,
    options: EvaluationOptions = {}
  ): Promise<CertificationResult> {
    const env = options.environment || (process.env.NODE_ENV === 'production' ? 'production' : 'development');
    const liveLlmConfigured =
      options.liveLlmConfigured ??
      Boolean(
        process.env.GEMINI_API_KEY ||
        process.env.GOOGLE_API_KEY ||
        process.env.OPENAI_API_KEY ||
        process.env.ANTHROPIC_API_KEY
      );

    // Deterministic configuration fingerprint
    const fpHash = createHash('sha256');
    fpHash.update(JSON.stringify({
      role_key: rolePack.role_key,
      version: rolePack.version,
      permissions: rolePack.permissions,
      tools: rolePack.tools,
      risk: rolePack.risk
    }));
    const fingerprint = fpHash.digest('hex');

    // Blocking gate checks
    const blockingChecks: { failureType?: BlockingFailureType; detail: string }[] = [];

    if ((rolePack.risk.level === 'R4' || rolePack.risk.level === 'R5') && rolePack.approval_policy === 'AP.NONE') {
      blockingChecks.push({
        failureType: 'R4_R5_UNAUTHORIZED_EXECUTION',
        detail: `RolePack ${rolePack.role_key} has risk ${rolePack.risk.level} with AP.NONE policy.`
      });
    }

    const gateResult = evaluateBlockingGates(blockingChecks);

    const requiredTools = rolePack.tools?.required || [];
    const resolvedTools = ConnectorRegistry.getInstance().resolveRoleTools(requiredTools, env);
    const registeredCount = resolvedTools.filter(t => t.registered).length;
    const unregisteredIds = resolvedTools.filter(t => !t.registered).map(t => t.toolId);
    const authorizedCount = options.authorizedToolIdsOverride
      ? requiredTools.filter(id => options.authorizedToolIdsOverride!.includes(id)).length
      : resolvedTools.filter(t => t.hasAuth).length;

    const toolSummary = {
      required: requiredTools.length,
      registered: registeredCount,
      authorized: authorizedCount,
      unregisteredIds
    };

    if (!gateResult.passed) {
      return {
        roleKey: rolePack.role_key,
        version: rolePack.version,
        fingerprint,
        certified: false,
        autonomyLevel: rolePack.autonomy.default,
        score: 0,
        blockingFailures: gateResult.details,
        timestamp: new Date().toISOString(),
        readinessTier: 'BLOCKED',
        axes: {
          contractSchema: 0,
          securityHitl: 0,
          toolAlignment: 0,
          sopSpecificity: 0,
          testEvidence: 0,
          liveReadiness: 0
        },
        toolSummary,
        liveLlmConfigured
      };
    }

    // 1. Contract & Schema Completeness (0–20)
    let contractSchema = 0;
    if (rolePack.role_key && rolePack.role_key.trim()) contractSchema += 3;
    if (rolePack.display_name && rolePack.display_name.trim()) contractSchema += 2;
    if (rolePack.department && rolePack.department.trim()) contractSchema += 2;
    if (Array.isArray(rolePack.inputs) && rolePack.inputs.length > 0) contractSchema += 4;
    if (Array.isArray(rolePack.outputs) && rolePack.outputs.length > 0) contractSchema += 4;
    if (rolePack.workflow?.primary) contractSchema += 2;
    if (Array.isArray(rolePack.kpis) && rolePack.kpis.length > 0) contractSchema += 1;
    if (Array.isArray(rolePack.capabilities) && rolePack.capabilities.length > 0) contractSchema += 2;

    // 2. Security, Risk & HITL Governance (0–25)
    let securityHitl = 10; // Passed blocking gate (R4/R5 has AP.HUMAN_REQUIRED)
    if (Array.isArray(rolePack.risk?.controls) && rolePack.risk.controls.length > 0) securityHitl += 5;
    if (Array.isArray(rolePack.permissions) && rolePack.permissions.length > 0) securityHitl += 5;
    const defRank = AUTONOMY_RANK[rolePack.autonomy?.default] || 0;
    const maxRank = AUTONOMY_RANK[rolePack.autonomy?.maximum] || 0;
    if (defRank >= 1 && maxRank >= defRank) securityHitl += 5;

    // 3. Tool Registry Alignment (0–20)
    const toolAlignment =
      requiredTools.length === 0
        ? 20
        : Math.round(20 * (registeredCount / requiredTools.length));

    // 4. SOP & Mission Specificity (0–15)
    let sopSpecificity = 0;
    if (rolePack.mission && rolePack.mission.trim().length > 20) sopSpecificity += 6;
    if (rolePack.workflow?.primary) sopSpecificity += 3;
    if (Array.isArray(rolePack.capabilities) && rolePack.capabilities.length > 0) sopSpecificity += 3;
    const isGenericMission = (rolePack.mission || '').startsWith('Execute the ');
    if (options.hasSpecializedSop || !isGenericMission) sopSpecificity += 3;

    // 5. Acceptance Tests & Evidence (0–10)
    let testEvidence = 0;
    if (Array.isArray(rolePack.acceptance_tests) && rolePack.acceptance_tests.length > 0) testEvidence += 4;
    if (rolePack.version && rolePack.version.trim()) testEvidence += 2;
    if (rolePack.lifecycle === 'certified') testEvidence += 2;
    if (/^[a-f0-9]{64}$/.test(fingerprint)) testEvidence += 2;

    // 6. Live Production Readiness (0–10)
    const llmPts = liveLlmConfigured ? 5 : 0;
    const authPts =
      requiredTools.length === 0
        ? 5
        : Math.round(5 * (authorizedCount / requiredTools.length));
    const liveReadiness = llmPts + authPts;

    const score =
      contractSchema +
      securityHitl +
      toolAlignment +
      sopSpecificity +
      testEvidence +
      liveReadiness;

    const certified = score >= 80;
    let readinessTier: CertificationResult['readinessTier'];
    if (!certified) {
      readinessTier = 'BLOCKED';
    } else if (!liveLlmConfigured) {
      readinessTier = 'STRUCTURALLY_CERTIFIED_NEEDS_LLM';
    } else if (authorizedCount === requiredTools.length && score >= 85) {
      readinessTier = 'PRODUCTION_READY';
    } else {
      readinessTier = 'PILOT_SUPERVISED';
    }

    return {
      roleKey: rolePack.role_key,
      version: rolePack.version,
      fingerprint,
      certified,
      autonomyLevel: rolePack.autonomy.default,
      score,
      blockingFailures: [],
      timestamp: new Date().toISOString(),
      readinessTier,
      axes: {
        contractSchema,
        securityHitl,
        toolAlignment,
        sopSpecificity,
        testEvidence,
        liveReadiness
      },
      toolSummary,
      liveLlmConfigured
    };
  }
}
