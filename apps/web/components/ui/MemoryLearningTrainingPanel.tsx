'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  GitBranch,
  GraduationCap,
  Award,
  MessageSquareText,
  RefreshCw,
  Plus,
  Download,
  CheckCircle2,
  XCircle,
  RotateCcw,
  AlertTriangle,
  Search
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

type PanelTab = 'memory' | 'learning' | 'training' | 'evaluation' | 'citations';

interface MemoryLearningTrainingPanelProps {
  isDark?: boolean;
}

function asStr(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v);
}

function asNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export const MemoryLearningTrainingPanel: React.FC<MemoryLearningTrainingPanelProps> = ({ isDark = true }) => {
  const [tab, setTab] = useState<PanelTab>('memory');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // M01 State
  const [memories, setMemories] = useState<Array<Record<string, unknown>>>([]);
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memCategory, setMemCategory] = useState('BUSINESS_RULES');
  const [memScopeType, setMemScopeType] = useState('COMPANY');
  const [memQuery, setMemQuery] = useState('');
  const [memSearchRes, setMemSearchRes] = useState<{ mode: string; items: Array<Record<string, unknown>> } | null>(null);

  // M02 State
  const [proposals, setProposals] = useState<Array<Record<string, unknown>>>([]);
  const [lrnRoleKey, setLrnRoleKey] = useState('accounting_assistant');
  const [lrnScope, setLrnScope] = useState('EMPLOYEE');
  const [lrnCorrection, setLrnCorrection] = useState('');
  const [lrnRationale, setLrnRationale] = useState('');

  // M03 State
  const [materials, setMaterials] = useState<Array<Record<string, unknown>>>([]);
  const [programs, setPrograms] = useState<Array<Record<string, unknown>>>([]);
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState('MANUAL');
  const [matContent, setMatContent] = useState('');
  const [trnSearchQ, setTrnSearchQ] = useState('');
  const [trnPassages, setTrnPassages] = useState<Array<Record<string, unknown>>>([]);
  const [progTitle, setProgTitle] = useState('');
  const [progRoleKey, setProgRoleKey] = useState('accounting_assistant');

  // M04–M06 State
  const [schedules, setSchedules] = useState<Array<Record<string, unknown>>>([]);
  const [specializations, setSpecializations] = useState<Array<Record<string, unknown>>>([]);
  const [specRoleKey, setSpecRoleKey] = useState('accounting_assistant');
  const [specLabel, setSpecLabel] = useState('');
  const [specSector, setSpecSector] = useState('Comércio Geral (AO)');
  const [limRoleKey, setLimRoleKey] = useState('tax_review');
  const [limInstruction, setLimInstruction] = useState('Calcular IVA do mês');
  const [limResult, setLimResult] = useState<Record<string, unknown> | null>(null);

  // M07–M08 State
  const [citations, setCitations] = useState<Array<Record<string, unknown>>>([]);
  const [commRoleKey, setCommRoleKey] = useState('accounting_assistant');
  const [commStyle, setCommStyle] = useState('EXECUTIVO');
  const [commFormality, setCommFormality] = useState('FORMAL');
  const [commLength, setCommLength] = useState('EQUILIBRADA');
  const [commProfile, setCommProfile] = useState<Record<string, unknown> | null>(null);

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
    background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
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

  const refreshActiveTab = useCallback(async () => {
    setBusy(true);
    try {
      if (tab === 'memory') {
        const res = await apiClient.listMemories({ limit: 80 });
        setMemories(res.items || []);
      } else if (tab === 'learning') {
        const res = await apiClient.listLearningProposals();
        setProposals(res.proposals || []);
      } else if (tab === 'training') {
        const [mRes, pRes] = await Promise.all([
          apiClient.listTrainingMaterials(),
          apiClient.listTrainingPrograms()
        ]);
        setMaterials(mRes.materials || []);
        setPrograms(pRes.programs || []);
      } else if (tab === 'evaluation') {
        const [scRes, spRes] = await Promise.all([
          apiClient.listEvaluationSchedules(),
          apiClient.listProgressiveSpecializations()
        ]);
        setSchedules(scRes.schedules || []);
        setSpecializations(spRes.specializations || []);
      } else {
        const [cRes, pRes] = await Promise.all([
          apiClient.listCitations(),
          apiClient.getCommunicationProfile(commRoleKey)
        ]);
        setCitations(cRes.citations || []);
        setCommProfile(pRes.profile || null);
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao carregar dados.' });
    } finally {
      setBusy(false);
    }
  }, [tab, commRoleKey]);

  useEffect(() => {
    void refreshActiveTab();
  }, [refreshActiveTab]);

  const tabs: Array<{ key: PanelTab; label: string; icon: React.ReactNode }> = [
    { key: 'memory', label: 'Memória Permanente (M01)', icon: <Brain size={15} /> },
    { key: 'learning', label: 'Aprendizagem (M02)', icon: <GitBranch size={15} /> },
    { key: 'training', label: 'Centro de Formação (M03)', icon: <GraduationCap size={15} /> },
    { key: 'evaluation', label: 'Avaliação & Especialização (M04–M06)', icon: <Award size={15} /> },
    { key: 'citations', label: 'Citações & Comunicação (M07–M08)', icon: <MessageSquareText size={15} /> }
  ];

  return (
    <div data-testid="ae02-intelligence-panel" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: textMain }}>
            Inteligência Profissional, Memória & Formação
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: textSub }}>
            Módulos M01–M08 com isolamento multiempresa (PostgreSQL FORCE RLS), aprendizagem supervisionada e recuperação documental (RAG).
          </p>
        </div>
        <button type="button" style={btnGhost} onClick={() => { void refreshActiveTab(); }} disabled={busy}>
          <RefreshCw size={14} /> {busy ? 'A actualizar...' : 'Actualizar'}
        </button>
      </div>

      {statusMsg && (
        <div
          data-testid="ae02-intel-status"
          style={{
            padding: '10px 14px',
            borderRadius: '10px',
            fontSize: '0.82rem',
            fontWeight: 600,
            background: statusMsg.kind === 'ok' ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)',
            border: `1px solid ${statusMsg.kind === 'ok' ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
            color: statusMsg.kind === 'ok' ? (isDark ? '#86efac' : '#15803d') : (isDark ? '#fca5a5' : '#b91c1c')
          }}
        >
          {statusMsg.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            data-testid={`intel-tab-${t.key}`}
            onClick={() => { setStatusMsg(null); setTab(t.key); }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '9px 14px',
              borderRadius: '10px',
              border: tab === t.key ? '1px solid #3b82f6' : `1px solid ${borderCol}`,
              background: tab === t.key ? (isDark ? 'rgba(37,99,235,0.22)' : '#dbeafe') : cardBg,
              color: tab === t.key ? (isDark ? '#93c5fd' : '#1d4ed8') : textMain,
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* === TAB M01: MEMÓRIA PERMANENTE === */}
      {tab === 'memory' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain, fontSize: '0.95rem' }}>Registar Nova Memória</div>
            <input data-testid="mem-title-input" style={inputStyle} placeholder="Título da memória" value={memTitle} onChange={e => setMemTitle(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <select style={inputStyle} value={memScopeType} onChange={e => setMemScopeType(e.target.value)}>
                <option value="COMPANY">Empresa</option>
                <option value="DEPARTMENT">Departamento</option>
                <option value="HIRED_EMPLOYEE">Funcionário</option>
                <option value="CLIENT">Cliente</option>
                <option value="PROJECT">Projecto</option>
              </select>
              <select style={inputStyle} value={memCategory} onChange={e => setMemCategory(e.target.value)}>
                <option value="BUSINESS_RULES">Regras Empresariais</option>
                <option value="COMPANY_PROCEDURES">Procedimentos</option>
                <option value="AUTHORIZED_KNOWLEDGE">Conhecimento Autorizado</option>
                <option value="PAST_DECISIONS">Decisões Anteriores</option>
                <option value="DOCUMENT_TEMPLATES">Modelos Documentais</option>
                <option value="USER_PREFERENCES">Preferências</option>
              </select>
            </div>
            <textarea data-testid="mem-content-input" style={{ ...inputStyle, minHeight: '90px' }} placeholder="Conteúdo factual, regra ou procedimento..." value={memContent} onChange={e => setMemContent(e.target.value)} />
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                data-testid="mem-create-btn"
                style={btnPrimary}
                disabled={busy}
                onClick={async () => {
                  try {
                    await apiClient.createMemory({ scopeType: memScopeType, category: memCategory, title: memTitle, content: memContent });
                    setMemTitle('');
                    setMemContent('');
                    setStatusMsg({ kind: 'ok', text: 'Memória persistida com sucesso em PostgreSQL.' });
                    await refreshActiveTab();
                  } catch (err) {
                    setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao guardar memória.' });
                  }
                }}
              >
                <Plus size={14} /> Guardar Memória
              </button>
              <button
                type="button"
                style={btnGhost}
                onClick={async () => {
                  try {
                    const exp = await apiClient.exportMemories();
                    const blob = new Blob([JSON.stringify(exp, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `memorias_${exp.tenantId}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setStatusMsg({ kind: 'ok', text: `Exportadas ${exp.count} memórias.` });
                  } catch (err) {
                    setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao exportar.' });
                  }
                }}
              >
                <Download size={14} /> Exportar JSON
              </button>
            </div>
          </div>

          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain, fontSize: '0.95rem' }}>Pesquisa de Contexto Relevante</div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input style={inputStyle} placeholder="Pesquisar memórias relevantes..." value={memQuery} onChange={e => setMemQuery(e.target.value)} />
              <button
                type="button"
                style={btnGhost}
                onClick={async () => {
                  try {
                    const r = await apiClient.retrieveMemories({ query: memQuery, maxItems: 6 });
                    setMemSearchRes({ mode: r.retrievalMode, items: r.items });
                  } catch (err) {
                    setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Erro na pesquisa.' });
                  }
                }}
              >
                <Search size={14} /> Procurar
              </button>
            </div>
            {memSearchRes && (
              <div style={{ fontSize: '0.78rem', color: textSub }}>
                Modo: <b>{memSearchRes.mode}</b> · {memSearchRes.items.length} resultado(s) relevante(s)
              </div>
            )}
            <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(memSearchRes ? memSearchRes.items : memories).map(m => (
                <div key={asStr(m.id)} style={{ padding: '10px', borderRadius: '10px', border: `1px solid ${borderCol}`, fontSize: '0.8rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontWeight: 700, color: textMain }}>
                    <span>{asStr(m.title)}</span>
                    <span style={{ fontSize: '0.7rem', color: textSub }}>v{asNum(m.version, 1)} · {asStr(m.status)}</span>
                  </div>
                  <div style={{ color: textSub, marginTop: '4px', fontSize: '0.76rem' }}>{asStr(m.content).slice(0, 180)}</div>
                  <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                    {asStr(m.status) === 'ACTIVE' && (
                      <button
                        type="button"
                        style={btnGhost}
                        onClick={async () => {
                          await apiClient.setMemoryStatus(asStr(m.id), 'REVOKED', 'Revogação pelo painel UI');
                          setMemSearchRes(null);
                          await refreshActiveTab();
                        }}
                      >
                        Revogar
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {memories.length === 0 && !memSearchRes && (
                <div style={{ fontSize: '0.8rem', color: textSub }}>Ainda não existem memórias registadas nesta empresa.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === TAB M02: APRENDIZAGEM POR CORRECÇÕES === */}
      {tab === 'learning' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
            <input style={inputStyle} value={lrnRoleKey} onChange={e => setLrnRoleKey(e.target.value)} placeholder="roleKey (ex: accounting_assistant)" />
            <select style={inputStyle} value={lrnScope} onChange={e => setLrnScope(e.target.value)}>
              <option value="TASK_ONLY">Apenas nesta tarefa</option>
              <option value="CONVERSATION">Nesta conversa</option>
              <option value="CLIENT">Neste cliente</option>
              <option value="PROJECT">Neste projecto</option>
              <option value="EMPLOYEE">Neste funcionário</option>
              <option value="DEPARTMENT">Neste departamento</option>
              <option value="COMPANY">Empresa inteira</option>
            </select>
            <input style={inputStyle} value={lrnCorrection} onChange={e => setLrnCorrection(e.target.value)} placeholder="Regra corrigida (ex: Classificar rendas na conta 7521)" />
            <input style={inputStyle} value={lrnRationale} onChange={e => setLrnRationale(e.target.value)} placeholder="Fundamento técnico" />
            <button
              type="button"
              data-testid="lrn-propose-btn"
              style={btnPrimary}
              onClick={async () => {
                try {
                  const res = await apiClient.createLearningProposal({
                    roleKey: lrnRoleKey,
                    applicationScope: lrnScope,
                    correctedContent: lrnCorrection,
                    rationale: lrnRationale
                  });
                  setLrnCorrection('');
                  setLrnRationale('');
                  setStatusMsg({ kind: 'ok', text: res.notePt });
                  await refreshActiveTab();
                } catch (err) {
                  setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao propor aprendizagem.' });
                }
              }}
            >
              <Plus size={14} /> Propor Aprendizagem
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {proposals.map(p => {
              const st = asStr(p.status);
              return (
                <div key={asStr(p.id)} style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '12px', padding: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <b style={{ color: textMain, fontSize: '0.86rem' }}>{asStr(p.role_key)} · {asStr(p.application_scope)}</b>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: st === 'APPROVED' ? '#4ade80' : st === 'CONFLICT_DETECTED' ? '#f59e0b' : textSub }}>{st}</span>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: textMain, marginTop: '6px' }}>{asStr(p.corrected_content)}</div>
                  <div style={{ fontSize: '0.75rem', color: textSub, marginTop: '4px' }}>Fundamento: {asStr(p.rationale)}</div>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                    {(st === 'PROPOSED' || st === 'CONFLICT_DETECTED') && (
                      <>
                        <button type="button" style={btnGhost} onClick={async () => {
                          try {
                            await apiClient.reviewLearningProposal(asStr(p.id), 'APPROVED', st === 'CONFLICT_DETECTED');
                            await refreshActiveTab();
                          } catch (err) {
                            setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Sem permissão ou conflito.' });
                          }
                        }}>
                          <CheckCircle2 size={13} color="#22c55e" /> Aprovar
                        </button>
                        <button type="button" style={btnGhost} onClick={async () => {
                          try {
                            await apiClient.reviewLearningProposal(asStr(p.id), 'REJECTED');
                            await refreshActiveTab();
                          } catch (err) {
                            setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao rejeitar.' });
                          }
                        }}>
                          <XCircle size={13} color="#ef4444" /> Rejeitar
                        </button>
                      </>
                    )}
                    {st === 'APPROVED' && (
                      <button type="button" style={btnGhost} onClick={async () => {
                        await apiClient.revertLearningProposal(asStr(p.id), 'Revertido pelo gestor no painel');
                        await refreshActiveTab();
                      }}>
                        <RotateCcw size={13} color="#f59e0b" /> Reverter
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {proposals.length === 0 && <div style={{ color: textSub, fontSize: '0.82rem' }}>Nenhuma proposta de aprendizagem registada.</div>}
          </div>
        </div>
      )}

      {/* === TAB M03: CENTRO DE FORMAÇÃO === */}
      {tab === 'training' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Importar Material de Formação (RAG Documental)</div>
            <div style={{ fontSize: '0.73rem', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={14} /> Recuperação documental indexada — NÃO altera pesos do modelo base nem permissões.
            </div>
            <input style={inputStyle} placeholder="Título do manual ou SOP" value={matTitle} onChange={e => setMatTitle(e.target.value)} />
            <select style={inputStyle} value={matType} onChange={e => setMatType(e.target.value)}>
              <option value="MANUAL">Manual Interno</option>
              <option value="SOP">Procedimento (SOP)</option>
              <option value="PDF">PDF (texto extraído)</option>
              <option value="DOCX">DOCX (texto extraído)</option>
              <option value="XLSX">XLSX (texto extraído)</option>
              <option value="TXT">TXT</option>
              <option value="CSV">CSV</option>
            </select>
            <textarea style={{ ...inputStyle, minHeight: '85px' }} placeholder="# Capítulo 1\nConteúdo autorizado para indexação..." value={matContent} onChange={e => setMatContent(e.target.value)} />
            <button type="button" style={btnPrimary} onClick={async () => {
              try {
                const res = await apiClient.uploadTrainingMaterial({ title: matTitle, materialType: matType, contentText: matContent });
                setMatTitle('');
                setMatContent('');
                setStatusMsg({ kind: 'ok', text: `Material indexado${res.isDuplicate ? ' (duplicado SHA-256 sinalizado)' : ''}. Flags de segurança: ${res.securityFlags.length}.` });
                await refreshActiveTab();
              } catch (err) {
                setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Erro ao importar.' });
              }
            }}>
              <Plus size={14} /> Importar Material
            </button>
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
              <input style={inputStyle} placeholder="Pesquisar passagens..." value={trnSearchQ} onChange={e => setTrnSearchQ(e.target.value)} />
              <button type="button" style={btnGhost} onClick={async () => {
                const r = await apiClient.searchTrainingPassages(trnSearchQ, 4);
                setTrnPassages(r.passages || []);
              }}>
                <Search size={14} />
              </button>
            </div>
            {trnPassages.map((ps, idx) => (
              <div key={idx} style={{ fontSize: '0.75rem', color: textSub, borderTop: `1px solid ${borderCol}`, paddingTop: '6px' }}>
                <b style={{ color: textMain }}>{asStr(ps.title)}</b> — {asStr(ps.chapter)} (score {asNum(ps.score).toFixed(2)})
              </div>
            ))}
          </div>

          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Programas & Materiais ({materials.length} / {programs.length})</div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input style={inputStyle} placeholder="Novo programa (ex: Formação PGC)" value={progTitle} onChange={e => setProgTitle(e.target.value)} />
              <input style={{ ...inputStyle, width: '160px' }} value={progRoleKey} onChange={e => setProgRoleKey(e.target.value)} />
              <button type="button" style={btnPrimary} onClick={async () => {
                if (!progTitle.trim()) return;
                await apiClient.createTrainingProgram({
                  roleKey: progRoleKey,
                  title: progTitle,
                  objectives: ['Dominar procedimentos internos autorizados']
                });
                setProgTitle('');
                await refreshActiveTab();
              }}>
                Criar
              </button>
            </div>
            <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {materials.map(m => (
                <div key={asStr(m.id)} style={{ padding: '8px 10px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.78rem' }}>
                  <b style={{ color: textMain }}>{asStr(m.title)}</b> · {asStr(m.material_type)} · {asStr(m.status)}
                  {Boolean(m.is_duplicate) && <span style={{ color: '#f59e0b', marginLeft: '6px' }}>(Duplicado)</span>}
                </div>
              ))}
              {programs.map(pr => (
                <div key={asStr(pr.id)} style={{ padding: '8px 10px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.78rem' }}>
                  <b style={{ color: textMain }}>{asStr(pr.title)}</b> ({asStr(pr.role_key)}) · {asStr(pr.status)}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* === TAB M04–M06: AVALIAÇÃO, ESPECIALIZAÇÃO & LIMITAÇÕES === */}
      {tab === 'evaluation' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Especialização Progressiva (M05 — sem elevar permissões)</div>
            <input style={inputStyle} value={specRoleKey} onChange={e => setSpecRoleKey(e.target.value)} placeholder="Função base (roleKey)" />
            <input style={inputStyle} value={specLabel} onChange={e => setSpecLabel(e.target.value)} placeholder="Rótulo (ex: Contabilista Petrolífero AO)" />
            <input style={inputStyle} value={specSector} onChange={e => setSpecSector(e.target.value)} placeholder="Sector" />
            <button type="button" style={btnPrimary} onClick={async () => {
              const res = await apiClient.createProgressiveSpecialization({ baseRoleKey: specRoleKey, label: specLabel, sector: specSector });
              setSpecLabel('');
              setStatusMsg({ kind: 'ok', text: `Especialização criada (permissões elevadas: ${String(res.permissionsElevated)}).` });
              await refreshActiveTab();
            }}>
              <Plus size={14} /> Criar Especialização
            </button>
            <div style={{ fontSize: '0.78rem', color: textSub }}>
              Activas: {specializations.length} · Agendamentos (M04): {schedules.length}
            </div>
          </div>

          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Verificação Prévia de Limitações (M06)</div>
            <input style={inputStyle} value={limRoleKey} onChange={e => setLimRoleKey(e.target.value)} placeholder="roleKey" />
            <textarea style={{ ...inputStyle, minHeight: '70px' }} value={limInstruction} onChange={e => setLimInstruction(e.target.value)} />
            <button type="button" style={btnPrimary} onClick={async () => {
              const r = await apiClient.checkPreTaskLimitations({ roleKey: limRoleKey, instruction: limInstruction });
              setLimResult(r);
            }}>
              Verificar Limitações
            </button>
            {limResult && (
              <pre style={{ margin: 0, padding: '10px', borderRadius: '8px', background: isDark ? '#020617' : '#f1f5f9', fontSize: '0.72rem', color: textMain, overflowX: 'auto', maxHeight: '180px' }}>
                {JSON.stringify(limResult, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* === TAB M07–M08: CITAÇÕES & COMUNICAÇÃO === */}
      {tab === 'citations' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Perfil de Comunicação (M08)</div>
            <div style={{ fontSize: '0.74rem', color: textSub }}>
              O estilo nunca altera factos, cálculos, legislação, políticas de segurança ou permissões.
            </div>
            <input style={inputStyle} value={commRoleKey} onChange={e => setCommRoleKey(e.target.value)} placeholder="roleKey" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
              <select style={inputStyle} value={commStyle} onChange={e => setCommStyle(e.target.value)}>
                <option value="EXECUTIVO">Executivo</option>
                <option value="FORMAL">Formal</option>
                <option value="TECNICO">Técnico</option>
                <option value="DIDACTICO">Didáctico</option>
                <option value="SIMPLIFICADO">Simplificado</option>
                <option value="CONSULTIVO">Consultivo</option>
              </select>
              <select style={inputStyle} value={commFormality} onChange={e => setCommFormality(e.target.value)}>
                <option value="FORMAL">Formal</option>
                <option value="NEUTRO">Neutro</option>
                <option value="PROTOCOLAR">Protocolar</option>
                <option value="INFORMAL">Informal</option>
              </select>
              <select style={inputStyle} value={commLength} onChange={e => setCommLength(e.target.value)}>
                <option value="CONCISA">Concisa</option>
                <option value="EQUILIBRADA">Equilibrada</option>
                <option value="DETALHADA">Detalhada</option>
              </select>
            </div>
            <button type="button" style={btnPrimary} onClick={async () => {
              const r = await apiClient.upsertCommunicationProfile(commRoleKey, {
                style: commStyle,
                formality: commFormality,
                responseLength: commLength
              });
              setCommProfile(r.profile);
              setStatusMsg({ kind: 'ok', text: 'Perfil de comunicação actualizado (factos e cálculos preservados).' });
            }}>
              Guardar Estilo
            </button>
            {commProfile && (
              <div style={{ fontSize: '0.76rem', color: textSub }}>
                Actual: <b>{asStr(commProfile.style)}</b> · {asStr(commProfile.formality)} · {asStr(commProfile.response_length)}
              </div>
            )}
          </div>

          <div style={{ background: cardBg, border: `1px solid ${borderCol}`, borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontWeight: 800, color: textMain }}>Citações & Fontes Registadas (M07 · {citations.length})</div>
            <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {citations.map(c => (
                <div key={asStr(c.id)} style={{ padding: '8px 10px', borderRadius: '8px', border: `1px solid ${borderCol}`, fontSize: '0.77rem' }}>
                  <b style={{ color: textMain }}>{asStr(c.statement_type)}</b> · {asStr(c.source_title)}
                  <div style={{ color: textSub, marginTop: '2px' }}>{asStr(c.claim_text)}</div>
                </div>
              ))}
              {citations.length === 0 && <div style={{ fontSize: '0.8rem', color: textSub }}>Nenhuma citação registada ainda.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
