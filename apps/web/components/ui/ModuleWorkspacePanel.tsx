'use client';

import React, { useState } from 'react';

export interface ModuleRecord {
  id: string;
  title: string;
  tab: string;
  status: string;
  owner?: string;
  detail: string;
  updatedAt: string;
}

export interface ModuleWorkspacePanelProps {
  activeTab: string;
  records: ModuleRecord[];
  isDark: boolean;
  apiSnapshot?: Array<{ label: string; value: string | number }>;
  onSelectStatus?: (id: string, nextStatus: string) => void;
  actionLabels?: { primary?: string; secondary?: string; primaryStatus?: string; secondaryStatus?: string };
  onExportCsv?: () => void;
  emptyMessage?: string;
}

export function exportRecordsCsv(filename: string, records: ModuleRecord[]): void {
  const header = 'ID,Aba,Titulo,Estado,Responsavel,Detalhe,Actualizado';
  const rows = records.map(r =>
    [r.id, r.tab, r.title, r.status, r.owner || '', r.detail, r.updatedAt]
      .map(v => `"${String(v).replace(/"/g, '""')}"`)
      .join(',')
  );
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getBadgeStyle(status: string): React.CSSProperties {
  const upper = status.toUpperCase();
  if (
    upper.includes('APROV') ||
    upper.includes('VALID') ||
    upper.includes('CERTIF') ||
    upper.includes('ACTIV') ||
    upper.includes('CONCLU') ||
    upper.includes('OK') ||
    upper.includes('PASS') ||
    upper.includes('PUBLIC') ||
    upper.includes('VERIF') ||
    upper.includes('ONLINE') ||
    upper.includes('PRONT')
  ) {
    return { background: '#dcfce7', color: '#166534' };
  }
  if (upper.includes('REJEIT') || upper.includes('FALH') || upper.includes('CRÍT') || upper.includes('BLOQ') || upper.includes('SUSP') || upper.includes('CANCEL')) {
    return { background: '#fee2e2', color: '#991b1b' };
  }
  if (upper.includes('PEND') || upper.includes('REVIS') || upper.includes('AGUAR') || upper.includes('PAUS') || upper.includes('RASC')) {
    return { background: '#fef3c7', color: '#92400e' };
  }
  return { background: '#dbeafe', color: '#1e40af' };
}

export const ModuleWorkspacePanel: React.FC<ModuleWorkspacePanelProps> = ({
  activeTab,
  records,
  isDark,
  apiSnapshot,
  onSelectStatus,
  actionLabels,
  onExportCsv,
  emptyMessage
}) => {
  const [filter, setFilter] = useState('');

  const tabMatches = records.filter(r => r.tab.toLowerCase() === activeTab.toLowerCase());
  const sourceList = tabMatches.length > 0 ? tabMatches : records;
  const visible = filter.trim()
    ? sourceList.filter(r =>
        `${r.id} ${r.title} ${r.status} ${r.detail} ${r.owner || ''}`
          .toLowerCase()
          .includes(filter.trim().toLowerCase())
      )
    : sourceList;

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.72)' : '#f8fafc';
  const cardBorder = isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1';
  const mutedColor = isDark ? '#94a3b8' : '#475569';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {apiSnapshot && apiSnapshot.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '8px',
            padding: '10px',
            borderRadius: '10px',
            background: isDark ? 'rgba(37, 99, 235, 0.12)' : '#eff6ff',
            border: isDark ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid #bfdbfe'
          }}
        >
          {apiSnapshot.map(item => (
            <div key={item.label} style={{ fontSize: '0.78rem' }}>
              <div style={{ color: mutedColor, fontWeight: 600 }}>{item.label}</div>
              <div style={{ fontWeight: 800, marginTop: '2px', color: isDark ? '#f8fafc' : '#0f172a' }}>
                {item.value}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ fontSize: '0.78rem', color: mutedColor, fontWeight: 600 }}>
          {tabMatches.length > 0
            ? `${visible.length} registo(s) em "${activeTab}"`
            : `${visible.length} registo(s) consolidados (vista "${activeTab}")`}
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filtrar registos..."
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: cardBorder,
              background: isDark ? '#1e293b' : '#ffffff',
              color: isDark ? '#f8fafc' : '#0f172a',
              fontSize: '0.78rem',
              outline: 'none'
            }}
          />
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              style={{
                padding: '6px 10px',
                borderRadius: '8px',
                border: cardBorder,
                background: isDark ? '#1e293b' : '#ffffff',
                color: isDark ? '#e2e8f0' : '#1e293b',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Exportar CSV
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <div style={{ padding: '14px', borderRadius: '8px', background: cardBg, border: cardBorder, fontSize: '0.82rem', color: mutedColor }}>
          {emptyMessage || `Sem registos para "${activeTab}". Utilize os botões acima para criar ou processar um novo item.`}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {visible.map(rec => (
            <div
              key={rec.id}
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: cardBg,
                border: cardBorder,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '12px',
                flexWrap: 'wrap'
              }}
            >
              <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: 'monospace', fontSize: '0.74rem', color: isDark ? '#60a5fa' : '#1d4ed8', fontWeight: 700 }}>
                    {rec.id}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: '0.86rem', color: isDark ? '#f8fafc' : '#0f172a' }}>
                    {rec.title}
                  </span>
                  <span
                    style={{
                      ...getBadgeStyle(rec.status),
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px'
                    }}
                  >
                    {rec.status}
                  </span>
                </div>
                <div style={{ fontSize: '0.8rem', color: isDark ? '#cbd5e1' : '#334155', marginTop: '4px', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                  {rec.detail}
                </div>
                <div style={{ fontSize: '0.72rem', color: mutedColor, marginTop: '5px' }}>
                  Aba: <b>{rec.tab}</b>
                  {rec.owner ? ` · Resp.: ${rec.owner}` : ''}
                  {` · Actualizado: ${rec.updatedAt}`}
                </div>
              </div>

              {onSelectStatus && (
                <div style={{ display: 'flex', gap: '6px', flexShrink: 0, alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => onSelectStatus(rec.id, actionLabels?.primaryStatus || 'APROVADO')}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      background: '#16a34a',
                      color: '#ffffff',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {actionLabels?.primary || 'Validar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectStatus(rec.id, actionLabels?.secondaryStatus || 'REJEITADO')}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      border: '1px solid rgba(239, 68, 68, 0.45)',
                      background: 'transparent',
                      color: isDark ? '#fca5a5' : '#b91c1c',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {actionLabels?.secondary || 'Rejeitar'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
