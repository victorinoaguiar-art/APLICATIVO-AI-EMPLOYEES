'use client';

import React, { useEffect, useState } from 'react';
import { Upload, Plus, Trash2, Download, Eye, Calendar, Layers, DollarSign } from 'lucide-react';
import { apiClient, ApiBoqLineItemInput } from '../../lib/apiClient';
import { emitToast } from './ToastContext';
import { DocumentPreviewModal } from './DocumentPreviewModal';

const SAMPLE_DXF = `0
SECTION
2
ENTITIES
0
LWPOLYLINE
8
SALA_REUNIOES
70
1
10
0
20
0
10
10
20
0
10
10
20
5
10
0
20
5
0
LWPOLYLINE
8
ESCRITORIO_PRINCIPAL
70
1
10
10
20
0
10
18
20
0
10
18
20
5
10
10
20
5
0
INSERT
8
PORTAS
2
PORTA_90
0
INSERT
8
PORTAS
2
PORTA_90
0
TEXT
8
ETIQUETAS
1
Sala de Reunioes (50 m2)
0
ENDSEC
0
EOF`;

const SAMPLE_IFC = `ISO-10303-21;
DATA;
#10=IFCSPACE('g1',#1,'Recepcao Principal',$,$,$,$,$,$,$,$);
#11=IFCQUANTITYAREA('NetFloorArea',$,$,42.5);
#12=IFCELEMENTQUANTITY('q1',#1,'Qto_SpaceBaseQuantities',$,$,(#11));
#13=IFCRELDEFINESBYPROPERTIES('r1',#1,$,$,(#10),#12);
#20=IFCWALL('g2',#1,'Parede Exterior Norte',$,$,$,$,$);
#21=IFCQUANTITYAREA('GrossSideArea',$,$,64.0);
#22=IFCELEMENTQUANTITY('q2',#1,'Qto_WallBaseQuantities',$,$,(#21));
#23=IFCRELDEFINESBYPROPERTIES('r2',#1,$,$,(#20),#22);
#30=IFCDOOR('g3',#1,'Porta Entrada Principal',$,$,$,$,$);
#31=IFCDOOR('g4',#1,'Porta Gabinete 1',$,$,$,$,$);
#40=IFCWINDOW('g5',#1,'Janela Aluminio 1',$,$,$,$,$);
ENDSEC;`;

const SAMPLE_SCHEDULE_TASKS = [
  { code: '1.0', name: 'Movimentos de Terra e Fundações', chapter: 'Estrutura', startMonth: 1, durationMonths: 2, plannedValue: 18000000, progressPct: 100 },
  { code: '2.0', name: 'Estrutura em Betão Armado', chapter: 'Estrutura', startMonth: 2, durationMonths: 3, plannedValue: 32000000, progressPct: 75, predecessorCode: '1.0' },
  { code: '3.0', name: 'Alvenarias e Cobertura', chapter: 'Arquitectura', startMonth: 4, durationMonths: 2, plannedValue: 16500000, progressPct: 40, predecessorCode: '2.0' },
  { code: '4.0', name: 'Instalações Eléctricas e AVAC', chapter: 'Especialidades', startMonth: 5, durationMonths: 2, plannedValue: 14000000, progressPct: 10, predecessorCode: '3.0' },
  { code: '5.0', name: 'Acabamentos e Entrega Provisória', chapter: 'Acabamentos', startMonth: 6, durationMonths: 2, plannedValue: 19500000, progressPct: 0, predecessorCode: '4.0' }
];

const fmtNum = (n: number) => Number(n || 0).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface CadBimSummaryUi {
  layerOrType: string;
  totalQuantity: number;
  unit: string;
  suggestedUnitPrice: number;
}

interface CadBimParsedUi {
  format: string;
  elementsCount: number;
  totalAreaM2: number;
  totalLengthM: number;
  blocksCount: number;
  summary?: CadBimSummaryUi[];
  suggestedBoqItems?: ApiBoqLineItemInput[];
  schematicSvg?: string;
}

interface CpuItemUi {
  cpuId: string;
  code: string;
  name: string;
  chapter: string;
  unit: string;
  directCost: number;
  bdiRate: number;
  finalUnitPrice: number;
  isDefault?: boolean;
}

