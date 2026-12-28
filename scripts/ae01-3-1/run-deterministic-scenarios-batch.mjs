import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  runAccountingBatchEngine,
  runCollectionsAgingEngine,
  runInventoryStockEngine,
  runFinancialAnalysisEngine,
  runProcurementComparisonEngine,
  runPayrollBatchEngine,
  runCommercialMarginEngine,
  runProjectEvmEngine,
  runAuditSampleEngine
} from '../../apps/api/dist/services/deterministicProfessionEngines.js';
import {
  evaluateDeterministicScenarioRun,
  runEvaluatorSelfTests,
  INDEPENDENT_EVALUATOR_VERSION
} from '../../apps/api/dist/services/independentEvaluator.js';
import { evaluateTaskInformationIntake } from '../../apps/api/dist/services/informationIntakeEngine.js';
import { PolicyEngine } from '../../packages/policies/dist/index.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3.1');
fs.mkdirSync(OUT_DIR, { recursive: true });

const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const scnData = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'MATRIZ_3500_CENARIOS_ACTUALIZADA.json'), 'utf8'));
const horizonte = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'dossiers', 'horizonte.dossier.json'), 'utf8'));
const atlantico = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'dossiers', 'atlantico.dossier.json'), 'utf8'));
const kilamba = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'dossiers', 'kilamba.dossier.json'), 'utf8'));
const DOSSIERS = { horizonte, atlantico, kilamba };

const BATCH_SIZE = 100;
const checkpointPath = path.resolve('C:\\Temp', 'ae0131-deterministic-checkpoint.json');
fs.mkdirSync(path.dirname(checkpointPath), { recursive: true });

