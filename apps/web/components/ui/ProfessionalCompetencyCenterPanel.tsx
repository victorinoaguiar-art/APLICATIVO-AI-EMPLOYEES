'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Search,
  RefreshCw,
  GitCompare,
  FileText,
  Layers,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  History,
  BookOpen,
  ShieldAlert,
  Save
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

type SectionKey =
  | 'overview'
  | 'catalog'
  | 'profile'
  | 'procedures'
  | 'evaluations'
  | 'compare'
  | 'training'
  | 'documents'
  | 'versions';

interface CatalogSummaryItem {
  id: number;
  roleKey: string;
  namePt: string;
  department: string;
  departmentPt: string;
  specialty: string;
  maturityLevel: string;
  previousMaturityLevel?: string | null;
  differentiationClass?: string;
  profileVersion: string;
  isPriority15: boolean;
  priorityOrder: number | null;
  proceduresCount: number;
  scenariosPrepared?: number;
  scenariosUniqueExecuted?: number;
  scenariosAttemptsTotal?: number;
  scenariosApproved?: number;
  scenariosFailed?: number;
  scenariosPending?: number;
  hasDeterministicEngine: boolean;
  deterministicEngineKey: string | null;
  approvalPolicy: string;
  riskLevel: string;
  autonomyMax: string;
  evaluationState?: string;
  latestScore0To100: number | null;
  latestClassification: string;
  nextRequirement?: string;
  effectiveExecutionCapacity: string;
  documentsProduced: string[];
  coreCompetencies: string[];
}

interface OverviewData {
  profileSchemaVersion: string;
  maturityEngineVersion?: string;
  maturitySource?: string;
  totalProfiles: number;
  totalDepartments: number;
  completeProfiles?: number;
  specializedProfiles: number;
  genericProfiles?: number;
  functionalProfiles?: number;
  validatedProfiles?: number;
  operationalProfiles?: number;
  incompleteProfiles: number;
  priority15Count: number;
  totalProcedures: number;
  withDeterministicEngine: number;
  withLimitations: number;
  evaluatedProfessionally: number;
  notEvaluated: number;
  dbEvaluationsCount: number;
  tenantCustomizationsCount: number;
  trainingNeedsOpen: number;
  byMaturity: Record<string, number>;
  scenarios?: {
    prepared: number;
    uniqueExecuted: number;
    attemptsTotal: number;
    approved: number;
    failed: number;
    pending: number;
    passRateEvaluatedOnlyPct: number | null;
  };
  overlapPairsDetected: number;
  knowledgeRulesCount: number;
  realAiEvaluatedCount: number;
  humanCertifiedCount: number;
  statusNoticePt: string;
}

const MATURITY_BADGE: Record<string, { label: string; color: string }> = {
  EP0: { label: 'EP0 · Incompleto', color: '#ef4444' },
  EP1: { label: 'EP1 · Genérico', color: '#f59e0b' },
  EP2: { label: 'EP2 · Especializado', color: '#38bdf8' },
  EP3: { label: 'EP3 · Funcional (Testado)', color: '#60a5fa' },
  EP4: { label: 'EP4 · Validado (Humano)', color: '#34d399' },
  EP5: { label: 'EP5 · Operacional', color: '#10b981' }
};

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.map(x => String(x)) : [];
}

