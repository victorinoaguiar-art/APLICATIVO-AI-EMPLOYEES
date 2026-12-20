'use client';

import React, { useEffect, useState } from 'react';
import { Calculator, Download, Eye, Plus, Trash2, AlertTriangle, CheckCircle2, FileSpreadsheet, History } from 'lucide-react';
import {
  apiClient,
  ApiBoqLineItemInput,
  ApiEngineeringBoqRecord
} from '../../lib/apiClient';
import { emitToast } from './ToastContext';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { CadBimImportTab, CpuPricingTab, ScheduleGanttTab } from './EngineeringLevel2Tabs';

const SAMPLE_ITEMS: ApiBoqLineItemInput[] = [
  { code: '1.1', chapter: 'Movimentos de Terra e Fundações', description: 'Escavação mecânica para sapatas e vigas de fundação', unit: 'm3', contractQty: 320, unitPrice: 8500, previousMeasuredQty: 260, currentMeasuredQty: 60 },
  { code: '1.2', chapter: 'Movimentos de Terra e Fundações', description: 'Betão armado C25/30 em fundações e pilares de arranque', unit: 'm3', contractQty: 120, unitPrice: 145000, previousMeasuredQty: 80, currentMeasuredQty: 55 },
  { code: '2.1', chapter: 'Estrutura e Alvenaria', description: 'Alvenaria em bloco de cimento 15 cm com argamassa M5', unit: 'm2', contractQty: 850, unitPrice: 16500, previousMeasuredQty: 300, currentMeasuredQty: 280 },
  { code: '2.2', chapter: 'Estrutura e Alvenaria', description: 'Reboco interior e exterior em duas camadas', unit: 'm2', contractQty: 1700, unitPrice: 7200, previousMeasuredQty: 200, currentMeasuredQty: 350 },
  { code: '3.1', chapter: 'Instalações Eléctricas e AVAC', description: 'Quadro geral de distribuição BT e cablagem certificada', unit: 'vg', contractQty: 1, unitPrice: 6800000, previousMeasuredQty: 0, currentMeasuredQty: 0.5 },
  { code: '3.2', chapter: 'Instalações Eléctricas e AVAC', description: 'Fornecimento e instalação de unidades AVAC inverter 24k BTU', unit: 'un', contractQty: 12, unitPrice: 920000, previousMeasuredQty: 0, currentMeasuredQty: 4 }
];

