import React, { useCallback, useEffect, useState } from 'react';
import { CANONICAL_500_ROLES } from '@ai-employee/rolepack';
import { apiClient } from '../../lib/apiClient';
import { translateRoleName } from '../../lib/roleTranslations';
import { emitToast } from './ToastContext';
import { CalendarClock, Play, Plus, Trash2, Power } from 'lucide-react';

interface RoutineItem {
  id: string;
  title: string;
  roleKey: string;
  displayName: string;
  department: string;
  instruction: string;
  cadence: 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY';
  hourUtc: number;
  minuteUtc: number;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  outputFormat: 'PDF' | 'DOCX' | 'XLSX' | 'TXT';
  deliveryChannel?: 'IN_APP' | 'EMAIL' | 'WHATSAPP';
  deliveryRecipient?: string | null;
  active: boolean;
  nextRunAt: string;
  lastRunAt?: string | null;
  lastStatus?: string | null;
  runCount: number;
}

interface RoutineRunItem {
  id: string;
  routineId: string;
  title: string;
  roleKey: string;
  triggerType: string;
  status: string;
  taskId?: string | null;
  approvalId?: string | null;
  executedAt: string;
}

const CADENCE_LABELS: Record<string, string> = {
  DAILY: 'Todos os dias',
  WEEKDAYS: 'Dias úteis (Seg–Sex)',
  WEEKLY: 'Semanal',
  MONTHLY: 'Mensal'
};

