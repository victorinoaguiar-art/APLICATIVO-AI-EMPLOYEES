import React, { useState, useEffect } from 'react';
import {
  ChevronRight,
  X,
  CheckCircle2,
  Sparkles
} from 'lucide-react';
import { useNavigation } from '../NavigationContext';
import { emitToast } from './ToastContext';

export const COLORS = {
  operacao: '#38bdf8',     // Quantum Cyan
  sucesso: '#10b981',      // Emerald Signal
  revisao: '#f59e0b',      // Solar Amber
  risco: '#f43f5e',        // Laser Rose
  ia: '#8b5cf6',           // Neural Violet
  conhecimento: '#06b6d4', // Bio Teal
};

// Action Types for Action Taxonomy
export type ActionType =
  | 'UI_FILTER'
  | 'UI_SEARCH'
  | 'UI_SORT'
  | 'UI_TAB'
  | 'NAVIGATION'
  | 'OPEN_MODAL'
  | 'CRUD_CREATE'
  | 'CRUD_EDIT'
  | 'RESUME'
  | 'PAUSE'
  | 'CANCEL'
  | 'APPROVAL'
  | 'DOWNLOAD'
  | 'EXPORT';

// Helper to classify action by button label
export function classifyAction(label: string): ActionType {
  const lower = label.toLowerCase();
  if (lower.includes('filtrar') || lower.includes('pesquisar') || lower.includes('mostrar') || lower.includes('procurar')) {
    return 'UI_FILTER';
  }
  if (lower.includes('retomar') || lower.includes('activar') || lower.includes('ativar') || lower.includes('reabrir')) {
    return 'RESUME';
  }
  if (lower.includes('pausar') || lower.includes('suspender')) {
    return 'PAUSE';
  }
  if (lower.includes('abrir') || lower.includes('ver') || lower.includes('detalhe')) {
    return 'NAVIGATION';
  }
  if (lower.includes('baixar') || lower.includes('download')) {
    return 'DOWNLOAD';
  }
  if (lower.includes('exportar')) {
    return 'EXPORT';
  }
  if (lower.includes('aprovar') || lower.includes('rejeitar')) {
    return 'APPROVAL';
  }
  if (lower.includes('criar') || lower.includes('contratar') || lower.includes('adicionar') || lower.includes('ligar') || lower.includes('novo')) {
    return 'CRUD_CREATE';
  }
  return 'NAVIGATION';
}