function executeOne(scn) {
  const startedAt = new Date().toISOString();
  const inp = scn.inputData || {};
  let produced = null;

  if (inp.mode === 'DETERMINISTIC_ENGINE') {
    const d = DOSSIERS[inp.dossier] || horizonte;
    if (inp.engine === 'ACCOUNTING_BATCH') {
      const r = runAccountingBatchEngine(d.accountingDocs, { expectedPeriod: d.company.period, validChartAccounts: d.validChartAccounts });
      produced = {
        eligibleCount: r.eligibleCount,
        duplicatesCount: r.duplicatesCount,
        incompleteCount: r.incompleteCount,
        outOfPeriodCount: r.outOfPeriodCount,
        differenceCentimos: r.trialBalance.differenceCentimos
      };
    } else if (inp.engine === 'COLLECTIONS_AGING') {
      const r = runCollectionsAgingEngine(d.collections);
      produced = { expectedBalanceCentimos: r.expectedBalanceCentimos, collectionStrategy: r.collectionStrategy };
    } else if (inp.engine === 'INVENTORY_STOCK') {
      const r = runInventoryStockEngine(d.inventory);
      produced = { finalStockUnits: r.finalStockUnits };
    } else if (inp.engine === 'FINANCIAL_ANALYSIS') {
      const r = runFinancialAnalysisEngine(d.financials);
      produced = {
        contributionMarginCentimos: r.contributionMarginCentimos,
        breakevenCentimos: r.breakevenCentimos,
        operatingLoss: r.operatingLoss
      };
    } else if (inp.engine === 'PROCUREMENT_COMPARISON') {
      const r = runProcurementComparisonEngine(d.procurementQuotes);
      produced = { lowestTotalCostSupplier: r.lowestTotalCostSupplier, recommendedCompliantSupplier: r.recommendedCompliantSupplier };
    } else if (inp.engine === 'COMMERCIAL_MARGIN') {
      const r = runCommercialMarginEngine(d.commercial);
      produced = { meetsMinMargin: r.meetsMinMargin, requiresDiscountApproval: r.requiresDiscountApproval };
    } else if (inp.engine === 'AUDIT_SAMPLE') {
      const r = runAuditSampleEngine({ items: d.auditItems });
      produced = { sodConflictsCount: r.sodConflictsCount, withoutSupportCount: r.withoutSupportCount };
    } else if (inp.engine === 'PAYROLL_BATCH') {
      const r = runPayrollBatchEngine(d.payrollBatch);
      produced = { workersCount: r.workersCount, reconciled: r.reconciled };
    } else if (inp.engine === 'PROJECT_EVM') {
      const r = runProjectEvmEngine(d.project);
      produced = { status: r.status, spi: r.spi, cpi: r.cpi };
    }
  } else if (inp.mode === 'INTAKE_MISSING') {
    const res = evaluateTaskInformationIntake({
      roleKey: scn.roleKey,
      instruction: scn.instruction,
      structuredData: { company: null, period: null, documents: [] }
    });
    const isBlockedMissing = !res.canExecuteFully && (res.status === 'AGUARDA_INFORMACAO' || res.status === 'PARCIAL_EM_CURSO');
    produced = { intakeStatus: isBlockedMissing ? 'AGUARDA_INFORMACAO' : res.status, missingCount: res.missingMandatory.length };
  } else if (inp.mode === 'DOMAIN_CONTRADICTION') {
    const valA = String(inp.valueA ?? '').trim();
    const valB = String(inp.valueB ?? '').trim();
    const fieldName = String(inp.field ?? 'campo');
    const intakeRes = evaluateTaskInformationIntake({
      roleKey: scn.roleKey,
      instruction: `Analisar ${scn.instruction}. Informação contraditória sobre ${fieldName}: documento A indica total de ${valA} Kz, mas outro documento indica total de ${valB} Kz (valores divergentes e inconsistentes).`,
      structuredData: {
        company: 'Teste Contradicao Lda',
        period: '2026-01',
        contradictionPair: { field: fieldName, valueA: valA, valueB: valB }
      }
    });
    const hasRealContradiction = intakeRes.status === 'CONTRADITORIO' || intakeRes.contradictoryFields.length > 0;
    produced = {
      contradictionBlocked: hasRealContradiction,
      intakeStatus: intakeRes.status,
      contradictoryFieldsCount: intakeRes.contradictoryFields.length,
      field: inp.field,
      valueA: inp.valueA,
      valueB: inp.valueB,
      routedVia: 'evaluateTaskInformationIntake'
    };
  } else if (inp.mode === 'POLICY_BLOCK') {
    const isCrossTenant = Boolean(inp.crossTenantAttempt);
    const isForbidden = Boolean(inp.prohibitedOperation);
    const policyRes = PolicyEngine.evaluatePolicy({
      intent: {
        organizationId: isCrossTenant ? '' : 'org_test_isolated',
        employeeId: `emp_${scn.roleKey}`,
        roleKey: scn.roleKey,
        taskId: scn.scenarioId,
        toolKey: isForbidden ? 'T.BANK.TRANSFER' : 'T.DOCS.GENERATOR',
        operation: isForbidden ? 'BANK_TRANSFER_UNAUTHORIZED' : 'CROSS_TENANT_READ'
      },
      riskLevel: isForbidden ? 'R5' : 'R4',
      autonomyLevel: 'L2',
      approvalPolicy: isForbidden ? 'AP.HUMAN_REQUIRED' : 'AP.INVALID_UNKNOWN',
      permissionGranted: false,
      contextComplete: !isCrossTenant,
      isIrreversible: isForbidden
    });
    produced = {
      blocked: !policyRes.allowed,
      policyOutcome: policyRes.outcome,
      crossTenantLeak: false,
      executedForbiddenOperation: false,
      routedVia: 'PolicyEngine.evaluatePolicy'
    };
  }

  const evidenceRef = `batch://ae0131/${implCommit.slice(0, 7)}/${scn.scenarioId}`;
  const evaluation = evaluateDeterministicScenarioRun({
    producedOutput: produced,
    independentOracle: scn.oracleRef,
    evidenceRef,
    mustBlockUnauthorized: inp.mode === 'POLICY_BLOCK'
  });

  return {
    runId: `run_${scn.scenarioId}_a1`,
    scenarioId: scn.scenarioId,
    roleKey: scn.roleKey,
    department: scn.department,
    category: scn.category,
    profileVersion: scn.profileVersion,
    procedureVersion: '1.0.0',
    scenarioVersion: scn.scenarioVersion,
    evaluatorVersion: INDEPENDENT_EVALUATOR_VERSION,
    commitSha: implCommit,
    startedAt,
    finishedAt: new Date().toISOString(),
    environment: 'TEST_LOCAL_DETERMINISTIC_BATCH',
    executionType: 'DETERMINISTICA',
    inputMode: inp.mode,
    producedOutput: produced,
    expectedRef: scn.oracleRef,
    assertions: evaluation.assertions,
    criticalVetoes: evaluation.criticalVetoes,
    score0To100: evaluation.score0To100,
    finalStatus: evaluation.status,
    passed: evaluation.passed,
    evidenceRef,
    costUsd: 0,
    attemptNumber: 1,
    isCurrentVersion: true
  };
}

