'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  HardDrive,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  FileCheck2
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

interface DataAdminOverview {
  scope?: string;
  tenantId?: string;
  database?: {
    ok?: boolean;
    mode?: string;
    latencyMs?: number;
    rlsEnabledTables?: number;
  };
  storage?: {
    databaseBytes?: number;
    documentsCount?: number;
    documentsBytes?: number;
    tenantDocumentsBytes?: number;
    tenantDocumentsCount?: number;
  };
  lastBackup?: {
    status?: string;
    completed_at?: string;
    started_at?: string;
  } | null;
  nextScheduledBackupUtc?: string;
  rpoRto?: {
    targetRpoMinutes?: number;
    targetRtoMinutes?: number;
    measuredRtoSeconds?: number | null;
    implementedRpoNote?: string;
  };
  retention?: {
    daily_retention_days?: number;
    weekly_retention_weeks?: number;
    monthly_retention_months?: number;
    schedule_cron?: string;
    rpo_target_minutes?: number;
    rto_target_minutes?: number;
  } | null;
  alerts?: Array<{ severity: string; message: string }>;
}

function formatBytes(bytes: unknown): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDatePt(iso: unknown): string {
  if (!iso) return '—';
  const s = String(iso);
  return s.replace('T', ' ').slice(0, 19);
}

const STATUS_COLORS: Record<string, string> = {
  BACKUP_COMPLETO: '#10b981',
  BACKUP_RESTAURADO_E_VALIDADO: '#38bdf8',
  BACKUP_PARCIAL: '#f59e0b',
  BACKUP_FALHOU: '#ef4444',
  BACKUP_EM_EXECUCAO: '#60a5fa',
  BACKUP_NAO_VERIFICADO: '#94a3b8'
};

