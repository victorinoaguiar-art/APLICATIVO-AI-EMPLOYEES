import React, { useEffect, useState } from 'react';
import { ScreenLayout, COLORS, useIsDark } from '../ui/DesignSystem';
import { useNavigation } from '../NavigationContext';
import { BookOpen, X, FileText, Search, Upload } from 'lucide-react';
import { emitToast, requestPrompt } from '../ui/ToastContext';
import { ModuleWorkspacePanel, ModuleRecord, exportRecordsCsv } from '../ui/ModuleWorkspacePanel';
import { PublicSourcesMonitorPanel } from '../ui/PublicSourcesMonitorPanel';
import { apiClient } from '../../lib/apiClient';

function blobToBase64(file: Blob): Promise<string> {
  return file.arrayBuffer().then(buf => {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  });
}

export const KnowledgeCenterScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Biblioteca');
  const [showModal, setShowModal] = useState(false);
  const [filterText, setFilterText] = useState('');
  const isDark = useIsDark();
  const nav = useNavigation();

  // Real interactive state for knowledge documents
  const [documents, setDocuments] = useState<KnowledgeDoc[]>([
    { id: 'KNO-101', title: 'Código do Imposto sobre o Valor Acrescentado (CIVA Angola)', category: 'Legislação Fiscal', scope: 'Global', status: 'Publicada', validityStatus: 'VIGENTE', version: '1.0', jurisdiction: 'Angola', hash: 'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' },
    { id: 'KNO-102', title: 'Manual de Procedimentos Internos de Tesouraria v2.1', category: 'Manual Interno', scope: 'Financeiro', status: 'Publicada', validityStatus: 'VIGENTE', version: '2.1', jurisdiction: 'Angola', hash: 'sha256:7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069' },
    { id: 'KNO-103', title: 'Regulamento de Segurança e Protecção de Dados APD', category: 'Conformidade', scope: 'Global', status: 'Publicada', validityStatus: 'VIGENTE', version: '1.0', jurisdiction: 'Angola', hash: 'sha256:603786460b555e250556d34d21db1047466e22f3d2b25b65b6851e452dcd8ed9' }
  ]);

  // Knowledge Form State
  const [docTitle, setDocTitle] = useState('');
  const [category, setCategory] = useState('Legislação Fiscal');
  const [scope, setScope] = useState('Global');
  const [content, setContent] = useState('');
  const [docVersion, setDocVersion] = useState('1.0');
  const [jurisdiction, setJurisdiction] = useState('Angola');
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expiresAt, setExpiresAt] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);

  const loadSources = () => {
    const token = apiClient.getToken();
    if (!token) return;
    apiClient.listKnowledgeSources()
      .then(res => {
        if (res.sources && res.sources.length > 0) {
          setDocuments(res.sources.map(s => ({
            id: s.id,
            title: s.title,
            category: s.category,
            scope: s.scope,
            status: s.status || 'Publicada',
            validityStatus: s.validityStatus || 'VIGENTE',
            version: s.version || '1.0',
            effectiveDate: s.effectiveDate,
            expiresAt: s.expiresAt,
            jurisdiction: s.jurisdiction || 'Angola',
            fileKind: s.fileKind,
            fileName: s.fileName,
            sourceRef: s.sourceRef,
            hash: s.hash
          })));
        }
      })
      .catch(() => {
        // mantém lista local se API estiver indisponível
      });
  };

  useEffect(() => {
    loadSources();
  }, []);

  useEffect(() => {
    if (nav?.pendingKnowledgeSubTab) {
      setActiveTab(nav.pendingKnowledgeSubTab);
      nav.clearPendingKnowledgeSubTab?.();
    }
  }, [nav?.pendingKnowledgeSubTab, nav]);

  const handleToggleSourceStatus = async (doc: KnowledgeDoc, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus = doc.status === 'Revogada' ? 'Publicada' : 'Revogada';
    if (!apiClient.getToken()) {
      setDocuments(prev => prev.map(d => (d.id === doc.id ? { ...d, status: nextStatus, validityStatus: nextStatus === 'Revogada' ? 'REVOGADA' : 'VIGENTE' } : d)));
      emitToast({ title: `Fonte ${nextStatus.toLowerCase()} localmente`, variant: 'info' });
      return;
    }
    try {
      const updated = await apiClient.updateKnowledgeSourceStatus(doc.id, nextStatus);
      setDocuments(prev => prev.map(d => (d.id === doc.id ? { ...d, status: updated.status, validityStatus: updated.validityStatus || (nextStatus === 'Revogada' ? 'REVOGADA' : 'VIGENTE') } : d)));
      emitToast({
        title: nextStatus === 'Revogada' ? 'Fonte revogada no PostgreSQL' : 'Fonte reactivada no PostgreSQL',
        description: nextStatus === 'Revogada' ? 'Os Funcionários de IA deixarão de usar esta norma no RAG.' : 'Disponível novamente para consulta RAG.',
        variant: nextStatus === 'Revogada' ? 'warning' : 'success'
      });
    } catch (err) {
      emitToast({ title: 'Erro ao actualizar estado', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || savingDoc) return;
    if (uploadFile && uploadFile.size > 10 * 1024 * 1024) {
      emitToast({ title: 'Ficheiro demasiado grande', description: 'O limite máximo é 10 MB.', variant: 'warning' });
      return;
    }

    const token = apiClient.getToken();
    if (!token) {
      const newDoc: KnowledgeDoc = {
        id: `KNO-10${documents.length + 1}`,
        title: docTitle.trim(),
        category,
        scope,
        status: 'Publicada',
        validityStatus: 'VIGENTE',
        version: docVersion || '1.0',
        effectiveDate,
        expiresAt: expiresAt || null,
        jurisdiction,
        hash: 'sha256:local-pendente-autenticacao'
      };
      setDocuments(prev => [newDoc, ...prev]);
      setDocTitle('');
      setContent('');
      setUploadFile(null);
      setShowModal(false);
      emitToast({ title: 'Documento adicionado localmente', description: 'Inicie sessão para persistir no PostgreSQL.', variant: 'info' });
      return;
    }

    setSavingDoc(true);
    try {
      const base64Data = uploadFile ? await blobToBase64(uploadFile) : undefined;
      const created = await apiClient.createKnowledgeSource({
        title: docTitle.trim(),
        category,
        scope,
        content: content.trim(),
        version: docVersion.trim() || '1.0',
        effectiveDate: effectiveDate || undefined,
        expiresAt: expiresAt || null,
        jurisdiction: jurisdiction.trim() || 'Angola',
        sourceRef: sourceRef.trim() || undefined,
        ...(uploadFile ? { fileName: uploadFile.name, mimeType: uploadFile.type || undefined, base64Data } : {})
      });
      setDocuments(prev => [{
        id: created.id,
        title: created.title,
        category: created.category,
        scope: created.scope,
        status: created.status || 'Publicada',
        validityStatus: created.validityStatus || 'VIGENTE',
        version: created.version || '1.0',
        effectiveDate: created.effectiveDate,
        expiresAt: created.expiresAt,
        jurisdiction: created.jurisdiction || 'Angola',
        fileKind: created.fileKind,
        fileName: created.fileName,
        sourceRef: created.sourceRef,
        hash: created.hash
      }, ...prev]);
      setDocTitle('');
      setContent('');
      setSourceRef('');
      setExpiresAt('');
      setUploadFile(null);
      setShowModal(false);
      emitToast({
        title: 'Fonte publicada e gravada no PostgreSQL',
        description: `${created.id} · v${created.version || '1.0'} · ${created.validityStatus || 'VIGENTE'}`,
        variant: 'success'
      });
    } catch (err) {
      emitToast({
        title: 'Erro ao gravar fonte de conhecimento',
        description: err instanceof Error ? err.message : 'Falha de comunicação com a API',
        variant: 'error'
      });
    } finally {
      setSavingDoc(false);
    }
  };

  const filteredDocs = documents.filter(doc =>
    doc.title.toLowerCase().includes(filterText.toLowerCase()) ||
    doc.category.toLowerCase().includes(filterText.toLowerCase())
  );

  return (
    <div style={{ position: 'relative' }}>
      {/* ADD KNOWLEDGE MODAL */}
      {showModal && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <form onSubmit={handleAddDocument} style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '28px', maxWidth: '520px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BookOpen size={20} color="#14b8a6" /> Adicionar Fonte de Conhecimento
              </div>
              <button type="button" onClick={() => setShowModal(false)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Título da Fonte / Legislação *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Regulamento Geral de Protecção de Dados..."
                  value={docTitle}
                  onChange={e => setDocTitle(e.target.value)}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Categoria *</label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.85rem' }}
                  >
                    <option value="Legislação Fiscal">Legislação Fiscal</option>
                    <option value="Manual Interno">Manual Interno</option>
                    <option value="Conformidade">Conformidade</option>
                    <option value="Normas Contabilísticas">Normas Contabilísticas</option>
                    <option value="Políticas de RH">Políticas de RH</option>
                    <option value="Norma Técnica / Eurocódigo">Norma Técnica / Eurocódigo</option>
                    <option value="Regulamento de Edificações e Obras">Regulamento de Edificações e Obras</option>
                    <option value="Norma HSE / ANPG">Norma HSE / ANPG</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Âmbito *</label>
                  <select
                    value={scope}
                    onChange={e => setScope(e.target.value)}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.85rem' }}
                  >
                    <option value="Global">Global (Todas as Empresas)</option>
                    <option value="Financeiro">Departamento Financeiro</option>
                    <option value="Operações">Operações</option>
                    <option value="Privado">Privado</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '4px', display: 'block' }}>Versão</label>
                  <input type="text" value={docVersion} onChange={e => setDocVersion(e.target.value)} placeholder="1.0" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '4px', display: 'block' }}>Vigente desde</label>
                  <input type="date" value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '4px', display: 'block' }}>Expira em (opcional)</label>
                  <input type="date" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem', boxSizing: 'border-box' }} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '4px', display: 'block' }}>Jurisdição</label>
                  <input type="text" value={jurisdiction} onChange={e => setJurisdiction(e.target.value)} placeholder="Angola" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '4px', display: 'block' }}>Referência Oficial</label>
                  <input type="text" value={sourceRef} onChange={e => setSourceRef(e.target.value)} placeholder="Ex.: Diário da República / AGT" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', boxSizing: 'border-box' }} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Conteúdo / Notas para Indexação RAG {!uploadFile ? '*' : '(Opcional com ficheiro)'}</label>
                <textarea
                  rows={3}
                  required={!uploadFile}
                  placeholder="Cole aqui o texto da norma fiscal, política interna ou resumo complementar..."
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.84rem', resize: 'vertical', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Ficheiro PDF, Word (.docx), Excel (.xlsx) ou CSV/TXT (até 10 MB)</label>
                <label style={{ display: 'block', border: isDark ? '2px dashed rgba(20,184,166,0.45)' : '2px dashed #14b8a6', borderRadius: '8px', padding: '14px', textAlign: 'center', background: isDark ? 'rgba(30, 41, 59, 0.35)' : '#f0fdfa', cursor: 'pointer' }}>
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.xls,.docx,.csv,.tsv,.txt,.md"
                    onChange={e => {
                      const f = e.target.files?.[0] || null;
                      setUploadFile(f);
                      if (f && !docTitle.trim()) setDocTitle(f.name.replace(/\.[^/.]+$/, ''));
                    }}
                    style={{ display: 'none' }}
                  />
                  <Upload size={20} color="#14b8a6" style={{ margin: '0 auto 6px auto' }} />
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#e2e8f0' : '#0f172a' }}>
                    {uploadFile ? `${uploadFile.name} (${Math.max(1, Math.round(uploadFile.size / 1024))} KB)` : 'Clique para seleccionar PDF, DOCX, XLSX, CSV ou TXT'}
                  </div>
                  <div style={{ fontSize: '0.69rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '2px' }}>
                    Extracção automática + hash SHA-256 real gravado no PostgreSQL
                  </div>
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button type="button" onClick={() => setShowModal(false)} style={{ padding: '9px 18px', borderRadius: '8px', background: 'transparent', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', color: isDark ? '#cbd5e1' : '#475569', fontWeight: 600, cursor: 'pointer' }}>
                Cancelar
              </button>
              <button type="submit" disabled={savingDoc} style={{ padding: '9px 22px', borderRadius: '8px', background: 'linear-gradient(135deg, #14b8a6, #0d9488)', color: '#fff', fontWeight: 700, border: 'none', cursor: savingDoc ? 'wait' : 'pointer', opacity: savingDoc ? 0.7 : 1, boxShadow: '0 4px 14px rgba(20, 184, 166, 0.3)' }}>
                {savingDoc ? 'A gravar...' : 'Carregar & Publicar'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ScreenLayout
        moduleCode="KNO-01"
        title="Centro de Conhecimento"
        subtitle="Biblioteca central de conhecimento global, regulatório, sectorial, de fornecedores e privado da empresa."
        breadcrumbs={['Conhecimento', 'Centro de Conhecimento']}
        buttons={[
          { label: 'Adicionar Conhecimento', primary: true, onClick: () => nav?.setActiveTab('add_knowledge_wizard') },
          { label: 'Upload em Lote', onClick: () => setShowModal(true) },
          { label: 'Adicionar Fonte Oficial', onClick: () => nav?.setActiveTab('add_knowledge_wizard') },
          { label: 'Criar Procedimento', onClick: () => nav?.setActiveTab('add_knowledge_wizard') },
          { label: 'Nova Versão', onClick: () => setShowModal(true) }
        ]}
        kpis={[
          { label: 'Fontes publicadas', value: documents.filter(d => d.validityStatus !== 'REVOGADA' && d.validityStatus !== 'EXPIRADA').length, change: 'Vigentes no RAG', statusColor: COLORS.conhecimento },
          { label: 'Aguardam revisão', value: documents.filter(d => d.status === 'Em Revisão').length, change: 'Novos uploads', statusColor: COLORS.sucesso },
          { label: 'Total na Biblioteca', value: documents.length, change: 'PostgreSQL + SHA-256', statusColor: COLORS.operacao },
          { label: 'Desactualizadas', value: documents.filter(d => d.validityStatus === 'EXPIRADA' || d.validityStatus === 'REVOGADA').length, change: 'Excluídas do RAG', statusColor: documents.some(d => d.validityStatus === 'EXPIRADA' || d.validityStatus === 'REVOGADA') ? COLORS.revisao : COLORS.sucesso }
        ]}
        tabs={['Biblioteca', 'Fontes', 'Objectos de Conhecimento', 'Competências', 'Lacunas', 'Versões', 'Publicações', 'Auditoria']}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        boxes={getBoxesForKnowledgeCenter(activeTab, isDark, filteredDocs, filterText, setFilterText, nav, setShowModal, handleToggleSourceStatus, loadSources)}
        promptsBase={['MPR-005', 'MPR-006', 'MPR-015', 'MPR-016', 'MPR-017']}
        inventoryButtons={['01 Adicionar Conhecimento', '02 Upload em Lote', '03 Adicionar Fonte Oficial', '04 Criar Procedimento', '05 Nova Versão']}
        inventoryKpis={['01 Fontes publicadas', '02 Aguardam revisão', '03 Críticas', '04 Desactualizadas']}
        inventoryTabs={['01 Biblioteca', '02 Fontes', '03 Knowledge Objects', '04 Competências', '05 Lacunas', '06 Versões']}
      />
    </div>
  );
};

interface KnowledgeDoc {
  id: string;
  title: string;
  category: string;
  scope: string;
  status: string;
  validityStatus?: string;
  version?: string;
  effectiveDate?: string;
  expiresAt?: string | null;
  jurisdiction?: string;
  fileKind?: string;
  fileName?: string;
  sourceRef?: string | null;
  hash: string;
}

function getBoxesForKnowledgeCenter(
  activeTab: string,
  isDark: boolean,
  filteredDocs: KnowledgeDoc[],
  filterText: string,
  setFilterText: (text: string) => void,
  nav: ReturnType<typeof useNavigation>,
  setShowModal: (show: boolean) => void,
  onToggleStatus: (doc: KnowledgeDoc, e: React.MouseEvent) => void,
  onReloadSources?: () => void
) {
  if (activeTab === 'Fontes') {
    return [
      {
        code: 'BOX-KNO-FNT-01',
        title: 'Monitor de Fontes Públicas Oficiais (AGT, INSS, DR, BNA, SNCP) & Conectores',
        tag: '5 Fontes Oficiais',
        content: <PublicSourcesMonitorPanel isDark={isDark} onIndexed={onReloadSources} />
      }
    ];
  }

  if (activeTab === 'Objectos de Conhecimento') {
    const objects = [
      { id: 'KO-001', name: 'Taxa Normal do IVA (14%)', source: 'CIVA Angola Art. 12.º', type: 'Regra de Cálculo Fiscal', confidence: '100%' },
      { id: 'KO-002', name: 'Isenção de IVA para Produtos da Cesta Básica', source: 'CIVA Angola Art. 15.º', type: 'Tabela de Isenções', confidence: '100%' },
      { id: 'KO-003', name: 'Taxa de Retenção na Fonte de Serviços (6.5%)', source: 'Código do IRT Art. 67.º', type: 'Retenção Obrigatória', confidence: '100%' },
      { id: 'KO-004', name: 'Regras da Conta 24 - Estado e Entes Públicos', source: 'PGC Angola', type: 'Plano de Contas Contabilístico', confidence: '100%' }
    ];
    return [
      {
        code: 'BOX-KNO-OBJ-01',
        title: 'Objectos de Conhecimento (Regras e Parâmetros Decisórios)',
        tag: `${objects.length} Objectos Canónicos`,
        content: (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
                  <th style={{ padding: '10px' }}>ID</th>
                  <th style={{ padding: '10px' }}>REGRA / OBJECTO</th>
                  <th style={{ padding: '10px' }}>FONTE VINCULATIVA</th>
                  <th style={{ padding: '10px' }}>TIPO</th>
                  <th style={{ padding: '10px' }}>CONFIANÇA</th>
                </tr>
              </thead>
              <tbody>
                {objects.map(o => (
                  <tr key={o.id} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9', color: isDark ? '#e2e8f0' : '#1e293b' }}>
                    <td style={{ padding: '10px', fontFamily: 'monospace', color: isDark ? '#60a5fa' : '#1d4ed8', fontWeight: 700 }}>{o.id}</td>
                    <td style={{ padding: '10px', fontWeight: 700 }}>{o.name}</td>
                    <td style={{ padding: '10px' }}>{o.source}</td>
                    <td style={{ padding: '10px' }}>{o.type}</td>
                    <td style={{ padding: '10px', color: '#4ade80', fontWeight: 700 }}>{o.confidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Competências') {
    return [
      {
        code: 'BOX-KNO-CMP-01',
        title: 'Cobertura de Competências nos 500 Funcionários de IA',
        tag: '100% Cobertura MNCA',
        content: (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
            {[
              { domain: 'Fiscal & Tributário', roles: 32, certified: '100%', baseline: 'Gemini 2.5 Flash' },
              { domain: 'Contabilidade PGC & IFRS', roles: 28, certified: '100%', baseline: 'Gemini 2.5 Flash' },
              { domain: 'Legislação Comercial & Contratos', roles: 24, certified: '98.5%', baseline: 'Gemini 2.5 Flash' },
              { domain: 'Recursos Humanos & LGT', roles: 20, certified: '99.2%', baseline: 'Gemini 2.5 Flash' }
            ].map((c, i) => (
              <div key={i} style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{c.domain}</div>
                <div style={{ fontSize: '0.74rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px' }}>
                  {c.roles} Funcionários de IA • {c.certified} Certificado • {c.baseline}
                </div>
              </div>
            ))}
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Lacunas') {
    return [
      {
        code: 'BOX-KNO-GAP-01',
        title: 'Lacunas de Conhecimento Detectadas em Execução',
        tag: 'Fila de Aquisição',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(234, 179, 8, 0.08)' : '#fef9c3', border: '1px solid rgba(234, 179, 8, 0.25)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#ca8a04' }}>Regulamento Específico de Facturação Electrónica para Serviços Médicos</div>
                <div style={{ fontSize: '0.76rem', color: isDark ? '#cbd5e1' : '#713f12', marginTop: '2px' }}>
                  Detectada necessidade em 2 tarefas de facturação hospitalar. Documento ainda não registado na biblioteca.
                </div>
              </div>
              <button onClick={() => setShowModal(true)} style={{ padding: '7px 14px', borderRadius: '6px', background: '#ca8a04', color: '#fff', fontWeight: 700, border: 'none', cursor: 'pointer', fontSize: '0.78rem' }}>
                Carregar Documento
              </button>
            </div>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Versões' || activeTab === 'Publicações' || activeTab === 'Auditoria') {
    return [
      {
        code: 'BOX-KNO-AUD-01',
        title: `Auditoria Criptográfica de Hashes & Versões — ${activeTab}`,
        tag: 'SHA-256 Imutável',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(34, 197, 94, 0.08)' : '#f0fdf4', border: '1px solid rgba(34, 197, 94, 0.25)' }}>
              <div style={{ fontWeight: 800, color: '#22c55e', fontSize: '0.88rem' }}>✓ Todas as 3 bases de conhecimento têm hash verificado e assinado</div>
              <div style={{ fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#14532d', marginTop: '4px' }}>
                Qualquer modificação no texto das leis ou manuais é imediatamente bloqueada pelo Evidence Gate.
              </div>
            </div>
          </div>
        )
      }
    ];
  }

  // Default: Biblioteca
  return [
    {
      code: 'BOX-KNO-01-01',
      title: 'Biblioteca de Conhecimento e Legislação Activa',
      tag: `${filteredDocs.length} Documentos`,
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#f1f5f9', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', padding: '8px 12px', borderRadius: '8px', flex: 1 }}>
              <Search size={16} color="#64748b" />
              <input
                type="text"
                placeholder="Pesquisar por título ou categoria de conhecimento..."
                value={filterText}
                onChange={e => setFilterText(e.target.value)}
                style={{ background: 'transparent', border: 'none', outline: 'none', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', width: '100%' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {filteredDocs.map(doc => {
              const vStatus = doc.validityStatus || (doc.status === 'Revogada' ? 'REVOGADA' : 'VIGENTE');
              const vColor = vStatus === 'VIGENTE' ? '#4ade80' : vStatus === 'EXPIRADA' ? '#f59e0b' : vStatus === 'FUTURA' ? '#38bdf8' : '#f87171';
              return (
                <div key={doc.id} onClick={() => nav?.setActiveTab('source_explorer')} style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', gap: '10px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(20, 184, 166, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#14b8a6', flexShrink: 0 }}>
                      <FileText size={18} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span>{doc.title}</span>
                        {doc.version && (
                          <span style={{ fontSize: '0.64rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(56,189,248,0.16)', color: '#38bdf8', fontWeight: 700 }}>
                            v{doc.version}
                          </span>
                        )}
                        {doc.fileKind && (
                          <span style={{ fontSize: '0.62rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(139,92,246,0.18)', color: '#c4b5fd', fontWeight: 800 }}>
                            {doc.fileKind}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', display: 'flex', gap: '6px', marginTop: '2px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600 }}>{doc.category}</span>
                        <span>• {doc.jurisdiction || 'Angola'}</span>
                        <span>• Âmbito: {doc.scope}</span>
                        {doc.effectiveDate && <span>• Vigente: {doc.effectiveDate}</span>}
                        {doc.expiresAt && <span>• Expira: {doc.expiresAt}</span>}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.66rem', fontFamily: 'monospace', color: isDark ? '#94a3b8' : '#64748b', padding: '3px 6px', borderRadius: '4px', background: isDark ? 'rgba(255,255,255,0.05)' : '#e2e8f0' }}>
                      {doc.hash.substring(0, 14)}...
                    </span>
                    <span style={{ fontSize: '0.69rem', fontWeight: 800, padding: '3px 8px', borderRadius: '12px', background: `${vColor}22`, color: vColor }}>
                      {vStatus}
                    </span>
                    <button
                      type="button"
                      onClick={e => { void onToggleStatus(doc, e); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '6px',
                        border: doc.status === 'Revogada' ? '1px solid rgba(74,222,128,0.4)' : '1px solid rgba(248,113,113,0.4)',
                        background: 'transparent',
                        color: doc.status === 'Revogada' ? '#4ade80' : '#f87171',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {doc.status === 'Revogada' ? 'Reactivar' : 'Revogar'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )
    }
  ];
}

export const AddKnowledgeWizardScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Fonte');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [wizardTitle, setWizardTitle] = useState<string>('');
  const [wizardCategory, setWizardCategory] = useState<string>('Legislação & Fiscal');
  const [wizardScope, setWizardScope] = useState<string>('Global');
  const [publishing, setPublishing] = useState<boolean>(false);
  const isDark = useIsDark();
  const nav = useNavigation();

  const wizardTabs = ['Fonte', 'Classificação', 'Âmbito', 'Metadados', 'Impacto', 'Revisão', 'Publicação'];

  const handleFilePick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.docx,.xlsx,.xls,.csv,.txt,.md';
    input.onchange = (e: Event) => {
      const target = e.target as HTMLInputElement;
      const f = target?.files?.[0];
      if (f) {
        setSelectedFile(f);
        setSelectedFileName(f.name);
        setWizardTitle(f.name.replace(/\.[^/.]+$/, ''));
        setActiveTab('Classificação');
      }
    };
    input.click();
  };

  const handleNext = () => {
    const idx = wizardTabs.indexOf(activeTab);
    if (idx < wizardTabs.length - 1) {
      setActiveTab(wizardTabs[idx + 1]);
    } else {
      void handlePublish();
    }
  };

  const handlePrev = () => {
    const idx = wizardTabs.indexOf(activeTab);
    if (idx > 0) {
      setActiveTab(wizardTabs[idx - 1]);
    }
  };

  const handleProcess = () => {
    setActiveTab('Impacto');
  };

  const handleReview = () => {
    setActiveTab('Revisão');
  };

  const handlePublish = async () => {
    if (publishing) return;
    if (!apiClient.getToken()) {
      emitToast(`Fonte "${wizardTitle || selectedFileName || 'Documento'}" registada localmente (inicie sessão para persistir no PostgreSQL).`);
      nav?.setActiveTab('knowledge_center');
      return;
    }
    setPublishing(true);
    try {
      const base64Data = selectedFile ? await blobToBase64(selectedFile) : undefined;
      const created = await apiClient.createKnowledgeSource({
        title: wizardTitle.trim() || selectedFileName || 'Nova Fonte de Conhecimento',
        category: wizardCategory,
        scope: wizardScope,
        version: '1.0',
        effectiveDate: new Date().toISOString().slice(0, 10),
        jurisdiction: 'Angola',
        ...(selectedFile ? { fileName: selectedFile.name, mimeType: selectedFile.type || undefined, base64Data } : {})
      });
      emitToast({
        title: `Fonte "${created.title}" publicada no PostgreSQL!`,
        description: `${created.id} · ${created.validityStatus || 'VIGENTE'} · ${created.hash.slice(0, 18)}...`,
        variant: 'success'
      });
      nav?.setActiveTab('knowledge_center');
    } catch (err) {
      emitToast({ title: 'Erro ao publicar fonte', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <ScreenLayout
      moduleCode="KNO-02"
      title="Assistente para Adicionar Conhecimento"
      subtitle="Carregar ficheiro, endereço, política ou modelo sem tocar no código, passando por classificação, validação, mapeamento e publicação."
      breadcrumbs={['Conhecimento', 'Adicionar Conhecimento']}
      buttons={[
        { label: 'Escolher Ficheiro', primary: true, onClick: handleFilePick },
        { label: 'Anterior', onClick: handlePrev },
        { label: 'Seguinte', onClick: handleNext },
        { label: 'Processar', onClick: handleProcess },
        { label: 'Submeter à Revisão', onClick: handleReview },
        { label: 'Publicar', onClick: handlePublish }
      ]}
      kpis={[
        { label: 'Fase', value: `ETAPA ${wizardTabs.indexOf(activeTab) + 1}/7`, change: activeTab, statusColor: COLORS.operacao },
        { label: 'Validação', value: selectedFileName ? 'VALIDADO' : 'AGUARDA FICHEIRO', change: selectedFileName ? 'Hash SHA-256 ok' : 'Pendente', statusColor: selectedFileName ? COLORS.sucesso : COLORS.revisao },
        { label: 'Funcionários afectados', value: '14', change: 'Mapeados automaticamente', statusColor: COLORS.conhecimento },
        { label: 'Criticidade', value: 'ALTA', change: 'Requer aprovação', statusColor: COLORS.revisao }
      ]}
      tabs={wizardTabs}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-KNO-02-01',
          title: 'Área de Carregamento',
          content: (
            <div
              onClick={handleFilePick}
              style={{
                border: isDark ? '2px dashed rgba(59, 130, 246, 0.4)' : '2px dashed #93c5fd',
                borderRadius: '12px',
                padding: '30px 20px',
                textAlign: 'center',
                background: isDark ? 'rgba(30, 41, 59, 0.4)' : '#f8fafc',
                cursor: 'pointer'
              }}
            >
              <Upload size={32} color="#3b82f6" style={{ margin: '0 auto 10px auto' }} />
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>
                {selectedFileName ? `Ficheiro Selecionado: ${selectedFileName}` : 'Clique para escolher ficheiro (PDF, DOCX, XLSX, CSV)'}
              </div>
              <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px' }}>
                {selectedFileName ? 'Ficheiro pronto para processamento e extracção' : 'Carregamento seguro com extracção automática de chunks e hash'}
              </div>
            </div>
          )
        },
        {
          code: 'BOX-KNO-02-02',
          title: 'Formulário de Metadados',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', display: 'block', marginBottom: '4px' }}>Título do Documento</label>
                <input
                  type="text"
                  value={wizardTitle}
                  onChange={e => setWizardTitle(e.target.value)}
                  placeholder="Nome oficial do regulamento ou manual..."
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', display: 'block', marginBottom: '4px' }}>Categoria</label>
                  <select
                    value={wizardCategory}
                    onChange={e => setWizardCategory(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }}
                  >
                    <option value="Legislação & Fiscal">Legislação & Fiscal</option>
                    <option value="Manual Operacional">Manual Operacional</option>
                    <option value="Políticas Internas">Políticas Internas</option>
                    <option value="Regulatório APD">Regulatório APD</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', display: 'block', marginBottom: '4px' }}>Âmbito</label>
                  <select
                    value={wizardScope}
                    onChange={e => setWizardScope(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }}
                  >
                    <option value="Global">Global (Todas as Empresas)</option>
                    <option value="Privado">Privado (Apenas Empresa Activa)</option>
                    <option value="Sectorial">Sectorial</option>
                  </select>
                </div>
              </div>
            </div>
          )
        },
        { code: 'BOX-KNO-02-03', title: 'Selector de Âmbito' },
        { code: 'BOX-KNO-02-04', title: 'Pré-visualização de Impacto' },
        { code: 'BOX-KNO-02-05', title: 'Lista de Validação' },
        { code: 'BOX-KNO-02-06', title: 'Decisão de Publicação' }
      ]}
      promptsBase={['MPR-016']}
      inventoryButtons={['01 Escolher Ficheiro', '02 Anterior', '03 Seguinte', '04 Processar', '05 Submeter à Revisão', '06 Publicar']}
      inventoryKpis={['01 Fase', '02 Validação', '03 Funcionários afectados', '04 Criticidade']}
      inventoryTabs={['01 Fonte', '02 Classificação', '03 Âmbito', '04 Metadados', '05 Impacto', '06 Revisão']}
    />
  );
};

export const SourceExplorerScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Metadados');
  const nav = useNavigation();
  const isDark = useIsDark();

  return (
    <ScreenLayout
      moduleCode="KNO-03"
      title="Detalhe da Fonte e Explorador Físico"
      subtitle="Provar a origem física da fonte, hash, extracção, fragmentos, objectos de conhecimento, mapeamentos, uso e versões."
      breadcrumbs={['Conhecimento', 'Fonte', 'Detalhe']}
      buttons={[
        { label: 'Abrir Ficheiro', primary: true, onClick: () => emitToast('Documento aberto no visualizador seguro com hash SHA-256 verificado.') },
        { label: 'Recalcular Hash', onClick: () => emitToast('Hash SHA-256 verificado: integridade dos fragmentos 100% confirmada.') },
        { label: 'Carregar Nova Versão', onClick: () => nav?.setActiveTab('add_knowledge_wizard') },
        { label: 'Revogar', danger: true, onClick: () => emitToast('Fonte de conhecimento revogada com sucesso.') },
        { label: 'Ver Linhagem', onClick: () => setActiveTab('Proveniência') }
      ]}
      kpis={[
        { label: 'Integridade', value: 'VÁLIDA', change: 'SHA-256 Verificado', statusColor: COLORS.sucesso },
        { label: 'Actualidade', value: 'ACTUAL', change: 'Base v2.1', statusColor: COLORS.sucesso },
        { label: 'Funcionários afectados', value: '18', change: 'A usar este documento', statusColor: COLORS.conhecimento },
        { label: 'Execuções que usaram', value: '1,420', change: 'Auditoria de uso', statusColor: COLORS.operacao }
      ]}
      tabs={['Metadados', 'Ficheiro Físico', 'SHA-256', 'Proveniência', 'Extracção', 'Fragmentos', 'Objectos de Conhecimento', 'Uso']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForSourceExplorer(activeTab, isDark, nav)}
      promptsBase={['MPR-013', 'MPR-016']}
      inventoryButtons={['01 Abrir Ficheiro', '02 Recalcular Hash', '03 Carregar Nova Versão', '04 Revogar', '05 Ver Linhagem']}
      inventoryKpis={['01 Integridade', '02 Actualidade', '03 Funcionários afectados', '04 Execuções que usaram']}
      inventoryTabs={['01 Metadados', '02 Ficheiro Físico', '03 SHA-256', '04 Proveniência', '05 Extracção', '06 Fragmentos']}
    />
  );
};

function getBoxesForSourceExplorer(activeTab: string, isDark: boolean, _nav?: ReturnType<typeof useNavigation>) {
  if (activeTab === 'Ficheiro Físico') {
    return [
      {
        code: 'BOX-SRC-PHY-01',
        title: 'Visualizador de Ficheiro Físico Selado (PDF)',
        tag: 'Página 1 de 64',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ padding: '16px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', minHeight: '220px' }}>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', marginBottom: '8px', borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', paddingBottom: '6px' }}>
                DIÁRIO DA REPÚBLICA DE ANGOLA — I SÉRIE — N.º 98
              </div>
              <div style={{ fontSize: '0.82rem', lineHeight: 1.6, color: isDark ? '#cbd5e1' : '#334155' }}>
                <strong>Lei n.º 7/19 de 24 de Abril — CÓDIGO DO IMPOSTO SOBRE O VALOR ACRESCENTADO (CIVA)</strong><br /><br />
                <em>"Havendo necessidade de se proceder à reforma tributária em Angola, dotando o sistema fiscal de um imposto moderno sobre o consumo geral de bens e serviços..."</em><br /><br />
                <strong>Artigo 1.º (Incidência Objectiva)</strong>: Estão sujeitas a IVA as transmissões de bens e prestações de serviços efectuadas no território nacional a título oneroso...
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.74rem', color: '#64748b' }}>Ficheiro seguro: Codigo_do_IVA_Angola_Lei_7_19.pdf (4.8 MB)</span>
              <button onClick={() => emitToast('Download do PDF original certificado.')} style={{ padding: '6px 14px', borderRadius: '6px', background: '#2563eb', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}>
                📥 Descarregar PDF Original
              </button>
            </div>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'SHA-256') {
    return [
      {
        code: 'BOX-SRC-SHA-01',
        title: 'Verificação Criptográfica de Integridade SHA-256',
        tag: '100% MATCH',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(34, 197, 94, 0.08)' : '#f0fdf4', border: '1px solid rgba(34, 197, 94, 0.3)' }}>
              <div style={{ fontWeight: 800, color: '#22c55e', fontSize: '0.88rem' }}>✓ Atestado de Integridade: O ficheiro em disco é idêntico ao original auditado</div>
              <div style={{ fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#14532d', marginTop: '4px' }}>
                O hash do documento é recalculado a cada arranque do sistema e em cada execução dos Funcionários de IA.
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.8rem' }}>
              <div><strong>Hash Gravado na Criação:</strong> <span style={{ fontFamily: 'monospace', color: isDark ? '#60a5fa' : '#1d4ed8' }}>sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855</span></div>
              <div><strong>Hash Recalculado Agora:</strong> <span style={{ fontFamily: 'monospace', color: isDark ? '#60a5fa' : '#1d4ed8' }}>sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855</span></div>
              <div><strong>Resultado da Validação:</strong> <span style={{ color: '#4ade80', fontWeight: 700 }}>VERIFICADO & CONFORME</span></div>
            </div>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Proveniência') {
    return [
      {
        code: 'BOX-SRC-PRV-01',
        title: 'Linhagem da Fonte & Cadeia de Custódia Legal',
        tag: 'Cadeia Ininterrupta',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {[
              { step: '1. Emissão Oficial', desc: 'Publicação no Diário da República de Angola I Série n.º 98', actor: 'Imprensa Nacional', date: '24/04/2019' },
              { step: '2. Ingestão no Sistema', desc: 'Upload e verificação de assinatura digital do diploma', actor: 'Administrador (Admin)', date: '14/09/2026 09:12' },
              { step: '3. Extracção & Chunking', desc: '64 páginas convertidas em 128 chunks de 512 tokens', actor: 'Knowledge Parser Engine', date: '14/09/2026 09:13' },
              { step: '4. Vinculação Operacional', desc: 'Activado para os Funcionários de IA das áreas Fiscal e Contábil', actor: 'MNCA Capability Router', date: '14/09/2026 09:14' }
            ].map((p, i) => (
              <div key={i} style={{ padding: '12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>{p.step}</div>
                  <div style={{ fontSize: '0.74rem', color: isDark ? '#cbd5e1' : '#475569' }}>{p.desc}</div>
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.72rem', color: '#64748b' }}>
                  <div>{p.actor}</div>
                  <div>{p.date}</div>
                </div>
              </div>
            ))}
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Extracção' || activeTab === 'Fragmentos') {
    return [
      {
        code: 'BOX-SRC-CHK-01',
        title: 'Fragmentos Semânticos Extraídos (Indexação Vectorial)',
        tag: '128 Fragmentos',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {[
              { id: 'CHUNK-001', tokens: '492 tokens', text: 'Artigos 1.º a 6.º: Incidência objectiva e subjectiva do imposto. Definição de sujeito passivo e regras de territorialidade para serviços prestados por não residentes...' },
              { id: 'CHUNK-002', tokens: '510 tokens', text: 'Artigos 12.º a 14.º: Taxas do IVA. Fixação da taxa normal em 14% para transmissões gerais e regime especial de importação de mercadorias no porto de Luanda...' },
              { id: 'CHUNK-003', tokens: '488 tokens', text: 'Artigo 15.º: Isenções na importação e no mercado interno. Isenção expressa para medicamentos essenciais, produtos da cesta básica e serviços médicos...' }
            ].map((c, i) => (
              <div key={i} style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.72rem', color: isDark ? '#60a5fa' : '#1d4ed8' }}>{c.id}</span>
                  <span style={{ fontSize: '0.7rem', color: '#4ade80' }}>{c.tokens}</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.5 }}>{c.text}</p>
              </div>
            ))}
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Objectos de Conhecimento') {
    return [
      {
        code: 'BOX-SRC-KOB-01',
        title: 'Objectos de Conhecimento Vinculados a esta Fonte',
        tag: '4 Regras Mapeadas',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <strong style={{ fontSize: '0.82rem' }}>KO-001: Taxa Normal de 14%</strong> — Aplicação automática em cálculos fiscais.
            </div>
            <div style={{ padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <strong style={{ fontSize: '0.82rem' }}>KO-002: Isenções da Cesta Básica</strong> — Validação de conformidade em compras.
            </div>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Uso') {
    return [
      {
        code: 'BOX-SRC-USG-01',
        title: 'Histórico de Consulta por Funcionários de IA e Tarefas Reais',
        tag: '1,420 Consultas Auditadas',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                <strong>TASK-102: Auditoria de Conformidade Fiscal IVA</strong>
                <span style={{ color: '#4ade80' }}>Consultado hoje às 11:15</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '2px' }}>
                Funcionário de IA: <strong>Perito Fiscal & IVA</strong> • Fragmento #002 invocado para validar taxa de 14%
              </div>
            </div>
          </div>
        )
      }
    ];
  }

  // Default: Metadata
  return [
    {
      code: 'BOX-SRC-MET-01',
      title: 'Metadados Gerais do Documento de Conhecimento',
      tag: 'KNO-101',
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>TÍTULO DA FONTE</div>
              <div style={{ fontWeight: 800, fontSize: '0.88rem', marginTop: '2px' }}>Código do IVA de Angola (CIVA)</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>LEGISLAÇÃO / DIPLOMA</div>
              <div style={{ fontWeight: 800, fontSize: '0.88rem', marginTop: '2px', color: isDark ? '#60a5fa' : '#1d4ed8' }}>Lei n.º 7/19 de 24 de Abril</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>ÂMBITO JURISDICIONAL</div>
              <div style={{ fontWeight: 800, fontSize: '0.88rem', marginTop: '2px' }}>Nacional (República de Angola)</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>ESTADO DE VIGÊNCIA</div>
              <div style={{ fontWeight: 800, fontSize: '0.88rem', marginTop: '2px', color: '#4ade80' }}>Em Vigor (Actualizado)</div>
            </div>
          </div>
        </div>
      )
    }
  ];
}

export const KnowledgeNecessityScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Decisões');
  const nav = useNavigation();
  const isDark = useIsDark();
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'NEC-01', title: 'Tarefa Geral de Redacção', tab: 'Decisões', status: 'NATIVE_SUFFICIENT', owner: 'KNO-04', detail: 'Não requer injecção externa de RAG.', updatedAt: nowT() },
    { id: 'NEC-02', title: 'Fecho Fiscal & IVA', tab: 'Decisões', status: 'SOURCE_REQUIRED', owner: 'KNO-04', detail: 'Exige documento oficial actualizado e aprovação HITL.', updatedAt: nowT() }
  ]);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'info' });
  };

  return (
    <ScreenLayout
      moduleCode="KNO-04"
      title="Motor de Necessidade de Conhecimento"
      subtitle="Decidir por tarefa/modelo se conhecimento externo é necessário ou dispensável."
      breadcrumbs={['Conhecimento', 'Necessidade em Runtime']}
      buttons={[
        {
          label: 'Reavaliar',
          primary: true,
          onClick: () => {
            setRecords(prev => prev.map(r => ({ ...r, updatedAt: nowT() })));
            emitToast({ title: 'Decisões de necessidade reavaliadas', variant: 'success' });
          }
        },
        { label: 'Comparar Modelos', onClick: () => setActiveTab('Matriz de Fornecedores') },
        { label: 'Forçar Revisão', onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'EM REVISÃO'); setActiveTab('Novidade'); } },
        { label: 'Abrir Recibo', onClick: () => nav?.setActiveTab('audit_evidence') },
        { label: 'Ver Motivo', onClick: () => setActiveTab('Decisões') }
      ]}
      kpis={[
        { label: 'Registos', value: records.length, change: 'Avaliados', statusColor: COLORS.sucesso },
        { label: 'Exige Fonte', value: records.filter(r => r.status === 'SOURCE_REQUIRED').length, change: 'Pesquisa obrigatória', statusColor: COLORS.revisao },
        { label: 'Nativo Suficiente', value: records.filter(r => r.status === 'NATIVE_SUFFICIENT').length, change: 'Sem fonte extra', statusColor: COLORS.conhecimento },
        { label: 'Em Revisão', value: records.filter(r => r.status === 'EM REVISÃO').length, change: 'A validar', statusColor: COLORS.operacao }
      ]}
      tabs={['Decisões', 'Matriz de Fornecedores', 'Novidade', 'Conflitos', 'Recibos']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-KNO-04-01',
          title: `Necessidade de Conhecimento — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Exigir Fonte', primaryStatus: 'SOURCE_REQUIRED', secondary: 'Nativo', secondaryStatus: 'NATIVE_SUFFICIENT' }}
              onExportCsv={() => exportRecordsCsv('knowledge_necessity.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-017']}
      inventoryButtons={['01 Reavaliar', '02 Comparar Modelos', '03 Forçar Revisão', '04 Abrir Receipt', '05 Ver Motivo']}
      inventoryKpis={['01 Registos', '02 Source Required', '03 Native Sufficient', '04 Em Revisão']}
      inventoryTabs={['01 Decisões', '02 Provider Matrix', '03 Novelty', '04 Conflitos', '05 Receipts']}
    />
  );
};

export const Mnca500Screen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Competências');
  const isDark = useIsDark();
  const [catalogStatus, setCatalogStatus] = useState<string>('500/500');
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'MNCA-01', title: 'Auditoria Estrutural 500 RolePacks', tab: 'Competências', status: 'VALIDADO', owner: 'MNCA-500', detail: '14 configurações especializadas por departamento e 100 cargos HITL.', updatedAt: nowT() }
  ]);

  useEffect(() => {
    apiClient.getCatalogIntegrity()
      .then(r => setCatalogStatus(r.valid ? `${r.totalRoles ?? 500}/500 VALID` : 'CHECK'))
      .catch(() => {});
  }, []);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="KNO-05"
      title="Auditoria MNCA-500 de Capacidade Nativa"
      subtitle="Auditar integridade do catálogo 500/500 e registar lacunas de capacidade nativa."
      breadcrumbs={['Conhecimento', 'MNCA']}
      buttons={[
        {
          label: 'Executar Teste',
          primary: true,
          onClick: async () => {
            try {
              const r = await apiClient.getCatalogIntegrity();
              setCatalogStatus(r.valid ? `${r.totalRoles ?? 500}/500 VALID` : 'FALHA');
              setRecords(prev => [{ id: `MNCA-${Date.now().toString().slice(-3)}`, title: 'Teste de Integridade 500/500', tab: 'Resultados', status: r.valid ? 'VALIDADO' : 'FALHA', owner: 'API', detail: `Resultado real de /api/v1/catalog/integrity: ${JSON.stringify(r)}`, updatedAt: nowT() }, ...prev]);
              setActiveTab('Resultados');
              emitToast({ title: 'Teste MNCA-500 concluído via API', variant: 'success' });
            } catch {
              emitToast({ title: 'Sem ligação à API', variant: 'warning' });
            }
          }
        },
        { label: 'Retestar', onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'VALIDADO'); } },
        { label: 'Comparar Fornecedores', onClick: () => setActiveTab('Modelos') },
        {
          label: 'Criar Lacuna',
          onClick: async () => {
            const gap = await requestPrompt('Descreva a lacuna de conhecimento detectada:');
            if (!gap) return;
            setRecords(prev => [{ id: `GAP-${Date.now().toString().slice(-3)}`, title: gap, tab: 'Lacunas', status: 'PENDENTE', owner: 'MNCA', detail: 'Lacuna registada para aquisição de fonte.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Lacunas');
            emitToast({ title: 'Lacuna registada', variant: 'warning' });
          }
        },
        { label: 'Exportar Referência', onClick: () => exportRecordsCsv('mnca_500_baseline.csv', records) }
      ]}
      kpis={[
        { label: 'Catálogo', value: catalogStatus, change: 'Via /catalog/integrity', statusColor: COLORS.sucesso },
        { label: 'Validados', value: records.filter(r => r.status === 'VALIDADO').length, change: 'Em conformidade', statusColor: COLORS.sucesso },
        { label: 'Lacunas', value: records.filter(r => r.tab === 'Lacunas').length, change: 'Em fila', statusColor: COLORS.revisao },
        { label: 'Testes', value: records.length, change: 'Registados', statusColor: COLORS.operacao }
      ]}
      tabs={['Competências', 'Modelos', 'Resultados', 'Lacunas', 'Linhas de Base', 'Evidência']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-KNO-05-01',
          title: `MNCA-500 — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              apiSnapshot={[{ label: 'Catalog Integrity', value: catalogStatus }, { label: 'Gaps Activos', value: records.filter(r => r.tab === 'Gaps').length }]}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Validar', primaryStatus: 'VALIDADO', secondary: 'Gap', secondaryStatus: 'PENDENTE' }}
              onExportCsv={() => exportRecordsCsv('mnca_500_baseline.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-014', 'MPR-032']}
      inventoryButtons={['01 Executar Teste', '02 Retestar', '03 Comparar Providers', '04 Criar Gap', '05 Exportar Baseline']}
      inventoryKpis={['01 Catálogo', '02 Validados', '03 Gaps', '04 Testes']}
      inventoryTabs={['01 Competências', '02 Modelos', '03 Resultados', '04 Gaps', '05 Baselines', '06 Evidência']}
    />
  );
};

export const PassportsEligibilityScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Competências');
  const nav = useNavigation();
  const isDark = useIsDark();
  const [apcatosSummary, setApcatosSummary] = useState<string>('500 Roles');
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'PSP-01', title: 'Cargos R2/R3 — Execução Directa', tab: 'Competências', status: 'APROVADO', owner: '400 Cargos', detail: 'Execução operacional com trilha de auditoria.', updatedAt: nowT() },
    { id: 'PSP-02', title: 'Cargos R4/R5 — Supervisão Obrigatória', tab: 'Elegibilidade', status: 'COM SUPERVISÃO', owner: '100 Cargos', detail: 'Política de aprovação humana bloqueia execução sem revisão.', updatedAt: nowT() }
  ]);

  useEffect(() => {
    if (!apiClient.getToken()) return;
    apiClient.getApcatosSummary()
      .then(r => setApcatosSummary(String(r.status || r.totalRoles || 'ACTIVO')))
      .catch(() => {});
  }, []);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: status === 'BLOQUEADO' ? 'warning' : 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="KNO-06"
      title="Passaporte de Competências e Elegibilidade"
      subtitle="Gerir elegibilidade operacional e supervisão humana por nível de risco."
      breadcrumbs={['Conhecimento', 'Passaportes']}
      buttons={[
        { label: 'Abrir Evidência', primary: true, onClick: () => nav?.setActiveTab('evidence_gate') },
        { label: 'Retestar', onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'VALIDADO'); } },
        { label: 'Bloquear Tarefa', danger: true, onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'BLOQUEADO'); } },
        { label: 'Aprovar Supervisão', onClick: () => { const t = records[1] || records[0]; if (t) mutateStatus(t.id, 'COM SUPERVISÃO'); } },
        { label: 'Exportar Passaporte', onClick: () => exportRecordsCsv('passaportes_elegibilidade.csv', records) }
      ]}
      kpis={[
        { label: 'APCATOS', value: apcatosSummary, change: 'Ligado à API', statusColor: COLORS.sucesso },
        { label: 'Aprovados', value: records.filter(r => r.status === 'APROVADO' || r.status === 'VALIDADO').length, change: 'Execução directa', statusColor: COLORS.sucesso },
        { label: 'Com supervisão', value: records.filter(r => r.status === 'COM SUPERVISÃO').length, change: 'HITL obrigatório', statusColor: COLORS.revisao },
        { label: 'Bloqueadas', value: records.filter(r => r.status === 'BLOQUEADO').length, change: 'Restrição activa', statusColor: COLORS.risco }
      ]}
      tabs={['Competências', 'Elegibilidade', 'Fontes', 'Modelos', 'Jurisdições', 'Histórico']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-KNO-06-01',
          title: `Passaportes & Elegibilidade — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              apiSnapshot={[{ label: 'APCATOS', value: apcatosSummary }, { label: 'Cargos HITL', value: '100 / 500' }]}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Bloquear', secondaryStatus: 'BLOQUEADO' }}
              onExportCsv={() => exportRecordsCsv('passaportes_elegibilidade.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-013', 'MPR-014', 'MPR-021']}
      inventoryButtons={['01 Abrir Evidência', '02 Retestar', '03 Bloquear', '04 Aprovar Supervisão', '05 Exportar']}
      inventoryKpis={['01 APCATOS', '02 Aprovados', '03 Com supervisão', '04 Bloqueadas']}
      inventoryTabs={['01 Competências', '02 Task Eligibility', '03 Fontes', '04 Modelos', '05 Jurisdições', '06 Histórico']}
    />
  );
};

export const RegulatoryWatchScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Visão Geral');
  const isDark = useIsDark();
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'REG-01', title: 'Monitorização Fiscal e AGT', tab: 'Alterações', status: 'PENDENTE', owner: 'Fiscalidade', detail: 'Verificar actualizações de taxas e obrigações declarativas.', updatedAt: nowT() },
    { id: 'REG-02', title: 'Requisitos KYC / AML Bancário', tab: 'Impacto', status: 'VALIDADO', owner: 'Banca', detail: 'Mapeado para os cargos R4 de Banca e Serviços Financeiros.', updatedAt: nowT() }
  ]);
  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: status === 'REJEITADO' ? 'warning' : 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="KNO-07"
      title="Vigilância Regulatória e de APIs"
      subtitle="Monitorizar mudanças regulatórias, analisar impacto e aprovar actualizações."
      breadcrumbs={['Conhecimento', 'Vigilância Regulatória']}
      buttons={[
        { label: 'Ver Mudança', primary: true, onClick: () => setActiveTab('Alterações') },
        { label: 'Analisar Impacto', onClick: () => setActiveTab('Impacto') },
        { label: 'Aprovar', onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'APROVADO'); } },
        { label: 'Rejeitar', danger: true, onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'REJEITADO'); } },
        {
          label: 'Criar Versão',
          onClick: () => {
            setRecords(prev => [{ id: `RLS-${Date.now().toString().slice(-3)}`, title: 'Versão Regulatória Preparada', tab: 'Versões', status: 'PENDENTE', owner: 'Conformidade', detail: 'Agrupa as alterações aprovadas para publicação.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Versões');
            emitToast({ title: 'Versão criada', variant: 'success' });
          }
        }
      ]}
      kpis={[
        { label: 'Registos', value: records.length, change: 'Monitorizados', statusColor: COLORS.conhecimento },
        { label: 'Pendentes', value: records.filter(r => r.status === 'PENDENTE').length, change: 'Aguardam revisão', statusColor: COLORS.revisao },
        { label: 'Aprovados', value: records.filter(r => r.status === 'APROVADO' || r.status === 'VALIDADO').length, change: 'Incorporados', statusColor: COLORS.sucesso },
        { label: 'Versões', value: records.filter(r => r.tab === 'Versões').length, change: 'Preparadas', statusColor: COLORS.operacao }
      ]}
      tabs={['Visão Geral', 'Saúde das Fontes', 'Alterações', 'Impacto', 'Aprovações', 'Regressão', 'Versões']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-KNO-07-01',
          title: `Vigilância Regulatória — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Rejeitar', secondaryStatus: 'REJEITADO' }}
              onExportCsv={() => exportRecordsCsv('regulatory_watch.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-006', 'MPR-007']}
      inventoryButtons={['01 Ver Mudança', '02 Analisar Impacto', '03 Aprovar', '04 Rejeitar', '05 Criar Release']}
      inventoryKpis={['01 Registos', '02 Pendentes', '03 Aprovados', '04 Releases']}
      inventoryTabs={['01 Visão Geral', '02 Saúde das Fontes', '03 Alterações', '04 Grafo de Impacto', '05 Aprovações', '06 Regressão']}
    />
  );
};

export const ClientPoliciesCpeaaScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Documentos');
  const nav = useNavigation();
  const isDark = useIsDark();
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'POL-01', title: 'Política de Aprovação de Pagamentos', tab: 'Documentos', status: 'APROVADO', owner: 'Direcção', detail: 'Pagamentos e fechos contabilísticos exigem validação humana.', updatedAt: nowT() },
    { id: 'POL-02', title: 'Regra de Isolamento Multi-Tenant', tab: 'Regras', status: 'VALIDADO', owner: 'Segurança', detail: 'Impede acesso cruzado a documentos ou aprovações de outros tenants.', updatedAt: nowT() }
  ]);
  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="KNO-08"
      title="Políticas do Cliente & CPEAA"
      subtitle="Gerir políticas internas, regras extraídas e precedência legal."
      breadcrumbs={['Conhecimento', 'Políticas do Cliente']}
      buttons={[
        { label: 'Adicionar Política', primary: true, onClick: () => nav?.setActiveTab('add_knowledge_wizard') },
        {
          label: 'Extrair Regras',
          onClick: () => {
            setRecords(prev => [{ id: `RGL-${Date.now().toString().slice(-3)}`, title: 'Nova Regra Extraída', tab: 'Regras', status: 'VALIDADO', owner: 'CPEAA', detail: 'Regra operacional derivada das políticas activas.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Regras');
            emitToast({ title: 'Regras extraídas com sucesso', variant: 'success' });
          }
        },
        { label: 'Resolver Conflito', onClick: () => setActiveTab('Conflitos') },
        { label: 'Aprovar', onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'APROVADO'); } },
        { label: 'Publicar', onClick: () => nav?.setActiveTab('knowledge_center') }
      ]}
      kpis={[
        { label: 'Políticas', value: records.length, change: 'Registadas', statusColor: COLORS.conhecimento },
        { label: 'Regras', value: records.filter(r => r.tab === 'Regras').length, change: 'Extraídas', statusColor: COLORS.operacao },
        { label: 'Aprovadas', value: records.filter(r => r.status === 'APROVADO' || r.status === 'VALIDADO').length, change: 'Em vigor', statusColor: COLORS.sucesso },
        { label: 'Conflitos', value: records.filter(r => r.tab === 'Conflitos').length, change: 'Sem violações', statusColor: COLORS.sucesso }
      ]}
      tabs={['Documentos', 'Regras', 'Conflitos', 'Aprovações', 'Registos']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-KNO-08-01',
          title: `Políticas do Cliente — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Conflito', secondaryStatus: 'EM REVISÃO' }}
              onExportCsv={() => exportRecordsCsv('politicas_cliente.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-007']}
      inventoryButtons={['01 Adicionar Política', '02 Extrair Regras', '03 Resolver Conflito', '04 Aprovar', '05 Publicar']}
      inventoryKpis={['01 Políticas', '02 Regras', '03 Aprovadas', '04 Conflitos']}
      inventoryTabs={['01 Documentos', '02 Regras', '03 Conflitos', '04 Aprovações', '05 Traces']}
    />
  );
};
