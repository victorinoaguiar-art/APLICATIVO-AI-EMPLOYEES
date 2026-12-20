'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, Calculator, Download, Eye, AlertTriangle, CheckCircle2, Upload } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { emitToast } from './ToastContext';
import { DocumentPreviewModal } from './DocumentPreviewModal';

const SAMPLE_WORKERS = [
  { name: 'Ana Silva', taxId: '004819283LA041', baseSalary: 450000, taxableAllowances: 50000, declaredEmployeeInss: 15000, declaredEmployerInss: 40000, declaredIrt: 87250 },
  { name: 'Carlos Mendes', taxId: '005112340LA045', baseSalary: 280000, taxableAllowances: 20000, declaredEmployeeInss: 8500, declaredEmployerInss: 24000, declaredIrt: 45000 },
  { name: 'Beatriz Lopes', taxId: '006771239LA042', baseSalary: 95000, taxableAllowances: 0, declaredEmployeeInss: 2850, declaredEmployerInss: 7600, declaredIrt: 0 }
];

const SAMPLE_SAFT_XML = `<?xml version="1.0" encoding="UTF-8"?>
<AuditFile>
  <Header>
    <CompanyName>Empresa Activa Angola, Lda.</CompanyName>
    <TaxRegistrationNumber>5417009812</TaxRegistrationNumber>
    <StartDate>2026-11-01</StartDate>
    <EndDate>2026-11-30</EndDate>
  </Header>
  <SourceDocuments>
    <SalesInvoices>
      <NumberOfEntries>3</NumberOfEntries>
      <TotalCredit>1500000</TotalCredit>
      <Invoice>
        <InvoiceNo>FT A/001</InvoiceNo>
        <InvoiceDate>2026-11-05</InvoiceDate>
        <CustomerID>5412001199</CustomerID>
        <TaxPercentage>14</TaxPercentage>
        <DocumentTotals><TaxPayable>140000</TaxPayable><NetTotal>1000000</NetTotal><GrossTotal>1140000</GrossTotal></DocumentTotals>
      </Invoice>
      <Invoice>
        <InvoiceNo>FT A/002</InvoiceNo>
        <InvoiceDate>2026-11-12</InvoiceDate>
        <CustomerID>5418889900</CustomerID>
        <TaxPercentage>14</TaxPercentage>
        <DocumentTotals><TaxPayable>60000</TaxPayable><NetTotal>500000</NetTotal><GrossTotal>560000</GrossTotal></DocumentTotals>
      </Invoice>
      <Invoice>
        <InvoiceNo>FT A/001</InvoiceNo>
        <InvoiceDate>2026-11-18</InvoiceDate>
        <CustomerID>999999999</CustomerID>
        <TaxPercentage>14</TaxPercentage>
        <DocumentTotals><TaxPayable>0</TaxPayable><NetTotal>0</NetTotal><GrossTotal>0</GrossTotal></DocumentTotals>
      </Invoice>
    </SalesInvoices>
  </SourceDocuments>
</AuditFile>`;

interface FiscalIssue {
  severity: string;
  code: string;
  message: string;
}

interface FiscalValidationRecord {
  validationId: string;
  validationType: string;
  period: string;
  status: string;
  deadlineDate: string;
  hitlNotice?: string;
  issues?: FiscalIssue[];
}