export const DataBackupRecoveryPanel: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  const [overview, setOverview] = useState<DataAdminOverview | null>(null);
  const [backups, setBackups] = useState<Array<Record<string, unknown>>>([]);
  const [restores, setRestores] = useState<Array<Record<string, unknown>>>([]);
  const [migrations, setMigrations] = useState<Array<Record<string, unknown>>>([]);
  const [reconciliations, setReconciliations] = useState<Array<Record<string, unknown>>>([]);
  const [documents, setDocuments] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    filename: string;
    format: string;
    sizeBytes: number;
    version: number;
    sha256: string;
    createdAt: string;
    status: string;
  } | null>(null);

  const [dailyDays, setDailyDays] = useState(14);
  const [weeklyWeeks, setWeeklyWeeks] = useState(8);
  const [monthlyMonths, setMonthlyMonths] = useState(12);
  const [scheduleCron, setScheduleCron] = useState('0 2 * * *');
  const [rpoTarget, setRpoTarget] = useState(15);
  const [rtoTarget, setRtoTarget] = useState(60);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.82)' : '#ffffff';
  const borderCol = isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#64748b';
  const inputStyle: React.CSSProperties = {
    padding: '7px 10px',
    borderRadius: '8px',
    border: isDark ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1',
    background: isDark ? '#0f172a' : '#f8fafc',
    color: textMain,
    fontSize: '0.8rem',
    width: '110px'
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const ov = (await apiClient.getDataAdminOverview()) as DataAdminOverview;
      setOverview(ov);
      if (ov.retention) {
        setDailyDays(Number(ov.retention.daily_retention_days || 14));
        setWeeklyWeeks(Number(ov.retention.weekly_retention_weeks || 8));
        setMonthlyMonths(Number(ov.retention.monthly_retention_months || 12));
        setScheduleCron(String(ov.retention.schedule_cron || '0 2 * * *'));
        setRpoTarget(Number(ov.retention.rpo_target_minutes || 15));
        setRtoTarget(Number(ov.retention.rto_target_minutes || 60));
      }
      const [migData, docsData] = await Promise.all([
        apiClient.getDataAdminMigrations().catch(() => ({ migrations: [], reconciliations: [] })),
        apiClient.listCompanyDocuments().catch(() => ({ tenantId: '', count: 0, documents: [] }))
      ]);
      setMigrations(migData.migrations || []);
      setReconciliations(migData.reconciliations || []);
      setDocuments(docsData.documents || []);

      if (ov.scope === 'PLATFORM') {
        const [bRes, rRes] = await Promise.all([
          apiClient.listDataAdminBackups().catch(() => ({ backups: [] })),
          apiClient.listDataAdminRestores().catch(() => ({ restores: [] }))
        ]);
        setBackups(bRes.backups || []);
        setRestores(rRes.restores || []);
      } else {
        setBackups([]);
        setRestores([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Painel de dados indisponível.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRunBackup = async () => {
    setBusyAction('backup');
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiClient.runDataAdminBackup();
      setFeedback(`Backup ${res.backupId} concluído com estado ${res.status} (${res.durationMs} ms).`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao executar backup.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyBackup = async (id: string) => {
    setBusyAction(`verify_${id}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiClient.verifyDataAdminBackup(id);
      setFeedback(`Integridade de ${id}: ${res.status} (${res.documentsPresentAndValid}/${res.documentsExpected} docs válidos).`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao verificar integridade.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('retention');
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.updateDataAdminRetention({
        dailyRetentionDays: dailyDays,
        weeklyRetentionWeeks: weeklyWeeks,
        monthlyRetentionMonths: monthlyMonths,
        scheduleCron,
        timezone: 'Africa/Luanda',
        rpoTargetMinutes: rpoTarget,
        rtoTargetMinutes: rtoTarget
      });
      setFeedback('Política de retenção e agendamento (Africa/Luanda) actualizada no PostgreSQL.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao actualizar política de retenção.');
    } finally {
      setBusyAction(null);
    }
  };

  const isPlatform = overview?.scope === 'PLATFORM';

  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', color: textMain, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.26rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px', margin: 0 }}>
            <Database size={22} color="#38bdf8" /> DADOS, BACKUPS E RECUPERAÇÃO
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: textSub }}>
            Estado PostgreSQL, políticas RLS, armazenamento documental, backups verificáveis, retenção (Africa/Luanda) e indicadores RPO/RTO.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => { void loadAll(); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '8px', border: borderCol, background: cardBg, color: textMain, fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
          >
            <RefreshCw size={14} /> Actualizar
          </button>
          {isPlatform && (
            <button
              type="button"
              disabled={busyAction === 'backup'}
              onClick={() => { void handleRunBackup(); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
            >
              <Play size={14} /> {busyAction === 'backup' ? 'A executar backup...' : 'Executar Backup Agora'}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div role="alert" style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(239,68,68,0.12)', color: isDark ? '#fca5a5' : '#991b1b', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={16} /> <span><strong>Erro / Restrição:</strong> {errorMsg}</span>
        </div>
      )}

      {feedback && (
        <div style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(16,185,129,0.45)', background: 'rgba(16,185,129,0.12)', color: isDark ? '#6ee7b7' : '#065f46', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={16} /> {feedback}
        </div>
      )}

      {loading && <div style={{ fontSize: '0.82rem', color: textSub }}>A consultar estado real do PostgreSQL...</div>}

      {overview && (
        <>
          <div style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.3)', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Lock size={15} color="#60a5fa" style={{ flexShrink: 0 }} />
            <span>
              Âmbito: <strong>{isPlatform ? 'PLATAFORMA COMPLETA (SUPER_ADMIN)' : `EMPRESA ${String(overview.tenantId || '')} (ACESSO ISOLADO — backups globais vedados)`}</strong>.{' '}
              Restauro destrutivo em produção encontra-se <strong>desactivado</strong> nesta interface por segurança.
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
              <div style={{ fontSize: '0.72rem', color: textSub, display: 'flex', justifyContent: 'space-between' }}><span>A. Base de Dados</span><Database size={14} color={overview.database?.ok ? '#10b981' : '#ef4444'} /></div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, marginTop: '6px' }}>{overview.database?.ok ? 'OPERACIONAL' : 'INDISPONÍVEL'}</div>
              <div style={{ fontSize: '0.72rem', color: textSub }}>{String(overview.database?.mode || '')} · {String(overview.database?.latencyMs ?? 0)} ms · {String(overview.database?.rlsEnabledTables ?? 0)} tabelas RLS</div>
            </div>

            <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
              <div style={{ fontSize: '0.72rem', color: textSub, display: 'flex', justifyContent: 'space-between' }}><span>B. Armazenamento</span><HardDrive size={14} color="#38bdf8" /></div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, marginTop: '6px' }}>
                {isPlatform ? formatBytes(overview.storage?.databaseBytes) : formatBytes(overview.storage?.tenantDocumentsBytes)}
              </div>
              <div style={{ fontSize: '0.72rem', color: textSub }}>
                {isPlatform ? `${overview.storage?.documentsCount ?? 0} docs (${formatBytes(overview.storage?.documentsBytes)})` : `${overview.storage?.tenantDocumentsCount ?? 0} documento(s) da empresa`}
              </div>
            </div>

            <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
              <div style={{ fontSize: '0.72rem', color: textSub, display: 'flex', justifyContent: 'space-between' }}><span>C. Último Backup</span><ShieldCheck size={14} color={STATUS_COLORS[String(overview.lastBackup?.status || '')] || '#94a3b8'} /></div>
              <div style={{ fontSize: '0.96rem', fontWeight: 800, marginTop: '6px', color: STATUS_COLORS[String(overview.lastBackup?.status || '')] || textSub }}>
                {overview.lastBackup?.status || 'NENHUM REGISTADO'}
              </div>
              <div style={{ fontSize: '0.72rem', color: textSub }}>{formatDatePt(overview.lastBackup?.completed_at || overview.lastBackup?.started_at)}</div>
            </div>

            <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
              <div style={{ fontSize: '0.72rem', color: textSub, display: 'flex', justifyContent: 'space-between' }}><span>D. Próximo Backup</span><Clock size={14} color="#a78bfa" /></div>
              <div style={{ fontSize: '0.96rem', fontWeight: 800, marginTop: '6px' }}>{formatDatePt(overview.nextScheduledBackupUtc)} UTC</div>
              <div style={{ fontSize: '0.72rem', color: textSub }}>02:00 Africa/Luanda (configurável)</div>
            </div>

            <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
              <div style={{ fontSize: '0.72rem', color: textSub }}>K. Meta RPO / RTO</div>
              <div style={{ fontSize: '0.96rem', fontWeight: 800, marginTop: '6px' }}>RPO ≤ {overview.rpoRto?.targetRpoMinutes}m · RTO ≤ {overview.rpoRto?.targetRtoMinutes}m</div>
              <div style={{ fontSize: '0.7rem', color: '#f59e0b' }}>
                {overview.rpoRto?.measuredRtoSeconds != null ? `Último restauro medido: ${overview.rpoRto.measuredRtoSeconds}s` : 'Sem WAL/PITR em produção'}
              </div>
            </div>
          </div>

          <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '0.92rem', fontWeight: 800 }}>J. Alertas Operacionais</h2>
            {(overview.alerts || []).length === 0 ? (
              <div style={{ fontSize: '0.78rem', color: '#10b981' }}>Sem alertas activos para este âmbito.</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {(overview.alerts || []).map((a, i) => (
                  <li key={i} style={{ color: a.severity === 'HIGH' ? '#f87171' : (a.severity === 'MEDIUM' ? '#fbbf24' : textSub) }}>
                    <strong>[{a.severity}]</strong> {a.message}
                  </li>
                ))}
              </ul>
            )}
            <div style={{ marginTop: '8px', fontSize: '0.72rem', color: textSub }}>{overview.rpoRto?.implementedRpoNote}</div>
          </div>

          {isPlatform && (
            <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
              <h2 style={{ margin: '0 0 10px', fontSize: '0.92rem', fontWeight: 800 }}>E. Histórico de Backups &amp; F. Integridade ({backups.length})</h2>
              {backups.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: textSub }}>Nenhum backup registado neste ambiente.</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', minWidth: '640px', borderCollapse: 'collapse', fontSize: '0.76rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: borderCol, color: textSub }}>
                        <th style={{ padding: '6px' }}>ID</th>
                        <th style={{ padding: '6px' }}>Estado</th>
                        <th style={{ padding: '6px' }}>Docs</th>
                        <th style={{ padding: '6px' }}>Tamanho</th>
                        <th style={{ padding: '6px' }}>Duração</th>
                        <th style={{ padding: '6px' }}>Encriptado</th>
                        <th style={{ padding: '6px' }}>Acções</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backups.map(b => (
                        <tr key={String(b.id)} style={{ borderBottom: borderCol }}>
                          <td style={{ padding: '6px' }}><code>{String(b.id)}</code></td>
                          <td style={{ padding: '6px', fontWeight: 700, color: STATUS_COLORS[String(b.status)] || textMain }}>{String(b.status)}</td>
                          <td style={{ padding: '6px' }}>{String(b.documents_verified ?? 0)}/{String(b.documents_count ?? 0)}</td>
                          <td style={{ padding: '6px' }}>{formatBytes(b.size_bytes)}</td>
                          <td style={{ padding: '6px' }}>{b.duration_ms ? `${String(b.duration_ms)} ms` : '—'}</td>
                          <td style={{ padding: '6px' }}>{b.encrypted ? 'AES-256-GCM' : 'Não'}</td>
                          <td style={{ padding: '6px' }}>
                            <button
                              type="button"
                              disabled={busyAction === `verify_${String(b.id)}`}
                              onClick={() => { void handleVerifyBackup(String(b.id)); }}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 8px', borderRadius: '6px', border: borderCol, background: 'transparent', color: textMain, fontSize: '0.7rem', cursor: 'pointer' }}
                            >
                              <FileCheck2 size={12} /> Verificar Integridade
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {isPlatform && (
            <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
              <h2 style={{ margin: '0 0 8px', fontSize: '0.92rem', fontWeight: 800 }}>G. Histórico de Restauros Verificados ({restores.length})</h2>
              {restores.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: textSub }}>Nenhum restauro de verificação registado.</div>
              ) : (
                restores.map(r => (
                  <div key={String(r.id)} style={{ padding: '6px 0', borderBottom: borderCol, fontSize: '0.76rem' }}>
                    <strong>{String(r.backup_id)}</strong> → <code>{String(r.target_db_name)}</code> ({String(r.status)}) · {String(r.recovery_duration_ms)} ms · Divergências: {String(r.divergence_count)}
                  </div>
                ))
              )}
            </div>
          )}

          {isPlatform && (
            <form onSubmit={e => { void handleSaveRetention(e); }} style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol, display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800 }}>H. Política de Retenção &amp; Agendamento (Africa/Luanda)</h2>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>Diária (dias)<input type="number" min={1} value={dailyDays} onChange={e => setDailyDays(Number(e.target.value))} style={inputStyle} /></label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>Semanal (sem.)<input type="number" min={1} value={weeklyWeeks} onChange={e => setWeeklyWeeks(Number(e.target.value))} style={inputStyle} /></label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>Mensal (meses)<input type="number" min={1} value={monthlyMonths} onChange={e => setMonthlyMonths(Number(e.target.value))} style={inputStyle} /></label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>Cron (Luanda)<input value={scheduleCron} onChange={e => setScheduleCron(e.target.value)} style={{ ...inputStyle, width: '130px' }} /></label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>Meta RPO (min)<input type="number" min={1} value={rpoTarget} onChange={e => setRpoTarget(Number(e.target.value))} style={inputStyle} /></label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: textSub }}>Meta RTO (min)<input type="number" min={1} value={rtoTarget} onChange={e => setRtoTarget(Number(e.target.value))} style={inputStyle} /></label>
                <button type="submit" disabled={busyAction === 'retention'} style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
                  Guardar Política
                </button>
              </div>
            </form>
          )}

          <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '0.92rem', fontWeight: 800 }}>I. Estado das Migrações PostgreSQL ({migrations.length})</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.76rem' }}>
              {migrations.map(m => (
                <div key={String(m.version)}>
                  <strong style={{ color: '#10b981' }}>✓ {String(m.version)}</strong> — {String(m.description)}
                </div>
              ))}
            </div>
            {reconciliations.length > 0 && (
              <div style={{ marginTop: '10px', fontSize: '0.74rem', color: textSub }}>
                Última reconciliação: <strong>{String(reconciliations[0].status)}</strong> (divergências: {String(reconciliations[0].total_divergence)})
              </div>
            )}
          </div>

          <div style={{ padding: '14px', borderRadius: '12px', background: cardBg, border: borderCol }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '0.92rem', fontWeight: 800 }}>L. Documentos da Empresa — Download Autorizado ({documents.length})</h2>
            {documents.length === 0 ? (
              <div style={{ fontSize: '0.78rem', color: textSub }}>Nenhum documento registado para a empresa activa.</div>
            ) : (
              <div style={{ overflowX: 'auto', width: '100%' }}>
                <table style={{ width: '100%', minWidth: '600px', borderCollapse: 'collapse', fontSize: '0.76rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: borderCol, color: textSub }}>
                      <th style={{ padding: '6px' }}>Ficheiro</th>
                      <th style={{ padding: '6px' }}>Formato</th>
                      <th style={{ padding: '6px' }}>Tamanho</th>
                      <th style={{ padding: '6px' }}>Versão</th>
                      <th style={{ padding: '6px' }}>SHA-256</th>
                      <th style={{ padding: '6px' }}>Acção</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.slice(0, 30).map(doc => (
                      <tr key={String(doc.id)} style={{ borderBottom: borderCol }}>
                        <td style={{ padding: '6px', fontWeight: 600 }}>{String(doc.filename || doc.id)}</td>
                        <td style={{ padding: '6px' }}>{String(doc.format || '—')}</td>
                        <td style={{ padding: '6px', whiteSpace: 'nowrap' }}>{formatBytes(doc.size_bytes)}</td>
                        <td style={{ padding: '6px' }}>v{String(doc.current_version || 1)}</td>
                        <td style={{ padding: '6px', fontFamily: 'monospace', fontSize: '0.68rem' }}>{String(doc.sha256 || '').slice(0, 12)}…</td>
                        <td style={{ padding: '6px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            data-testid={`doc-preview-${String(doc.id)}`}
                            onClick={() => {
                              setPreviewDoc({
                                id: String(doc.id),
                                filename: String(doc.filename || `doc_${String(doc.id)}`),
                                format: String(doc.format || '—'),
                                sizeBytes: Number(doc.size_bytes || 0),
                                version: Number(doc.current_version || 1),
                                sha256: String(doc.sha256 || ''),
                                createdAt: formatDatePt(doc.created_at),
                                status: String(doc.status || 'ACTIVO')
                              });
                            }}
                            style={{ padding: '4px 10px', borderRadius: '6px', border: borderCol, background: 'transparent', color: textMain, fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Pré-visualizar
                          </button>
                          <button
                            type="button"
                            data-testid={`doc-download-${String(doc.id)}`}
                            onClick={() => {
                              void apiClient
                                .downloadCompanyDocument(String(doc.id), String(doc.filename || `doc_${String(doc.id)}`))
                                .then(r => setFeedback(`Download concluído: ${String(doc.filename)} (${r.size} bytes · SHA-256 ${r.sha256.slice(0, 12)}…)`))
                                .catch(e => setErrorMsg(e instanceof Error ? e.message : 'Erro no download.'));
                            }}
                            style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Descarregar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {previewDoc && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Pré-visualização de ${previewDoc.filename}`}
              data-testid="doc-preview-modal"
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(2, 6, 23, 0.72)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 9999,
                padding: '20px'
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: '560px',
                  borderRadius: '14px',
                  background: isDark ? '#0f172a' : '#ffffff',
                  border: borderCol,
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  color: textMain
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>Pré-visualização do Documento</h3>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    style={{ padding: '4px 10px', borderRadius: '6px', border: borderCol, background: 'transparent', color: textMain, cursor: 'pointer', fontSize: '0.75rem' }}
                  >
                    Fechar
                  </button>
                </div>
                <div style={{ fontSize: '0.82rem', display: 'grid', gridTemplateColumns: '130px 1fr', gap: '6px 10px' }}>
                  <span style={{ color: textSub }}>Ficheiro:</span><strong>{previewDoc.filename}</strong>
                  <span style={{ color: textSub }}>Identificador:</span><code>{previewDoc.id}</code>
                  <span style={{ color: textSub }}>Formato:</span><span>{previewDoc.format}</span>
                  <span style={{ color: textSub }}>Tamanho:</span><span>{formatBytes(previewDoc.sizeBytes)}</span>
                  <span style={{ color: textSub }}>Versão / Estado:</span><span>v{previewDoc.version} · {previewDoc.status}</span>
                  <span style={{ color: textSub }}>Criado em:</span><span>{previewDoc.createdAt}</span>
                  <span style={{ color: textSub }}>SHA-256:</span><code style={{ wordBreak: 'break-all', fontSize: '0.72rem' }}>{previewDoc.sha256}</code>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    style={{ padding: '7px 14px', borderRadius: '8px', border: borderCol, background: 'transparent', color: textMain, fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    data-testid="doc-preview-modal-download"
                    onClick={() => {
                      void apiClient
                        .downloadCompanyDocument(previewDoc.id, previewDoc.filename)
                        .then(r => {
                          setFeedback(`Download concluído: ${previewDoc.filename} (${r.size} bytes · SHA-256 ${r.sha256.slice(0, 12)}…)`);
                          setPreviewDoc(null);
                        })
                        .catch(e => setErrorMsg(e instanceof Error ? e.message : 'Erro no download.'));
                    }}
                    style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
                  >
                    Descarregar Ficheiro
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