export const ProfessionalCompetencyCenterPanel: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  const [section, setSection] = useState<SectionKey>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [departments, setDepartments] = useState<Array<{ key: string; labelPt: string }>>([]);
  const [catalog, setCatalog] = useState<CatalogSummaryItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);

  // Filters & Pagination (§27)
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [competencyFilter, setCompetencyFilter] = useState('');
  const [maturityFilter, setMaturityFilter] = useState('');
  const [evalStateFilter, setEvalStateFilter] = useState('');
  const [execTypeFilter, setExecTypeFilter] = useState('');
  const [toolDepFilter, setToolDepFilter] = useState('');
  const [humanReviewOnly, setHumanReviewOnly] = useState(false);
  const [criticalFailOnly, setCriticalFailOnly] = useState(false);
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Selected profile & customization
  const [selectedRoleKey, setSelectedRoleKey] = useState('accounting_assistant');
  const [profileDetail, setProfileDetail] = useState<{
    profile: Record<string, unknown>;
    maturityState?: Record<string, unknown> | null;
    differentiation?: Record<string, unknown> | null;
    maturityHistory?: Array<Record<string, unknown>>;
    tenantCustomization: Record<string, unknown> | null;
    evaluations: Array<Record<string, unknown>>;
    trainingNeeds: Array<Record<string, unknown>>;
    versions: Array<Record<string, unknown>>;
    knowledgeRules: Array<Record<string, unknown>>;
  } | null>(null);
  const [profileEvidence, setProfileEvidence] = useState<{
    globalRuns: Array<Record<string, unknown>>;
    tenantRuns: Array<Record<string, unknown>>;
    maturityHistory: Array<Record<string, unknown>>;
  } | null>(null);
  const [customInstructions, setCustomInstructions] = useState('');
  const [sectorOverride, setSectorOverride] = useState('');
  const [customSaving, setCustomSaving] = useState(false);

  // Compare (up to 4)
  const [compareKeys, setCompareKeys] = useState<string[]>([
    'accounting_assistant',
    'internal_audit',
    'tax_review',
    'financial_analysis'
  ]);
  const [compared, setCompared] = useState<Array<Record<string, unknown>>>([]);

  // Other tabs
  const [proceduresData, setProceduresData] = useState<{ totalProcedures: number; byStatus: Record<string, number>; procedures: Array<Record<string, unknown>> } | null>(null);
  const [evalData, setEvalData] = useState<{ evaluations: Array<Record<string, unknown>>; priority15Summary: Array<Record<string, unknown>>; notePt: string } | null>(null);
  const [trainingNeeds, setTrainingNeeds] = useState<Array<Record<string, unknown>>>([]);
  const [docsQuality, setDocsQuality] = useState<{ supportedFormats: string[]; criteria: string[]; matrixByPriority15: Array<Record<string, unknown>> } | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  const borderCol = isDark ? '1px solid rgba(148,163,184,0.18)' : '1px solid #e2e8f0';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#64748b';

  const inputStyle: React.CSSProperties = {
    padding: '7px 10px',
    borderRadius: '8px',
    border: isDark ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1',
    background: isDark ? '#0f172a' : '#f8fafc',
    color: textMain,
    fontSize: '0.8rem'
  };

  const loadOverviewAndCatalog = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, cat] = await Promise.all([
        apiClient.getCompetenciesOverview(),
        apiClient.listCompetenciesCatalog({
          q: query || undefined,
          department: deptFilter || undefined,
          competency: competencyFilter || undefined,
          maturityLevel: maturityFilter || undefined,
          evaluationState: evalStateFilter || undefined,
          executionType: execTypeFilter || undefined,
          toolDependency: toolDepFilter || undefined,
          requiresHumanReview: humanReviewOnly || undefined,
          hasCriticalFailure: criticalFailOnly || undefined,
          priorityOnly,
          page,
          pageSize: 25
        })
      ]);
      setOverview(ov);
      setCatalog(cat.profiles);
      setTotalMatched(cat.totalMatched);
      setTotalPages(cat.totalPages || 1);
      setDepartments(cat.departments);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar Centro de Competências.');
    } finally {
      setLoading(false);
    }
  }, [query, deptFilter, competencyFilter, maturityFilter, evalStateFilter, execTypeFilter, toolDepFilter, humanReviewOnly, criticalFailOnly, priorityOnly, page]);

  const loadProfile = useCallback(async (rk: string) => {
    setErrorMsg(null);
    try {
      const [det, ev] = await Promise.all([
        apiClient.getCompetencyProfileDetail(rk),
        apiClient.getCompetencyProfileEvidence(rk).catch(() => ({ roleKey: rk, globalRuns: [], tenantRuns: [], maturityHistory: [], evidenceRefs: [] }))
      ]);
      setProfileDetail(det);
      setProfileEvidence({ globalRuns: ev.globalRuns, tenantRuns: ev.tenantRuns, maturityHistory: ev.maturityHistory });
      setCustomInstructions(String(det.tenantCustomization?.custom_instructions || ''));
      setSectorOverride(String(det.tenantCustomization?.sector_override || ''));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar ficha profissional.');
    }
  }, []);

  const loadTabData = useCallback(async (sec: SectionKey) => {
    try {
      if (sec === 'compare') {
        const res = await apiClient.compareCompetencies(compareKeys);
        setCompared(res.compared);
      } else if (sec === 'procedures') {
        const res = await apiClient.listCompetencyProcedures(selectedRoleKey);
        setProceduresData(res);
      } else if (sec === 'evaluations') {
        const res = await apiClient.listCompetencyEvaluations();
        setEvalData(res);
      } else if (sec === 'training') {
        const res = await apiClient.listCompetencyTrainingNeeds();
        setTrainingNeeds(res.trainingNeeds);
      } else if (sec === 'documents') {
        const res = await apiClient.getCompetencyDocumentsQuality();
        setDocsQuality(res);
      } else if (sec === 'profile' || sec === 'versions') {
        await loadProfile(selectedRoleKey);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar dados.');
    }
  }, [compareKeys, selectedRoleKey, loadProfile]);

  useEffect(() => {
    void loadOverviewAndCatalog();
  }, [loadOverviewAndCatalog]);

  useEffect(() => {
    void loadTabData(section);
  }, [section, loadTabData]);

  const handleSaveCustomization = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiClient.customizeCompetencyProfile(selectedRoleKey, {
        customInstructions,
        sectorOverride: sectorOverride || undefined
      });
      setFeedback(`Personalização empresarial isolada guardada (versão v${String(res.customization.version || 1)} · RLS activo · sem alteração do catálogo global).`);
      await loadProfile(selectedRoleKey);
      await loadOverviewAndCatalog();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível guardar a personalização.');
    } finally {
      setCustomSaving(false);
    }
  };

  const toggleCompareKey = (rk: string) => {
    setCompareKeys(prev => {
      if (prev.includes(rk)) return prev.filter(x => x !== rk);
      if (prev.length >= 4) return [...prev.slice(1), rk];
      return [...prev, rk];
    });
  };

  const navTabs: Array<{ key: SectionKey; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'A. Visão Geral', icon: <Award size={14} /> },
    { key: 'catalog', label: 'B. Catálogo (500)', icon: <Search size={14} /> },
    { key: 'profile', label: 'C. Ficha Profissional', icon: <ClipboardList size={14} /> },
    { key: 'procedures', label: 'D. Procedimentos', icon: <Layers size={14} /> },
    { key: 'evaluations', label: 'E. Avaliações', icon: <CheckCircle2 size={14} /> },
    { key: 'compare', label: 'F. Comparar (até 4)', icon: <GitCompare size={14} /> },
    { key: 'training', label: 'G. Formação', icon: <BookOpen size={14} /> },
    { key: 'documents', label: 'H. Qualidade Doc.', icon: <FileText size={14} /> },
    { key: 'versions', label: 'I. Versões', icon: <History size={14} /> }
  ];

  const activeProf = asRecord(profileDetail?.profile);
  const pId = asRecord(activeProf.identity);
  const pMission = asRecord(activeProf.mission);
  const pComp = asRecord(activeProf.competencies);
  const pInputs = asRecord(activeProf.inputs);
  const pOutputs = asRecord(activeProf.outputs);
  const pControl = asRecord(activeProf.internalControl);
  const pEval = asRecord(activeProf.evaluation);

  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', color: textMain, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Award size={22} color="#38bdf8" /> CENTRO DE COMPETÊNCIAS PROFISSIONAIS
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: textSub }}>
            Perfis estruturados versionados (A–H), procedimentos, maturidade EP0–EP5, avaliações em 5 camadas e personalização empresarial isolada (RLS).
          </p>
        </div>
        <button
          type="button"
          onClick={() => { void loadOverviewAndCatalog(); void loadTabData(section); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '8px', border: borderCol, background: cardBg, color: textMain, fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
        >
          <RefreshCw size={14} /> Actualizar
        </button>
      </div>

      {/* Explicit visual separation banner */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '0.72rem' }}>
        <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(148,163,184,0.16)', border: borderCol }}>Perfil disponível ≠ Especializado</span>
        <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(56,189,248,0.14)', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.35)' }}>EP2: Perfil Especializado</span>
        <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(96,165,250,0.14)', color: '#60a5fa', border: '1px solid rgba(96,165,250,0.35)' }}>EP3: Testado em Ambiente Técnico</span>
        <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(245,158,11,0.14)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.35)' }}>EP4/EP5: Requer IA Real + Revisão Humana</span>
      </div>

      {/* Navigation A-I */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {navTabs.map(t => (
          <button
            key={t.key}
            type="button"
            data-testid={`comp-tab-${t.key}`}
            onClick={() => setSection(t.key)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 11px',
              borderRadius: '8px',
              border: section === t.key ? '1px solid #38bdf8' : borderCol,
              background: section === t.key ? 'rgba(56,189,248,0.16)' : cardBg,
              color: section === t.key ? '#38bdf8' : textMain,
              fontWeight: 700,
              fontSize: '0.75rem',
              cursor: 'pointer'
            }}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div role="alert" style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(239,68,68,0.12)', color: '#fca5a5', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={15} /> {errorMsg}
        </div>
      )}
      {feedback && (
        <div style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(16,185,129,0.45)', background: 'rgba(16,185,129,0.12)', color: '#6ee7b7', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={15} /> {feedback}
        </div>
      )}
      {loading && <div style={{ fontSize: '0.8rem', color: textSub }}>A carregar perfis profissionais...</div>}

      {/* A. VISÃO GERAL */}
      {section === 'overview' && overview && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px' }}>
            {[
              { label: 'Total de Profissionais', val: overview.totalProfiles, sub: `${overview.totalDepartments} departamentos · Fonte: ${overview.maturitySource || 'ENGINE'}` },
              { label: 'Perfis Completos (EP1+)', val: overview.completeProfiles ?? (overview.totalProfiles - overview.incompleteProfiles), sub: `${overview.incompleteProfiles} EP0 incompletos` },
              { label: 'Genéricos (EP1)', val: overview.genericProfiles ?? (overview.byMaturity.EP1 || 0), sub: 'Sobreposição / template base' },
              { label: 'Especializados (EP2)', val: overview.byMaturity.EP2 || 0, sub: 'Diferenciação material comprovada' },
              { label: 'Funcionais (EP3)', val: overview.functionalProfiles ?? (overview.byMaturity.EP3 || 0), sub: 'Runtime + >=3 tarefas + >=2 dossiers' },
              { label: 'Validados / Operacionais (EP4/EP5)', val: `${overview.validatedProfiles ?? 0} / ${overview.operationalProfiles ?? 0}`, sub: 'Pendente IA real + revisão humana' },
              { label: 'Não Avaliados (Profissional)', val: overview.notEvaluated, sub: `${overview.evaluatedProfessionally} validados por humano` },
              { label: 'Cenários Únicos Executados', val: overview.scenarios ? `${overview.scenarios.uniqueExecuted} / ${overview.scenarios.prepared}` : '0 / 3500', sub: overview.scenarios ? `${overview.scenarios.attemptsTotal} tentativas · ${overview.scenarios.pending} pendentes` : '0 tentativas' },
              { label: 'Aprovação (só avaliados)', val: overview.scenarios && overview.scenarios.passRateEvaluatedOnlyPct !== null ? `${overview.scenarios.passRateEvaluatedOnlyPct}%` : 'NAO_AVALIADO', sub: overview.scenarios ? `${overview.scenarios.approved} aprov. / ${overview.scenarios.failed} reprov.` : 'Sem execuções' },
              { label: 'Personalizações (RLS)', val: overview.tenantCustomizationsCount, sub: `${overview.totalProcedures} procedimentos no catálogo` }
            ].map(card => (
              <div key={card.label} style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
                <div style={{ fontSize: '0.72rem', color: textSub }}>{card.label}</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '4px' }}>{String(card.val)}</div>
                <div style={{ fontSize: '0.7rem', color: textSub, marginTop: '2px' }}>{card.sub}</div>
              </div>
            ))}
          </div>
          <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', fontSize: '0.78rem', display: 'flex', gap: '8px', alignItems: 'center' }}>
            <ShieldAlert size={16} color="#f59e0b" />
            <span>{overview.statusNoticePt}</span>
          </div>
        </div>
      )}

      {/* B. CATÁLOGO PROFISSIONAL */}
      {section === 'catalog' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              data-testid="comp-search-q"
              placeholder="Pesquisar por profissão, nome ou especialidade..."
              value={query}
              onChange={e => { setQuery(e.target.value); setPage(1); }}
              style={{ ...inputStyle, minWidth: '220px' }}
            />
            <select data-testid="comp-filter-dept" value={deptFilter} onChange={e => { setDeptFilter(e.target.value); setPage(1); }} style={inputStyle}>
              <option value="">Todos os departamentos</option>
              {departments.map(d => (
                <option key={d.key} value={d.key}>{d.labelPt}</option>
              ))}
            </select>
            <select data-testid="comp-filter-maturity" value={maturityFilter} onChange={e => { setMaturityFilter(e.target.value); setPage(1); }} style={inputStyle}>
              <option value="">Todas maturidades</option>
              <option value="EP0">EP0 · Incompleto</option>
              <option value="EP1">EP1 · Genérico</option>
              <option value="EP2">EP2 · Especializado</option>
              <option value="EP3">EP3 · Funcional</option>
              <option value="EP4">EP4 · Validado</option>
              <option value="EP5">EP5 · Operacional</option>
            </select>
            <select data-testid="comp-filter-eval" value={evalStateFilter} onChange={e => { setEvalStateFilter(e.target.value); setPage(1); }} style={inputStyle}>
              <option value="">Todos estados avaliação</option>
              <option value="NAO_AVALIADO">NAO_AVALIADO</option>
              <option value="AVALIADO_PARCIAL">AVALIADO_PARCIAL</option>
              <option value="VALIDADO_HUMANO">VALIDADO_HUMANO</option>
              <option value="REPROVADO_CRITICO">REPROVADO_CRITICO</option>
            </select>
            <select value={execTypeFilter} onChange={e => { setExecTypeFilter(e.target.value); setPage(1); }} style={inputStyle}>
              <option value="">Qualquer execução</option>
              <option value="DETERMINISTICA">Com motor determinístico</option>
              <option value="EXECUTADO">Com cenários executados</option>
              <option value="NAO_EXECUTADO">Sem cenários executados</option>
            </select>
            <select value={toolDepFilter} onChange={e => { setToolDepFilter(e.target.value); setPage(1); }} style={inputStyle}>
              <option value="">Qualquer ferramenta</option>
              <option value="INTERNA">Apenas interna</option>
              <option value="EXTERNA">Depende externa</option>
            </select>
            <input
              data-testid="comp-search-competency"
              placeholder="Filtrar por competência (ex.: PGC, IVA, Stock)..."
              value={competencyFilter}
              onChange={e => { setCompetencyFilter(e.target.value); setPage(1); }}
              style={{ ...inputStyle, minWidth: '200px' }}
            />
            <label style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input type="checkbox" checked={priorityOnly} onChange={e => { setPriorityOnly(e.target.checked); setPage(1); }} />
              15 prioritários
            </label>
            <label style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input type="checkbox" checked={humanReviewOnly} onChange={e => { setHumanReviewOnly(e.target.checked); setPage(1); }} />
              HITL obrigatório
            </label>
            <label style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input type="checkbox" checked={criticalFailOnly} onChange={e => { setCriticalFailOnly(e.target.checked); setPage(1); }} />
              Falha crítica
            </label>
            <span style={{ fontSize: '0.75rem', color: textSub }}>{totalMatched} encontrados</span>
          </div>

          <div style={{ overflowX: 'auto', borderRadius: '12px', border: borderCol, background: cardBg }}>
            <table style={{ width: '100%', minWidth: '860px', borderCollapse: 'collapse', fontSize: '0.75rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: borderCol, color: textSub }}>
                  <th style={{ padding: '8px' }}>ID / Nome</th>
                  <th style={{ padding: '8px' }}>Departamento</th>
                  <th style={{ padding: '8px' }}>Maturidade</th>
                  <th style={{ padding: '8px' }}>Proced.</th>
                  <th style={{ padding: '8px' }}>Cenários (Exec/Aprov/Pend)</th>
                  <th style={{ padding: '8px' }}>Avaliação</th>
                  <th style={{ padding: '8px' }}>Acções</th>
                </tr>
              </thead>
              <tbody>
                {catalog.map(item => {
                  const badge = MATURITY_BADGE[item.maturityLevel] || MATURITY_BADGE.EP1;
                  const inCompare = compareKeys.includes(item.roleKey);
                  return (
                    <tr key={item.roleKey} style={{ borderBottom: borderCol }}>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 700 }}>
                          #{item.id} {item.namePt} {item.isPriority15 && <span style={{ color: '#38bdf8', fontSize: '0.68rem' }}>[P{item.priorityOrder}]</span>}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: textSub }}>{item.differentiationClass || ''} · {item.specialty.slice(0, 60)}</div>
                      </td>
                      <td style={{ padding: '8px' }}>{item.departmentPt}</td>
                      <td style={{ padding: '8px' }}>
                        <span style={{ color: badge.color, fontWeight: 700 }}>{badge.label}</span>
                      </td>
                      <td style={{ padding: '8px' }}>{item.proceduresCount}</td>
                      <td style={{ padding: '8px' }}>
                        {item.scenariosUniqueExecuted ?? 0} / {item.scenariosApproved ?? 0} / {item.scenariosPending ?? 7}
                      </td>
                      <td style={{ padding: '8px' }}>
                        {item.latestScore0To100 === null ? (
                          <span style={{ color: '#94a3b8' }}>{item.evaluationState || 'NAO_AVALIADO'}</span>
                        ) : (
                          <span>{item.latestScore0To100}/100 ({item.latestClassification})</span>
                        )}
                      </td>
                      <td style={{ padding: '8px', display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => { setSelectedRoleKey(item.roleKey); setSection('profile'); }}
                          style={{ padding: '4px 8px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Abrir Ficha
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompareKey(item.roleKey)}
                          style={{ padding: '4px 8px', borderRadius: '6px', border: borderCol, background: inCompare ? 'rgba(56,189,248,0.2)' : 'transparent', color: textMain, fontSize: '0.7rem', cursor: 'pointer' }}
                        >
                          {inCompare ? 'Comparar ✓' : '+ Comparar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', color: textSub }}>
            <span>Página {page} de {totalPages} ({totalMatched} perfis)</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" data-testid="comp-page-prev" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} style={{ padding: '5px 10px', borderRadius: '6px', border: borderCol, background: cardBg, color: textMain, cursor: page <= 1 ? 'not-allowed' : 'pointer' }}>Anterior</button>
              <button type="button" data-testid="comp-page-next" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} style={{ padding: '5px 10px', borderRadius: '6px', border: borderCol, background: cardBg, color: textMain, cursor: page >= totalPages ? 'not-allowed' : 'pointer' }}>Seguinte</button>
            </div>
          </div>
        </div>
      )}

      {/* C. FICHA DO FUNCIONÁRIO */}
      {section === 'profile' && profileDetail && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ padding: '16px', borderRadius: '12px', background: cardBg, border: borderCol }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                  #{String(pId.id || '')} {String(pId.namePt || '')} <code style={{ fontSize: '0.75rem', color: '#38bdf8' }}>({String(pId.roleKey || '')})</code>
                </h2>
                <div style={{ fontSize: '0.8rem', color: textSub, marginTop: '4px' }}>
                  {String(pId.departmentPt || '')} · {String(pId.specialty || '')} · v{String(activeProf.profileVersion || '1.0.0')}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.72rem' }}>
                <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(56,189,248,0.16)', color: '#38bdf8', fontWeight: 700 }}>
                  {String(activeProf.maturityLevel || 'EP2')}
                </span>
                <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(148,163,184,0.16)' }}>
                  Autonomia máx.: {String(pControl.autonomyMax || 'L4')}
                </span>
                <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(245,158,11,0.16)', color: '#fbbf24' }}>
                  Avaliação: {pEval.latestScore0To100 === null || pEval.latestScore0To100 === undefined ? 'NAO_AVALIADO' : `${String(pEval.latestScore0To100)}/100`}
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px', marginTop: '14px', fontSize: '0.78rem' }}>
              <div><strong>Missão:</strong> <p style={{ margin: '4px 0', color: textSub }}>{String(pMission.primaryPurpose || '')}</p></div>
              <div><strong>Responsabilidades:</strong><ul style={{ margin: '4px 0', paddingLeft: '16px', color: textSub }}>{asStringArray(pMission.responsibilities).map((r, i) => <li key={i}>{r}</li>)}</ul></div>
              <div><strong>Competências Essenciais:</strong><ul style={{ margin: '4px 0', paddingLeft: '16px', color: textSub }}>{asStringArray(pComp.core).map((c, i) => <li key={i}>{c}</li>)}</ul></div>
              <div><strong>Dados Obrigatórios:</strong><ul style={{ margin: '4px 0', paddingLeft: '16px', color: textSub }}>{asStringArray(pInputs.mandatoryData).map((d, i) => <li key={i}>{d}</li>)}</ul></div>
              <div><strong>Documentos Produzidos:</strong><ul style={{ margin: '4px 0', paddingLeft: '16px', color: textSub }}>{asStringArray(pOutputs.documentsProduced).map((d, i) => <li key={i}>{d}</li>)}</ul></div>
              <div><strong>Limitações &amp; Proibições:</strong><ul style={{ margin: '4px 0', paddingLeft: '16px', color: '#fca5a5' }}>{[...asStringArray(pComp.knownLimitations), ...asStringArray(pControl.prohibitedOperations)].slice(0, 6).map((l, i) => <li key={i}>{l}</li>)}</ul></div>
            </div>

            {/* AE-01.3.1 — Maturity Rationale, Criteria Met/Unmet, Runs & Evidence */}
            <div style={{ marginTop: '14px', padding: '12px', borderRadius: '10px', border: borderCol, background: isDark ? 'rgba(2,6,23,0.45)' : '#f8fafc', fontSize: '0.76rem' }}>
              <div style={{ fontWeight: 800, marginBottom: '6px', color: '#38bdf8' }}>
                Justificação de Maturidade ({String(activeProf.maturityLevel || 'EP1')}) &amp; Próximo Requisito
              </div>
              <div style={{ color: textSub, marginBottom: '6px' }}>
                <strong>Classificação de diferenciação:</strong> {String(asRecord(profileDetail.differentiation).classification || asRecord(profileDetail.maturityState).differentiation_class || 'PERFIL_GENERICO')}
                {' · '}
                <strong>Próximo requisito:</strong> {String(asRecord(profileDetail.maturityState).next_requirement || activeProf.nextIntervention || '')}
              </div>
              {profileDetail.maturityState && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <div>
                    <strong style={{ color: '#10b981' }}>Critérios Cumpridos:</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: '16px', color: textSub }}>
                      {asStringArray(asRecord(profileDetail.maturityState).criteria_met_json).slice(0, 8).map((c, i) => <li key={i}>{c}</li>)}
                    </ul>
                  </div>
                  <div>
                    <strong style={{ color: '#f59e0b' }}>Critérios em Falta / Razão do Nível Actual:</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: '16px', color: textSub }}>
                      {asStringArray(asRecord(profileDetail.maturityState).criteria_unmet_json).slice(0, 8).map((c, i) => <li key={i}>{c}</li>)}
                    </ul>
                  </div>
                </div>
              )}
              {profileEvidence && (profileEvidence.globalRuns.length > 0 || profileEvidence.tenantRuns.length > 0 || profileEvidence.maturityHistory.length > 0) && (
                <div style={{ marginTop: '8px', color: textSub }}>
                  <strong>Evidências Persistidas:</strong> {profileEvidence.globalRuns.length} execução(ões) global(is) · {profileEvidence.tenantRuns.length} execução(ões) da empresa · {profileEvidence.maturityHistory.length} registo(s) de histórico.
                </div>
              )}
            </div>
          </div>

          {/* Tenant-isolated customization form (RLS) */}
          <form onSubmit={e => { void handleSaveCustomization(e); }} style={{ padding: '16px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800 }}>Personalização Isolada da Empresa (PostgreSQL + RLS — não altera outras empresas)</h3>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.75rem', color: textSub }}>
              Sector específico da empresa (opcional)
              <input data-testid="comp-custom-sector" value={sectorOverride} onChange={e => setSectorOverride(e.target.value)} placeholder="Ex.: Construção Civil em Luanda" style={inputStyle} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.75rem', color: textSub }}>
              Instruções complementares internas (nunca elevam permissões de segurança nem substituem aprovações)
              <textarea data-testid="comp-custom-instructions" value={customInstructions} onChange={e => setCustomInstructions(e.target.value)} rows={3} placeholder="Ex.: Utilizar plano de contas interno aprovado e reportar em AOA." style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />
            </label>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: textSub }}>
                {profileDetail.tenantCustomization ? `Versão activa da empresa: v${String(profileDetail.tenantCustomization.version || 1)}` : 'Sem personalização empresarial guardada.'}
              </span>
              <button
                type="submit"
                data-testid="comp-custom-save"
                disabled={customSaving}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
              >
                <Save size={14} /> {customSaving ? 'A guardar...' : 'Guardar Personalização'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* D. PROCEDIMENTOS */}
      {section === 'procedures' && proceduresData && (
        <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>Procedimentos de <code>{selectedRoleKey}</code> ({proceduresData.totalProcedures})</h2>
            <div style={{ fontSize: '0.72rem', color: textSub }}>{Object.entries(proceduresData.byStatus).map(([k, v]) => `${k}: ${v}`).join(' · ')}</div>
          </div>
          {proceduresData.procedures.map(pr => (
            <div key={String(pr.id)} style={{ padding: '10px', borderRadius: '8px', border: borderCol, fontSize: '0.78rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <strong>{String(pr.id)} — {String(pr.name)}</strong>
                <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: '0.72rem' }}>{String(pr.status)}</span>
              </div>
              <div style={{ color: textSub, marginTop: '4px' }}>{String(pr.objective)}</div>
              <div style={{ marginTop: '4px', fontSize: '0.72rem' }}><strong>Dados obrigatórios:</strong> {asStringArray(pr.requiredData).join(', ')} | <strong>Saída:</strong> {String(pr.expectedOutput)}</div>
            </div>
          ))}
        </div>
      )}

      {/* E. AVALIAÇÕES */}
      {section === 'evaluations' && evalData && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(148,163,184,0.1)', border: borderCol, fontSize: '0.78rem' }}>{evalData.notePt}</div>
          <div style={{ overflowX: 'auto', borderRadius: '12px', border: borderCol, background: cardBg }}>
            <table style={{ width: '100%', minWidth: '680px', borderCollapse: 'collapse', fontSize: '0.76rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: borderCol, color: textSub }}>
                  <th style={{ padding: '8px' }}>Profissional</th>
                  <th style={{ padding: '8px' }}>Maturidade</th>
                  <th style={{ padding: '8px' }}>L1 Estrutural</th>
                  <th style={{ padding: '8px' }}>L2 Determ.</th>
                  <th style={{ padding: '8px' }}>L4 IA Real</th>
                  <th style={{ padding: '8px' }}>L5 Humana</th>
                  <th style={{ padding: '8px' }}>Classificação</th>
                </tr>
              </thead>
              <tbody>
                {evalData.priority15Summary.map(row => {
                  const layers = asRecord(row.layerStatus);
                  return (
                    <tr key={String(row.roleKey)} style={{ borderBottom: borderCol }}>
                      <td style={{ padding: '8px', fontWeight: 700 }}>{String(row.labelPt)} <code>({String(row.roleKey)})</code></td>
                      <td style={{ padding: '8px' }}>{String(row.maturityLevel)}</td>
                      <td style={{ padding: '8px', color: '#10b981' }}>{String(layers.L1_ESTRUTURAL || 'PENDENTE')}</td>
                      <td style={{ padding: '8px' }}>{String(layers.L2_DETERMINISTICA || 'PENDENTE')}</td>
                      <td style={{ padding: '8px', color: '#f59e0b' }}>{String(layers.L4_IA_REAL || 'PENDENTE_ORCAMENTO')}</td>
                      <td style={{ padding: '8px', color: '#f59e0b' }}>{String(layers.L5_REVISAO_HUMANA || 'PENDENTE_REVISAO_HUMANA')}</td>
                      <td style={{ padding: '8px' }}>{String(row.latestClassification || 'NAO_AVALIADO')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* F. COMPARAÇÃO (ATÉ 4 PROFISSIONAIS) */}
      {section === 'compare' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ fontSize: '0.78rem', color: textSub }}>A comparar {compared.length}/4 profissionais: {compareKeys.join(', ')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
            {compared.map(c => (
              <div key={String(c.roleKey)} style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, fontSize: '0.76rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>{String(c.namePt)}</div>
                <div style={{ color: '#38bdf8' }}>{String(c.departmentPt)} · {String(c.maturityLevel)} · {String(c.proceduresCount)} proced.</div>
                <div><strong>Política:</strong> <code>{String(c.approvalPolicy)}</code> · Risco {String(c.riskLevel)}</div>
                <div><strong>Competências:</strong><ul style={{ margin: '4px 0', paddingLeft: '16px', color: textSub }}>{asStringArray(c.coreCompetencies).slice(0, 4).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                <div><strong>Documentos:</strong> {asStringArray(c.documentsProduced).slice(0, 3).join(', ')}</div>
                <div><strong>Avaliação:</strong> {c.latestScore0To100 === null || c.latestScore0To100 === undefined ? 'NAO_AVALIADO' : `${String(c.latestScore0To100)}/100`}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* G. NECESSIDADES DE FORMAÇÃO */}
      {section === 'training' && (
        <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>Necessidades de Formação e Lacunas ({trainingNeeds.length})</h2>
          {trainingNeeds.map((t, i) => (
            <div key={String(t.id || i)} style={{ padding: '8px 10px', borderRadius: '8px', border: borderCol, fontSize: '0.76rem' }}>
              <strong>{String(t.labelPt || t.role_key)}</strong> — <span style={{ color: '#f59e0b' }}>[{String(t.priority)}]</span> {String(t.description)}
            </div>
          ))}
        </div>
      )}

      {/* H. QUALIDADE DOCUMENTAL */}
      {section === 'documents' && docsQuality && (
        <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>Critérios de Qualidade Documental ({docsQuality.supportedFormats.join(' / ')})</h2>
          <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.78rem', color: textSub }}>
            {docsQuality.criteria.map((cr, i) => <li key={i}>{cr}</li>)}
          </ul>
          <div style={{ fontSize: '0.76rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
            {docsQuality.matrixByPriority15.map(m => (
              <div key={String(m.roleKey)} style={{ padding: '8px', borderRadius: '8px', border: borderCol }}>
                <strong>{String(m.labelPt)}</strong>
                <div style={{ color: textSub, marginTop: '4px' }}>{asStringArray(m.produced).slice(0, 3).join(', ')}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* I. HISTÓRICO DE VERSÕES */}
      {section === 'versions' && profileDetail && (
        <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>Histórico de Versões — <code>{selectedRoleKey}</code></h2>
          {profileDetail.versions.map((v, i) => (
            <div key={i} style={{ padding: '8px 10px', borderRadius: '8px', border: borderCol, fontSize: '0.78rem' }}>
              <strong>v{String(v.version)}</strong> [{String(v.status)}] — {String(v.changeSummary || v.change_summary || '')} · <em>{String(v.changedBy || v.changed_by || 'sistema')}</em>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
