'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Lock,
  Coins,
  Activity,
  RefreshCw,
  AlertTriangle,
  OctagonX
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

type SectionKey =
  | 'overview'
  | 'pending'
  | 'history'
  | 'autonomy'
  | 'limits'
  | 'executing'
  | 'blocked'
  | 'reconciliation'
  | 'emergency'
  | 'audit'
  | 'settings';

const SECTIONS: Array<{ key: SectionKey; label: string }> = [
  { key: 'overview', label: 'A. Visão geral' },
  { key: 'pending', label: 'B. Aprovações pendentes' },
  { key: 'history', label: 'C. Histórico de aprovações' },
  { key: 'autonomy', label: 'D. Níveis de autonomia' },
  { key: 'limits', label: 'E. Limites financeiros (AOA)' },
  { key: 'executing', label: 'F. Em execução' },
  { key: 'blocked', label: 'G. Bloqueadas' },
  { key: 'reconciliation', label: 'H. Em reconciliação' },
  { key: 'emergency', label: 'I. Suspensão de emergência' },
  { key: 'audit', label: 'J. Auditoria' },
  { key: 'settings', label: 'K. Configurações' }
];

function fmtCentimosKz(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '—';
  try {
    const val = BigInt(String(raw));
    const neg = val < 0n;
    const abs = neg ? -val : val;
    const intPart = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const decPart = (abs % 100n).toString().padStart(2, '0');
    return `${neg ? '-' : ''}${intPart},${decPart} Kz`;
  } catch {
    return String(raw);
  }
}

