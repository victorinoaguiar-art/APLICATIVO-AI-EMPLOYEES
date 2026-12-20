'use client';

import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Globe, AlertTriangle, CheckCircle2, Lock, Plus } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { emitToast } from './ToastContext';

interface LastCheckRecord {
  status?: string;
  reason?: string;
  checkedAt?: string;
  indexedKnowledgeId?: string | null;
  monitorId?: string;
  sourceKey?: string;
  pageTitle?: string;
  checkedUrl?: string;
}

interface RegulatorySourceRow {
  key: string;
  name: string;
  url: string;
  description: string;
  lastCheck: LastCheckRecord | null;
}

interface GovConnectorRow {
  connectorId: string;
  name: string;
  hasAuth?: boolean;
  notes?: string;
}

export const PublicSourcesMonitorPanel: React.FC<{ isDark: boolean; onIndexed?: () => void }> = ({ isDark, onIndexed }) => {
  const [sources, setSources] = useState<RegulatorySourceRow[]>([]);
  const [alerts, setAlerts] = useState<LastCheckRecord[]>([]);
  const [connectors, setConnectors] = useState<GovConnectorRow[]>([]);
  const [indexAuto, setIndexAuto] = useState(true);
  const [syncingKey, setSyncingKey] = useState<string | null>(null);
  const [bulSource, setBulSource] = useState('AGT');
  const [bulTitle, setBulTitle] = useState('');
  const [bulContent, setBulContent] = useState('');
  const [savingBul, setSavingBul] = useState(false);

  const load = () => {
    if (!apiClient.getToken()) return;
    apiClient.listRegulatorySources()
      .then(res => {
        setSources((res.sources || []) as unknown as RegulatorySourceRow[]);
        setAlerts((res.alerts || []) as unknown as LastCheckRecord[]);
        setConnectors((res.officialConnectors || []) as unknown as GovConnectorRow[]);
      })
      .catch(() => { /* ignora se offline */ });
  };

  useEffect(() => {
    load();
  }, []);

  const handleSync = async (sourceKey?: string) => {
    if (!apiClient.getToken()) {
      emitToast({ title: 'Inicie sessão para sincronizar fontes públicas.', variant: 'warning' });
      return;
    }
    setSyncingKey(sourceKey || 'ALL');
    try {
      const res = await apiClient.syncRegulatorySources({
        ...(sourceKey ? { sourceKey } : {}),
        indexIntoKnowledge: indexAuto,
        timeoutMs: 6000
      });
      emitToast({
        title: `Sincronização concluída (${res.count} fonte(s))`,
        description: `${res.changedCount} alteração(ões) detectada(s) · ${res.unreachableCount} inacessível(is)/protegida(s)`,
        variant: res.changedCount > 0 ? 'success' : 'info'
      });
      load();
      if (res.changedCount > 0) onIndexed?.();
    } catch (err) {
      emitToast({ title: 'Erro ao sincronizar fontes', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setSyncingKey(null);
    }
  };

  const handleSaveBulletin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulTitle.trim() || !bulContent.trim() || !apiClient.getToken()) return;
    setSavingBul(true);
    try {
      const res = await apiClient.indexPublicBulletin({
        sourceKey: bulSource,
        title: bulTitle.trim(),
        content: bulContent.trim()
      });
      emitToast({ title: 'Comunicado indexado em KNO-01', description: `${res.knowledgeId} · SHA-256 gravado`, variant: 'success' });
      setBulTitle('');
      setBulContent('');
      onIndexed?.();
    } catch (err) {
      emitToast({ title: 'Erro ao indexar comunicado', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setSavingBul(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    padding: '14px',
    borderRadius: '10px',
    background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc',
    border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#334155', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Globe size={15} color="#38bdf8" />
          <strong>Monitor Automático de Fontes Públicas Oficiais</strong> (somente leitura pública — nunca entra em áreas privadas nem contorna CAPTCHA)
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.73rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={indexAuto} onChange={e => setIndexAuto(e.target.checked)} />
            Indexar novidades em KNO-01
          </label>
          <button
            type="button"
            disabled={syncingKey !== null}
            onClick={() => { void handleSync(); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
          >
            <RefreshCw size={13} /> {syncingKey === 'ALL' ? 'A verificar...' : 'Sincronizar Todas (Público)'}
          </button>
        </div>
      </div>

      {/* CARDS DAS 5 FONTES OFICIAIS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '12px' }}>
        {sources.map(s => {
          const last = s.lastCheck;
          const status = last?.status || 'AGUARDA_VERIFICACAO';
          const badgeColor =
            status === 'CHANGED' ? '#38bdf8' :
            status === 'UNCHANGED' ? '#4ade80' :
            status === 'BLOCKED_OR_UNREACHABLE' ? '#fbbf24' : '#94a3b8';
          return (
            <div key={s.key} style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>{s.name}</div>
                  <div style={{ fontSize: '0.7rem', color: '#38bdf8' }}>{s.url}</div>
                </div>
                <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: `${badgeColor}22`, color: badgeColor, whiteSpace: 'nowrap' }}>
                  {status === 'CHANGED' ? 'ALTERAÇÃO' : status === 'UNCHANGED' ? 'SEM ALTERAÇÃO' : status === 'BLOCKED_OR_UNREACHABLE' ? 'INACESSÍVEL' : 'PENDENTE'}
                </span>
              </div>
              <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#475569' }}>{s.description}</div>
              {last?.reason && (
                <div style={{ fontSize: '0.68rem', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <AlertTriangle size={12} /> {last.reason}
                </div>
              )}
              {last?.checkedAt && (
                <div style={{ fontSize: '0.67rem', color: isDark ? '#64748b' : '#64748b' }}>
                  Última consulta: {new Date(last.checkedAt).toLocaleString('pt-PT')} {last.indexedKnowledgeId ? `· Indexado: ${last.indexedKnowledgeId}` : ''}
                </div>
              )}
              <button
                type="button"
                disabled={syncingKey !== null}
                onClick={() => { void handleSync(s.key); }}
                style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '6px', border: isDark ? '1px solid rgba(56,189,248,0.4)' : '1px solid #93c5fd', background: 'transparent', color: isDark ? '#7dd3fc' : '#1d4ed8', fontSize: '0.71rem', fontWeight: 700, cursor: 'pointer' }}
              >
                <RefreshCw size={11} /> {syncingKey === s.key ? 'A consultar...' : 'Verificar agora'}
              </button>
            </div>
          );
        })}
      </div>

      {/* CONECTORES DE API OFICIAL (SOMENTE LEITURA / HITL) */}
      {connectors.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Lock size={14} color="#a78bfa" /> Conectores de API Oficial Governamental (Read-Only / HITL)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '10px' }}>
            {connectors.map(c => (
              <div key={c.connectorId} style={{ padding: '10px 12px', borderRadius: '8px', background: isDark ? 'rgba(30,41,59,0.55)' : '#ffffff', border: isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0', fontSize: '0.72rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{c.name}</strong>
                  <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '2px 6px', borderRadius: '5px', background: c.hasAuth ? 'rgba(34,197,94,0.18)' : 'rgba(148,163,184,0.18)', color: c.hasAuth ? '#4ade80' : '#94a3b8' }}>
                    {c.hasAuth ? 'CONFIGURADO' : 'AGUARDA CREDENCIAL OFICIAL'}
                  </span>
                </div>
                <div style={{ color: isDark ? '#94a3b8' : '#64748b' }}>ID: <code>{c.connectorId}</code> · Escrita automática: <strong>BLOQUEADA (HITL)</strong></div>
                <div style={{ fontSize: '0.67rem', color: isDark ? '#64748b' : '#475569' }}>{c.notes}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* REGISTO RÁPIDO DE COMUNICADO / DECRETO PÚBLICO EM KNO-01 */}
      <form onSubmit={handleSaveBulletin} style={cardStyle}>
        <div style={{ fontSize: '0.76rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Plus size={14} color="#4ade80" /> Indexar Comunicado / Decreto Público em KNO-01 (SHA-256)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '8px' }}>
          <select value={bulSource} onChange={e => setBulSource(e.target.value)} style={{ padding: '7px 9px', borderRadius: '7px', border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.74rem' }}>
            <option value="AGT">AGT</option>
            <option value="INSS">INSS</option>
            <option value="DIARIO_REPUBLICA">Diário da República</option>
            <option value="BNA">BNA</option>
            <option value="SNCP">SNCP</option>
          </select>
          <input value={bulTitle} onChange={e => setBulTitle(e.target.value)} placeholder="Título do decreto, instrutivo ou circular pública..." style={{ padding: '7px 10px', borderRadius: '7px', border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.74rem' }} />
        </div>
        <textarea rows={2} value={bulContent} onChange={e => setBulContent(e.target.value)} placeholder="Resumo ou texto oficial público para disponibilizar aos Funcionários de IA..." style={{ padding: '7px 10px', borderRadius: '7px', border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.74rem', fontFamily: 'inherit' }} />
        <button type="submit" disabled={savingBul || !bulTitle.trim() || !bulContent.trim()} style={{ alignSelf: 'flex-start', padding: '6px 12px', borderRadius: '7px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer' }}>
          {savingBul ? 'A indexar...' : 'Gravar em KNO-01'}
        </button>
      </form>

      {alerts.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={14} color="#38bdf8" /> Últimas Alterações Detectadas ({alerts.length})
          </div>
          {alerts.slice(0, 5).map(a => (
            <div key={a.monitorId} style={{ fontSize: '0.72rem', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span><CheckCircle2 size={11} color="#4ade80" style={{ display: 'inline', marginRight: '4px' }} /><strong>{a.sourceKey}</strong> — {a.pageTitle || a.checkedUrl}</span>
              <span style={{ color: '#94a3b8' }}>{a.checkedAt ? new Date(a.checkedAt).toLocaleDateString('pt-PT') : '—'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
