'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../lib/apiClient';

interface Props {
  isDark: boolean;
}

const BADGE_COLOR: Record<string, string> = {
  TESTADA_LOCALMENTE: '#10b981',
  ADAPTADOR_IMPLEMENTADO: '#3b82f6',
  INTERFACE_PREPARADA: '#f59e0b',
  BLOQUEADA_POR_DEPENDENCIA_EXTERNA: '#ef4444'
};

export function IntegrationHubPanel({ isDark }: Props) {
  const [connectors, setConnectors] = useState<Array<Record<string, unknown>>>([]);
  const [conflicts, setConflicts] = useState<Array<Record<string, unknown>>>([]);
  const [proposals, setProposals] = useState<Array<Record<string, unknown>>>([]);
  const [statements, setStatements] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [tab, setTab] = useState<'connectors' | 'erp' | 'banking' | 'conflicts'>('connectors');
  const [msg, setMsg] = useState<string>('');
  const [csvText, setCsvText] = useState<string>('Data;Descricao;Valor;Ref\n2026-12-10;Recebimento Cliente FT-101;450000,00;FT-101\n2026-12-11;Pagamento Fornecedor ENDE;-120000,00;ENDE-09');
  const [loading, setLoading] = useState<boolean>(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [c, cf, pr, bk] = await Promise.all([
        apiClient.listIntegrationConnectors(),
        apiClient.listIntegrationConflicts(),
        apiClient.listErpProposals(),
        apiClient.listBankData()
      ]);
      setConnectors(c.connectors || []);
      setConflicts(cf.conflicts || []);
      setProposals(pr.proposals || []);
      setStatements(bk.statements || []);
      setOrders(bk.paymentOrders || []);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao carregar Integration Hub.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  const border = isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';

  const handleSync = async (key: string) => {
    try {
      await apiClient.syncConnector(key, { syncMode: 'INCREMENTAL', items: [] });
      setMsg(`Sincronização em modo de teste concluída para ${key}.`);
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao sincronizar.');
    }
  };

  const handleImportCsv = async () => {
    try {
      await apiClient.importBankStatement({
        bankCode: 'BAI',
        accountLabel: 'Conta Principal AOA (Teste)',
        sourceFormat: 'CSV',
        fileName: 'extracto_ui_teste.csv',
        rawContent: csvText,
        documentRefs: ['FT-101']
      });
      setMsg('Extracto CSV importado e reconciliado com sucesso (modo teste).');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro na importação bancária.');
    }
  };

  const handleStageErp = async () => {
    try {
      await apiClient.stageErpProposal({
        erpKey: 'primavera_v10',
        proposalType: 'ACCOUNTING_ENTRY_PROPOSAL',
        sourceFormat: 'CSV',
        periodLabel: '2026-12',
        payload: { description: 'Lançamento de demonstração staging', amountKz: 250000 }
      });
      setMsg('Proposta ERP criada em staging (sem escrita em tabelas proprietárias nem publicação automática).');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao criar proposta ERP.');
    }
  };

  return (
    <section data-testid="integration-hub-panel" style={{ width: '100%', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.25rem', color: textMain }}>Integration Hub Empresarial (M49–M54)</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: textSub }}>
            Microsoft 365, Google Workspace, Primavera V10, Marvine Suite Fiscal, KwanzaControl ERP, 6 conectores futuros e Bancos (Angola / AOA).
          </p>
        </div>
        <button onClick={() => void loadAll()} style={{ padding: '8px 14px', borderRadius: '8px', border, background: '#1d4ed8', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
          {loading ? 'A actualizar...' : 'Actualizar'}
        </button>
      </div>

      {msg && (
        <div style={{ padding: '10px 14px', borderRadius: '8px', background: isDark ? 'rgba(30,64,175,0.28)' : '#dbeafe', color: textMain, marginBottom: '14px', fontSize: '0.82rem', border }}>
          {msg}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
        {(['connectors', 'erp', 'banking', 'conflicts'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              padding: '8px 14px', borderRadius: '8px', border, cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem',
              background: tab === t ? '#2563eb' : cardBg, color: tab === t ? '#fff' : textMain
            }}
          >
            {t === 'connectors' ? `Conectores (${connectors.length})` : t === 'erp' ? `Propostas ERP (${proposals.length})` : t === 'banking' ? `Bancos & Ordens (${orders.length})` : `Conflitos (${conflicts.length})`}
          </button>
        ))}
      </div>

      {tab === 'connectors' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px' }}>
          {connectors.map(c => {
            const cls = String(c.classification || 'INTERFACE_PREPARADA');
            const badge = BADGE_COLOR[cls] || '#64748b';
            return (
              <div key={String(c.connector_key)} style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <strong style={{ color: textMain, fontSize: '0.9rem' }}>{String(c.name)}</strong>
                  <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: badge, color: '#fff', whiteSpace: 'nowrap' }}>{cls}</span>
                </div>
                <div style={{ fontSize: '0.76rem', color: textSub }}>
                  Fornecedor: {String(c.provider)} · Auth: {String(c.auth_method)} · Credencial cifrada: {c.has_encrypted_credential ? 'Sim (AES-256-GCM)' : 'Pendente'}
                </div>
                <div style={{ fontSize: '0.74rem', color: textSub }}>{String(c.error_handling_note || '')}</div>
                <button
                  onClick={() => void handleSync(String(c.connector_key))}
                  style={{ marginTop: 'auto', padding: '6px 10px', borderRadius: '6px', border, background: isDark ? '#1e293b' : '#f1f5f9', color: textMain, fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  Testar Sincronização (Local)
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'erp' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <strong style={{ color: textMain }}>Propostas ERP em Staging (Primavera / Marvine / KwanzaControl)</strong>
            <button onClick={() => void handleStageErp()} style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
              Nova Proposta Primavera (Staging)
            </button>
          </div>
          {proposals.length === 0 ? <p style={{ color: textSub, fontSize: '0.82rem' }}>Sem propostas ERP registadas.</p> : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', color: textMain }}>
              <thead><tr><th style={{ textAlign: 'left', padding: '6px' }}>ID</th><th style={{ textAlign: 'left', padding: '6px' }}>ERP</th><th style={{ textAlign: 'left', padding: '6px' }}>Período</th><th style={{ textAlign: 'left', padding: '6px' }}>Estado</th></tr></thead>
              <tbody>{proposals.map(p => (
                <tr key={String(p.id)} style={{ borderTop: border }}><td style={{ padding: '6px' }}>{String(p.id)}</td><td style={{ padding: '6px' }}>{String(p.erp_key)}</td><td style={{ padding: '6px' }}>{String(p.period_label)}</td><td style={{ padding: '6px' }}>{String(p.status)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'banking' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
            <strong style={{ color: textMain, display: 'block', marginBottom: '8px' }}>Importação de Extracto Bancário CSV/OFX (Adaptador de Testes)</strong>
            <textarea
              value={csvText}
              onChange={e => setCsvText(e.target.value)}
              rows={3}
              style={{ width: '100%', boxSizing: 'border-box', borderRadius: '8px', border, padding: '8px', background: isDark ? '#0f172a' : '#f8fafc', color: textMain, fontSize: '0.78rem', marginBottom: '8px' }}
            />
            <button onClick={() => void handleImportCsv()} style={{ padding: '7px 12px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
              Importar & Reconciliar Extracto (Teste)
            </button>
            <div style={{ marginTop: '10px', fontSize: '0.78rem', color: textSub }}>
              Extractos importados: {statements.length} · Ordens bancárias (TEST_FINANCIAL_ADAPTER): {orders.length}
            </div>
          </div>
        </div>
      )}

      {tab === 'conflicts' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', overflowX: 'auto' }}>
          <strong style={{ color: textMain, display: 'block', marginBottom: '8px' }}>Conflitos de Versões Humano vs Agente (M49 / M50)</strong>
          {conflicts.length === 0 ? <p style={{ color: textSub, fontSize: '0.82rem' }}>Sem conflitos abertos.</p> : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', color: textMain }}>
              <thead><tr><th style={{ textAlign: 'left', padding: '6px' }}>Recurso</th><th style={{ textAlign: 'left', padding: '6px' }}>Humano</th><th style={{ textAlign: 'left', padding: '6px' }}>Agente Base</th><th style={{ textAlign: 'left', padding: '6px' }}>Estado</th></tr></thead>
              <tbody>{conflicts.map(cf => (
                <tr key={String(cf.id)} style={{ borderTop: border }}><td style={{ padding: '6px' }}>{String(cf.resource_name)}</td><td style={{ padding: '6px' }}>v{String(cf.human_version)}</td><td style={{ padding: '6px' }}>v{String(cf.agent_base_version)}</td><td style={{ padding: '6px' }}>{String(cf.conflict_status)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