function fmtMoney(n: number, currency = 'AOA'): string {
  return `${Number(n || 0).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export const EngineeringBoqPanel: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [projectName, setProjectName] = useState('Edifício Empresarial Talatona — Fase 1');
  const [contractRef, setContractRef] = useState('EMP-2027-014');
  const [contractorName, setContractorName] = useState('Construtora Horizonte Angola, Lda.');
  const [location, setLocation] = useState('Talatona, Luanda');
  const [currency, setCurrency] = useState('AOA');
  const [measurementNumber, setMeasurementNumber] = useState(2);
  const [measurementPeriod, setMeasurementPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [vatPct, setVatPct] = useState(14);
  const [retentionPct, setRetentionPct] = useState(5);
  const [items, setItems] = useState<ApiBoqLineItemInput[]>(SAMPLE_ITEMS);

  const [computing, setComputing] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<string | null>(null);
  const [result, setResult] = useState<ApiEngineeringBoqRecord | null>(null);
  const [history, setHistory] = useState<ApiEngineeringBoqRecord[]>([]);
  const [previewBoqId, setPreviewBoqId] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'boq' | 'cad' | 'cpu' | 'schedule'>('boq');

  const loadHistory = () => {
    if (!apiClient.getToken()) return;
    apiClient.listEngineeringBoqs()
      .then(res => {
        setHistory(res.boqs || []);
        if (!result && res.boqs && res.boqs.length > 0) {
          setResult(res.boqs[0]);
        }
      })
      .catch(() => { /* ignora se API estiver offline */ });
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const previewContractTotal = items.reduce((s, it) => s + (Number(it.contractQty) || 0) * (Number(it.unitPrice) || 0), 0);
  const previewCurrentTotal = items.reduce((s, it) => s + (Number(it.currentMeasuredQty) || 0) * (Number(it.unitPrice) || 0), 0);

  const handleLoadSample = () => {
    setProjectName('Edifício Empresarial Talatona — Fase 1');
    setContractRef('EMP-2027-014');
    setContractorName('Construtora Horizonte Angola, Lda.');
    setLocation('Talatona, Luanda');
    setCurrency('AOA');
    setMeasurementNumber(2);
    setVatPct(14);
    setRetentionPct(5);
    setItems(SAMPLE_ITEMS.map(i => ({ ...i })));
    emitToast({ title: 'Obra exemplo carregada (6 artigos com 1 desvio)', variant: 'info' });
  };

  const handleCalculate = async () => {
    if (!projectName.trim()) {
      emitToast({ title: 'Indique o nome da obra.', variant: 'warning' });
      return;
    }
    if (!apiClient.getToken()) {
      emitToast({ title: 'Inicie sessão (Teste Local / SSO) para gravar e exportar.', variant: 'warning' });
      return;
    }
    setComputing(true);
    try {
      const computed = await apiClient.calculateEngineeringBoq({
        projectName: projectName.trim(),
        contractRef: contractRef.trim(),
        contractorName: contractorName.trim(),
        location: location.trim(),
        currency: currency.trim() || 'AOA',
        measurementNumber: Number(measurementNumber) || 1,
        measurementPeriod: measurementPeriod.trim(),
        vatRate: Math.max(0, Math.min(1, (Number(vatPct) || 0) / 100)),
        retentionRate: Math.max(0, Math.min(1, (Number(retentionPct) || 0) / 100)),
        items: items.map(it => ({
          ...it,
          contractQty: Number(it.contractQty) || 0,
          unitPrice: Number(it.unitPrice) || 0,
          previousMeasuredQty: Number(it.previousMeasuredQty) || 0,
          currentMeasuredQty: Number(it.currentMeasuredQty) || 0
        }))
      });
      setResult(computed);
      setHistory(prev => [computed, ...prev.filter(h => h.boqId !== computed.boqId)]);
      emitToast({
        title: `Cálculo determinístico gravado (${computed.boqId})`,
        description: computed.totals.overrunItemsCount > 0
          ? `${computed.totals.overrunItemsCount} artigo(s) excedido(s) detectado(s)`
          : 'Zero desvios de quantidade acima do contratado',
        variant: computed.totals.overrunItemsCount > 0 ? 'warning' : 'success'
      });
    } catch (err) {
      emitToast({
        title: 'Erro no cálculo BOQ',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setComputing(false);
    }
  };

  const handleExport = async (boqId: string, format: 'xlsx' | 'pdf' | 'docx') => {
    setExportingFmt(`${boqId}_${format}`);
    try {
      const res = await apiClient.exportEngineeringBoq(boqId, format);
      emitToast({
        title: `Exportado: ${res.fileName}`,
        description: `${Math.max(1, Math.round(res.sizeBytes / 1024))} KB · ${res.sha256 ? res.sha256.slice(0, 18) + '...' : 'OK'}`,
        variant: 'success'
      });
    } catch (err) {
      emitToast({
        title: `Erro ao exportar ${format.toUpperCase()}`,
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setExportingFmt(null);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '6px 9px',
    borderRadius: '6px',
    border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1',
    background: isDark ? '#0f172a' : '#ffffff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '0.74rem',
    boxSizing: 'border-box',
    outline: 'none'
  };

  const cardStyle: React.CSSProperties = {
    padding: '12px 14px',
    borderRadius: '10px',
    background: isDark ? 'rgba(15, 23, 42, 0.72)' : '#f8fafc',
    border: isDark ? '1px solid rgba(148,163,184,0.18)' : '1px solid #e2e8f0'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* SUB-ABAS NÍVEL 1 + NÍVEL 2 */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', borderBottom: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1', paddingBottom: '10px' }}>
        {([
          { id: 'boq', label: 'BOQ & Auto de Medição' },
          { id: 'cad', label: 'Importar Planta DXF / IFC' },
          { id: 'cpu', label: 'Composição de Preços (CPU / BDI)' },
          { id: 'schedule', label: 'Cronograma Gantt & SVG' }
        ] as const).map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: subTab === t.id ? '1px solid #38bdf8' : (isDark ? '1px solid rgba(148,163,184,0.24)' : '1px solid #cbd5e1'),
              background: subTab === t.id ? '#2563eb' : 'transparent',
              color: subTab === t.id ? '#ffffff' : (isDark ? '#e2e8f0' : '#0f172a'),
              fontSize: '0.73rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'cad' && (
        <CadBimImportTab
          isDark={isDark}
          onImportToBoq={imported => {
            if (imported.length === 0) return;
            setItems(prev => [...prev, ...imported]);
            setSubTab('boq');
            emitToast({ title: `${imported.length} artigo(s) importado(s) para o BOQ`, variant: 'success' });
          }}
        />
      )}

      {subTab === 'cpu' && (
        <CpuPricingTab
          isDark={isDark}
          onApplyCpuToBoq={cpu => {
            setItems(prev => [
              ...prev,
              {
                code: String(cpu.code || 'CPU'),
                chapter: String(cpu.chapter || 'Geral'),
                description: String(cpu.name || 'Artigo CPU'),
                unit: String(cpu.unit || 'un'),
                contractQty: 1,
                unitPrice: Number(cpu.finalUnitPrice || 0),
                previousMeasuredQty: 0,
                currentMeasuredQty: 0
              }
            ]);
            setSubTab('boq');
            emitToast({ title: `CPU ${cpu.code} aplicada no BOQ`, description: `Preço unitário: ${fmtMoney(Number(cpu.finalUnitPrice || 0), currency)}`, variant: 'success' });
          }}
        />
      )}

      {subTab === 'schedule' && (
        <ScheduleGanttTab isDark={isDark} projectName={projectName} />
      )}

      {subTab === 'boq' && (
        <>
      {/* HEADER BAR */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <div style={{ fontSize: '0.95rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileSpreadsheet size={18} color="#38bdf8" />
            Motor Determinístico — Mapa de Quantidades (BOQ), Auto de Medição & Curva S
          </div>
          <div style={{ fontSize: '0.74rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '2px' }}>
            Cálculo exacto no servidor (zero aritmética por LLM) com exportação Excel (.xlsx) contendo fórmulas reais, PDF timbrado e Word (.docx).
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleLoadSample}
            style={{
              padding: '7px 12px',
              borderRadius: '8px',
              border: isDark ? '1px solid rgba(56,189,248,0.4)' : '1px solid #93c5fd',
              background: isDark ? 'rgba(56,189,248,0.12)' : '#eff6ff',
              color: isDark ? '#7dd3fc' : '#1d4ed8',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Carregar Obra Exemplo (Luanda)
          </button>
          <button
            type="button"
            disabled={computing}
            onClick={() => { void handleCalculate(); }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 14px',
              borderRadius: '8px',
              border: 'none',
              background: 'linear-gradient(135deg, #2563eb, #0ea5e9)',
              color: '#ffffff',
              fontSize: '0.75rem',
              fontWeight: 800,
              cursor: computing ? 'wait' : 'pointer'
            }}
          >
            <Calculator size={14} /> {computing ? 'A calcular...' : 'Calcular Determinístico & Gravar'}
          </button>
        </div>
      </div>

      {/* METADATA FORM */}
      <div style={{ ...cardStyle, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
        <div>
          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#475569', display: 'block', marginBottom: '3px' }}>Nome da Obra *</label>
          <input style={inputStyle} value={projectName} onChange={e => setProjectName(e.target.value)} />
        </div>
        <div>
          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#475569', display: 'block', marginBottom: '3px' }}>Ref. Contrato</label>
          <input style={inputStyle} value={contractRef} onChange={e => setContractRef(e.target.value)} />
        </div>
        <div>
          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#475569', display: 'block', marginBottom: '3px' }}>Empreiteiro</label>
          <input style={inputStyle} value={contractorName} onChange={e => setContractorName(e.target.value)} />
        </div>
        <div>
          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#475569', display: 'block', marginBottom: '3px' }}>Localização</label>
          <input style={inputStyle} value={location} onChange={e => setLocation(e.target.value)} />
        </div>
        <div>
          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#475569', display: 'block', marginBottom: '3px' }}>Auto n.º / Período</label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input type="number" min={1} style={{ ...inputStyle, width: '64px' }} value={measurementNumber} onChange={e => setMeasurementNumber(Number(e.target.value))} />
            <input style={inputStyle} value={measurementPeriod} onChange={e => setMeasurementPeriod(e.target.value)} />
          </div>
        </div>
        <div>
          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#475569', display: 'block', marginBottom: '3px' }}>IVA % / Retenção % / Moeda</label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input type="number" min={0} max={100} style={inputStyle} value={vatPct} onChange={e => setVatPct(Number(e.target.value))} />
            <input type="number" min={0} max={100} style={inputStyle} value={retentionPct} onChange={e => setRetentionPct(Number(e.target.value))} />
            <input style={{ ...inputStyle, width: '68px' }} value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} />
          </div>
        </div>
      </div>

      {/* EDITABLE BOQ TABLE */}
      <div style={{ ...cardStyle, overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 800 }}>
            Artigos do Mapa de Quantidades ({items.length}) · Pré-visualização: Contratado {fmtMoney(previewContractTotal, currency)} | Período {fmtMoney(previewCurrentTotal, currency)}
          </span>
          <button
            type="button"
            onClick={() => setItems(prev => [...prev, { code: `NEW.${prev.length + 1}`, chapter: 'Geral', description: 'Novo artigo de empreitada', unit: 'un', contractQty: 10, unitPrice: 10000, previousMeasuredQty: 0, currentMeasuredQty: 0 }])}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 10px',
              borderRadius: '6px',
              border: isDark ? '1px solid rgba(56,189,248,0.4)' : '1px solid #93c5fd',
              background: 'transparent',
              color: isDark ? '#7dd3fc' : '#1d4ed8',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <Plus size={12} /> Adicionar Artigo
          </button>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem', minWidth: '880px' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: isDark ? '#94a3b8' : '#475569', borderBottom: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1' }}>
              <th style={{ padding: '6px', width: '68px' }}>Cód.</th>
              <th style={{ padding: '6px', width: '150px' }}>Capítulo</th>
              <th style={{ padding: '6px' }}>Descrição</th>
              <th style={{ padding: '6px', width: '56px' }}>Un.</th>
              <th style={{ padding: '6px', width: '82px' }}>Qtd. Contr.</th>
              <th style={{ padding: '6px', width: '105px' }}>Preço Unit.</th>
              <th style={{ padding: '6px', width: '82px' }}>Qtd. Ant.</th>
              <th style={{ padding: '6px', width: '82px' }}>Qtd. Período</th>
              <th style={{ padding: '6px', width: '36px' }} />
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={idx} style={{ borderBottom: isDark ? '1px solid rgba(148,163,184,0.08)' : '1px solid #f1f5f9' }}>
                <td style={{ padding: '4px' }}><input style={inputStyle} value={it.code} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, code: e.target.value } : r)))} /></td>
                <td style={{ padding: '4px' }}><input style={inputStyle} value={it.chapter} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, chapter: e.target.value } : r)))} /></td>
                <td style={{ padding: '4px' }}><input style={inputStyle} value={it.description} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)))} /></td>
                <td style={{ padding: '4px' }}><input style={inputStyle} value={it.unit} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r)))} /></td>
                <td style={{ padding: '4px' }}><input type="number" min={0} step="any" style={inputStyle} value={it.contractQty} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, contractQty: Number(e.target.value) } : r)))} /></td>
                <td style={{ padding: '4px' }}><input type="number" min={0} step="any" style={inputStyle} value={it.unitPrice} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) } : r)))} /></td>
                <td style={{ padding: '4px' }}><input type="number" min={0} step="any" style={inputStyle} value={it.previousMeasuredQty ?? 0} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, previousMeasuredQty: Number(e.target.value) } : r)))} /></td>
                <td style={{ padding: '4px' }}><input type="number" min={0} step="any" style={inputStyle} value={it.currentMeasuredQty ?? 0} onChange={e => setItems(prev => prev.map((r, i) => (i === idx ? { ...r, currentMeasuredQty: Number(e.target.value) } : r)))} /></td>
                <td style={{ padding: '4px', textAlign: 'center' }}>
                  {items.length > 1 && (
                    <button
                      type="button"
                      title="Remover artigo"
                      onClick={() => setItems(prev => prev.filter((_, i) => i !== idx))}
                      style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', padding: '2px' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* COMPUTED RESULTS */}
      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>
              Resultado Auditado: <span style={{ color: '#38bdf8' }}>{result.boqId}</span> · {result.projectName}
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setPreviewBoqId(result.boqId)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 11px',
                  borderRadius: '7px',
                  border: '1px solid rgba(56,189,248,0.55)',
                  background: isDark ? 'rgba(56,189,248,0.18)' : '#e0f2fe',
                  color: isDark ? '#7dd3fc' : '#0369a1',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                <Eye size={12} /> Visualizar / Imprimir
              </button>
              {([
                { fmt: 'xlsx', label: 'Excel (.xlsx c/ Fórmulas)', color: '#4ade80', bg: 'rgba(34,197,94,0.14)', border: 'rgba(74,222,128,0.4)' },
                { fmt: 'pdf', label: 'PDF Timbrado', color: '#f87171', bg: 'rgba(239,68,68,0.14)', border: 'rgba(248,113,113,0.4)' },
                { fmt: 'docx', label: 'Word (.docx)', color: '#60a5fa', bg: 'rgba(59,130,246,0.14)', border: 'rgba(96,165,250,0.4)' }
              ] as const).map(b => (
                <button
                  key={b.fmt}
                  type="button"
                  disabled={exportingFmt === `${result.boqId}_${b.fmt}`}
                  onClick={() => { void handleExport(result.boqId, b.fmt); }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '6px 11px',
                    borderRadius: '7px',
                    border: `1px solid ${b.border}`,
                    background: b.bg,
                    color: b.color,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  <Download size={12} /> {exportingFmt === `${result.boqId}_${b.fmt}` ? 'A gerar...' : b.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5 KPI CARDS */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
            <div style={cardStyle}>
              <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 700 }}>Valor Contratado</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, marginTop: '4px' }}>{fmtMoney(result.totals.totalContract, result.currency)}</div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 700 }}>Medido no Período</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, marginTop: '4px', color: '#38bdf8' }}>{fmtMoney(result.totals.totalCurrent, result.currency)}</div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 700 }}>Execução Física</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, marginTop: '4px', color: '#4ade80' }}>{(result.totals.physicalExecutionPct * 100).toFixed(2)}%</div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 700 }}>Desvios / Trabalhos a Mais</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, marginTop: '4px', color: result.totals.overrunItemsCount > 0 ? '#f87171' : '#4ade80' }}>
                {result.totals.overrunItemsCount} ({fmtMoney(result.totals.totalOverrunAmount, result.currency)})
              </div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 700 }}>Líquido a Facturar</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, marginTop: '4px', color: '#a5b4fc' }}>{fmtMoney(result.financials.netPayableCurrent, result.currency)}</div>
              <div style={{ fontSize: '0.64rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                IVA {(result.financials.vatRate * 100).toFixed(0)}% · Ret. {(result.financials.retentionRate * 100).toFixed(0)}%
              </div>
            </div>
          </div>

          {/* DEVIATION ALERT */}
          {result.overrunItems.length > 0 ? (
            <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', fontSize: '0.74rem', color: isDark ? '#fecaca' : '#991b1b', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AlertTriangle size={14} /> Alerta de Desvio — {result.overrunItems.length} artigo(s) EXCEDIDO(S) (Trabalhos a Mais)
              </div>
              {result.overrunItems.map(ov => (
                <div key={ov.code}>
                  • <strong>{ov.code}</strong> ({ov.description}): acumulado {ov.cumulativeQty} {ov.unit} vs contratado {ov.contractQty} {ov.unit} — excesso de <strong>{fmtMoney(ov.overrunAmount, result.currency)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: '9px 14px', borderRadius: '8px', background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.35)', fontSize: '0.74rem', color: '#4ade80', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
              <CheckCircle2 size={14} /> Todos os artigos estão dentro das quantidades contratadas.
            </div>
          )}

          {/* CHAPTER SUMMARY & CURVA S */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
            <div style={{ ...cardStyle, overflowX: 'auto' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 800, marginBottom: '8px' }}>Resumo por Capítulo</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.71rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: isDark ? '#94a3b8' : '#475569', borderBottom: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1' }}>
                    <th style={{ padding: '5px' }}>Capítulo</th>
                    <th style={{ padding: '5px', textAlign: 'right' }}>Contratado</th>
                    <th style={{ padding: '5px', textAlign: 'right' }}>Acumulado</th>
                    <th style={{ padding: '5px', textAlign: 'right' }}>%</th>
                  </tr>
                </thead>
                <tbody>
                  {result.chapters.map(ch => (
                    <tr key={ch.chapter} style={{ borderBottom: isDark ? '1px solid rgba(148,163,184,0.08)' : '1px solid #f1f5f9' }}>
                      <td style={{ padding: '5px' }}>{ch.chapter}</td>
                      <td style={{ padding: '5px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(ch.contractAmount, '')}</td>
                      <td style={{ padding: '5px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(ch.cumulativeAmount, '')}</td>
                      <td style={{ padding: '5px', textAlign: 'right', fontWeight: 700, color: ch.overrunAmount > 0 ? '#f87171' : '#38bdf8' }}>{(ch.executionPct * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={cardStyle}>
              <div style={{ fontSize: '0.76rem', fontWeight: 800, marginBottom: '8px' }}>Curva S — Previsto vs Realizado & SPI</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                {result.curveS.map(row => (
                  <div key={row.period} style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.7rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 700 }}>{row.period}</span>
                      <span style={{ color: isDark ? '#94a3b8' : '#475569' }}>
                        Prev {(row.plannedCumPct * 100).toFixed(1)}% · Real {(row.actualCumPct * 100).toFixed(1)}% · <strong>SPI {row.spi.toFixed(2)}</strong>
                      </span>
                    </div>
                    <div style={{ height: '7px', borderRadius: '999px', background: isDark ? 'rgba(30,41,59,0.9)' : '#e2e8f0', position: 'relative', overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', inset: '0 auto 0 0', width: `${Math.min(100, row.plannedCumPct * 100)}%`, background: 'rgba(148,163,184,0.45)', borderRadius: '999px' }} />
                      <div style={{ position: 'absolute', inset: '0 auto 0 0', width: `${Math.min(100, row.actualCumPct * 100)}%`, background: row.spi >= 0.95 ? '#22c55e' : '#38bdf8', borderRadius: '999px' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ fontSize: '0.67rem', color: isDark ? '#64748b' : '#475569' }}>
            Integridade determinística: <code>{result.calculationSha256}</code>
          </div>
        </div>
      )}

      {/* HISTORY */}
      {history.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
            <History size={13} /> Autos de Medição Persistidos ({history.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {history.slice(0, 6).map(h => (
              <div key={h.boqId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '6px 10px', borderRadius: '6px', background: isDark ? 'rgba(30,41,59,0.5)' : '#ffffff', border: isDark ? '1px solid rgba(148,163,184,0.12)' : '1px solid #e2e8f0', fontSize: '0.72rem' }}>
                <button
                  type="button"
                  onClick={() => setResult(h)}
                  style={{ background: 'transparent', border: 'none', color: isDark ? '#f8fafc' : '#0f172a', fontWeight: 700, cursor: 'pointer', textAlign: 'left', padding: 0 }}
                >
                  {h.projectName} · Auto n.º {h.measurementNumber} ({(h.totals.physicalExecutionPct * 100).toFixed(1)}%)
                </button>
                <span style={{ color: isDark ? '#94a3b8' : '#64748b', fontSize: '0.68rem' }}>
                  {h.boqId} · {fmtMoney(h.financials.netPayableCurrent, h.currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {previewBoqId && (
        <DocumentPreviewModal
          source={{
            kind: 'boq',
            boqId: previewBoqId,
            fallbackTitle: result?.projectName || previewBoqId
          }}
          isDark={isDark}
          onClose={() => setPreviewBoqId(null)}
        />
      )}
        </>
      )}
    </div>
  );
};
