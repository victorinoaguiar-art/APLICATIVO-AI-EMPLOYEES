'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  FileBarChart2, Wallet, Activity, AlertOctagon, Sliders, BellRing, TrendingUp, RefreshCw
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

type BiTab = 'daily' | 'treasury' | 'waste' | 'anomalies' | 'simulator' | 'proactive' | 'performance';

interface BusinessIntelligenceControlPanelProps {
  isDark?: boolean;
}

function asStr(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v);
}

export const BusinessIntelligenceControlPanel: React.FC<BusinessIntelligenceControlPanelProps> = ({ isDark = true }) => {
  const [tab, setTab] = useState<BiTab>('daily');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [forecasts, setForecasts] = useState<Array<Record<string, unknown>>>([]);
  const [waste, setWaste] = useState<Array<Record<string, unknown>>>([]);
  const [anomalies, setAnomalies] = useState<Array<Record<string, unknown>>>([]);
  const [opportunities, setOpportunities] = useState<Array<Record<string, unknown>>>([]);
  const [simulations, setSimulations] = useState<Array<Record<string, unknown>>>([]);
  const [rules, setRules] = useState<Array<Record<string, unknown>>>([]);
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);
  const [snapshots, setSnapshots] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.78)' : '#ffffff';
  const borderCol = isDark ? 'rgba(148, 163, 184, 0.18)' : '#cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';
  const btnPrimary: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
    borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #059669, #0284c7)',
    color: '#ffffff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', whiteSpace: 'nowrap'
  };
  const btnGhost: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 10px',
    borderRadius: '7px', border: `1px solid ${borderCol}`, background: 'transparent',
    color: textMain, fontWeight: 600, fontSize: '0.76rem', cursor: 'pointer', whiteSpace: 'nowrap'
  };

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      if (tab === 'daily') {
        const r = await apiClient.listDailyAdminReports();
        setReports(r.reports || []);
      } else if (tab === 'treasury') {
        const r = await apiClient.listTreasuryForecasts();
        setForecasts(r.forecasts || []);
      } else if (tab === 'waste') {
        const r = await apiClient.listWaste();
        setWaste(r.items || []);
      } else if (tab === 'anomalies') {
        const [a, o] = await Promise.all([apiClient.listAnomalies(), apiClient.listOpportunities()]);
        setAnomalies(a.anomalies || []);
        setOpportunities(o.opportunities || []);
      } else if (tab === 'simulator') {
        const r = await apiClient.listDecisionSimulations();
        setSimulations(r.simulations || []);
      } else if (tab === 'proactive') {
        const r = await apiClient.listProactive();
        setRules(r.rules || []);
        setEvents(r.events || []);
      } else {
        const [s, p] = await Promise.all([apiClient.listPerformanceSnapshots(), apiClient.listImprovementPlans()]);
        setSnapshots(s.snapshots || []);
        setPlans(p.plans || []);
      }
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao carregar indicadores.' });
    } finally {
      setBusy(false);
    }
  }, [tab]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const tabs: Array<{ key: BiTab; label: string; icon: React.ReactNode }> = [
    { key: 'daily', label: 'Relatório Diário (M32)', icon: <FileBarChart2 size={14} /> },
    { key: 'treasury', label: 'Tesouraria (M28)', icon: <Wallet size={14} /> },
    { key: 'waste', label: 'Desperdícios (M27)', icon: <Activity size={14} /> },
    { key: 'anomalies', label: 'Anomalias & Oport. (M29–M30)', icon: <AlertOctagon size={14} /> },
    { key: 'simulator', label: 'Simulador (M31)', icon: <Sliders size={14} /> },
    { key: 'proactive', label: 'Proactividade (M25)', icon: <BellRing size={14} /> },
    { key: 'performance', label: 'Desempenho & ROI (M33–M40)', icon: <TrendingUp size={14} /> }
  ];

  return (
    <div data-testid="ae03-bi-panel" style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: textMain }}>
            Inteligência Empresarial, Tesouraria & Desempenho (M25–M40)
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: textSub }}>
            Indicadores com fórmulas auditáveis, cenários isolados em AOA e separação rigorosa entre estimativas e benefícios comprovados.
          </p>
        </div>
        <button type="button" style={btnGhost} onClick={() => { void refresh(); }} disabled={busy}>
          <RefreshCw size={14} /> {busy ? 'A actualizar...' : 'Actualizar'}
        </button>
      </div>

      {notice && (
        <div data-testid="ae03-bi-notice" style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 600, background: notice.kind === 'ok' ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)', border: `1px solid ${notice.kind === 'ok' ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`, color: notice.kind === 'ok' ? (isDark ? '#86efac' : '#15803d') : (isDark ? '#fca5a5' : '#b91c1c') }}>
          {notice.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button key={t.key} type="button" data-testid={`bi-tab-${t.key}`} onClick={() => { setNotice(null); setTab(t.key); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '9px', border: tab === t.key ? '1px solid #10b981' : `1px solid ${borderCol}`, background: tab === t.key ? (isDark ? 'rgba(16,185,129,0.2)' : '#d1fae5') : cardBg, color: tab === t.key ? (isDark ? '#6ee7b7' : '#047857') : textMain, fontWeight: 700, fontSize: '0.77rem', cursor: 'pointer' }}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === 'daily' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <b style={{ color: textMain }}>Relatório Diário do Administrador (dados reais da BD)</b>
            <button type="button" data-testid="bi-daily-gen-btn" style={btnPrimary} onClick={async () => {
              await apiClient.generateDailyAdminReport();
              setNotice({ kind: 'ok', text: 'Relatório diário consolidado gerado a partir da base PostgreSQL.' });
              await refresh();
            }}>Gerar Relatório de Hoje</button>
          </div>
          {reports.map(r => (
            <pre key={asStr(r.id)} style={{ margin: 0, padding: '10px', borderRadius: '8px', background: isDark ? '#020617' : '#f1f5f9', fontSize: '0.72rem', color: textMain, overflowX: 'auto' }}>
              {JSON.stringify(r.summary_json, null, 2)}
            </pre>
          ))}
        </div>
      )}

      {tab === 'treasury' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button type="button" data-testid="bi-treasury-gen-btn" style={{ ...btnPrimary, alignSelf: 'flex-start' }} onClick={async () => {
            await apiClient.generateTreasuryForecast({
              horizonDays: 30,
              scenario: 'BASE',
              openingBalanceCentimos: 50000000,
              expectedInflows: [{ dayOffset: 10, label: 'Recebimento clientes', amountCentimos: 40000000 }],
              expectedOutflows: [{ dayOffset: 20, label: 'Salários e fornecedores', amountCentimos: 120000000 }]
            });
            setNotice({ kind: 'ok', text: 'Previsão de tesouraria gerada (AOA).' });
            await refresh();
          }}>Simular Previsão 30 Dias (BASE)</button>
          {forecasts.map(f => (
            <div key={asStr(f.id)} style={{ padding: '10px', borderTop: `1px solid ${borderCol}`, fontSize: '0.8rem', color: textSub }}>
              <b style={{ color: textMain }}>{asStr(f.scenario)} · {asStr(f.horizon_days)}d</b> — Ruptura: {asStr(f.shortfall_date, 'Nenhuma')} · Défice: {(Number(f.deficit_centimos || 0) / 100).toFixed(2)} Kz
            </div>
          ))}
        </div>
      )}

      {tab === 'waste' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
          <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Oportunidades de Poupança ({waste.length})</div>
          {waste.map(w => <div key={asStr(w.id)} style={{ padding: '8px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem', color: textSub }}><b style={{ color: textMain }}>{asStr(w.category)}</b> — {asStr(w.description)} ({asStr(w.savings_stage)})</div>)}
        </div>
      )}

      {tab === 'anomalies' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '6px' }}>Anomalias (M29 · {anomalies.length})</div>
            <div style={{ fontSize: '0.72rem', color: '#fbbf24', marginBottom: '6px' }}>Alertas não constituem fraude comprovada.</div>
            {anomalies.map(a => <div key={asStr(a.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem', color: textSub }}><b style={{ color: textMain }}>{asStr(a.severity)}</b> — {asStr(a.reason)} ({asStr(a.investigation_status)})</div>)}
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '6px' }}>Oportunidades (M30 · {opportunities.length})</div>
            {opportunities.map(o => <div key={asStr(o.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem', color: textSub }}><b style={{ color: textMain }}>{asStr(o.title)}</b> — fonte: {asStr(o.grounded_source_ref)}</div>)}
          </div>
        </div>
      )}

      {tab === 'simulator' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button type="button" style={{ ...btnPrimary, alignSelf: 'flex-start' }} onClick={async () => {
            await apiClient.runDecisionSimulation({
              name: 'Cenário Preço +10%', priceUnit: 11000, quantity: 500, variableCostUnit: 6000, fixedCosts: 1200000, salaries: 800000
            });
            setNotice({ kind: 'ok', text: 'Simulação guardada sem alterar livros oficiais.' });
            await refresh();
          }}>Executar Simulação Isolada</button>
          {simulations.map(s => (
            <pre key={asStr(s.id)} style={{ margin: 0, padding: '8px', borderRadius: '8px', background: isDark ? '#020617' : '#f1f5f9', fontSize: '0.72rem', color: textMain, overflowX: 'auto' }}>
              {asStr(s.name)}: {JSON.stringify(s.impact_json)}
            </pre>
          ))}
        </div>
      )}

      {tab === 'proactive' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
          <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Regras ({rules.length}) & Eventos Agrupados ({events.length})</div>
          {events.map(ev => <div key={asStr(ev.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem', color: textSub }}><b style={{ color: textMain }}>{asStr(ev.event_type)}</b> ×{asStr(ev.occurrences_count)} — {asStr(ev.summary)}</div>)}
        </div>
      )}

      {tab === 'performance' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Snapshots Desempenho & ROI (M33–M39 · {snapshots.length})</div>
            {snapshots.map(s => <div key={asStr(s.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.75rem', color: textSub }}><b style={{ color: textMain }}>{asStr(s.role_key)}</b> ({asStr(s.benefit_classification)}) — {JSON.stringify(s.metrics_json)}</div>)}
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Planos de Melhoria (M40 · {plans.length})</div>
            {plans.map(p => <div key={asStr(p.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.77rem', color: textSub }}><b style={{ color: textMain }}>{asStr(p.role_key)}</b> · {asStr(p.status)}</div>)}
          </div>
        </div>
      )}
    </div>
  );
};
