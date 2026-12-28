'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Network,
  Users,
  GitMerge,
  CalendarClock,
  ShieldCheck,
  Repeat,
  RefreshCw,
  Plus,
  Download,
  AlertTriangle
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

type OrgTab = 'orgchart' | 'director' | 'teams' | 'meetings' | 'reviews' | 'substitutions';

interface OrgChartAndTeamsPanelProps {
  isDark?: boolean;
}

function asStr(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v);
}

export const OrgChartAndTeamsPanel: React.FC<OrgChartAndTeamsPanelProps> = ({ isDark = true }) => {
  const [tab, setTab] = useState<OrgTab>('orgchart');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [nodes, setNodes] = useState<Array<Record<string, unknown>>>([]);
  const [nodeSearch, setNodeSearch] = useState('');
  const [nodeName, setNodeName] = useState('');
  const [nodeType, setNodeType] = useState('DEPARTMENT');
  const [parentNodeId, setParentNodeId] = useState('');

  const [delegations, setDelegations] = useState<Array<Record<string, unknown>>>([]);
  const [dirObjective, setDirObjective] = useState('Analisar os dossiers empresariais e consolidar prioridades executivas.');
  const [dirSummary, setDirSummary] = useState('');

  const [teams, setTeams] = useState<Array<Record<string, unknown>>>([]);
  const [teamName, setTeamName] = useState('');
  const [teamObj, setTeamObj] = useState('');

  const [meetings, setMeetings] = useState<Array<Record<string, unknown>>>([]);
  const [mtgTopic, setMtgTopic] = useState('');

  const [reviews, setReviews] = useState<Array<Record<string, unknown>>>([]);
  const [conflicts, setConflicts] = useState<Array<Record<string, unknown>>>([]);

  const [substitutions, setSubstitutions] = useState<Array<Record<string, unknown>>>([]);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.78)' : '#ffffff';
  const borderCol = isDark ? 'rgba(148, 163, 184, 0.18)' : '#cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';
  const inputStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: '8px',
    border: `1px solid ${borderCol}`,
    background: isDark ? '#0f172a' : '#f8fafc',
    color: textMain,
    fontSize: '0.82rem',
    width: '100%'
  };
  const btnPrimary: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '8px 14px',
    borderRadius: '8px',
    border: 'none',
    background: 'linear-gradient(135deg, #0ea5e9, #4f46e5)',
    color: '#ffffff',
    fontWeight: 700,
    fontSize: '0.8rem',
    cursor: 'pointer'
  };
  const btnGhost: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    padding: '6px 10px',
    borderRadius: '7px',
    border: `1px solid ${borderCol}`,
    background: 'transparent',
    color: textMain,
    fontWeight: 600,
    fontSize: '0.76rem',
    cursor: 'pointer'
  };

  const refreshTab = useCallback(async () => {
    setBusy(true);
    try {
      if (tab === 'orgchart') {
        const res = await apiClient.listOrgChart(nodeSearch || undefined);
        setNodes(res.nodes || []);
      } else if (tab === 'director') {
        const res = await apiClient.listDelegations();
        setDelegations(res.delegations || []);
      } else if (tab === 'teams') {
        const res = await apiClient.listDigitalTeams();
        setTeams(res.teams || []);
      } else if (tab === 'meetings') {
        const res = await apiClient.listAgentMeetings();
        setMeetings(res.meetings || []);
      } else if (tab === 'reviews') {
        const [rRes, cRes] = await Promise.all([apiClient.listIndependentReviews(), apiClient.listConflicts()]);
        setReviews(rRes.reviews || []);
        setConflicts(cRes.conflicts || []);
      } else {
        const res = await apiClient.listSubstitutions();
        setSubstitutions(res.substitutions || []);
      }
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao carregar organização digital.' });
    } finally {
      setBusy(false);
    }
  }, [tab, nodeSearch]);

  useEffect(() => {
    void refreshTab();
  }, [refreshTab]);

  const tabs: Array<{ key: OrgTab; label: string; icon: React.ReactNode }> = [
    { key: 'orgchart', label: 'Organograma (M09)', icon: <Network size={15} /> },
    { key: 'director', label: 'Director-Geral & Delegação (M10–M11)', icon: <GitMerge size={15} /> },
    { key: 'teams', label: 'Equipas Digitais (M12)', icon: <Users size={15} /> },
    { key: 'meetings', label: 'Reuniões & Actas (M13)', icon: <CalendarClock size={15} /> },
    { key: 'reviews', label: 'Revisão & Conflitos (M14–M15)', icon: <ShieldCheck size={15} /> },
    { key: 'substitutions', label: 'Substituições (M16)', icon: <Repeat size={15} /> }
  ];

  return (
    <div data-testid="ae02-org-teams-panel" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: textMain }}>
            Organograma & Equipas Digitais
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: textSub }}>
            Módulos M09–M16: hierarquia sem ciclos, delegação com tecto de autonomia, equipas multidisciplinares, reuniões com acta SHA-256 e revisão independente (SoD).
          </p>
        </div>
        <button type="button" style={btnGhost} onClick={() => { void refreshTab(); }} disabled={busy}>
          <RefreshCw size={14} /> {busy ? 'A actualizar...' : 'Actualizar'}
        </button>
      </div>

      {notice && (
        <div
          data-testid="ae02-org-notice"
          style={{
            padding: '10px 14px',
            borderRadius: '10px',
            fontSize: '0.82rem',
            fontWeight: 600,
            background: notice.kind === 'ok' ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)',
            border: `1px solid ${notice.kind === 'ok' ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
            color: notice.kind === 'ok' ? (isDark ? '#86efac' : '#15803d') : (isDark ? '#fca5a5' : '#b91c1c')
          }}
        >
          {notice.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            data-testid={`org-tab-${t.key}`}
            onClick={() => { setNotice(null); setTab(t.key); }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '9px 14px',
              borderRadius: '10px',
              border: tab === t.key ? '1px solid #0ea5e9' : `1px solid ${borderCol}`,
              background: tab === t.key ? (isDark ? 'rgba(14,165,233,0.2)' : '#e0f2fe') : cardBg,
              color: tab === t.key ? (isDark ? '#7dd3fc' : '#0369a1') : textMain,
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === 'orgchart' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Adicionar Nó ao Organograma</div>
            <input data-testid="org-node-name" style={inputStyle} placeholder="Nome (ex: Direcção Financeira)" value={nodeName} onChange={e => setNodeName(e.target.value)} />
            <select style={inputStyle} value={nodeType} onChange={e => setNodeType(e.target.value)}>
              <option value="ADMINISTRATION">Administração</option>
              <option value="GENERAL_DIRECTION">Direcção-Geral</option>
              <option value="DEPARTMENT">Departamento</option>
              <option value="DIVISION">Divisão</option>
              <option value="TEAM">Equipa</option>
              <option value="HUMAN_WORKER">Trabalhador Humano</option>
              <option value="DIGITAL_EMPLOYEE">Funcionário Digital</option>
            </select>
            <select style={inputStyle} value={parentNodeId} onChange={e => setParentNodeId(e.target.value)}>
              <option value="">Sem superior (nó raiz)</option>
              {nodes.map(n => (
                <option key={asStr(n.id)} value={asStr(n.id)}>{asStr(n.name)} ({asStr(n.node_type)})</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" data-testid="org-create-btn" style={btnPrimary} onClick={async () => {
                try {
                  await apiClient.createOrgNode({ name: nodeName, nodeType, parentNodeId: parentNodeId || null });
                  setNodeName('');
                  setNotice({ kind: 'ok', text: 'Nó adicionado ao organograma.' });
                  await refreshTab();
                } catch (err) {
                  setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao criar nó.' });
                }
              }}>
                <Plus size={14} /> Adicionar Nó
              </button>
              <button type="button" style={btnGhost} onClick={async () => {
                const exp = await apiClient.exportOrgChart('csv');
                const csv = asStr(exp.csv || JSON.stringify(exp, null, 2));
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'organograma.csv';
                a.click();
                URL.revokeObjectURL(url);
              }}>
                <Download size={14} /> Exportar CSV
              </button>
            </div>
          </div>

          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <input style={inputStyle} placeholder="Filtrar nós..." value={nodeSearch} onChange={e => setNodeSearch(e.target.value)} />
            <div style={{ maxHeight: '280px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {nodes.map(n => (
                <div key={asStr(n.id)} style={{ padding: '10px', borderRadius: '8px', border: `1px solid ${borderCol}`, marginLeft: n.parent_node_id ? '18px' : '0px' }}>
                  <div style={{ fontWeight: 700, color: textMain, fontSize: '0.84rem' }}>{asStr(n.name)}</div>
                  <div style={{ fontSize: '0.73rem', color: textSub }}>{asStr(n.node_type)} · {asStr(n.relation_type)} · {asStr(n.status)}</div>
                </div>
              ))}
              {nodes.length === 0 && <div style={{ color: textSub, fontSize: '0.8rem' }}>Sem nós no organograma ainda.</div>}
            </div>
          </div>
        </div>
      )}

      {tab === 'director' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Orquestração do Director-Geral Digital (M10)</div>
            <textarea style={{ ...inputStyle, minHeight: '70px' }} value={dirObjective} onChange={e => setDirObjective(e.target.value)} />
            <button type="button" data-testid="director-orchestrate-btn" style={btnPrimary} onClick={async () => {
              try {
                const res = await apiClient.orchestrateGeneralDirector({ objective: dirObjective, dossiers: [] });
                setDirSummary(asStr(res.executiveSummaryMd));
                setNotice({ kind: 'ok', text: `Orquestração concluída (${asStr(res.delegationsCount)} delegações, custo 0,00 Kz).` });
                await refreshTab();
              } catch (err) {
                setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Erro na orquestração.' });
              }
            }}>
              Executar Coordenação Executiva
            </button>
            {dirSummary && (
              <pre style={{ margin: 0, padding: '10px', borderRadius: '8px', background: isDark ? '#020617' : '#f1f5f9', fontSize: '0.74rem', color: textMain, whiteSpace: 'pre-wrap' }}>
                {dirSummary}
              </pre>
            )}
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px' }}>
            <div style={{ fontWeight: 800, color: textMain, marginBottom: '8px' }}>Cadeias de Delegação (M11 · {delegations.length})</div>
            <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {delegations.map(d => (
                <div key={asStr(d.id)} style={{ fontSize: '0.78rem', padding: '8px', borderRadius: '8px', border: `1px solid ${borderCol}` }}>
                  <b style={{ color: textMain }}>{asStr(d.from_role_key)} → {asStr(d.to_role_key)}</b> · {asStr(d.task_title)} (prof {asStr(d.depth)}, autonomia {asStr(d.delegated_autonomy_rank)}/{asStr(d.max_autonomy_rank)})
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'teams' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input style={{ ...inputStyle, flex: '1 1 200px' }} placeholder="Nome da equipa multidisciplinar" value={teamName} onChange={e => setTeamName(e.target.value)} />
            <input style={{ ...inputStyle, flex: '2 1 260px' }} placeholder="Objectivo" value={teamObj} onChange={e => setTeamObj(e.target.value)} />
            <button type="button" style={btnPrimary} onClick={async () => {
              if (!teamName.trim()) return;
              await apiClient.createDigitalTeam({
                name: teamName,
                teamType: 'TEMPORARY',
                objective: teamObj || 'Análise integrada',
                participants: ['accounting_assistant', 'tax_review', 'internal_audit']
              });
              setTeamName('');
              setTeamObj('');
              await refreshTab();
            }}>
              <Plus size={14} /> Criar Equipa
            </button>
          </div>
          {teams.map(tm => (
            <div key={asStr(tm.id)} style={{ padding: '10px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.8rem' }}>
              <b style={{ color: textMain }}>{asStr(tm.name)}</b> · {asStr(tm.team_type)} · {asStr(tm.status)}
              <div style={{ color: textSub, fontSize: '0.75rem' }}>{asStr(tm.objective)}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'meetings' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input style={{ ...inputStyle, flex: 1 }} placeholder="Tema da reunião entre especialistas digitais" value={mtgTopic} onChange={e => setMtgTopic(e.target.value)} />
            <button type="button" style={btnPrimary} onClick={async () => {
              const r = await apiClient.createAgentMeeting({
                topic: mtgTopic || 'Revisão Trimestral Integrada',
                agenda: ['Conformidade fiscal', 'Controlo interno', 'Liquidez'],
                participants: ['accounting_assistant', 'tax_review', 'internal_audit']
              });
              setMtgTopic('');
              setNotice({ kind: 'ok', text: `Reunião concluída. Acta SHA-256: ${asStr(r.minutes.sha256).slice(0, 16)}...` });
              await refreshTab();
            }}>
              Realizar Reunião
            </button>
          </div>
          {meetings.map(m => (
            <div key={asStr(m.id)} style={{ padding: '10px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.8rem' }}>
              <b style={{ color: textMain }}>{asStr(m.topic)}</b> · {asStr(m.status)} · SHA-256: <code>{asStr(m.minutes_sha256).slice(0, 16)}</code>
            </div>
          ))}
        </div>
      )}

      {tab === 'reviews' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Revisões Independentes (M14 · {reviews.length})</div>
            {reviews.map(r => (
              <div key={asStr(r.id)} style={{ padding: '8px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.78rem' }}>
                <b style={{ color: textMain }}>{asStr(r.preparer_role_key)} → {asStr(r.reviewer_role_key)}</b> · {asStr(r.verdict)}
                <div style={{ color: textSub }}>{asStr(r.rationale)}</div>
              </div>
            ))}
          </div>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Conflitos & Divergências (M15 · {conflicts.length})</div>
            <div style={{ fontSize: '0.72rem', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <AlertTriangle size={13} /> Maioria simples bloqueada em decisões técnicas/legais.
            </div>
            {conflicts.map(c => (
              <div key={asStr(c.id)} style={{ padding: '8px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.78rem' }}>
                <b style={{ color: textMain }}>{asStr(c.subject)}</b> · {asStr(c.status)}
                <div style={{ color: textSub }}>{asStr(c.probable_origin)}</div>
                {asStr(c.status) === 'AWAITING_HUMAN' && (
                  <button type="button" style={{ ...btnGhost, marginTop: '6px' }} onClick={async () => {
                    try {
                      await apiClient.resolveConflict(asStr(c.id), 'Validado pela administração humana');
                      await refreshTab();
                    } catch (err) {
                      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Apenas APPROVER/ADMIN.' });
                    }
                  }}>
                    Resolver (Decisão Humana)
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'substitutions' && (
        <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontWeight: 800, color: textMain }}>Histórico de Substituições Seguras (M16 · {substitutions.length})</div>
          {substitutions.map(s => (
            <div key={asStr(s.id)} style={{ padding: '8px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.78rem' }}>
              <b style={{ color: textMain }}>{asStr(s.original_role_key)} → {asStr(s.substitute_role_key)}</b> · {asStr(s.trigger_reason)} · {asStr(s.status)}
              {Boolean(s.suspension_bypass_blocked) && <span style={{ color: '#ef4444', marginLeft: '6px' }}>(Bypass de suspensão bloqueado)</span>}
            </div>
          ))}
          {substitutions.length === 0 && <div style={{ color: textSub, fontSize: '0.8rem' }}>Sem substituições registadas.</div>}
        </div>
      )}
    </div>
  );
};