export const ScheduledRoutinesPanel: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [runs, setRuns] = useState<RoutineRunItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('Resumo Semanal de Tesouraria');
  const [roleKey, setRoleKey] = useState('ceo_assistant');
  const [cadence, setCadence] = useState<'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY'>('WEEKLY');
  const [hourUtc, setHourUtc] = useState(8);
  const [minuteUtc, setMinuteUtc] = useState(0);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [dayOfMonth, setDayOfMonth] = useState(10);
  const [outputFormat, setOutputFormat] = useState<'PDF' | 'DOCX' | 'XLSX'>('PDF');
  const [deliveryChannel, setDeliveryChannel] = useState<'IN_APP' | 'EMAIL' | 'WHATSAPP'>('IN_APP');
  const [deliveryRecipient, setDeliveryRecipient] = useState('');
  const [instruction, setInstruction] = useState('Gerar resumo executivo com indicadores principais, pendências prioritárias e recomendações para a direcção.');

  const loadData = useCallback(async () => {
    if (!apiClient.getToken()) return;
    setLoading(true);
    try {
      const res = await apiClient.listRoutines();
      setRoutines(res.routines || []);
      setRuns(res.runs || []);
    } catch (err) {
      emitToast({ title: 'Falha ao carregar rotinas', description: err instanceof Error ? err.message : 'Erro API', variant: 'warning' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.createRoutine({
        title,
        roleKey,
        cadence,
        hourUtc: Number(hourUtc),
        minuteUtc: Number(minuteUtc),
        dayOfWeek: cadence === 'WEEKLY' ? Number(dayOfWeek) : undefined,
        dayOfMonth: cadence === 'MONTHLY' ? Number(dayOfMonth) : undefined,
        outputFormat,
        deliveryChannel,
        deliveryRecipient: deliveryChannel === 'IN_APP' ? undefined : deliveryRecipient,
        instruction
      });
      emitToast({ title: 'Rotina agendada criada no PostgreSQL', variant: 'success' });
      setShowForm(false);
      await loadData();
    } catch (err) {
      emitToast({ title: 'Erro ao criar rotina', description: err instanceof Error ? err.message : 'Verifique os campos.', variant: 'error' });
    }
  };

  const handleToggle = async (r: RoutineItem) => {
    try {
      await apiClient.updateRoutine(r.id, { active: !r.active });
      emitToast({ title: r.active ? 'Rotina pausada' : 'Rotina reactivada', variant: 'info' });
      await loadData();
    } catch (err) {
      emitToast({ title: 'Erro ao actualizar rotina', description: err instanceof Error ? err.message : '', variant: 'error' });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.deleteRoutine(id);
      emitToast({ title: 'Rotina removida', variant: 'info' });
      await loadData();
    } catch (err) {
      emitToast({ title: 'Erro ao remover rotina', description: err instanceof Error ? err.message : '', variant: 'error' });
    }
  };

  const handleRunNow = async (r: RoutineItem) => {
    setRunningId(r.id);
    try {
      const res = await apiClient.runRoutineNow(r.id);
      if (res.status === 'PENDING_HUMAN_APPROVAL') {
        emitToast({ title: 'Aguardando Aprovação HITL', description: `Aprovação criada: ${res.approvalId}`, variant: 'warning' });
      } else if (res.status === 'COMPLETED') {
        emitToast({ title: 'Rotina executada com sucesso', description: `Tarefa gerada: ${res.taskId}`, variant: 'success' });
      } else {
        emitToast({ title: 'Execução falhou', description: res.error || 'Verifique o histórico.', variant: 'error' });
      }
      await loadData();
    } catch (err) {
      emitToast({ title: 'Erro na execução manual', description: err instanceof Error ? err.message : '', variant: 'error' });
    } finally {
      setRunningId(null);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 10px',
    borderRadius: '8px',
    border: isDark ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1',
    background: isDark ? '#0f172a' : '#fff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '0.8rem'
  };

  if (!apiClient.getToken()) {
    return (
      <div style={{ padding: '18px', borderRadius: '10px', border: isDark ? '1px dashed rgba(148,163,184,0.3)' : '1px dashed #cbd5e1', fontSize: '0.84rem', color: isDark ? '#94a3b8' : '#64748b' }}>
        Inicie sessão na plataforma para gerir e executar rotinas agendadas reais persistidas no PostgreSQL.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>
          <CalendarClock size={16} color="#38bdf8" />
          <span>{routines.filter(r => r.active).length} rotina(s) activa(s) · execução automática de minuto a minuto no servidor API.</span>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(s => !s)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
        >
          <Plus size={14} /> {showForm ? 'Fechar Formulário' : 'Nova Rotina Agendada'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} style={{ padding: '16px', borderRadius: '10px', background: isDark ? 'rgba(15,23,42,0.7)' : '#f8fafc', border: isDark ? '1px solid rgba(56,189,248,0.28)' : '1px solid #bfdbfe', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Título da Rotina *</label>
            <input required value={title} onChange={e => setTitle(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Funcionário de IA *</label>
            <select value={roleKey} onChange={e => setRoleKey(e.target.value)} style={inputStyle}>
              {CANONICAL_500_ROLES.map(r => (
                <option key={r.role_key} value={r.role_key}>
                  {translateRoleName(r.display_name)} ({r.role_key})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Frequência</label>
            <select value={cadence} onChange={e => setCadence(e.target.value as RoutineItem['cadence'])} style={inputStyle}>
              <option value="DAILY">Todos os dias</option>
              <option value="WEEKDAYS">Dias úteis (Seg–Sex)</option>
              <option value="WEEKLY">Semanal</option>
              <option value="MONTHLY">Mensal</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Hora (UTC)</label>
              <input type="number" min={0} max={23} value={hourUtc} onChange={e => setHourUtc(Number(e.target.value))} style={inputStyle} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Minuto</label>
              <input type="number" min={0} max={59} value={minuteUtc} onChange={e => setMinuteUtc(Number(e.target.value))} style={inputStyle} />
            </div>
          </div>
          {cadence === 'WEEKLY' && (
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Dia da Semana</label>
              <select value={dayOfWeek} onChange={e => setDayOfWeek(Number(e.target.value))} style={inputStyle}>
                <option value={1}>Segunda-feira</option>
                <option value={2}>Terça-feira</option>
                <option value={3}>Quarta-feira</option>
                <option value={4}>Quinta-feira</option>
                <option value={5}>Sexta-feira</option>
              </select>
            </div>
          )}
          {cadence === 'MONTHLY' && (
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Dia do Mês (1–28)</label>
              <input type="number" min={1} max={28} value={dayOfMonth} onChange={e => setDayOfMonth(Number(e.target.value))} style={inputStyle} />
            </div>
          )}
          <div>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Formato de Saída</label>
            <select value={outputFormat} onChange={e => setOutputFormat(e.target.value as 'PDF' | 'DOCX' | 'XLSX')} style={inputStyle}>
              <option value="PDF">PDF Timbrado</option>
              <option value="DOCX">Word (.docx)</option>
              <option value="XLSX">Excel (.xlsx)</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Canal de Entrega</label>
            <select value={deliveryChannel} onChange={e => setDeliveryChannel(e.target.value as 'IN_APP' | 'EMAIL' | 'WHATSAPP')} style={inputStyle}>
              <option value="IN_APP">Apenas na Plataforma</option>
              <option value="EMAIL">Email (com anexo)</option>
              <option value="WHATSAPP">WhatsApp</option>
            </select>
          </div>
          {deliveryChannel !== 'IN_APP' && (
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>{deliveryChannel === 'EMAIL' ? 'Email Destino' : 'WhatsApp (+244...)'}</label>
              <input value={deliveryRecipient} onChange={e => setDeliveryRecipient(e.target.value)} placeholder={deliveryChannel === 'EMAIL' ? 'direccao@empresa.ao' : '+244923000000'} style={inputStyle} />
            </div>
          )}
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Instrução da Tarefa *</label>
            <textarea required rows={2} value={instruction} onChange={e => setInstruction(e.target.value)} style={inputStyle} />
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="submit" style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}>
              Guardar Rotina
            </button>
          </div>
        </form>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
          <thead>
            <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
              <th style={{ padding: '8px' }}>ROTINA</th>
              <th style={{ padding: '8px' }}>FUNCIONÁRIO</th>
              <th style={{ padding: '8px' }}>CADÊNCIA</th>
              <th style={{ padding: '8px' }}>PRÓXIMA</th>
              <th style={{ padding: '8px' }}>EXECUÇÕES</th>
              <th style={{ padding: '8px' }}>ESTADO</th>
              <th style={{ padding: '8px' }}>ACÇÕES</th>
            </tr>
          </thead>
          <tbody>
            {routines.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '16px', textAlign: 'center', color: isDark ? '#94a3b8' : '#64748b' }}>
                  {loading ? 'A carregar rotinas...' : 'Sem rotinas configuradas. Clique em "Nova Rotina Agendada" para automatizar o trabalho da sua equipa.'}
                </td>
              </tr>
            ) : routines.map(r => (
              <tr key={r.id} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9' }}>
                <td style={{ padding: '8px', fontWeight: 700 }}>{r.title}</td>
                <td style={{ padding: '8px' }}>{translateRoleName(r.displayName)}</td>
                <td style={{ padding: '8px' }}>{CADENCE_LABELS[r.cadence] || r.cadence} ({String(r.hourUtc).padStart(2, '0')}:{String(r.minuteUtc).padStart(2, '0')} UTC)</td>
                <td style={{ padding: '8px', fontSize: '0.74rem', color: isDark ? '#94a3b8' : '#64748b' }}>{new Date(r.nextRunAt).toLocaleString('pt-PT')}</td>
                <td style={{ padding: '8px', fontFamily: 'monospace' }}>{r.runCount || 0}</td>
                <td style={{ padding: '8px' }}>
                  <span style={{ padding: '2px 8px', borderRadius: '6px', background: r.active ? 'rgba(34,197,94,0.16)' : 'rgba(148,163,184,0.16)', color: r.active ? '#4ade80' : '#94a3b8', fontWeight: 700, fontSize: '0.72rem' }}>
                    {r.active ? 'ACTIVA' : 'PAUSADA'}
                  </span>
                </td>
                <td style={{ padding: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button type="button" disabled={runningId === r.id} onClick={() => void handleRunNow(r)} title="Executar Agora" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 8px', borderRadius: '6px', border: 'none', background: 'rgba(56,189,248,0.18)', color: '#38bdf8', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                    <Play size={12} /> {runningId === r.id ? '...' : 'Executar'}
                  </button>
                  <button type="button" onClick={() => void handleToggle(r)} title={r.active ? 'Pausar' : 'Activar'} style={{ padding: '4px 8px', borderRadius: '6px', border: 'none', background: 'rgba(245,158,11,0.18)', color: '#fbbf24', cursor: 'pointer' }}>
                    <Power size={12} />
                  </button>
                  <button type="button" onClick={() => void handleDelete(r.id)} title="Eliminar" style={{ padding: '4px 8px', borderRadius: '6px', border: 'none', background: 'rgba(239,68,68,0.18)', color: '#f87171', cursor: 'pointer' }}>
                    <Trash2 size={12} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {runs.length > 0 && (
        <div>
          <div style={{ fontSize: '0.78rem', fontWeight: 800, marginBottom: '8px', color: isDark ? '#cbd5e1' : '#334155' }}>Histórico Recente de Execuções ({runs.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto' }}>
            {runs.slice(0, 12).map(run => (
              <div key={run.id} style={{ padding: '8px 12px', borderRadius: '8px', background: isDark ? 'rgba(15,23,42,0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', gap: '8px', flexWrap: 'wrap' }}>
                <span><b>{run.title}</b> · {run.triggerType === 'MANUAL' ? 'Manual' : 'Automática'}</span>
                <span style={{ color: run.status === 'COMPLETED' ? '#4ade80' : run.status === 'PENDING_HUMAN_APPROVAL' ? '#fbbf24' : '#f87171', fontWeight: 700 }}>{run.status}</span>
                <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>{new Date(run.executedAt).toLocaleString('pt-PT')}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
