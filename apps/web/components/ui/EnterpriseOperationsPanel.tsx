'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Workflow, Wrench, Mail, FileSpreadsheet, FileCheck2, FlaskConical,
  RefreshCw, Plus, Search, ShieldAlert
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

type OpsTab = 'processes' | 'tools' | 'channels' | 'docs' | 'forms' | 'sandbox';

interface EnterpriseOperationsPanelProps {
  isDark?: boolean;
}

function asStr(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v);
}

export const EnterpriseOperationsPanel: React.FC<EnterpriseOperationsPanelProps> = ({ isDark = true }) => {
  const [tab, setTab] = useState<OpsTab>('processes');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<Array<Record<string, unknown>>>([]);

  const [processes, setProcesses] = useState<Array<Record<string, unknown>>>([]);
  const [procObj, setProcObj] = useState('');
  const [tools, setTools] = useState<Array<Record<string, unknown>>>([]);
  const [emails, setEmails] = useState<Array<Record<string, unknown>>>([]);
  const [waMode, setWaMode] = useState('TEST_ADAPTER');
  const [waThreads, setWaThreads] = useState<Array<Record<string, unknown>>>([]);
  const [templates, setTemplates] = useState<string[]>([]);
  const [workbooks, setWorkbooks] = useState<Array<Record<string, unknown>>>([]);
  const [docs, setDocs] = useState<Array<Record<string, unknown>>>([]);
  const [forms, setForms] = useState<Array<Record<string, unknown>>>([]);
  const [portals, setPortals] = useState<Array<Record<string, unknown>>>([]);
  const [sandboxes, setSandboxes] = useState<Array<Record<string, unknown>>>([]);
  const [reversals, setReversals] = useState<Array<Record<string, unknown>>>([]);
  const [sbxName, setSbxName] = useState('');

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.78)' : '#ffffff';
  const borderCol = isDark ? 'rgba(148, 163, 184, 0.18)' : '#cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';
  const inputStyle: React.CSSProperties = {
    padding: '8px 10px', borderRadius: '8px', border: `1px solid ${borderCol}`,
    background: isDark ? '#0f172a' : '#f8fafc', color: textMain, fontSize: '0.82rem', width: '100%', minWidth: 0
  };
  const btnPrimary: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
    borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #2563eb, #0284c7)',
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
      if (tab === 'processes') {
        const r = await apiClient.listWorkProcesses();
        setProcesses(r.processes || []);
      } else if (tab === 'tools') {
        const r = await apiClient.listToolOperations();
        setTools(r.operations || []);
      } else if (tab === 'channels') {
        const [e, w] = await Promise.all([apiClient.listSmartEmails(), apiClient.listWhatsAppThreads()]);
        setEmails(e.emails || []);
        setWaMode(w.adapterMode || 'TEST_ADAPTER');
        setWaThreads(w.threads || []);
      } else if (tab === 'docs') {
        const [x, d] = await Promise.all([apiClient.listExcelWorkbooks(), apiClient.listEnterpriseDocuments()]);
        setTemplates(x.templates || []);
        setWorkbooks(x.workbooks || []);
        setDocs(d.documents || []);
      } else if (tab === 'forms') {
        const [f, p] = await Promise.all([apiClient.listEnterpriseForms(), apiClient.listPortalMonitors()]);
        setForms(f.forms || []);
        setPortals(p.portals || []);
      } else {
        const [s, rv] = await Promise.all([apiClient.listSimulationSandboxes(), apiClient.listOperationReversals()]);
        setSandboxes(s.sandboxes || []);
        setReversals(rv.reversals || []);
      }
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao carregar operações empresariais.' });
    } finally {
      setBusy(false);
    }
  }, [tab]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const tabs: Array<{ key: OpsTab; label: string; icon: React.ReactNode }> = [
    { key: 'processes', label: 'Processos & Retoma (M24)', icon: <Workflow size={14} /> },
    { key: 'tools', label: 'Ferramentas (M17)', icon: <Wrench size={14} /> },
    { key: 'channels', label: 'E-mails & WhatsApp (M18–M19)', icon: <Mail size={14} /> },
    { key: 'docs', label: 'Excel & Documentos (M20–M21)', icon: <FileSpreadsheet size={14} /> },
    { key: 'forms', label: 'Formulários & Portais (M22–M23)', icon: <FileCheck2 size={14} /> },
    { key: 'sandbox', label: 'Simulação & Reversão (M46–M47)', icon: <FlaskConical size={14} /> }
  ];

  return (
    <div data-testid="ae03-ops-panel" style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: textMain }}>
            Operações Empresariais, Canais & Documentos (M17–M24, M46–M47)
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: textSub }}>
            Execução durável com checkpoints, conectores autorizados, adaptadores oficiais de teste e protecção multiempresa (FORCE RLS).
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, background: 'rgba(245,158,11,0.16)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.4)' }}>
            ADAPTADORES DE TESTE (0,00 Kz)
          </span>
          <button type="button" style={btnGhost} onClick={() => { void refresh(); }} disabled={busy}>
            <RefreshCw size={14} /> {busy ? 'A actualizar...' : 'Actualizar'}
          </button>
        </div>
      </div>

      {/* Global Search (§23) */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <input data-testid="ae03-global-search" style={{ ...inputStyle, flex: '1 1 200px' }} placeholder="Pesquisa global (processo, documento, e-mail, anomalia)..." value={searchQ} onChange={e => setSearchQ(e.target.value)} />
        <button type="button" style={btnGhost} onClick={async () => {
          const r = await apiClient.enterpriseSearch(searchQ);
          setSearchResults(r.results || []);
        }}>
          <Search size={14} /> Pesquisar
        </button>
      </div>
      {searchResults.length > 0 && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '10px', padding: '10px', fontSize: '0.78rem', color: textSub }}>
          Resultados ({searchResults.length}): {searchResults.slice(0, 6).map(x => `${asStr(x.kind)}:${asStr(x.label)}`).join(' · ')}
        </div>
      )}

      {notice && (
        <div data-testid="ae03-ops-notice" style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 600, background: notice.kind === 'ok' ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)', border: `1px solid ${notice.kind === 'ok' ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`, color: notice.kind === 'ok' ? (isDark ? '#86efac' : '#15803d') : (isDark ? '#fca5a5' : '#b91c1c') }}>
          {notice.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button key={t.key} type="button" data-testid={`ops-tab-${t.key}`} onClick={() => { setNotice(null); setTab(t.key); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '9px', border: tab === t.key ? '1px solid #3b82f6' : `1px solid ${borderCol}`, background: tab === t.key ? (isDark ? 'rgba(37,99,235,0.22)' : '#dbeafe') : cardBg, color: tab === t.key ? (isDark ? '#93c5fd' : '#1d4ed8') : textMain, fontWeight: 700, fontSize: '0.77rem', cursor: 'pointer' }}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === 'processes' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input data-testid="ops-proc-objective" style={{ ...inputStyle, flex: '1 1 220px' }} placeholder="Objectivo do novo processo empresarial..." value={procObj} onChange={e => setProcObj(e.target.value)} />
            <button type="button" data-testid="ops-proc-create-btn" style={btnPrimary} onClick={async () => {
              if (!procObj.trim()) return;
              try {
                const created = await apiClient.createWorkProcess({
                  objective: procObj,
                  roleKey: 'accounting_assistant',
                  steps: [
                    { stepKey: 'VALIDAR_DADOS', title: 'Validar entradas e documentos', riskLevel: 'R1' },
                    { stepKey: 'CONSOLIDAR_MAPA', title: 'Consolidar mapa analítico', riskLevel: 'R2', hasSideEffect: true }
                  ]
                });
                await apiClient.executeWorkProcess(asStr(created.process.id));
                setProcObj('');
                setNotice({ kind: 'ok', text: 'Processo criado e executado com checkpoints persistidos.' });
                await refresh();
              } catch (err) {
                setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Erro no processo.' });
              }
            }}>
              <Plus size={14} /> Criar & Executar
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            {processes.map(p => (
              <div key={asStr(p.id)} style={{ padding: '10px', borderTop: `1px solid ${borderCol}`, fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ color: textMain, fontWeight: 600 }}>{asStr(p.objective)}</span>
                <span style={{ color: textSub }}>{asStr(p.execution_mode)} · <b>{asStr(p.status)}</b></span>
              </div>
            ))}
            {processes.length === 0 && <div style={{ fontSize: '0.8rem', color: textSub }}>Sem processos registados ainda.</div>}
          </div>
        </div>
      )}

      {tab === 'tools' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px', overflowX: 'auto' }}>
          <div style={{ fontWeight: 800, color: textMain, marginBottom: '10px' }}>Catálogo de Operações Autorizadas ({tools.length})</div>
          {tools.map(op => (
            <div key={asStr(op.id)} style={{ padding: '8px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div><b style={{ color: textMain }}>{asStr(op.operation_key)}</b> — {asStr(op.name)}</div>
              <div style={{ color: textSub }}>{asStr(op.risk_level)} · {asStr(op.approval_policy)}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'channels' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>E-mails Inteligentes (M18 · {emails.length})</div>
            <div style={{ fontSize: '0.73rem', color: '#fbbf24', display: 'flex', gap: '5px', alignItems: 'center', marginBottom: '8px' }}>
              <ShieldAlert size={13} /> Conteúdo externo marcado como não confiável.
            </div>
            {emails.map(em => (
              <div key={asStr(em.id)} style={{ padding: '8px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem' }}>
                <b style={{ color: textMain }}>{asStr(em.subject)}</b> · {asStr(em.category)} · {asStr(em.reply_status)}
              </div>
            ))}
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>WhatsApp Business (M19 · {waMode})</div>
            {waThreads.map(th => (
              <div key={asStr(th.id)} style={{ padding: '8px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem' }}>
                <b style={{ color: textMain }}>{asStr(th.contact_name)}</b> · {asStr(th.department)} · {asStr(th.status)}
              </div>
            ))}
            {waThreads.length === 0 && <div style={{ fontSize: '0.78rem', color: textSub }}>Sem conversas neste adaptador ({waMode}).</div>}
          </div>
        </div>
      )}

      {tab === 'docs' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Excel Avançado (M20 · {templates.length} modelos AO)</div>
            <div style={{ fontSize: '0.75rem', color: textSub }}>{templates.join(' · ')}</div>
            <div style={{ marginTop: '8px', fontSize: '0.78rem', color: textMain }}>Workbooks guardados: {workbooks.length}</div>
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Documentos em Lote (M21 · {docs.length})</div>
            {docs.map(d => (
              <div key={asStr(d.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.77rem' }}>
                <b style={{ color: textMain }}>{asStr(d.filename)}</b> · {asStr(d.doc_type)} · {asStr(d.status)}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'forms' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Formulários Configuráveis (M22 · {forms.length})</div>
            {forms.map(f => <div key={asStr(f.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem', color: textSub }}>{asStr(f.title)} — {asStr(f.submission_status)}</div>)}
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Portais Autorizados (M23 · {portals.length})</div>
            {portals.map(p => <div key={asStr(p.id)} style={{ padding: '6px 0', borderTop: `1px solid ${borderCol}`, fontSize: '0.78rem', color: textSub }}>{asStr(p.portal_name)} ({asStr(p.access_mode)})</div>)}
          </div>
        </div>
      )}

      {tab === 'sandbox' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Ambientes de Simulação (M46 · {sandboxes.length})</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input style={{ ...inputStyle, flex: 1 }} placeholder="Nome do sandbox" value={sbxName} onChange={e => setSbxName(e.target.value)} />
              <button type="button" style={btnPrimary} onClick={async () => {
                if (!sbxName.trim()) return;
                await apiClient.createSimulationSandbox({ name: sbxName });
                setSbxName('');
                await refresh();
              }}><Plus size={14} /> Criar</button>
            </div>
            {sandboxes.map(s => <div key={asStr(s.id)} style={{ fontSize: '0.78rem', color: textSub }}><b style={{ color: textMain }}>{asStr(s.name)}</b> · {asStr(s.environment_label)} · {asStr(s.status)}</div>)}
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Reversões & Estornos (M47 · {reversals.length})</div>
            {reversals.map(rv => <div key={asStr(rv.id)} style={{ fontSize: '0.78rem', color: textSub, borderTop: `1px solid ${borderCol}`, padding: '6px 0' }}><b style={{ color: textMain }}>{asStr(rv.compensation_type)}</b> · {asStr(rv.target_type)}:{asStr(rv.target_id)}</div>)}
          </div>
        </div>
      )}
    </div>
  );
};