export const SecurityControlCenterPanel: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  const [section, setSection] = useState<SectionKey>('overview');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [overview, setOverview] = useState<Awaited<ReturnType<typeof apiClient.getSecurityControlOverview>> | null>(null);
  const [approvals, setApprovals] = useState<Array<Record<string, unknown>>>([]);
  const [approvalsTotal, setApprovalsTotal] = useState(0);
  const [apprSearch, setApprSearch] = useState('');
  const [apprPage, setApprPage] = useState(1);

  const [limits, setLimits] = useState<Array<Record<string, unknown>>>([]);
  const [suspensions, setSuspensions] = useState<Array<Record<string, unknown>>>([]);
  const [autonomyData, setAutonomyData] = useState<Awaited<ReturnType<typeof apiClient.getAutonomyConfig>> | null>(null);
  const [executions, setExecutions] = useState<Array<Record<string, unknown>>>([]);
  const [auditEvents, setAuditEvents] = useState<Array<Record<string, unknown>>>([]);
  const [delegations, setDelegations] = useState<Array<Record<string, unknown>>>([]);
  const [fxPolicies, setFxPolicies] = useState<Array<Record<string, unknown>>>([]);

  // Forms
  const [limScope, setLimScope] = useState('TENANT');
  const [limScopeId, setLimScopeId] = useState('');
  const [limUnit, setLimUnit] = useState('250000,00');
  const [limDaily, setLimDaily] = useState('1000000,00');
  const [limMonthly, setLimMonthly] = useState('10000000,00');

  const [suspScope, setSuspScope] = useState('EMPLOYEE');
  const [suspTarget, setSuspTarget] = useState('ceo_assistant');
  const [suspReason, setSuspReason] = useState('');

  const [fxCurrency, setFxCurrency] = useState('USD');
  const [fxRate, setFxRate] = useState('');
  const [fxSource, setFxSource] = useState('BNA Referência Manual');

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.82)' : '#ffffff';
  const borderCol = isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#64748b';
  const inputStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: '8px',
    border: isDark ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1',
    background: isDark ? '#0f172a' : '#f8fafc',
    color: textMain,
    fontSize: '0.82rem'
  };

  const loadSection = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (section === 'overview') {
        setOverview(await apiClient.getSecurityControlOverview());
      } else if (section === 'pending') {
        const res = await apiClient.listSecurityApprovals({
          status: 'PENDING,PARTIALLY_APPROVED',
          q: apprSearch || undefined,
          page: apprPage,
          pageSize: 20
        });
        setApprovals(res.items);
        setApprovalsTotal(res.total);
      } else if (section === 'history') {
        const res = await apiClient.listSecurityApprovals({
          q: apprSearch || undefined,
          page: apprPage,
          pageSize: 25
        });
        setApprovals(res.items);
        setApprovalsTotal(res.total);
      } else if (section === 'autonomy') {
        setAutonomyData(await apiClient.getAutonomyConfig());
      } else if (section === 'limits') {
        const res = await apiClient.listFinancialLimits();
        setLimits(res.limits);
      } else if (section === 'executing') {
        const res = await apiClient.listSecurityExecutions('EXECUTING');
        setExecutions(res.executions);
      } else if (section === 'blocked') {
        const res = await apiClient.listSecurityAudit();
        setAuditEvents(res.events.filter(e => !e.allowed));
      } else if (section === 'reconciliation') {
        const res = await apiClient.listSecurityExecutions('RECONCILIATION_REQUIRED');
        setExecutions(res.executions);
      } else if (section === 'emergency') {
        const res = await apiClient.listEmergencySuspensions(true);
        setSuspensions(res.suspensions);
      } else if (section === 'audit') {
        const res = await apiClient.listSecurityAudit();
        setAuditEvents(res.events);
      } else if (section === 'settings') {
        const [d, f] = await Promise.all([apiClient.listSecurityDelegations(), apiClient.listFxPolicies()]);
        setDelegations(d.delegations);
        setFxPolicies(f.policies);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Serviço de controlo indisponível.');
    } finally {
      setLoading(false);
    }
  }, [section, apprSearch, apprPage]);

  useEffect(() => {
    void loadSection();
  }, [loadSection]);

  const handleDecision = async (id: string, action: string) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.decideSecurityApproval(id, { action, note: `Decisão via Centro de Controlo (${action})` });
      setFeedback(`Acção "${action}" registada com sucesso na aprovação ${id}.`);
      await loadSection();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao registar decisão.');
    }
  };

  const handleCreateLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.saveFinancialLimit({
        scopeType: limScope,
        scopeId: limScopeId || overview?.tenantId || 'default',
        currency: 'AOA',
        unitLimit: limUnit,
        dailyLimit: limDaily,
        monthlyLimit: limMonthly
      });
      setFeedback('Limite financeiro em AOA guardado no PostgreSQL.');
      await loadSection();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao guardar limite financeiro.');
    }
  };

  const handleSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.createEmergencySuspension({
        scope: suspScope,
        targetId: suspTarget,
        reason: suspReason || 'Suspensão preventiva via Centro de Controlo.'
      });
      setSuspReason('');
      setFeedback(`Suspensão de emergência activada (${suspScope}: ${suspTarget}).`);
      await loadSection();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao activar suspensão.');
    }
  };

  const handleCreateFx = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.createFxPolicy({ fromCurrency: fxCurrency, toCurrency: 'AOA', rate: Number(fxRate), source: fxSource });
      setFxRate('');
      setFeedback('Política cambial autorizada registada.');
      await loadSection();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao registar política cambial.');
    }
  };

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px', color: textMain }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.35rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px', margin: 0 }}>
            <ShieldAlert size={22} color="#3b82f6" /> Centro de Controlo e Segurança
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: textSub }}>
            Autorização fail-closed, aprovações persistentes em PostgreSQL, limites financeiros em AOA e suspensão de emergência.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { void loadSection(); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '8px', border: borderCol, background: cardBg, color: textMain, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
        >
          <RefreshCw size={14} /> Actualizar
        </button>
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {SECTIONS.map(s => (
          <button
            key={s.key}
            type="button"
            onClick={() => { setSection(s.key); setApprPage(1); }}
            style={{
              padding: '7px 11px',
              borderRadius: '8px',
              border: section === s.key ? '1px solid #3b82f6' : borderCol,
              background: section === s.key ? 'rgba(59,130,246,0.18)' : cardBg,
              color: section === s.key ? (isDark ? '#93c5fd' : '#1d4ed8') : textSub,
              fontSize: '0.76rem',
              fontWeight: section === s.key ? 700 : 600,
              cursor: 'pointer'
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(239,68,68,0.12)', color: isDark ? '#fca5a5' : '#991b1b', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={16} />
          <span><strong>Indisponível / Erro:</strong> {errorMsg}</span>
        </div>
      )}

      {feedback && (
        <div style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(16,185,129,0.45)', background: 'rgba(16,185,129,0.12)', color: isDark ? '#6ee7b7' : '#065f46', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={16} /> {feedback}
        </div>
      )}

      {loading && <div style={{ fontSize: '0.82rem', color: textSub }}>A carregar dados reais do PostgreSQL...</div>}

      {/* A. VISÃO GERAL */}
      {section === 'overview' && !errorMsg && overview && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
          {[
            { label: 'Funcionários activos', value: overview.indicators.activeEmployees, icon: CheckCircle2, color: '#10b981' },
            { label: 'Funcionários suspensos', value: overview.indicators.suspendedEmployees, icon: OctagonX, color: '#ef4444' },
            { label: 'Aprovações pendentes', value: overview.indicators.pendingApprovals, icon: Lock, color: '#f59e0b' },
            { label: 'Aprovações expiradas', value: overview.indicators.expiredApprovals, icon: XCircle, color: '#94a3b8' },
            { label: 'Operações autorizadas', value: overview.indicators.authorizedOperations, icon: CheckCircle2, color: '#22c55e' },
            { label: 'Operações bloqueadas', value: overview.indicators.blockedOperations, icon: ShieldAlert, color: '#ef4444' },
            { label: 'Valor reservado (dia)', value: overview.indicators.reservedDayFormatted, icon: Coins, color: '#eab308' },
            { label: 'Valor utilizado (dia)', value: overview.indicators.usedDayFormatted, icon: Coins, color: '#3b82f6' },
            { label: 'Saldo disponível (dia)', value: overview.indicators.remainingDayFormatted, icon: Activity, color: '#14b8a6' },
            { label: 'Alertas críticos', value: overview.indicators.criticalAlerts, icon: AlertTriangle, color: '#f97316' }
          ].map(kpi => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: textSub }}>
                  <span>{kpi.label}</span>
                  <Icon size={15} color={kpi.color} />
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '6px' }}>{kpi.value}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* B & C. APROVAÇÕES PENDENTES / HISTÓRICO */}
      {(section === 'pending' || section === 'history') && (
        <div style={{ padding: '16px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <input
              type="text"
              value={apprSearch}
              onChange={e => setApprSearch(e.target.value)}
              placeholder="Pesquisar acção, beneficiário, motivo..."
              style={{ ...inputStyle, minWidth: '240px' }}
            />
            <span style={{ fontSize: '0.78rem', color: textSub }}>Total: {approvalsTotal} registo(s)</span>
          </div>
          {approvals.length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', color: textSub, fontSize: '0.84rem' }}>
              Sem aprovações registadas para este filtro.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: borderCol, color: textSub }}>
                    <th style={{ padding: '8px' }}>ID / Acção</th>
                    <th style={{ padding: '8px' }}>Funcionário / Risco</th>
                    <th style={{ padding: '8px' }}>Beneficiário</th>
                    <th style={{ padding: '8px' }}>Montante</th>
                    <th style={{ padding: '8px' }}>Estado</th>
                    <th style={{ padding: '8px' }}>Acções</th>
                  </tr>
                </thead>
                <tbody>
                  {approvals.map(item => (
                    <tr key={String(item.id)} style={{ borderBottom: borderCol }}>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 700 }}>{String(item.requestedAction || '')}</div>
                        <div style={{ fontSize: '0.7rem', color: textSub }}>{String(item.id)}</div>
                      </td>
                      <td style={{ padding: '8px' }}>{String(item.roleKey || '')} ({String(item.riskLevel || '')})</td>
                      <td style={{ padding: '8px' }}>{String(item.beneficiary || '—')}</td>
                      <td style={{ padding: '8px', fontWeight: 700 }}>{fmtCentimosKz(item.amountCentimos)}</td>
                      <td style={{ padding: '8px' }}>{String(item.status || '')} ({String(item.currentApprovals || 0)}/{String(item.requiredApprovals || 1)})</td>
                      <td style={{ padding: '8px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {(item.status === 'PENDING' || item.status === 'PARTIALLY_APPROVED') && (
                          <>
                            <button type="button" onClick={() => { void handleDecision(String(item.id), 'APPROVED'); }} style={{ padding: '4px 8px', borderRadius: '6px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '0.7rem', cursor: 'pointer' }}>Aprovar</button>
                            <button type="button" onClick={() => { void handleDecision(String(item.id), 'REJECTED'); }} style={{ padding: '4px 8px', borderRadius: '6px', border: 'none', background: '#dc2626', color: '#fff', fontSize: '0.7rem', cursor: 'pointer' }}>Rejeitar</button>
                            <button type="button" onClick={() => { void handleDecision(String(item.id), 'CLARIFICATION_REQUESTED'); }} style={{ padding: '4px 8px', borderRadius: '6px', border: borderCol, background: 'transparent', color: textMain, fontSize: '0.7rem', cursor: 'pointer' }}>Esclarecer</button>
                            <button type="button" onClick={() => { void handleDecision(String(item.id), 'CANCELLED'); }} style={{ padding: '4px 8px', borderRadius: '6px', border: borderCol, background: 'transparent', color: textSub, fontSize: '0.7rem', cursor: 'pointer' }}>Cancelar</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* D. NÍVEIS DE AUTONOMIA */}
      {section === 'autonomy' && autonomyData && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, fontSize: '0.82rem' }}>
            Catálogo reconciliado: <strong>{autonomyData.catalogSummary.total}</strong> funcionários ·{' '}
            <strong>{autonomyData.catalogSummary.humanRequiredCount}</strong> com HITL obrigatório ·{' '}
            <strong>{autonomyData.catalogSummary.apNoneCount}</strong> sob <code>AP.NONE</code> restrito a baixo risco.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' }}>
            {Object.values(autonomyData.definitions).map(def => (
              <div key={def.level} style={{ padding: '14px', borderRadius: '10px', background: cardBg, border: borderCol }}>
                <div style={{ fontWeight: 800, color: '#60a5fa' }}>{def.level} — {def.labelPt}</div>
                <div style={{ fontSize: '0.78rem', color: textSub, marginTop: '4px' }}>{def.descriptionPt}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* E. LIMITES FINANCEIROS EM AOA */}
      {section === 'limits' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <form onSubmit={e => { void handleCreateLimit(e); }} style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>
              Âmbito
              <select value={limScope} onChange={e => setLimScope(e.target.value)} style={inputStyle}>
                <option value="TENANT">Empresa (TENANT)</option>
                <option value="DEPARTMENT">Departamento</option>
                <option value="EMPLOYEE">Funcionário</option>
                <option value="USER">Utilizador</option>
                <option value="OPERATION">Operação</option>
                <option value="BENEFICIARY">Beneficiário</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>
              Identificador
              <input value={limScopeId} onChange={e => setLimScopeId(e.target.value)} placeholder="ID da empresa/dept/função" style={inputStyle} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>
              Unitário (AOA)
              <input value={limUnit} onChange={e => setLimUnit(e.target.value)} style={inputStyle} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>
              Diário (AOA)
              <input value={limDaily} onChange={e => setLimDaily(e.target.value)} style={inputStyle} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>
              Mensal (AOA)
              <input value={limMonthly} onChange={e => setLimMonthly(e.target.value)} style={inputStyle} />
            </label>
            <button type="submit" style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
              Guardar Limite AOA
            </button>
          </form>

          <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
            {limits.length === 0 ? (
              <div style={{ color: textSub, fontSize: '0.82rem' }}>Nenhum limite financeiro configurado. Operações monetárias permanecem bloqueadas até configuração.</div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: borderCol, color: textSub }}>
                      <th style={{ padding: '8px' }}>Âmbito</th>
                      <th style={{ padding: '8px' }}>Unitário</th>
                      <th style={{ padding: '8px' }}>Diário</th>
                      <th style={{ padding: '8px' }}>Utilizado / Reservado (Dia)</th>
                      <th style={{ padding: '8px' }}>Disponível</th>
                      <th style={{ padding: '8px' }}>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {limits.map(l => (
                      <tr key={String(l.id)} style={{ borderBottom: borderCol }}>
                        <td style={{ padding: '8px' }}>{String(l.scope_type)} · {String(l.scope_id)}</td>
                        <td style={{ padding: '8px' }}>{fmtCentimosKz(l.unit_limit_centimos)}</td>
                        <td style={{ padding: '8px' }}>{fmtCentimosKz(l.daily_limit_centimos)}</td>
                        <td style={{ padding: '8px' }}>{fmtCentimosKz(l.used_day_centimos)} / {fmtCentimosKz(l.reserved_day_centimos)}</td>
                        <td style={{ padding: '8px', fontWeight: 700 }}>{fmtCentimosKz(l.remaining_day_centimos)}</td>
                        <td style={{ padding: '8px' }}>{String(l.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* I. SUSPENSÃO DE EMERGÊNCIA */}
      {section === 'emergency' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <form onSubmit={e => { void handleSuspend(e); }} style={{ padding: '14px', borderRadius: '12px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <select value={suspScope} onChange={e => setSuspScope(e.target.value)} style={inputStyle}>
              <option value="EMPLOYEE">Funcionário digital</option>
              <option value="DEPARTMENT">Departamento</option>
              <option value="TENANT">Empresa</option>
              <option value="TOOL">Ferramenta</option>
              <option value="INTEGRATION">Integração</option>
              <option value="OPERATION_TYPE">Tipo de operação</option>
              <option value="AUTOMATION">Processo automático</option>
              <option value="PLATFORM">Plataforma completa</option>
            </select>
            <input value={suspTarget} onChange={e => setSuspTarget(e.target.value)} placeholder="Alvo (role_key, dept, *)" style={inputStyle} />
            <input value={suspReason} onChange={e => setSuspReason(e.target.value)} placeholder="Motivo da suspensão" style={{ ...inputStyle, minWidth: '220px' }} required />
            <button type="submit" style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#dc2626', color: '#fff', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}>
              Suspender Agora
            </button>
          </form>

          <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
            {suspensions.length === 0 ? (
              <div style={{ color: textSub, fontSize: '0.82rem' }}>Nenhuma suspensão de emergência registada.</div>
            ) : (
              suspensions.map(s => (
                <div key={String(s.id)} style={{ padding: '10px', borderBottom: borderCol, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{String(s.scope)} · {String(s.targetId)} — <span style={{ color: s.status === 'ACTIVE' ? '#f87171' : '#34d399' }}>{String(s.status)}</span></div>
                    <div style={{ fontSize: '0.75rem', color: textSub }}>Motivo: {String(s.reason)} · Por: {String(s.suspendedBy)}</div>
                  </div>
                  {s.status !== 'REACTIVATED' && (
                    <button
                      type="button"
                      onClick={() => {
                        void apiClient.reactivateSuspension(String(s.id), 'Reactivado pelo administrador após revalidação.').then(() => loadSection()).catch(err => setErrorMsg(err.message));
                      }}
                      style={{ padding: '6px 10px', borderRadius: '6px', border: borderCol, background: 'transparent', color: textMain, fontSize: '0.74rem', cursor: 'pointer' }}
                    >
                      Autorizar Reactivação
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* F, H. EXECUÇÕES / RECONCILIAÇÃO */}
      {(section === 'executing' || section === 'reconciliation') && (
        <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
          {executions.length === 0 ? (
            <div style={{ color: textSub, fontSize: '0.82rem' }}>Sem operações neste estado.</div>
          ) : (
            executions.map(ex => (
              <div key={String(ex.id)} style={{ padding: '8px 0', borderBottom: borderCol, fontSize: '0.78rem' }}>
                <strong>{String(ex.operation_type)}</strong> · {String(ex.status)} · Chave: <code>{String(ex.idempotency_key)}</code>
              </div>
            ))
          )}
        </div>
      )}

      {/* G & J. BLOQUEADAS & AUDITORIA */}
      {(section === 'blocked' || section === 'audit') && (
        <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
          {auditEvents.length === 0 ? (
            <div style={{ color: textSub, fontSize: '0.82rem' }}>Sem eventos de auditoria registados.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: borderCol, color: textSub }}>
                    <th style={{ padding: '6px' }}>Resultado</th>
                    <th style={{ padding: '6px' }}>Política</th>
                    <th style={{ padding: '6px' }}>Operação</th>
                    <th style={{ padding: '6px' }}>Funcionário</th>
                    <th style={{ padding: '6px' }}>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {auditEvents.map(ev => (
                    <tr key={String(ev.decision_id)} style={{ borderBottom: borderCol }}>
                      <td style={{ padding: '6px', fontWeight: 700, color: ev.allowed ? '#4ade80' : '#f87171' }}>{String(ev.outcome)}</td>
                      <td style={{ padding: '6px' }}>{String(ev.policy_applied)}</td>
                      <td style={{ padding: '6px' }}>{String(ev.operation)}</td>
                      <td style={{ padding: '6px' }}>{String(ev.role_key || '—')}</td>
                      <td style={{ padding: '6px' }}>{String(ev.reason)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* K. CONFIGURAÇÕES (FX & DELEGAÇÕES) */}
      {section === 'settings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <form onSubmit={e => { void handleCreateFx(e); }} style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <select value={fxCurrency} onChange={e => setFxCurrency(e.target.value)} style={inputStyle}>
              <option value="USD">USD → AOA</option>
              <option value="EUR">EUR → AOA</option>
            </select>
            <input value={fxRate} onChange={e => setFxRate(e.target.value)} placeholder="Taxa (ex.: 920)" style={inputStyle} required />
            <input value={fxSource} onChange={e => setFxSource(e.target.value)} placeholder="Fonte oficial" style={inputStyle} required />
            <button type="submit" style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>Registar Taxa FX</button>
          </form>
          <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, fontSize: '0.8rem' }}>
            <div><strong>Políticas FX activas:</strong> {fxPolicies.length} · <strong>Delegações registadas:</strong> {delegations.length}</div>
          </div>
        </div>
      )}
    </div>
  );
};