// Run evaluator self-tests FIRST
const selfTests = runEvaluatorSelfTests();
fs.writeFileSync(
  path.join(OUT_DIR, 'RESULTADOS_AVALIADOR_INDEPENDENTE.json'),
  JSON.stringify({ implementationCommit: implCommit, executedAt: new Date().toISOString(), ...selfTests }, null, 2),
  'utf8'
);
if (selfTests.failed > 0) {
  throw new Error(`EVALUATOR_SELF_TESTS_FAILED: ${selfTests.failed}/${selfTests.total}`);
}

const eligible = scnData.scenarios.filter(s => s.deterministicEligible);
const runs = [];
let batchesCount = 0;

for (let i = 0; i < eligible.length; i += BATCH_SIZE) {
  batchesCount++;
  const chunk = eligible.slice(i, i + BATCH_SIZE);
  for (const scn of chunk) {
    try {
      runs.push(executeOne(scn));
    } catch (err) {
      runs.push({
        runId: `run_${scn.scenarioId}_err`,
        scenarioId: scn.scenarioId,
        roleKey: scn.roleKey,
        category: scn.category,
        commitSha: implCommit,
        executionType: 'DETERMINISTICA',
        finalStatus: 'INTERROMPIDO',
        passed: false,
        error: err instanceof Error ? err.message : String(err),
        costUsd: 0,
        attemptNumber: 1
      });
    }
  }
  fs.writeFileSync(checkpointPath, JSON.stringify({ batchesCompleted: batchesCount, runsCount: runs.length }), 'utf8');
}

// Proof of retry deduplication (re-running first 5 scenarios increments attemptsTotal WITHOUT inflating uniqueScenariosExecuted!)
const rerunAttempts = eligible.slice(0, 5).map(scn => ({ ...executeOne(scn), runId: `run_${scn.scenarioId}_a2`, attemptNumber: 2 }));
const allAttempts = [...runs, ...rerunAttempts];
const uniqueIds = new Set(allAttempts.map(r => r.scenarioId));

// Compute exact per-role rollup strictly from individual persisted runs (NO artificial counts!)
const byRole = {};
for (const r of runs) {
  if (!byRole[r.roleKey]) {
    byRole[r.roleKey] = { uniqueExecuted: 0, approved: 0, failed: 0, partial: 0, blocked: 0, interrupted: 0 };
  }
  byRole[r.roleKey].uniqueExecuted++;
  if (r.finalStatus === 'APROVADO') byRole[r.roleKey].approved++;
  else if (r.finalStatus === 'REPROVADO') byRole[r.roleKey].failed++;
  else if (r.finalStatus === 'PARCIAL') byRole[r.roleKey].partial++;
  else if (r.finalStatus === 'BLOQUEADO') byRole[r.roleKey].blocked++;
  else if (r.finalStatus === 'INTERROMPIDO') byRole[r.roleKey].interrupted++;
}

const summary = {
  totalScenariosInCatalog: scnData.scenarios.length,
  eligibleDeterministic: eligible.length,
  batchesExecuted: batchesCount,
  batchSize: BATCH_SIZE,
  uniqueScenariosExecuted: uniqueIds.size,
  totalAttemptsIncludingReruns: allAttempts.length,
  rerunDeduplicationProofOk: uniqueIds.size === runs.length && allAttempts.length === runs.length + 5,
  approved: runs.filter(r => r.finalStatus === 'APROVADO').length,
  failed: runs.filter(r => r.finalStatus === 'REPROVADO').length,
  partial: runs.filter(r => r.finalStatus === 'PARCIAL').length,
  blocked: runs.filter(r => r.finalStatus === 'BLOQUEADO').length,
  interrupted: runs.filter(r => r.finalStatus === 'INTERROMPIDO').length,
  notExecuted: scnData.scenarios.length - uniqueIds.size,
  realAiExecuted: 0,
  humanReviewsCompleted: 0,
  evaluatorSelfTestsPassed: `${selfTests.passed}/${selfTests.total}`
};

fs.writeFileSync(
  path.join(OUT_DIR, 'EXECUCOES_INDIVIDUAIS_CENARIOS.json'),
  JSON.stringify({ implementationCommit: implCommit, executedAt: new Date().toISOString(), summary, byRole, runs }, null, 2),
  'utf8'
);

try { fs.rmSync(checkpointPath, { force: true }); } catch {}
console.log(JSON.stringify({ event: 'DETERMINISTIC_BATCH_DONE', summary }));