interface ScheduleResultUi {
  scheduleId: string;
  totalMonths: number;
  overallProgressPct: number;
  latestSpi: number;
  criticalPathCodes?: string[];
  ganttSvg?: string;
  curveSSvg?: string;
}

export const CadBimImportTab: React.FC<{
  isDark: boolean;
  onImportToBoq: (items: ApiBoqLineItemInput[]) => void;
}> = ({ isDark, onImportToBoq }) => {
  const [parsed, setParsed] = useState<CadBimParsedUi | null>(null);
  const [busy, setBusy] = useState(false);

  const runParse = async (fileName: string, content: string) => {
    if (!apiClient.getToken()) {
      emitToast({ title: 'Inicie sessão para processar ficheiros CAD/BIM.', variant: 'warning' });
      return;
    }
    setBusy(true);
    try {
      const res = (await apiClient.parseCadBimFile({ fileName, content })) as unknown as CadBimParsedUi;
      setParsed(res);
      emitToast({
        title: `${res.format} analisado (${res.elementsCount} elementos)`,
        description: `Área: ${res.totalAreaM2} m² · Sugeridos ${res.suggestedBoqItems?.length || 0} artigo(s) BOQ`,
        variant: 'success'
      });
    } catch (err) {
      emitToast({ title: 'Erro ao ler planta CAD/BIM', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then(txt => { void runParse(f.name, txt); });
  };

  const cardStyle: React.CSSProperties = {
    padding: '14px',
    borderRadius: '10px',
    background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc',
    border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Layers size={15} color="#38bdf8" /> <strong>Leitor de Plantas AutoCAD (.dxf) e BIM (.ifc)</strong>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 11px', borderRadius: '7px', background: '#2563eb', color: '#fff', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
            <Upload size={12} /> Carregar .DXF / .IFC
            <input type="file" accept=".dxf,.ifc" onChange={handleUpload} style={{ display: 'none' }} />
          </label>
          <button type="button" disabled={busy} onClick={() => { void runParse('planta_escritorios.dxf', SAMPLE_DXF); }} style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid rgba(56,189,248,0.45)', background: 'transparent', color: '#38bdf8', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
            Exemplo DXF
          </button>
          <button type="button" disabled={busy} onClick={() => { void runParse('edificio_modelo.ifc', SAMPLE_IFC); }} style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid rgba(167,139,250,0.45)', background: 'transparent', color: '#c4b5fd', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
            Exemplo IFC
          </button>
        </div>
      </div>

      {parsed && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Formato</div><div style={{ fontWeight: 800 }}>{parsed.format}</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Área Extraída</div><div style={{ fontWeight: 800, color: '#4ade80' }}>{parsed.totalAreaM2} m²</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Extensão Linear</div><div style={{ fontWeight: 800 }}>{parsed.totalLengthM} m</div></div>
            <div style={cardStyle}><div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Vãos / Blocos</div><div style={{ fontWeight: 800, color: '#38bdf8' }}>{parsed.blocksCount} un</div></div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '12px' }}>
            <div style={{ ...cardStyle, overflowX: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 800 }}>Quantidades Extraídas ({parsed.suggestedBoqItems?.length || 0})</span>
                <button
                  type="button"
                  onClick={() => onImportToBoq(parsed.suggestedBoqItems || [])}
                  style={{ padding: '5px 10px', borderRadius: '7px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '0.71rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  Importar para o Mapa BOQ
                </button>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.71rem' }}>
                <thead><tr style={{ textAlign: 'left', color: '#94a3b8' }}><th style={{ padding: '4px' }}>Camada/Tipo</th><th style={{ padding: '4px' }}>Qtd</th><th style={{ padding: '4px' }}>Un</th><th style={{ padding: '4px', textAlign: 'right' }}>Preço Est.</th></tr></thead>
                <tbody>
                  {(parsed.summary || []).map((s: CadBimSummaryUi, i: number) => (
                    <tr key={i} style={{ borderTop: '1px solid rgba(148,163,184,0.14)' }}>
                      <td style={{ padding: '4px' }}>{s.layerOrType}</td>
                      <td style={{ padding: '4px', fontWeight: 700 }}>{s.totalQuantity}</td>
                      <td style={{ padding: '4px' }}>{s.unit}</td>
                      <td style={{ padding: '4px', textAlign: 'right' }}>{fmtNum(s.suggestedUnitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={cardStyle}>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, marginBottom: '8px' }}>Diagrama Vectorial (SVG)</div>
              {parsed.schematicSvg && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`data:image/svg+xml;utf8,${encodeURIComponent(parsed.schematicSvg)}`}
                  alt="Diagrama vectorial extraído"
                  style={{ width: '100%', borderRadius: '6px', background: '#fff' }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const CpuPricingTab: React.FC<{
  isDark: boolean;
  onApplyCpuToBoq: (cpu: CpuItemUi) => void;
}> = ({ isDark, onApplyCpuToBoq }) => {
  const [cpus, setCpus] = useState<CpuItemUi[]>([]);
  const [code, setCode] = useState('CPU-CUSTOM-01');
  const [name, setName] = useState('Argamassa de regularização e betonilha 5 cm');
  const [chapter, setChapter] = useState('Revestimentos');
  const [unit, setUnit] = useState('m2');
  const [bdiPct, setBdiPct] = useState(25);
  const [matCost, setMatCost] = useState(4800);
  const [labCost, setLabCost] = useState(2600);
  const [eqCost, setEqCost] = useState(900);
  const [saving, setSaving] = useState(false);

  const load = () => {
    if (!apiClient.getToken()) return;
    apiClient.listEngineeringCpus().then(r => setCpus((r.cpus || []) as unknown as CpuItemUi[])).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async () => {
    if (!apiClient.getToken()) {
      emitToast({ title: 'Inicie sessão para gravar CPUs da empresa.', variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const created = (await apiClient.saveEngineeringCpu({
        code,
        name,
        chapter,
        unit,
        currency: 'AOA',
        bdiRate: bdiPct / 100,
        components: [
          { category: 'MATERIAL', description: 'Materiais e consumíveis', unit: 'vb', coefficient: 1, unitCost: matCost },
          { category: 'MAO_OBRA', description: 'Mão-de-obra especializada', unit: 'h', coefficient: 1, unitCost: labCost },
          { category: 'EQUIPAMENTO', description: 'Equipamento ligeiro', unit: 'h', coefficient: 1, unitCost: eqCost }
        ]
      })) as unknown as CpuItemUi;
      emitToast({ title: `CPU gravada: ${created.code}`, description: `Preço final c/ BDI: ${fmtNum(created.finalUnitPrice)} AOA/${created.unit}`, variant: 'success' });
      load();
    } catch (err) {
      emitToast({ title: 'Erro ao gravar CPU', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cpuId: string) => {
    try {
      await apiClient.deleteEngineeringCpu(cpuId);
      load();
    } catch (err) {
      emitToast({ title: 'Erro ao remover CPU', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    }
  };

  const cardStyle: React.CSSProperties = {
    padding: '14px',
    borderRadius: '10px',
    background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc',
    border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1'
  };
  const inpStyle: React.CSSProperties = { width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.73rem', boxSizing: 'border-box' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={cardStyle}>
        <div style={{ fontSize: '0.78rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
          <DollarSign size={15} color="#4ade80" /> Nova Composição de Preço Unitário (CPU / BDI)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px', fontSize: '0.68rem' }}>
          <label>Código<input style={inpStyle} value={code} onChange={e => setCode(e.target.value)} /></label>
          <label>Descrição<input style={inpStyle} value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Capítulo<input style={inpStyle} value={chapter} onChange={e => setChapter(e.target.value)} /></label>
          <label>Un.<input style={inpStyle} value={unit} onChange={e => setUnit(e.target.value)} /></label>
          <label>Materiais<input type="number" style={inpStyle} value={matCost} onChange={e => setMatCost(Number(e.target.value))} /></label>
          <label>Mão-de-Obra<input type="number" style={inpStyle} value={labCost} onChange={e => setLabCost(Number(e.target.value))} /></label>
          <label>Equipamento<input type="number" style={inpStyle} value={eqCost} onChange={e => setEqCost(Number(e.target.value))} /></label>
          <label>BDI (%)<input type="number" style={inpStyle} value={bdiPct} onChange={e => setBdiPct(Number(e.target.value))} /></label>
        </div>
        <button type="button" disabled={saving} onClick={() => { void handleSave(); }} style={{ marginTop: '10px', display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '7px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}>
          <Plus size={12} /> {saving ? 'A gravar...' : 'Gravar CPU na Base da Empresa'}
        </button>
      </div>

      <div style={{ ...cardStyle, overflowX: 'auto' }}>
        <div style={{ fontSize: '0.76rem', fontWeight: 800, marginBottom: '8px' }}>Base de Preços Unitários (AOA) — {cpus.length} composições</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.71rem' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#94a3b8' }}>
              <th style={{ padding: '5px' }}>Código</th>
              <th style={{ padding: '5px' }}>Descrição</th>
              <th style={{ padding: '5px' }}>Un</th>
              <th style={{ padding: '5px', textAlign: 'right' }}>Custo Directo</th>
              <th style={{ padding: '5px', textAlign: 'right' }}>BDI</th>
              <th style={{ padding: '5px', textAlign: 'right' }}>Preço Final</th>
              <th style={{ padding: '5px' }}>Acção</th>
            </tr>
          </thead>
          <tbody>
            {cpus.map(c => (
              <tr key={c.cpuId} style={{ borderTop: '1px solid rgba(148,163,184,0.14)' }}>
                <td style={{ padding: '5px', fontWeight: 700 }}>{c.code}</td>
                <td style={{ padding: '5px' }}>{c.name}</td>
                <td style={{ padding: '5px' }}>{c.unit}</td>
                <td style={{ padding: '5px', textAlign: 'right' }}>{fmtNum(c.directCost)}</td>
                <td style={{ padding: '5px', textAlign: 'right' }}>{Math.round((c.bdiRate || 0) * 100)}%</td>
                <td style={{ padding: '5px', textAlign: 'right', fontWeight: 800, color: '#4ade80' }}>{fmtNum(c.finalUnitPrice)}</td>
                <td style={{ padding: '5px', display: 'flex', gap: '5px' }}>
                  <button type="button" onClick={() => onApplyCpuToBoq(c)} style={{ padding: '3px 7px', borderRadius: '5px', border: '1px solid rgba(56,189,248,0.45)', background: 'transparent', color: '#38bdf8', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}>Aplicar no BOQ</button>
                  {!c.isDefault && (
                    <button type="button" onClick={() => { void handleDelete(c.cpuId); }} style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer' }}><Trash2 size={12} /></button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ScheduleGanttTab: React.FC<{ isDark: boolean; projectName: string }> = ({ isDark, projectName }) => {
  const [tasks, setTasks] = useState(SAMPLE_SCHEDULE_TASKS);
  const [result, setResult] = useState<ScheduleResultUi | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const handleCalc = async () => {
    if (!apiClient.getToken()) {
      emitToast({ title: 'Inicie sessão para calcular o cronograma.', variant: 'warning' });
      return;
    }
    setBusy(true);
    try {
      const res = (await apiClient.calculateEngineeringSchedule({ projectName, currency: 'AOA', tasks })) as unknown as ScheduleResultUi;
      setResult(res);
      emitToast({ title: 'Cronograma Gantt & Curva S calculados', description: `Prazo: ${res.totalMonths} meses · SPI ${res.latestSpi}`, variant: 'success' });
    } catch (err) {
      emitToast({ title: 'Erro ao calcular cronograma', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    padding: '14px',
    borderRadius: '10px',
    background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc',
    border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Calendar size={15} color="#a78bfa" /> Cronograma Físico-Financeiro (Gantt + Curva S + SVG Vectorial)
        </div>
        <button type="button" disabled={busy} onClick={() => { void handleCalc(); }} style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#7c3aed', color: '#fff', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer' }}>
          {busy ? 'A gerar...' : 'Gerar Gantt & Curva S (SVG)'}
        </button>
      </div>

      <div style={{ ...cardStyle, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.71rem' }}>
          <thead><tr style={{ textAlign: 'left', color: '#94a3b8' }}><th style={{ padding: '4px' }}>Cód</th><th style={{ padding: '4px' }}>Actividade</th><th style={{ padding: '4px' }}>Início (Mês)</th><th style={{ padding: '4px' }}>Duração</th><th style={{ padding: '4px' }}>Valor (AOA)</th><th style={{ padding: '4px' }}>% Exec.</th></tr></thead>
          <tbody>
            {tasks.map((t, i) => (
              <tr key={i}>
                <td style={{ padding: '3px' }}>{t.code}</td>
                <td style={{ padding: '3px' }}>{t.name}</td>
                <td style={{ padding: '3px' }}><input type="number" min={1} value={t.startMonth} onChange={e => setTasks(p => p.map((r, j) => j === i ? { ...r, startMonth: Number(e.target.value) } : r))} style={{ width: '58px', padding: '3px', borderRadius: '4px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                <td style={{ padding: '3px' }}><input type="number" min={1} value={t.durationMonths} onChange={e => setTasks(p => p.map((r, j) => j === i ? { ...r, durationMonths: Number(e.target.value) } : r))} style={{ width: '58px', padding: '3px', borderRadius: '4px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                <td style={{ padding: '3px' }}><input type="number" min={0} value={t.plannedValue} onChange={e => setTasks(p => p.map((r, j) => j === i ? { ...r, plannedValue: Number(e.target.value) } : r))} style={{ width: '105px', padding: '3px', borderRadius: '4px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                <td style={{ padding: '3px' }}><input type="number" min={0} max={100} value={t.progressPct} onChange={e => setTasks(p => p.map((r, j) => j === i ? { ...r, progressPct: Number(e.target.value) } : r))} style={{ width: '58px', padding: '3px', borderRadius: '4px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 800 }}>
              Progresso: <span style={{ color: '#4ade80' }}>{result.overallProgressPct}%</span> · SPI: <strong>{Number(result.latestSpi).toFixed(2)}</strong> · Caminho Crítico: <code>{(result.criticalPathCodes || []).join(' → ')}</code>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setPreviewId(result.scheduleId)} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: '1px solid rgba(56,189,248,0.55)', background: 'rgba(56,189,248,0.16)', color: '#7dd3fc', fontSize: '0.71rem', fontWeight: 800, cursor: 'pointer' }}><Eye size={12} /> Visualizar / Imprimir</button>
              <button type="button" onClick={() => { void apiClient.exportEngineeringSchedule(result.scheduleId, 'svg_gantt'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 9px', borderRadius: '7px', border: '1px solid #64748b55', background: 'transparent', color: isDark ? '#e2e8f0' : '#0f172a', fontSize: '0.71rem', fontWeight: 700, cursor: 'pointer' }}><Download size={11} /> Gantt .SVG</button>
              <button type="button" onClick={() => { void apiClient.exportEngineeringSchedule(result.scheduleId, 'svg_curves'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 9px', borderRadius: '7px', border: '1px solid #64748b55', background: 'transparent', color: isDark ? '#e2e8f0' : '#0f172a', fontSize: '0.71rem', fontWeight: 700, cursor: 'pointer' }}><Download size={11} /> Curva S .SVG</button>
              <button type="button" onClick={() => { void apiClient.exportEngineeringSchedule(result.scheduleId, 'xlsx'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 9px', borderRadius: '7px', border: '1px solid rgba(74,222,128,0.45)', background: 'rgba(34,197,94,0.14)', color: '#4ade80', fontSize: '0.71rem', fontWeight: 700, cursor: 'pointer' }}><Download size={11} /> Excel</button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '12px' }}>
            {result.ganttSvg && (
              <div style={cardStyle}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`data:image/svg+xml;utf8,${encodeURIComponent(result.ganttSvg)}`} alt="Diagrama de Gantt" style={{ width: '100%', borderRadius: '6px', background: '#fff' }} />
              </div>
            )}
            {result.curveSSvg && (
              <div style={cardStyle}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`data:image/svg+xml;utf8,${encodeURIComponent(result.curveSSvg)}`} alt="Curva S" style={{ width: '100%', borderRadius: '6px', background: '#fff' }} />
              </div>
            )}
          </div>
        </div>
      )}

      {previewId && (
        <DocumentPreviewModal
          source={{ kind: 'schedule', scheduleId: previewId, fallbackTitle: `Cronograma ${projectName}` }}
          isDark={isDark}
          onClose={() => setPreviewId(null)}
        />
      )}
    </div>
  );
};