export const FiscalValidationPanel: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [mode, setMode] = useState<'INSS_PAYROLL' | 'IRT_PAYROLL' | 'SAFT_IVA'>('INSS_PAYROLL');
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [companyNif, setCompanyNif] = useState('5417009812');
  const [workers, setWorkers] = useState(SAMPLE_WORKERS);
  const [saftXml, setSaftXml] = useState(SAMPLE_SAFT_XML);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<FiscalValidationRecord | null>(null);
  const [history, setHistory] = useState<FiscalValidationRecord[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);

  useEffect(() => {
    if (!apiClient.getToken()) return;
    apiClient.listFiscalValidations().then(r => setHistory((r.validations || []) as unknown as FiscalValidationRecord[])).catch(() => {});
  }, []);

  const handleValidate = async () => {
    if (!apiClient.getToken()) {
      emitToast({ title: 'Inicie sessão para validar e persistir no PostgreSQL.', variant: 'warning' });
      return;
    }
    setRunning(true);
    try {
      const payload =
        mode === 'SAFT_IVA'
          ? { validationType: mode, companyNif, period, currency: 'AOA', saftXml }
          : { validationType: mode, companyNif, period, currency: 'AOA', workers };
      const res = (await apiClient.validateFiscalPackage(payload)) as unknown as FiscalValidationRecord;
      setResult(res);
      setHistory(prev => [res, ...prev.filter(h => h.validationId !== res.validationId)]);
      emitToast({
        title: `Validação ${res.status}`,
        description: `${res.issues?.length || 0} ocorrência(s) · Prazo: ${res.deadlineDate}`,
        variant: res.status === 'CONFORME' ? 'success' : res.status === 'CRITICO' ? 'error' : 'warning'
      });
    } catch (err) {
      emitToast({ title: 'Erro na validação fiscal', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setRunning(false);
    }
  };

  const handleXmlUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then(txt => {
      setSaftXml(txt);
      setMode('SAFT_IVA');
      emitToast({ title: `XML carregado: ${f.name}`, variant: 'info' });
    });
  };

  const cardStyle: React.CSSProperties = {
    padding: '14px',
    borderRadius: '10px',
    background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc',
    border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {([
            { key: 'INSS_PAYROLL', label: 'Mapa INSS (3% + 8%)' },
            { key: 'IRT_PAYROLL', label: 'Mapa IRT Progressivo' },
            { key: 'SAFT_IVA', label: 'SAF-T (AO) XML & IVA 14%' }
          ] as const).map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setMode(tab.key)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: mode === tab.key ? '1px solid #38bdf8' : (isDark ? '1px solid rgba(148,163,184,0.24)' : '1px solid #cbd5e1'),
                background: mode === tab.key ? '#2563eb' : 'transparent',
                color: mode === tab.key ? '#fff' : (isDark ? '#e2e8f0' : '#0f172a'),
                fontSize: '0.73rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="text" value={companyNif} onChange={e => setCompanyNif(e.target.value)} placeholder="NIF" style={{ width: '125px', padding: '6px 8px', borderRadius: '6px', border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.73rem' }} />
          <input type="month" value={period} onChange={e => setPeriod(e.target.value)} style={{ padding: '6px 8px', borderRadius: '6px', border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.73rem' }} />
          <button type="button" onClick={() => { setWorkers(SAMPLE_WORKERS); setSaftXml(SAMPLE_SAFT_XML); }} style={{ padding: '6px 10px', borderRadius: '6px', border: isDark ? '1px solid rgba(148,163,184,0.3)' : '1px solid #cbd5e1', background: 'transparent', color: isDark ? '#cbd5e1' : '#334155', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
            Carregar Exemplo
          </button>
          <button type="button" disabled={running} onClick={() => { void handleValidate(); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 14px', borderRadius: '7px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}>
            <Calculator size={13} /> {running ? 'A validar...' : 'Validar (Determinístico)'}
          </button>
        </div>
      </div>

      {/* ENTRADA */}
      <div style={cardStyle}>
        {mode === 'SAFT_IVA' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700 }}>Ficheiro SAF-T (AO) XML</span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 9px', borderRadius: '6px', border: '1px solid rgba(56,189,248,0.45)', color: '#38bdf8', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}>
                <Upload size={11} /> Carregar .XML
                <input type="file" accept=".xml" onChange={handleXmlUpload} style={{ display: 'none' }} />
              </label>
            </div>
            <textarea rows={7} value={saftXml} onChange={e => setSaftXml(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: '0.72rem', padding: '8px', borderRadius: '7px', border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1', background: isDark ? '#020617' : '#fff', color: isDark ? '#e2e8f0' : '#0f172a', boxSizing: 'border-box' }} />
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '8px' }}>Folha Salarial ({workers.length} trabalhadores)</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: isDark ? '#94a3b8' : '#475569' }}>
                  <th style={{ padding: '5px' }}>Nome</th>
                  <th style={{ padding: '5px' }}>NISS/NIF</th>
                  <th style={{ padding: '5px' }}>Base (AOA)</th>
                  <th style={{ padding: '5px' }}>Subsídios</th>
                  {mode === 'INSS_PAYROLL' ? (
                    <>
                      <th style={{ padding: '5px' }}>Decl. 3%</th>
                      <th style={{ padding: '5px' }}>Decl. 8%</th>
                    </>
                  ) : (
                    <th style={{ padding: '5px' }}>IRT Retido</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {workers.map((w, idx) => (
                  <tr key={idx}>
                    <td style={{ padding: '4px' }}><input value={w.name} onChange={e => setWorkers(p => p.map((r, i) => i === idx ? { ...r, name: e.target.value } : r))} style={{ width: '140px', padding: '4px 6px', borderRadius: '5px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                    <td style={{ padding: '4px' }}><input value={w.taxId} onChange={e => setWorkers(p => p.map((r, i) => i === idx ? { ...r, taxId: e.target.value } : r))} style={{ width: '130px', padding: '4px 6px', borderRadius: '5px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                    <td style={{ padding: '4px' }}><input type="number" value={w.baseSalary} onChange={e => setWorkers(p => p.map((r, i) => i === idx ? { ...r, baseSalary: Number(e.target.value) } : r))} style={{ width: '100px', padding: '4px 6px', borderRadius: '5px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                    <td style={{ padding: '4px' }}><input type="number" value={w.taxableAllowances} onChange={e => setWorkers(p => p.map((r, i) => i === idx ? { ...r, taxableAllowances: Number(e.target.value) } : r))} style={{ width: '90px', padding: '4px 6px', borderRadius: '5px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                    {mode === 'INSS_PAYROLL' ? (
                      <>
                        <td style={{ padding: '4px' }}><input type="number" value={w.declaredEmployeeInss} onChange={e => setWorkers(p => p.map((r, i) => i === idx ? { ...r, declaredEmployeeInss: Number(e.target.value) } : r))} style={{ width: '85px', padding: '4px 6px', borderRadius: '5px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                        <td style={{ padding: '4px' }}><input type="number" value={w.declaredEmployerInss} onChange={e => setWorkers(p => p.map((r, i) => i === idx ? { ...r, declaredEmployerInss: Number(e.target.value) } : r))} style={{ width: '85px', padding: '4px 6px', borderRadius: '5px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                      </>
                    ) : (
                      <td style={{ padding: '4px' }}><input type="number" value={w.declaredIrt} onChange={e => setWorkers(p => p.map((r, i) => i === idx ? { ...r, declaredIrt: Number(e.target.value) } : r))} style={{ width: '95px', padding: '4px 6px', borderRadius: '5px', border: '1px solid #64748b44', background: isDark ? '#1e293b' : '#fff', color: isDark ? '#f8fafc' : '#0f172a' }} /></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* RESULTADO */}
      {result && (
        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
              {result.status === 'CONFORME' ? <CheckCircle2 size={15} color="#4ade80" /> : <AlertTriangle size={15} color={result.status === 'CRITICO' ? '#f87171' : '#fbbf24'} />}
              <span>{result.validationType} ({result.period}) — <strong>{result.status}</strong></span>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setPreviewId(result.validationId)} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: '1px solid rgba(56,189,248,0.55)', background: 'rgba(56,189,248,0.16)', color: '#7dd3fc', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}>
                <Eye size={12} /> Visualizar / Imprimir
              </button>
              {(['xlsx', 'pdf', 'docx'] as const).map(fmt => (
                <button key={fmt} type="button" onClick={() => { void apiClient.exportFiscalValidation(result.validationId, fmt); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: isDark ? '1px solid rgba(148,163,184,0.3)' : '1px solid #cbd5e1', background: 'transparent', color: isDark ? '#e2e8f0' : '#0f172a', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                  <Download size={11} /> {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div style={{ fontSize: '0.72rem', padding: '8px 10px', borderRadius: '7px', background: 'rgba(59,130,246,0.12)', color: isDark ? '#bfdbfe' : '#1e3a8a', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={14} /> {result.hitlNotice} · Prazo legal: <strong>{result.deadlineDate}</strong>
          </div>

          {Array.isArray(result.issues) && result.issues.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem' }}>
              {result.issues.map((iss: FiscalIssue, i: number) => (
                <div key={i} style={{ padding: '6px 10px', borderRadius: '6px', background: iss.severity === 'CRITICO' ? 'rgba(239,68,68,0.14)' : 'rgba(245,158,11,0.14)', color: iss.severity === 'CRITICO' ? '#fca5a5' : '#fde68a' }}>
                  <strong>[{iss.severity}] {iss.code}</strong> — {iss.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>
          Histórico persistido: {history.length} validação(ões)
        </div>
      )}

      {previewId && (
        <DocumentPreviewModal
          source={{ kind: 'fiscal', validationId: previewId, fallbackTitle: `Dossier Fiscal ${result?.period || ''}` }}
          isDark={isDark}
          onClose={() => setPreviewId(null)}
        />
      )}
    </div>
  );
};
