'use client';

import React, { useEffect, useState } from 'react';
import { TrendingUp, Download, Eye, Sparkles, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { emitToast } from './ToastContext';
import { DocumentPreviewModal } from './DocumentPreviewModal';

const fmt = (n: number, cur = 'AOA') =>
  `${Number(n || 0).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

interface FeasibilityIndicatorsUi {
  npv: number;
  irr: number | null;
  simplePaybackLabel: string;
  discountedPaybackLabel: string;
  breakEvenRevenueYear1: number;
  breakEvenPctYear1: number;
  minDscr: number | null;
  verdict: string;
  verdictReason: string;
}

interface FeasibilityScenarioUi {
  scenario: string;
  description: string;
  npv: number;
  irr: number | null;
  simplePaybackLabel: string;
  minDscr: number | null;
  verdict: string;
}

interface FeasibilityStudyUiRecord {
  studyId: string;
  currency: string;
  indicators?: FeasibilityIndicatorsUi;
  scenarios?: FeasibilityScenarioUi[];
}

export const FeasibilityStudyPanel: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [projectName, setProjectName] = useState('Unidade de Panificação e Distribuição — Luanda');
  const [sector, setSector] = useState('Indústria Alimentar');
  const [currency, setCurrency] = useState('AOA');
  const [horizonYears, setHorizonYears] = useState(5);
  const [discountRatePct, setDiscountRatePct] = useState(18);
  const [capexTotal, setCapexTotal] = useState(85000000);
  const [workingCapital, setWorkingCapital] = useState(15000000);
  const [loanAmount, setLoanAmount] = useState(60000000);
  const [interestPct, setInterestPct] = useState(16);
  const [loanTermYears, setLoanTermYears] = useState(5);
  const [gracePeriodYears, setGracePeriodYears] = useState(1);
  const [annualRevenue, setAnnualRevenue] = useState(125000000);
  const [growthPct, setGrowthPct] = useState(10);
  const [varCostPct, setVarCostPct] = useState(42);
  const [fixedMonthlyOpex, setFixedMonthlyOpex] = useState(1800000);
  const [monthlyPayroll, setMonthlyPayroll] = useState(2400000);

  const [computing, setComputing] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [result, setResult] = useState<FeasibilityStudyUiRecord | null>(null);
  const [previewSrc, setPreviewSrc] = useState<{ kind: 'feasibility'; studyId: string } | { kind: 'task'; taskId: string } | null>(null);

  useEffect(() => {
    if (!apiClient.getToken()) return;
    apiClient.listFeasibilityStudies()
      .then(r => {
        if (r.studies && r.studies.length > 0) setResult(r.studies[0] as unknown as FeasibilityStudyUiRecord);
      })
      .catch(() => {});
  }, []);

  const handleCalculate = async () => {
    if (!apiClient.getToken()) {
      emitToast({ title: 'Inicie sessão para calcular e gravar no PostgreSQL.', variant: 'warning' });
      return;
    }
    setComputing(true);
    try {
      const res = (await apiClient.calculateFeasibilityStudy({
        projectName,
        sector,
        location: 'Luanda, Angola',
        currency,
        horizonYears,
        discountRate: discountRatePct / 100,
        corporateTaxRate: 0.25,
        inssEmployerRate: 0.08,
        workingCapital,
        capexItems: [
          { name: 'Obras Civis e Instalações', category: 'Infra-estrutura', amount: capexTotal * 0.45, usefulLifeYears: 10 },
          { name: 'Equipamentos Industriais', category: 'Maquinaria', amount: capexTotal * 0.45, usefulLifeYears: 5 },
          { name: 'Licenciamento e Montagem', category: 'Intangível', amount: capexTotal * 0.10, usefulLifeYears: 5 }
        ],
        financing: {
          equityAmount: Math.max(0, capexTotal + workingCapital - loanAmount),
          loanAmount,
          annualInterestRate: interestPct / 100,
          loanTermYears,
          gracePeriodYears
        },
        revenueStreams: [
          { name: 'Receita Operacional Principal', unitPrice: annualRevenue, initialAnnualUnits: 1, annualGrowthRate: growthPct / 100, variableCostRatio: varCostPct / 100 }
        ],
        opex: {
          fixedMonthlyOpex,
          monthlyPayrollGross: monthlyPayroll,
          annualOpexInflation: 0.05
        }
      })) as unknown as FeasibilityStudyUiRecord;
      setResult(res);
      emitToast({
        title: `EVEF calculado — ${res.indicators?.verdict}`,
        description: `VAL: ${fmt(res.indicators?.npv || 0, currency)}`,
        variant: res.indicators?.verdict === 'VIAVEL' ? 'success' : 'warning'
      });
    } catch (err) {
      emitToast({ title: 'Erro no cálculo EVEF', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setComputing(false);
    }
  };

  const handleGenerateAiReport = async () => {
    if (!result?.studyId) return;
    setGeneratingAi(true);
    try {
      const rep = await apiClient.generateFeasibilityNarrativeReport(result.studyId);
      if (rep.taskId) {
        emitToast({ title: 'Relatório narrativo completo gerado', description: rep.taskId, variant: 'success' });
        setPreviewSrc({ kind: 'task', taskId: rep.taskId });
      }
    } catch (err) {
      emitToast({ title: 'Erro ao gerar narrativa IA', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setGeneratingAi(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    padding: '13px',
    borderRadius: '10px',
    background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc',
    border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1'
  };
  const inpStyle: React.CSSProperties = {
    width: '100%',
    padding: '6px 8px',
    borderRadius: '6px',
    border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1',
    background: isDark ? '#1e293b' : '#fff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '0.74rem',
    boxSizing: 'border-box'
  };

  const ind = result?.indicators;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <TrendingUp size={15} color="#38bdf8" /> Motor Prático de Estudo de Viabilidade (EVEF Determinístico)
          </div>
          <button type="button" disabled={computing} onClick={() => { void handleCalculate(); }} style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}>
            {computing ? 'A calcular...' : 'Calcular Viabilidade & Cenários'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', fontSize: '0.68rem' }}>
          <label>Projecto<input style={inpStyle} value={projectName} onChange={e => setProjectName(e.target.value)} /></label>
          <label>Sector<input style={inpStyle} value={sector} onChange={e => setSector(e.target.value)} /></label>
          <label>Moeda<select style={inpStyle} value={currency} onChange={e => setCurrency(e.target.value)}><option value="AOA">AOA</option><option value="USD">USD</option></select></label>
          <label>Horizonte<select style={inpStyle} value={horizonYears} onChange={e => setHorizonYears(Number(e.target.value))}><option value={3}>3 anos</option><option value={5}>5 anos</option><option value={10}>10 anos</option></select></label>
          <label>TMA / Desconto (%)<input type="number" style={inpStyle} value={discountRatePct} onChange={e => setDiscountRatePct(Number(e.target.value))} /></label>
          <label>CAPEX Total<input type="number" style={inpStyle} value={capexTotal} onChange={e => setCapexTotal(Number(e.target.value))} /></label>
          <label>Fundo de Maneio<input type="number" style={inpStyle} value={workingCapital} onChange={e => setWorkingCapital(Number(e.target.value))} /></label>
          <label>Financiamento Bancário<input type="number" style={inpStyle} value={loanAmount} onChange={e => setLoanAmount(Number(e.target.value))} /></label>
          <label>Juro Anual (%)<input type="number" style={inpStyle} value={interestPct} onChange={e => setInterestPct(Number(e.target.value))} /></label>
          <label>Prazo Dívida (anos)<input type="number" style={inpStyle} value={loanTermYears} onChange={e => setLoanTermYears(Number(e.target.value))} /></label>
          <label>Carência (anos)<input type="number" style={inpStyle} value={gracePeriodYears} onChange={e => setGracePeriodYears(Number(e.target.value))} /></label>
          <label>Receita Ano 1<input type="number" style={inpStyle} value={annualRevenue} onChange={e => setAnnualRevenue(Number(e.target.value))} /></label>
          <label>Crescimento Anual (%)<input type="number" style={inpStyle} value={growthPct} onChange={e => setGrowthPct(Number(e.target.value))} /></label>
          <label>Custos Variáveis (%)<input type="number" style={inpStyle} value={varCostPct} onChange={e => setVarCostPct(Number(e.target.value))} /></label>
          <label>OPEX Fixo / mês<input type="number" style={inpStyle} value={fixedMonthlyOpex} onChange={e => setFixedMonthlyOpex(Number(e.target.value))} /></label>
          <label>Massa Salarial / mês<input type="number" style={inpStyle} value={monthlyPayroll} onChange={e => setMonthlyPayroll(Number(e.target.value))} /></label>
        </div>
      </div>

      {result && ind && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
              {ind.verdict === 'VIAVEL' ? <CheckCircle2 size={15} color="#4ade80" /> : <AlertTriangle size={15} color={ind.verdict === 'INVIAVEL' ? '#f87171' : '#fbbf24'} />}
              <span>Veredicto: <strong>{ind.verdict}</strong> · {ind.verdictReason}</span>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setPreviewSrc({ kind: 'feasibility', studyId: result.studyId })} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: '1px solid rgba(56,189,248,0.55)', background: 'rgba(56,189,248,0.16)', color: '#7dd3fc', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}>
                <Eye size={12} /> Visualizar / Imprimir
              </button>
              <button type="button" onClick={() => { void apiClient.exportFeasibilityStudy(result.studyId, 'xlsx'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: '1px solid rgba(74,222,128,0.45)', background: 'rgba(34,197,94,0.14)', color: '#4ade80', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                <Download size={12} /> Excel Bancário (5 folhas)
              </button>
              <button type="button" onClick={() => { void apiClient.exportFeasibilityStudy(result.studyId, 'pdf'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: '1px solid rgba(248,113,113,0.45)', background: 'rgba(239,68,68,0.14)', color: '#f87171', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                <Download size={12} /> PDF
              </button>
              <button type="button" onClick={() => { void apiClient.exportFeasibilityStudy(result.studyId, 'docx'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: '1px solid rgba(96,165,250,0.45)', background: 'rgba(59,130,246,0.14)', color: '#60a5fa', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                <Download size={12} /> Word
              </button>
              <button type="button" disabled={generatingAi} onClick={() => { void handleGenerateAiReport(); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: 'none', background: '#7c3aed', color: '#fff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}>
                <Sparkles size={12} /> {generatingAi ? 'A redigir...' : 'Gerar Estudo Narrativo (IA)'}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '10px' }}>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>VAL (NPV)</div><div style={{ fontWeight: 800, fontSize: '0.96rem', color: ind.npv >= 0 ? '#4ade80' : '#f87171' }}>{fmt(ind.npv, result.currency)}</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>TIR (IRR)</div><div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#38bdf8' }}>{ind.irr !== null ? `${(ind.irr * 100).toFixed(2)}%` : 'N/A'}</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Payback Simples</div><div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{ind.simplePaybackLabel}</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Payback Descontado</div><div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{ind.discountedPaybackLabel}</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Break-Even (Ano 1)</div><div style={{ fontWeight: 800, fontSize: '0.86rem' }}>{fmt(ind.breakEvenRevenueYear1, result.currency)}</div><div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>{ind.breakEvenPctYear1}% da receita</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>DSCR Mínimo</div><div style={{ fontWeight: 800, fontSize: '0.96rem', color: (ind.minDscr ?? 2) >= 1.2 ? '#4ade80' : '#fbbf24' }}>{ind.minDscr !== null ? `${ind.minDscr.toFixed(2)}x` : 'Sem dívida'}</div></div>
          </div>

          <div style={{ ...cardStyle, overflowX: 'auto' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, marginBottom: '8px' }}>Análise de Cenários & Sensibilidade</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: isDark ? '#94a3b8' : '#475569' }}>
                  <th style={{ padding: '5px' }}>Cenário</th>
                  <th style={{ padding: '5px' }}>Pressuposto</th>
                  <th style={{ padding: '5px', textAlign: 'right' }}>VAL (NPV)</th>
                  <th style={{ padding: '5px', textAlign: 'right' }}>TIR</th>
                  <th style={{ padding: '5px' }}>Payback</th>
                  <th style={{ padding: '5px', textAlign: 'right' }}>DSCR Mín.</th>
                  <th style={{ padding: '5px' }}>Veredicto</th>
                </tr>
              </thead>
              <tbody>
                {(result.scenarios || []).map((s: FeasibilityScenarioUi) => (
                  <tr key={s.scenario} style={{ borderTop: '1px solid rgba(148,163,184,0.14)' }}>
                    <td style={{ padding: '5px', fontWeight: 800 }}>{s.scenario}</td>
                    <td style={{ padding: '5px' }}>{s.description}</td>
                    <td style={{ padding: '5px', textAlign: 'right', color: s.npv >= 0 ? '#4ade80' : '#f87171', fontWeight: 700 }}>{fmt(s.npv, result.currency)}</td>
                    <td style={{ padding: '5px', textAlign: 'right' }}>{s.irr !== null ? `${(s.irr * 100).toFixed(2)}%` : 'N/A'}</td>
                    <td style={{ padding: '5px' }}>{s.simplePaybackLabel}</td>
                    <td style={{ padding: '5px', textAlign: 'right' }}>{s.minDscr !== null ? `${s.minDscr.toFixed(2)}x` : '—'}</td>
                    <td style={{ padding: '5px', fontWeight: 700 }}>{s.verdict}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {previewSrc && (
        <DocumentPreviewModal
          source={previewSrc}
          isDark={isDark}
          onClose={() => setPreviewSrc(null)}
        />
      )}
    </div>
  );
};
