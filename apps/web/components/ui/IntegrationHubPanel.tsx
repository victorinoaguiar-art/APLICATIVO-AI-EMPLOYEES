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
  BLOQUEADA_POR_DEPENDENCIA_EXTERNA: '#ef4444',
  N3: '#10b981',
  N2: '#3b82f6',
  N1: '#f59e0b',
  N0: '#64748b'
};

type HubTab = 'connectors' | 'universal' | 'contaai' | 'primavera' | 'agent' | 'erp' | 'banking' | 'conflicts';

export function IntegrationHubPanel({ isDark }: Props) {
  const [connectors, setConnectors] = useState<Array<Record<string, unknown>>>([]);
  const [conflicts, setConflicts] = useState<Array<Record<string, unknown>>>([]);
  const [proposals, setProposals] = useState<Array<Record<string, unknown>>>([]);
  const [statements, setStatements] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [catalogTotal, setCatalogTotal] = useState<number>(0);
  const [catalogItems, setCatalogItems] = useState<Array<Record<string, unknown>>>([]);
  const [catQuery, setCatQuery] = useState<string>('');
  const [catCategory, setCatCategory] = useState<string>('');
  const [contaAccounts, setContaAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [contaEntries, setContaEntries] = useState<Array<Record<string, unknown>>>([]);
  const [contaReport, setContaReport] = useState<Record<string, unknown> | null>(null);
  const [primFamilies, setPrimFamilies] = useState<Array<Record<string, unknown>>>([]);
  const [primVersion, setPrimVersion] = useState<string>('V10.0');
  const [primDiscovered, setPrimDiscovered] = useState<Record<string, unknown> | null>(null);
  const [agents, setAgents] = useState<Array<Record<string, unknown>>>([]);
  const [agentName, setAgentName] = useState<string>('Agente ERP Luanda');
  const [bankFormat, setBankFormat] = useState<'CSV' | 'OFX' | 'MT940' | 'CAMT.053'>('CSV');
  const [tab, setTab] = useState<HubTab>('connectors');
  const [msg, setMsg] = useState<string>('');
  const [csvText, setCsvText] = useState<string>('Data;Descricao;Valor;Ref\n2026-12-10;Recebimento Cliente FT-101;450000,00;FT-101\n2026-12-11;Pagamento Fornecedor ENDE;-120000,00;ENDE-09');
  const [loading, setLoading] = useState<boolean>(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [c, cf, pr, bk, cat, pf] = await Promise.all([
        apiClient.listIntegrationConnectors(),
        apiClient.listIntegrationConflicts(),
        apiClient.listErpProposals(),
        apiClient.listBankData(),
        apiClient.getUniversalCatalog({ q: catQuery || undefined, category: catCategory || undefined }),
        apiClient.listPrimaveraFamilies()
      ]);
      setConnectors(c.connectors || []);
      setConflicts(cf.conflicts || []);
      setProposals(pr.proposals || []);
      setStatements(bk.statements || []);
      setOrders(bk.paymentOrders || []);
      setCatalogTotal(cat.totalCatalog || 0);
      setCatalogItems(cat.items || []);
      setPrimFamilies(pf.families || []);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao carregar Centro Universal de Integrações.');
    } finally {
      setLoading(false);
    }
  }, [catQuery, catCategory]);

  const loadContaAi = useCallback(async () => {
    try {
      const [a, e, r] = await Promise.all([
        apiClient.listContaAiAccounts(),
        apiClient.listContaAiEntries(),
        apiClient.getContaAiReports()
      ]);
      setContaAccounts(a.accounts || []);
      setContaEntries(e.entries || []);
      setContaReport(r);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Erro ao carregar ContaAI.');
    }
  }, []);

  const loadAgents = useCallback(async () => {
    try {
      const ag = await apiClient.listLocalAgents();
      setAgents(ag.agents || []);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Erro ao carregar agentes locais.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === 'contaai') void loadContaAi();
    if (tab === 'agent') void loadAgents();
  }, [tab, loadContaAi, loadAgents]);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  const border = isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';
  const inputStyle: React.CSSProperties = { padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain, fontSize: '0.8rem' };

  const handleSync = async (key: string) => {
    try {
      await apiClient.syncConnector(key, { syncMode: 'INCREMENTAL', items: [] });
      setMsg(`Sincronização em modo de teste concluída para ${key}.`);
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao sincronizar.');
    }
  };

  const handleInstall = async (productKey: string) => {
    try {
      await apiClient.installUniversalConnector(productKey);
      setMsg(`Conector '${productKey}' instalado no tenant actual.`);
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao instalar conector.');
    }
  };

  const handleTestUniversal = async (productKey: string) => {
    try {
      const r = await apiClient.testUniversalConnector(productKey);
      setMsg(String(r.message || `Teste local OK para ${productKey}.`));
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao testar conector.');
    }
  };

  const handleProposeContaAi = async () => {
    try {
      await apiClient.proposeContaAiEntry({
        sourceDocRef: `FT-UI-${Date.now().toString().slice(-5)}`,
        journalCode: 'VENDAS',
        periodLabel: '2026-12',
        description: 'Venda de serviços Luanda (AOA)',
        lines: [
          { accountCode: '31.1', debitCentimos: 50000000, creditCentimos: 0 },
          { accountCode: '62.1', debitCentimos: 0, creditCentimos: 50000000 }
        ]
      });
      setMsg('Proposta equilibrada (500 000,00 Kz) criada no ContaAI — aguarda aprovação humana distinta.');
      await loadContaAi();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao propor lançamento ContaAI.');
    }
  };

  const handleDiscoverPrimavera = async () => {
    try {
      const r = await apiClient.discoverPrimavera({ version: primVersion, hasSdk: true, hasWebApi: primVersion.includes('10'), hasLocalAgent: true });
      setPrimDiscovered(r);
      setMsg(`Descoberta concluída para Primavera ${primVersion}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro na descoberta Primavera.');
    }
  };

  const handleRegisterAgent = async () => {
    try {
      const r = await apiClient.registerLocalAgent({
        agentName,
        hostLabel: 'SRV-ERP-AO',
        targetProductKey: 'cegid_primavera_v10',
        targetVersion: 'V10.0',
        allowedOperations: ['read_trial_balance', 'export_saft_ao']
      });
      setMsg(`Agente registado (${String((r.agent as Record<string, unknown>)?.id)}). Token único gerado (servidor guarda apenas SHA-256).`);
      await loadAgents();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao registar agente.');
    }
  };

  const handleImportBank = async () => {
    try {
      await apiClient.importBankStatement({
        bankCode: 'BAI',
        accountLabel: 'Conta Principal AOA (Teste)',
        sourceFormat: bankFormat,
        fileName: `extracto_ui_teste.${bankFormat.toLowerCase()}`,
        rawContent: csvText,
        documentRefs: ['FT-101']
      });
      setMsg(`Extracto ${bankFormat} importado e reconciliado com sucesso (modo teste).`);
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

  const tabs: Array<[HubTab, string]> = [
    ['connectors', `Conectores (${connectors.length})`],
    ['universal', `Catálogo Universal (${catalogTotal})`],
    ['contaai', 'ContaAI (P0)'],
    ['primavera', `Primavera (${primFamilies.length})`],
    ['agent', `Agente Local (${agents.length})`],
    ['erp', `Propostas ERP (${proposals.length})`],
    ['banking', `Bancos & Ordens (${orders.length})`],
    ['conflicts', `Conflitos (${conflicts.length})`]
  ];

  return (
    <section data-testid="integration-hub-panel" style={{ width: '100%', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.25rem', color: textMain }}>Centro Universal de Integrações Empresariais (M49–M54 / AE-C02)</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: textSub }}>
            Ecossistema próprio (ContaAI, Marvine, KwanzaControl), Primavera multiversão (V6–V10/Cloud), 135+ programas, agente local seguro e bancos Angola (CSV/OFX/MT940/CAMT.053).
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
        {tabs.map(([t, label]) => (
          <button
            key={t}
            data-testid={`hub-tab-${t}`}
            onClick={() => setTab(t)}
            style={{
              padding: '8px 12px', borderRadius: '8px', border, cursor: 'pointer', fontWeight: 700, fontSize: '0.78rem',
              background: tab === t ? '#2563eb' : cardBg, color: tab === t ? '#fff' : textMain
            }}
          >
            {label}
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

      {tab === 'universal' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <input value={catQuery} onChange={e => setCatQuery(e.target.value)} placeholder="Pesquisar programa ou fabricante..." style={{ ...inputStyle, flex: 1, minWidth: '200px' }} />
            <select value={catCategory} onChange={e => setCatCategory(e.target.value)} style={inputStyle}>
              <option value="">Todas as categorias</option>
              <option value="ECOSYSTEM_OWN">Ecossistema Próprio</option>
              <option value="ERP_ACCOUNTING">ERP & Contabilidade</option>
              <option value="FINANCE_BI_OCR">Finanças & BI</option>
              <option value="DATABASES">Bases de Dados</option>
              <option value="BANKING_PAYMENTS">Bancos & Pagamentos</option>
              <option value="PUBLIC_PORTALS_AO">Portais Angola</option>
              <option value="HR_PAYROLL">RH & Salários</option>
              <option value="PRODUCTIVITY_CLOUD">Microsoft / Google</option>
              <option value="COMMS_CRM_PM_ECOM_AUTO">Comunicação & CRM</option>
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '10px', maxHeight: '520px', overflowY: 'auto' }}>
            {catalogItems.slice(0, 60).map(it => {
              const lvl = String(it.validationLevel || 'N0');
              const inst = it.installation as Record<string, unknown> | null;
              return (
                <div key={String(it.productKey)} style={{ border, borderRadius: '8px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                    <strong style={{ color: textMain, fontSize: '0.82rem' }}>{String(it.name)}</strong>
                    <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '2px 6px', borderRadius: '999px', background: BADGE_COLOR[lvl] || '#64748b', color: '#fff' }}>{lvl}</span>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: textSub }}>{String(it.vendor)} · {String(it.priority)} · {String(it.category)}</div>
                  <div style={{ display: 'flex', gap: '6px', marginTop: 'auto' }}>
                    <button onClick={() => void handleInstall(String(it.productKey))} style={{ padding: '4px 8px', borderRadius: '5px', border: 'none', background: inst ? '#059669' : '#2563eb', color: '#fff', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                      {inst ? 'Instalado' : 'Instalar'}
                    </button>
                    {inst && (
                      <button onClick={() => void handleTestUniversal(String(it.productKey))} style={{ padding: '4px 8px', borderRadius: '5px', border, background: 'transparent', color: textMain, fontSize: '0.72rem', cursor: 'pointer' }}>
                        Testar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'contaai' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <strong style={{ color: textMain }}>ContaAI — Integração Prioritária P0 (PGC Angola / AOA)</strong>
            <button onClick={() => void handleProposeContaAi()} style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
              Propor Lançamento Equilibrado (500 000 Kz)
            </button>
          </div>
          <div style={{ fontSize: '0.8rem', color: textSub }}>
            Contas PGC: {contaAccounts.length} · Propostas/Lançamentos: {contaEntries.length} · Balancete equilibrado: {contaReport ? (contaReport.balanced ? 'Sim' : 'Não') : '—'}
          </div>
          {contaEntries.slice(0, 8).map(en => (
            <div key={String(en.id)} style={{ borderTop: border, paddingTop: '8px', fontSize: '0.78rem', color: textMain }}>
              <strong>{String(en.source_doc_ref)}</strong> ({String(en.period_label)}) — {String(en.description)} · <code>{String(en.status)}</code>
            </div>
          ))}
        </div>
      )}

      {tab === 'primavera' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <strong style={{ color: textMain }}>Primavera Multiversão & Cegid (V6, V7, V8, V9, V10, Cloud)</strong>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select value={primVersion} onChange={e => setPrimVersion(e.target.value)} style={inputStyle}>
              <option value="V6.x">Primavera V6</option>
              <option value="V7.5">Primavera V7</option>
              <option value="V8.15">Primavera V8</option>
              <option value="V9.25">Primavera V9</option>
              <option value="V10.0">Primavera V10</option>
              <option value="Cegid Cloud">Cegid Primavera Cloud</option>
            </select>
            <button onClick={() => void handleDiscoverPrimavera()} style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
              Descobrir Capacidades
            </button>
          </div>
          {primDiscovered && (
            <div style={{ fontSize: '0.78rem', color: textSub, border, borderRadius: '8px', padding: '10px' }}>
              Família: <strong>{String(primDiscovered.familyLabel)}</strong> · Modo: <code>{String(primDiscovered.integrationMode)}</code> · Nível: <code>{String(primDiscovered.validationLevel)}</code>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '8px' }}>
            {primFamilies.map(f => (
              <div key={String(f.familyKey)} style={{ border, borderRadius: '8px', padding: '10px', fontSize: '0.76rem', color: textMain }}>
                <strong>{String(f.label)}</strong>
                <div style={{ color: textSub }}>{String(f.editionNotes)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'agent' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <strong style={{ color: textMain }}>Agente Local Seguro (Sem execução arbitrária de shell / Token SHA-256)</strong>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input value={agentName} onChange={e => setAgentName(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
            <button onClick={() => void handleRegisterAgent()} style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', background: '#7c3aed', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
              Registar Agente Local
            </button>
          </div>
          {agents.map(ag => (
            <div key={String(ag.id)} style={{ borderTop: border, paddingTop: '8px', fontSize: '0.78rem', color: textMain }}>
              <strong>{String(ag.agent_name)}</strong> ({String(ag.target_product_key)} {String(ag.target_version)}) — <code>{String(ag.status)}</code>
            </div>
          ))}
        </div>
      )}

      {tab === 'erp' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px', overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <strong style={{ color: textMain }}>Propostas ERP em Staging (Primavera / Marvine / KwanzaControl / ContaAI)</strong>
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
            <strong style={{ color: textMain, display: 'block', marginBottom: '8px' }}>Importação de Extracto Bancário CSV / OFX / MT940 / CAMT.053 (Adaptador de Testes)</strong>
            <select value={bankFormat} onChange={e => setBankFormat(e.target.value as 'CSV' | 'OFX' | 'MT940' | 'CAMT.053')} style={{ ...inputStyle, marginBottom: '8px' }}>
              <option value="CSV">CSV</option>
              <option value="OFX">OFX</option>
              <option value="MT940">SWIFT MT940</option>
              <option value="CAMT.053">ISO 20022 CAMT.053</option>
            </select>
            <textarea
              value={csvText}
              onChange={e => setCsvText(e.target.value)}
              rows={3}
              style={{ width: '100%', boxSizing: 'border-box', borderRadius: '8px', border, padding: '8px', background: isDark ? '#0f172a' : '#f8fafc', color: textMain, fontSize: '0.78rem', marginBottom: '8px' }}
            />
            <button onClick={() => void handleImportBank()} style={{ padding: '7px 12px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
              Importar & Reconciliar Extracto ({bankFormat})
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
