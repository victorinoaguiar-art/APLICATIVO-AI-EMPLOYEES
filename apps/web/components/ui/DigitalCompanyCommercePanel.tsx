'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../lib/apiClient';

interface Props {
  isDark: boolean;
}

function fmtKz(val: number): string {
  return `${Math.round(val).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Kz`;
}

export function DigitalCompanyCommercePanel({ isDark }: Props) {
  const [packages, setPackages] = useState<Array<Record<string, unknown>>>([]);
  const [blueprints, setBlueprints] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [companyName, setCompanyName] = useState<string>('Empresa Digital Exemplo');
  const [sectorKey, setSectorKey] = useState<string>('gabinete_contabilidade');
  const [tier, setTier] = useState<'ESSENCIAL' | 'PROFISSIONAL' | 'EMPRESARIAL'>('PROFISSIONAL');
  const [msg, setMsg] = useState<string>('');

  const loadAll = useCallback(async () => {
    try {
      const [pk, bp, pl, mt] = await Promise.all([
        apiClient.listTwentySectorPackages(),
        apiClient.listDigitalCompanyBlueprints(),
        apiClient.listCommercialPlans(),
        apiClient.getCommercialMetrics()
      ]);
      setPackages(pk.packages || []);
      setBlueprints(bp.blueprints || []);
      setPlans(pl.plans || []);
      setMetrics(mt);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao carregar dados comerciais.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  const border = isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';

  const handleCreateBlueprint = async () => {
    try {
      await apiClient.createDigitalCompanyBlueprint({
        companyName,
        sectorKey,
        activity: 'Operação empresarial assistida',
        sizeTier: 'PME',
        employeesCount: 15,
        annualTurnoverCentimos: 12000000000,
        selectedTier: tier
      });
      setMsg('Proposta de Empresa Digital criada (sem contratação automática de serviços pagos).');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao criar empresa digital.');
    }
  };

  const projections = Array.isArray((metrics as { projections?: unknown[] } | null)?.projections)
    ? ((metrics as { projections: Array<Record<string, unknown>> }).projections)
    : [];

  return (
    <section data-testid="digital-company-commerce-panel" style={{ width: '100%', minWidth: 0 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: '1.25rem', color: textMain }}>Criar Empresa Digital, Planos & Indicadores AOA (M60 / §17–§19)</h2>
      <p style={{ margin: '0 0 14px', fontSize: '0.82rem', color: textSub }}>
        20 pacotes sectoriais angolanos, 6 níveis de planos parametrizáveis e projecções separadas de dados reais.
      </p>

      {msg && <div style={{ padding: '10px 14px', borderRadius: '8px', background: isDark ? 'rgba(30,64,175,0.28)' : '#dbeafe', color: textMain, marginBottom: '12px', fontSize: '0.82rem', border }}>{msg}</div>}

      <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', marginBottom: '14px' }}>
        <strong style={{ color: textMain, display: 'block', marginBottom: '8px' }}>Assistente “Criar a Minha Empresa Digital” (M60)</strong>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
          <input value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="Nome da empresa" style={{ flex: 1, minWidth: '160px', padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain }} />
          <select value={sectorKey} onChange={e => setSectorKey(e.target.value)} style={{ padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain, maxWidth: '240px' }}>
            {packages.map(p => <option key={String(p.sectorKey)} value={String(p.sectorKey)}>{String(p.name)}</option>)}
          </select>
          <select value={tier} onChange={e => setTier(e.target.value as 'ESSENCIAL' | 'PROFISSIONAL' | 'EMPRESARIAL')} style={{ padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain }}>
            <option value="ESSENCIAL">Essencial</option>
            <option value="PROFISSIONAL">Profissional</option>
            <option value="EMPRESARIAL">Empresarial</option>
          </select>
          <button onClick={() => void handleCreateBlueprint()} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Gerar Configuração</button>
        </div>
        <div style={{ fontSize: '0.78rem', color: textSub }}>
          Pacotes sectoriais disponíveis: {packages.length} · Blueprints gravados: {blueprints.length}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px', marginBottom: '14px' }}>
        {plans.map(pl => (
          <div key={String(pl.id)} style={{ background: cardBg, border, borderRadius: '10px', padding: '12px' }}>
            <strong style={{ color: textMain, fontSize: '0.88rem' }}>{String(pl.display_name)}</strong>
            <div style={{ color: '#38bdf8', fontWeight: 800, fontSize: '1rem', marginTop: '4px' }}>
              {fmtKz(Number(pl.base_price_centimos || 0) / 100)}/mês
            </div>
            <div style={{ color: textSub, fontSize: '0.72rem', marginTop: '4px' }}>
              Parâmetro editável (não é preço comercial final)
            </div>
          </div>
        ))}
      </div>

      <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', overflowX: 'auto' }}>
        <strong style={{ color: textMain, display: 'block', marginBottom: '6px' }}>Projecções de Escala (PROJECTION — nunca misturadas com receita real)</strong>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', color: textMain }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '6px' }}>Empresas</th>
              <th style={{ textAlign: 'right', padding: '6px' }}>MRR Simulado</th>
              <th style={{ textAlign: 'right', padding: '6px' }}>Custo Total Simulado</th>
              <th style={{ textAlign: 'right', padding: '6px' }}>Margem Contribuição</th>
              <th style={{ textAlign: 'right', padding: '6px' }}>Margem %</th>
            </tr>
          </thead>
          <tbody>
            {projections.map(row => (
              <tr key={String(row.companies)} style={{ borderTop: border }}>
                <td style={{ padding: '6px' }}>{String(row.companies)}</td>
                <td style={{ padding: '6px', textAlign: 'right' }}>{fmtKz(Number(row.mrrKz || 0))}</td>
                <td style={{ padding: '6px', textAlign: 'right' }}>{fmtKz(Number(row.totalMonthlyCostKz || 0))}</td>
                <td style={{ padding: '6px', textAlign: 'right' }}>{fmtKz(Number(row.monthlyContributionMarginKz || 0))}</td>
                <td style={{ padding: '6px', textAlign: 'right' }}>{String(row.grossMarginPct ?? 'N/D')}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
