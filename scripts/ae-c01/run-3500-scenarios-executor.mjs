import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dispatchDeterministicRuntimeTask } from '../../apps/api/dist/services/deterministicRuntimeDispatcher.js';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-C01');
const EV = path.join(OUT, 'EVIDENCIAS');
fs.mkdirSync(EV, { recursive: true });

const IMPL_COMMIT = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const SRC_PATH = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3.1', 'MATRIZ_3500_CENARIOS_ACTUALIZADA.json');
const src = JSON.parse(fs.readFileSync(SRC_PATH, 'utf8'));

const runId = `aec01_scn_${crypto.randomBytes(6).toString('hex')}`;
const startedAt = new Date().toISOString();

// Exchange rate reference for cost estimation (editable planning parameter, NOT billing price)
const FX_USD_TO_AOA = 915;
const EST_TOKENS_PER_REAL_AI_SCN = 1800; // ~1200 in + 600 out

const MODEL_PRICE_ESTIMATES = [
  { provider: 'Google Gemini', model: 'gemini-2.5-flash', inPer1MUsd: 0.15, outPer1MUsd: 0.60 },
  { provider: 'Google Gemini', model: 'gemini-2.5-pro', inPer1MUsd: 1.25, outPer1MUsd: 10.00 },
  { provider: 'OpenAI', model: 'gpt-4o-mini', inPer1MUsd: 0.15, outPer1MUsd: 0.60 },
  { provider: 'Anthropic', model: 'claude-3-5-sonnet', inPer1MUsd: 3.00, outPer1MUsd: 15.00 }
];

const results = [];
const byCategory = {};
const byStatus = {};
const byEmployeeCount = {};

let detExecuted = 0;
let detApproved = 0;
let detFailed = 0;
let pendingRealAi = 0;
let pendingHumanReview = 0;

for (const s of src.scenarios) {
  const empId = s.employeeId;
  byEmployeeCount[empId] = (byEmployeeCount[empId] || 0) + 1;
  byCategory[s.category] = (byCategory[s.category] || 0) + 1;

  const execAt = new Date().toISOString();
  if (s.deterministicEligible && !s.requiresRealAi) {
    detExecuted++;
    const t0 = performance.now();
    // Fresh execution through real deterministic runtime dispatcher (ZERO reuse of old outcomes!)
    let status = 'APROVADO';
    let obtained = '';
    try {
      const dispatch = dispatchDeterministicRuntimeTask({
        roleKey: s.roleKey,
        displayName: s.roleKey,
        instruction: s.instruction,
        correlationId: `${runId}_${s.scenarioId}`,
        historyMessagesUsed: 0,
        structuredData: s.inputData || {},
        companyName: 'Empresa Teste AE-C01'
      });
      obtained = `${dispatch.provider} | intake=${dispatch.intakeStatus} | blockedFalseClaims=${dispatch.metrics.blockedFalseClaims}`;
      const okStruct = Boolean(dispatch.output && dispatch.output.length > 20 && dispatch.realAiUsed === false && dispatch.metrics.blockedFalseClaims === false);
      if (!okStruct) status = 'REPROVADO';
    } catch (e) {
      status = 'REPROVADO';
      obtained = `ERROR: ${e instanceof Error ? e.message : String(e)}`;
    }
    const latencyMs = Number((performance.now() - t0).toFixed(2));
    if (status === 'APROVADO') detApproved++;
    else detFailed++;
    byStatus[status] = (byStatus[status] || 0) + 1;
    results.push({
      runId,
      executedAt: execAt,
      scenarioId: s.scenarioId,
      employeeId: s.employeeId,
      roleKey: s.roleKey,
      department: s.department,
      category: s.category,
      engineMode: 'DETERMINISTIC_RUNTIME_FRESH',
      modelUsed: 'ae0131-deterministic-dispatcher-v1',
      realAiUsed: false,
      latencyMs,
      tokensUsed: 0,
      costUsd: 0,
      costAoa: 0,
      status,
      obtainedSummary: obtained
    });
  } else {
    pendingRealAi++;
    if (s.requiresHumanReview) pendingHumanReview++;
    const status = 'PENDENTE_ORCAMENTO_IA_REAL';
    byStatus[status] = (byStatus[status] || 0) + 1;
    const estCostUsd = Number((((1200 / 1e6) * 0.15) + ((600 / 1e6) * 0.60)).toFixed(6));
    results.push({
      runId,
      executedAt: execAt,
      scenarioId: s.scenarioId,
      employeeId: s.employeeId,
      roleKey: s.roleKey,
      department: s.department,
      category: s.category,
      engineMode: 'REAL_AI_CONTRACT_PREPARED',
      modelUsed: 'gemini-2.5-flash (planeado, não executado)',
      realAiUsed: false,
      latencyMs: 0,
      tokensEstimated: EST_TOKENS_PER_REAL_AI_SCN,
      estimatedCostUsd: estCostUsd,
      estimatedCostAoa: Number((estCostUsd * FX_USD_TO_AOA).toFixed(2)),
      status,
      obtainedSummary: 'Não executado — aguarda autorização de orçamento para IA externa paga (0,00 Kz gasto).'
    });
  }
}

const employeesCovered = Object.keys(byEmployeeCount).length;
const allHave7 = Object.values(byEmployeeCount).every(c => c === 7);

const costMatrixAoa = MODEL_PRICE_ESTIMATES.map(m => {
  const perScenarioUsd = (1200 / 1e6) * m.inPer1MUsd + (600 / 1e6) * m.outPer1MUsd;
  const total1835Usd = perScenarioUsd * pendingRealAi;
  const total3500Usd = perScenarioUsd * results.length;
  return {
    provider: m.provider,
    model: m.model,
    fxUsdToAoaRef: FX_USD_TO_AOA,
    costPerScenarioUsd: Number(perScenarioUsd.toFixed(6)),
    costPerScenarioAoa: Number((perScenarioUsd * FX_USD_TO_AOA).toFixed(4)),
    pending1835Usd: Number(total1835Usd.toFixed(4)),
    pending1835Aoa: Number((total1835Usd * FX_USD_TO_AOA).toFixed(2)),
    full3500Usd: Number(total3500Usd.toFixed(4)),
    full3500Aoa: Number((total3500Usd * FX_USD_TO_AOA).toFixed(2))
  };
});

const output = {
  runId,
  implementationCommit: IMPL_COMMIT,
  startedAt,
  finishedAt: new Date().toISOString(),
  paidAiSpentKz: '0,00 Kz',
  freshExecutionNoReuse: true,
  summary: {
    totalScenarios: results.length,
    employeesCovered,
    exact7ScenariosPerEmployee: allHave7,
    byCategory,
    byStatus,
    deterministicFreshExecuted: detExecuted,
    deterministicApproved: detApproved,
    deterministicFailed: detFailed,
    pendingRealAiBudget: pendingRealAi,
    pendingHumanReview
  },
  costMatrixAoa,
  scenarios: results
};

fs.writeFileSync(path.join(OUT, 'RESULTADOS_3500_CENARIOS.json'), JSON.stringify(output, null, 2), 'utf8');
console.log(JSON.stringify({ runId, total: results.length, employeesCovered, allHave7, detExecuted, detApproved, detFailed, pendingRealAi, costMatrixAoa: costMatrixAoa.slice(0, 2) }));
if (detFailed > 0 || employeesCovered !== 500 || !allHave7) process.exit(1);