// Hook to automatically detect theme
export const useIsDark = (overrideIsDark?: boolean) => {
  const [isDark, setIsDark] = useState<boolean>(true);

  useEffect(() => {
    const checkTheme = () => {
      const isLightClass = document.body.classList.contains('theme-light');
      setIsDark(!isLightClass);
    };
    checkTheme();
    const observer = new MutationObserver(checkTheme);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return overrideIsDark !== undefined ? overrideIsDark : isDark;
};

export interface KpiCardProps {
  label: string;
  value: string | number;
  change?: string;
  statusColor?: string;
  isDark?: boolean;
}

export const KpiCard: React.FC<KpiCardProps> = ({ label, value, change, statusColor = COLORS.operacao, isDark: overrideIsDark }) => {
  const isDark = useIsDark(overrideIsDark);

  return (
    <div
      className="kpi-card"
      style={{
        position: 'relative',
        overflow: 'hidden',
        padding: '20px 22px',
        borderRadius: '16px',
        border: isDark ? '1px solid rgba(148, 163, 184, 0.14)' : '1px solid rgba(15, 23, 42, 0.08)',
        background: isDark
          ? 'linear-gradient(180deg, rgba(16, 25, 48, 0.84) 0%, rgba(9, 14, 29, 0.88) 100%)'
          : 'linear-gradient(180deg, #ffffff 0%, #f8fafd 100%)',
        boxShadow: isDark
          ? '0 10px 30px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.06)'
          : '0 6px 24px rgba(15, 23, 42, 0.05)'
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '2px',
          background: `linear-gradient(90deg, ${statusColor} 0%, transparent 85%)`,
          opacity: isDark ? 0.9 : 0.75
        }}
      />
      <div style={{ fontSize: '0.73rem', color: isDark ? '#94a3b8' : '#475569', marginBottom: '8px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {label}
      </div>
      <div
        style={{
          fontFamily: "'Space Grotesk', 'Outfit', system-ui, sans-serif",
          fontSize: '1.95rem',
          fontWeight: 700,
          color: isDark ? '#f8fafc' : '#0b1120',
          letterSpacing: '-0.03em',
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1.1
        }}
      >
        {value === '' || value === null || value === undefined ? '--' : value}
      </div>
      {change && (
        <div style={{ fontSize: '0.74rem', color: statusColor, marginTop: '8px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: statusColor, boxShadow: `0 0 8px ${statusColor}` }} />
          {change}
        </div>
      )}
    </div>
  );
};

export interface ContentBoxProps {
  code?: string;
  title: string;
  tag?: string;
  children?: React.ReactNode;
  activeTab?: string;
  isDark?: boolean;
}

export const ContentBox: React.FC<ContentBoxProps> = ({ code, title, tag, children, activeTab, isDark: overrideIsDark }) => {
  const isDark = useIsDark(overrideIsDark);
  return (
    <div
      className="surface-box"
      style={{
        background: isDark ? 'rgba(10, 16, 32, 0.78)' : '#ffffff',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        border: isDark ? '1px solid rgba(148, 163, 184, 0.14)' : '1px solid rgba(15, 23, 42, 0.08)',
        borderRadius: '16px',
        padding: '22px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        boxShadow: isDark
          ? '0 12px 34px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.05)'
          : '0 6px 24px rgba(15, 23, 42, 0.045)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        {code && (
          <span style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            padding: '3px 9px',
            borderRadius: '6px',
            background: isDark ? 'rgba(56, 189, 248, 0.12)' : 'rgba(14, 165, 233, 0.1)',
            border: isDark ? '1px solid rgba(56, 189, 248, 0.28)' : '1px solid rgba(14, 165, 233, 0.25)',
            color: isDark ? '#38bdf8' : '#0369a1',
            fontFamily: "'JetBrains Mono', monospace",
            letterSpacing: '0.03em'
          }}>
            {code}
          </span>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {activeTab && (
            <span style={{
              fontSize: '0.67rem',
              fontWeight: 700,
              padding: '3px 9px',
              borderRadius: '999px',
              background: isDark ? 'rgba(99, 102, 241, 0.15)' : 'rgba(79, 70, 229, 0.08)',
              border: isDark ? '1px solid rgba(99, 102, 241, 0.28)' : '1px solid rgba(79, 70, 229, 0.2)',
              color: isDark ? '#a5b4fc' : '#4338ca'
            }}>
              Aba: {activeTab}
            </span>
          )}
          {tag && <span style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>{tag}</span>}
        </div>
      </div>
      <div style={{ fontFamily: "'Space Grotesk', 'Outfit', system-ui, sans-serif", fontSize: '1.05rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0b1120', letterSpacing: '-0.015em' }}>{title}</div>
      {children || (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '14px 16px', borderRadius: '10px', background: isDark ? 'rgba(4, 7, 18, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(148,163,184,0.08)' : '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#334155', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={15} color={isDark ? '#38bdf8' : '#4f46e5'} />
            <span>Dados e métricas sincronizados para a vista <strong>&ldquo;{activeTab || title}&rdquo;</strong>.</span>
          </div>
          <div style={{ display: 'flex', gap: '14px', fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', flexWrap: 'wrap' }}>
            <span>Estado: <strong style={{ color: '#10b981' }}>● Operacional</strong></span>
            <span>Fluxo: <strong>Tempo Real</strong></span>
            <span>Conformidade: <strong>100% Validado</strong></span>
          </div>
        </div>
      )}
    </div>
  );
};

export interface ScreenLayoutProps {
  moduleCode?: string;
  title: string;
  subtitle: string;
  canonicalTag?: string;
  breadcrumbs: string[];
  buttons: Array<{ label: string; primary?: boolean; danger?: boolean; onClick?: () => void }>;
  kpis: KpiCardProps[];
  tabs: string[];
  activeTab: string;
  onSelectTab: (tab: string) => void;
  boxes: Array<{ code?: string; title: string; tag?: string; content?: React.ReactNode; tab?: string }>;
  promptsBase?: string[];
  inventoryButtons?: string[];
  inventoryKpis?: string[];
  inventoryTabs?: string[];
  isDark?: boolean;
}

export const ScreenLayout: React.FC<ScreenLayoutProps> = ({
  moduleCode,
  title,
  subtitle,
  canonicalTag,
  breadcrumbs,
  buttons,
  kpis,
  tabs,
  activeTab,
  onSelectTab,
  boxes,
  isDark: overrideIsDark
}) => {
  const isDark = useIsDark(overrideIsDark);
  const nav = useNavigation();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [resumeModalTarget, setResumeModalTarget] = useState<string | null>(null);
  const [pauseModalTarget, setPauseModalTarget] = useState<string | null>(null);
  const [pauseReason, setPauseReason] = useState('');

  // Action Router for buttons
  const handleButtonClick = (btn: { label: string; primary?: boolean; danger?: boolean; onClick?: () => void }) => {
    if (btn.onClick) {
      btn.onClick();
      return;
    }

    const lower = btn.label.toLowerCase();

    // Contextual Smart Navigation Router
    if (lower.includes('novo pedido') || lower.includes('criar pedido')) {
      if (nav) {
        nav.openModal('command');
        return;
      }
    }
    if (lower.includes('contratar')) {
      if (nav) {
        nav.setActiveTab('marketplace');
        return;
      }
    }
    if (lower.includes('adicionar conhecimento') || lower.includes('conhecimento')) {
      if (nav) {
        nav.setActiveTab('add_knowledge_wizard');
        return;
      }
    }
    if (lower.includes('aprova')) {
      if (nav) {
        nav.setActiveTab('approvals_center');
        return;
      }
    }
    if (lower.includes('briefing')) {
      if (nav) {
        nav.setActiveTab('daily_briefing');
        return;
      }
    }
    if (lower.includes('tarefa')) {
      if (nav) {
        nav.setActiveTab('task_detail');
        return;
      }
    }
    if (lower.includes('conversa') || lower.includes('chat')) {
      if (nav) {
        nav.setActiveTab('work_center');
        return;
      }
    }
    if (lower.includes('trocar empresa')) {
      if (nav) {
        nav.openModal('tenant');
        return;
      }
    }
    if (lower.includes('empresa') && (lower.includes('abrir') || lower.includes('detalhe') || lower.includes('ver'))) {
      if (nav) {
        nav.setActiveTab('company_detail');
        return;
      }
    }
    if (lower.includes('configur') || lower.includes('definiç')) {
      if (nav) {
        nav.setActiveTab('settings_scheduler');
        return;
      }
    }
    if (lower.includes('notifica') || lower.includes('alerta')) {
      if (nav) {
        nav.openModal('alerts');
        return;
      }
    }
    if (lower.includes('ajuda')) {
      if (nav) {
        nav.openModal('help');
        return;
      }
    }

    // Wizard step advance
    if (lower.includes('seguinte') || lower.includes('avançar') || lower.includes('próximo')) {
      if (tabs && tabs.length > 0 && onSelectTab) {
        const currIdx = tabs.indexOf(activeTab);
        if (currIdx >= 0 && currIdx < tabs.length - 1) {
          onSelectTab(tabs[currIdx + 1]);
          return;
        }
      }
    }

    // Wizard step back
    if (lower.includes('anterior') || lower.includes('voltar') || lower.includes('recuar')) {
      if (tabs && tabs.length > 0 && onSelectTab) {
        const currIdx = tabs.indexOf(activeTab);
        if (currIdx > 0) {
          onSelectTab(tabs[currIdx - 1]);
          return;
        }
      }
    }

    // Choose file / Anexar / Upload
    if (lower.includes('ficheiro') || lower.includes('escolher') || lower.includes('anexar') || lower.includes('importar') || lower.includes('upload') || lower.includes('carregar')) {
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.csv,.json,.pdf,.xlsx,.doc,.docx';
      fileInput.onchange = (e: Event) => {
        const target = e.target as HTMLInputElement;
        const file = target?.files?.[0];
        if (file) {
          emitToast(`Ficheiro "${file.name}" carregado com sucesso.`);
        }
      };
      fileInput.click();
      return;
    }

    // Processar / Validar
    if (lower.includes('processar') || lower.includes('validar') || lower.includes('verificar')) {
      if (tabs && tabs.length > 0 && onSelectTab) {
        const currIdx = tabs.indexOf(activeTab);
        if (currIdx >= 0 && currIdx < tabs.length - 1) {
          onSelectTab(tabs[currIdx + 1]);
          return;
        }
      }
      emitToast(`Validação concluída: 100% de conformidade com os requisitos.`);
      return;
    }

    // Submeter à Revisão / Enviar
    if (lower.includes('revisão') || lower.includes('submeter')) {
      const revTab = tabs?.find(t => t.toLowerCase().includes('revisão'));
      if (revTab && onSelectTab) {
        onSelectTab(revTab);
        return;
      }
      emitToast(`Submissão enviada para revisão técnica com sucesso.`);
      return;
    }

    // Publicar / Concluir
    if (lower.includes('publicar') || lower.includes('concluir') || lower.includes('finalizar')) {
      const pubTab = tabs?.find(t => t.toLowerCase().includes('publica'));
      if (pubTab && onSelectTab && activeTab !== pubTab) {
        onSelectTab(pubTab);
        return;
      }
      emitToast(`Publicação concluída com sucesso! Os registos estão operacionais.`);
      return;
    }

    const actionType = classifyAction(btn.label);

    switch (actionType) {
      case 'UI_FILTER': {
        const input = document.querySelector('input[type="text"]') as HTMLInputElement;
        if (input) {
          input.focus();
        }
        break;
      }

      case 'RESUME':
        setResumeModalTarget(title);
        break;

      case 'PAUSE':
        setPauseModalTarget(title);
        break;

      case 'EXPORT':
      case 'DOWNLOAD': {
        const filename = `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}_export.csv`;
        const sampleData = `Data,Modulo,Registo,Estado\n${new Date().toISOString().split('T')[0]},${moduleCode || 'APP'},Dados Exportados,ACTIVO\n`;
        const blob = new Blob([sampleData], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        break;
      }

      default:
        // Do not display bottom toast bar on button clicks
        break;
    }
  };

  const handleConfirmResume = () => {
    setToastMessage(`Funcionário de IA retomado com sucesso.`);
    setResumeModalTarget(null);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleConfirmPause = () => {
    setToastMessage(`Funcionário de IA pausado com sucesso.`);
    setPauseModalTarget(null);
    setPauseReason('');
    setTimeout(() => setToastMessage(null), 3000);
  };

  return (
    <div className="screen-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '22px', position: 'relative' }}>
      
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{ position: 'fixed', bottom: '24px', right: '24px', zIndex: 1000, background: '#10b981', color: '#ffffff', padding: '12px 20px', borderRadius: '10px', fontWeight: 600, fontSize: '0.85rem', boxShadow: '0 10px 25px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <CheckCircle2 size={18} />
          <span>{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} style={{ background: 'transparent', border: 'none', color: '#ffffff', cursor: 'pointer', padding: '2px', marginLeft: '6px', display: 'flex', alignItems: 'center' }} title="Fechar">
            <X size={14} />
          </button>
        </div>
      )}

      {/* CONTEXTUAL RESUME CONFIRMATION MODAL */}
      {resumeModalTarget && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '24px', maxWidth: '440px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.4)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800 }}>Retomar Funcionário de IA?</div>
              <button onClick={() => setResumeModalTarget(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <p style={{ fontSize: '0.85rem', color: isDark ? '#cbd5e1' : '#475569', margin: 0 }}>
              O Funcionário de IA voltará a receber e a processar tarefas pendentes para a empresa activa.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button onClick={() => setResumeModalTarget(null)} style={{ padding: '8px 16px', borderRadius: '8px', background: 'transparent', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', color: isDark ? '#cbd5e1' : '#475569', fontWeight: 600, cursor: 'pointer' }}>Cancelar</button>
              <button onClick={handleConfirmResume} style={{ padding: '8px 20px', borderRadius: '8px', background: '#2563eb', color: '#fff', fontWeight: 700, border: 'none', cursor: 'pointer' }}>Retomar</button>
            </div>
          </div>
        </div>
      )}

      {/* CONTEXTUAL PAUSE CONFIRMATION MODAL */}
      {pauseModalTarget && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '24px', maxWidth: '440px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.4)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800 }}>Pausar Funcionário de IA</div>
              <button onClick={() => setPauseModalTarget(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Motivo da Pausa *</label>
              <textarea
                rows={2}
                placeholder="Informe a razão..."
                value={pauseReason}
                onChange={e => setPauseReason(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? 'rgba(30,41,59,0.8)' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.83rem', resize: 'none' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button onClick={() => setPauseModalTarget(null)} style={{ padding: '8px 16px', borderRadius: '8px', background: 'transparent', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', color: isDark ? '#cbd5e1' : '#475569', fontWeight: 600, cursor: 'pointer' }}>Cancelar</button>
              <button onClick={handleConfirmPause} style={{ padding: '8px 20px', borderRadius: '8px', background: '#ef4444', color: '#fff', fontWeight: 700, border: 'none', cursor: 'pointer' }}>Pausar</button>
            </div>
          </div>
        </div>
      )}

      {/* Breadcrumbs & Hero Header */}
      <div
        style={{
          padding: '18px 22px',
          borderRadius: '18px',
          background: isDark
            ? 'linear-gradient(135deg, rgba(14, 22, 44, 0.72) 0%, rgba(10, 14, 30, 0.52) 100%)'
            : 'linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, rgba(241, 245, 255, 0.85) 100%)',
          border: isDark ? '1px solid rgba(148, 163, 184, 0.12)' : '1px solid rgba(15, 23, 42, 0.07)',
          boxShadow: isDark ? 'inset 0 1px 0 rgba(255,255,255,0.05)' : '0 4px 20px rgba(15,23,42,0.035)'
        }}
      >
        <div style={{ fontSize: '0.73rem', color: isDark ? '#94a3b8' : '#64748b', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <ChevronRight size={12} />}
              <span>{crumb}</span>
            </React.Fragment>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1 style={{
                fontFamily: "'Space Grotesk', 'Outfit', system-ui, sans-serif",
                fontSize: '1.78rem',
                fontWeight: 700,
                color: isDark ? '#f8fafc' : '#0b1120',
                margin: 0,
                letterSpacing: '-0.03em'
              }}>
                {title}
              </h1>
              {moduleCode && (
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '999px',
                  background: isDark ? 'rgba(139, 92, 246, 0.18)' : 'rgba(124, 58, 237, 0.1)',
                  color: isDark ? '#c4b5fd' : '#6d28d9',
                  border: isDark ? '1px solid rgba(139, 92, 246, 0.34)' : '1px solid rgba(124, 58, 237, 0.25)',
                  fontFamily: "'JetBrains Mono', monospace"
                }}>
                  {moduleCode}
                </span>
              )}
              {canonicalTag && (
                <span style={{
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: '999px',
                  background: isDark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.12)',
                  color: isDark ? '#34d399' : '#047857',
                  border: isDark ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(16, 185, 129, 0.3)',
                  letterSpacing: '0.05em'
                }}>
                  {canonicalTag}
                </span>
              )}
            </div>
            <p style={{ fontSize: '0.88rem', color: isDark ? '#94a3b8' : '#475569', marginTop: '6px', marginBottom: 0, fontWeight: 400, maxWidth: '820px' }}>{subtitle}</p>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div style={{ display: 'flex', gap: '9px', flexWrap: 'wrap', marginTop: '16px' }}>
          {buttons.map((btn, idx) => (
            <button
              key={idx}
              className="ui-btn"
              onClick={() => handleButtonClick(btn)}
              style={{
                padding: '9px 18px',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: btn.primary
                  ? '1px solid rgba(56, 189, 248, 0.35)'
                  : (btn.danger
                    ? '1px solid rgba(244, 63, 94, 0.5)'
                    : (isDark ? '1px solid rgba(148, 163, 184, 0.18)' : '1px solid rgba(15, 23, 42, 0.14)')),
                background: btn.primary
                  ? 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 55%, #7c3aed 100%)'
                  : (btn.danger
                    ? 'rgba(244, 63, 94, 0.14)'
                    : (isDark ? 'rgba(15, 23, 42, 0.72)' : '#ffffff')),
                color: btn.primary
                  ? '#ffffff'
                  : (btn.danger ? (isDark ? '#fb7185' : '#be123c') : (isDark ? '#e2e8f0' : '#0f172a')),
                boxShadow: btn.primary
                  ? '0 4px 18px rgba(99, 102, 241, 0.38)'
                  : (isDark ? 'inset 0 1px 0 rgba(255,255,255,0.05)' : '0 2px 8px rgba(15,23,42,0.04)')
              }}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px' }}>
        {kpis.map((kpi, idx) => (
          <KpiCard key={idx} {...kpi} isDark={isDark} />
        ))}
      </div>

      {/* Floating Segmented Tabs */}
      {tabs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{
            padding: '5px',
            borderRadius: '14px',
            background: isDark ? 'rgba(10, 16, 32, 0.74)' : 'rgba(255, 255, 255, 0.86)',
            border: isDark ? '1px solid rgba(148, 163, 184, 0.12)' : '1px solid rgba(15, 23, 42, 0.08)',
            backdropFilter: 'blur(16px)',
            display: 'flex',
            gap: '4px',
            overflowX: 'auto'
          }}>
            {tabs.map((tab, idx) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={idx}
                  className="tab-pill"
                  onClick={() => onSelectTab(tab)}
                  style={{
                    padding: '8px 16px',
                    fontSize: '0.82rem',
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? (isDark ? '#f8fafc' : '#4338ca') : (isDark ? '#94a3b8' : '#475569'),
                    border: isActive
                      ? (isDark ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(79, 70, 229, 0.25)')
                      : '1px solid transparent',
                    background: isActive
                      ? (isDark ? 'linear-gradient(135deg, rgba(14,165,233,0.22), rgba(99,102,241,0.24))' : 'rgba(79, 70, 229, 0.1)')
                      : 'transparent',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    boxShadow: isActive && isDark ? '0 2px 12px rgba(56, 189, 248, 0.14)' : 'none'
                  }}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 14px',
            borderRadius: '10px',
            background: isDark ? 'rgba(10, 16, 32, 0.5)' : 'rgba(255, 255, 255, 0.72)',
            border: isDark ? '1px solid rgba(148, 163, 184, 0.09)' : '1px solid rgba(15, 23, 42, 0.06)',
            fontSize: '0.76rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: isDark ? '#cbd5e1' : '#334155' }}>
              <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Vista activa:</span>
              <strong style={{ color: isDark ? '#38bdf8' : '#0369a1' }}>{activeTab}</strong>
              {moduleCode && (
                <span style={{
                  fontSize: '0.66rem',
                  padding: '2px 7px',
                  borderRadius: '5px',
                  background: isDark ? 'rgba(56, 189, 248, 0.12)' : 'rgba(14, 165, 233, 0.1)',
                  color: isDark ? '#38bdf8' : '#0369a1',
                  fontFamily: "'JetBrains Mono', monospace"
                }}>
                  {moduleCode}
                </span>
              )}
            </div>
            <span style={{ fontSize: '0.71rem', color: isDark ? '#34d399' : '#047857', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span className="status-dot-live" style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981' }} />
              Sincronizado
            </span>
          </div>
        </div>
      )}

      {/* Content Boxes */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {boxes
          .filter(box => !box.tab || box.tab === activeTab)
          .map((box, idx) => (
            <ContentBox key={idx} code={box.code} title={box.title} tag={box.tag} activeTab={activeTab} isDark={isDark}>
              {box.content}
            </ContentBox>
          ))}
      </div>

    </div>
  );
};
