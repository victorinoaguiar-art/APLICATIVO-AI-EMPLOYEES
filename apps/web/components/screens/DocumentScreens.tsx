import React, { useEffect, useState } from 'react';
import { ScreenLayout, COLORS, useIsDark } from '../ui/DesignSystem';
import { useNavigation } from '../NavigationContext';
import { emitToast, requestPrompt } from '../ui/ToastContext';
import { ModuleWorkspacePanel, ModuleRecord, exportRecordsCsv } from '../ui/ModuleWorkspacePanel';
import { apiClient } from '../../lib/apiClient';
import { BrandingLetterheadPanel } from '../ui/BrandingLetterheadPanel';
import { WhiteLabelPartnerPanel } from '../ui/WhiteLabelPartnerPanel';
import { EngineeringBoqPanel } from '../ui/EngineeringBoqPanel';
import { DocumentPreviewModal, DocumentPreviewSource } from '../ui/DocumentPreviewModal';
import { FeasibilityStudyPanel } from '../ui/FeasibilityStudyPanel';
import { FiscalValidationPanel } from '../ui/FiscalValidationPanel';
import { Eye, FileText } from 'lucide-react';

type StudioRecord = ModuleRecord & {
  taskId?: string;
  roleKey?: string;
};

const nowTime = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });

export const DocumentStudioScreen: React.FC = () => {
  const nav = useNavigation();
  const [activeTab, setActiveTab] = useState('Modelos');
  const isDark = useIsDark();

  useEffect(() => {
    if (nav?.pendingDocumentSubTab) {
      setActiveTab(nav.pendingDocumentSubTab);
      nav.clearPendingDocumentSubTab?.();
    }
  }, [nav?.pendingDocumentSubTab, nav]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [records, setRecords] = useState<StudioRecord[]>([
    { id: 'DOC-001', title: 'Relatório Executivo Mensal', tab: 'Modelos', status: 'VALIDADO', owner: 'Relatórios Executivos', detail: 'Modelo corporativo com secções de indicadores, riscos, finanças e decisões.', updatedAt: nowTime() },
    { id: 'DOC-002', title: 'Proposta Comercial B2B', tab: 'Pré-visualização', status: 'RASCUNHO', owner: 'Vendas', detail: 'Pronta para revisão de condições comerciais e marca.', updatedAt: nowTime() },
    { id: 'DOC-003', title: 'Acta Executiva — Reunião Semanal', tab: 'Aprovações', status: 'PENDENTE', owner: 'Assistente do CEO', detail: 'Aguarda validação final antes de distribuição.', updatedAt: nowTime() }
  ]);
  const [selectedDocId, setSelectedDocId] = useState<string>('DOC-002');
  const [modalSource, setModalSource] = useState<DocumentPreviewSource | null>(null);

  useEffect(() => {
    if (!apiClient.getToken()) return;
    let cancelled = false;
    apiClient.listTasks()
      .then(res => {
        if (cancelled) return;
        const apiDocs: StudioRecord[] = (res.tasks || [])
          .filter(t => t && t.id && typeof t.output === 'string' && t.output.trim().length > 0)
          .sort((a, b) => String(b.completedAt || b.createdAt || '').localeCompare(String(a.completedAt || a.createdAt || '')))
          .slice(0, 40)
          .map(t => ({
            id: String(t.id),
            taskId: String(t.id),
            roleKey: t.roleKey ? String(t.roleKey) : undefined,
            title: String(t.title || t.displayName || t.id),
            tab: 'Pré-visualização',
            status: String(t.status || 'COMPLETED') === 'COMPLETED' ? 'VALIDADO' : String(t.status || 'RASCUNHO'),
            owner: String(t.customName || t.displayName || t.department || 'Funcionário de IA'),
            detail: String(t.output || ''),
            updatedAt: t.completedAt
              ? new Date(String(t.completedAt)).toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' })
              : nowTime()
          }));
        if (apiDocs.length > 0) {
          setRecords(prev => {
            const existingIds = new Set(apiDocs.map(d => d.id));
            const locals = prev.filter(p => !p.taskId && !existingIds.has(p.id));
            return [...apiDocs, ...locals];
          });
          setSelectedDocId(apiDocs[0].id);
        }
      })
      .catch(() => { /* mantém registos locais se API offline */ });
    return () => {
      cancelled = true;
    };
  }, []);

  const toPreviewSource = (rec: StudioRecord): DocumentPreviewSource =>
    rec.taskId
      ? {
          kind: 'task',
          taskId: rec.taskId,
          fallbackTitle: rec.title,
          fallbackText: rec.detail,
          fallbackEmployee: rec.owner
        }
      : {
          kind: 'local',
          id: rec.id,
          title: rec.title,
          text: rec.detail || '',
          owner: rec.owner,
          updatedAt: rec.updatedAt
        };

  const selectedRecord = records.find(r => r.id === selectedDocId) || records[0] || null;

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowTime() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: status === 'APROVADO' || status === 'VALIDADO' ? 'success' : 'warning' });
  };

  const handleGenerate = async () => {
    const title = await requestPrompt('Título do documento a gerar (Ex: Relatório Trimestral):');
    if (!title) return;
    setIsGenerating(true);
    try {
      let detail = 'Documento gerado localmente em rascunho. Inicie sessão para geração via API.';
      let taskId: string | undefined;
      if (apiClient.getToken()) {
        const res = await apiClient.executeEmployee('board_reporting_employee', {
          title,
          instruction: `Gerar estrutura executiva do documento "${title}" com resumo, indicadores e recomendações.`
        });
        detail = res.execution?.output || res.message || `Tarefa ${res.taskId} concluída.`;
        taskId = res.taskId;
      }
      const newDoc: StudioRecord = {
        id: taskId || `DOC-${String(records.length + 1).padStart(3, '0')}`,
        taskId,
        title,
        tab: 'Pré-visualização',
        status: taskId ? 'VALIDADO' : 'RASCUNHO',
        owner: 'Estúdio de Documentos',
        detail,
        updatedAt: nowTime()
      };
      setRecords(prev => [newDoc, ...prev]);
      setSelectedDocId(newDoc.id);
      setActiveTab('Pré-visualização');
      emitToast({ title: `Documento "${title}" gerado`, description: newDoc.id, variant: 'success' });
    } catch (err) {
      emitToast({ title: 'Erro ao gerar documento', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExport = () => {
    const doc = records[0];
    if (!doc) return;
    const content = `# ${doc.title}\n\n- ID: ${doc.id}\n- Estado: ${doc.status}\n- Responsável: ${doc.owner || 'Estúdio de Documentos'}\n- Actualizado: ${doc.updatedAt}\n\n${doc.detail}\n`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.id.toLowerCase()}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    emitToast({ title: `Exportado ${doc.id}.md`, variant: 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="DOC-01"
      title="Estúdio de Documentos"
      subtitle="Gerar, validar, aprovar e exportar documentos corporativos com histórico real."
      breadcrumbs={['Documentos', 'Estúdio de Documentos']}
      buttons={[
        { label: isGenerating ? 'A gerar...' : 'Gerar Documento', primary: true, onClick: () => { void handleGenerate(); } },
        { label: 'Visualizar Integral', onClick: () => { setActiveTab('Pré-visualização'); if (selectedRecord) setModalSource(toPreviewSource(selectedRecord)); } },
        { label: 'Viabilidade (EVEF)', onClick: () => setActiveTab('Viabilidade (EVEF)') },
        { label: 'Fiscal AGT & INSS', onClick: () => setActiveTab('Fiscal AGT & INSS') },
        { label: 'Mapa BOQ / CAD / Gantt', onClick: () => setActiveTab('Engenharia & BOQ') },
        { label: 'Exportar', onClick: handleExport }
      ]}
      kpis={[
        { label: 'Documentos', value: records.length, change: 'Na sessão actual', statusColor: COLORS.operacao },
        { label: 'Validados', value: records.filter(r => r.status === 'VALIDADO').length, change: 'Prontos para revisão', statusColor: COLORS.ia },
        { label: 'Aprovados', value: records.filter(r => r.status === 'APROVADO').length, change: 'Prontos para entrega', statusColor: COLORS.sucesso },
        { label: 'Pendentes', value: records.filter(r => r.status === 'RASCUNHO' || r.status === 'PENDENTE').length, change: 'Aguardam acção', statusColor: COLORS.revisao }
      ]}
      tabs={['Modelos', 'Engenharia & BOQ', 'Viabilidade (EVEF)', 'Fiscal AGT & INSS', 'Pré-visualização', 'Dados', 'Validação', 'Aprovações', 'Versões']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-DOC-01-01',
          title: `Estúdio de Documentos — ${activeTab}`,
          content: activeTab === 'Engenharia & BOQ'
            ? <EngineeringBoqPanel isDark={isDark} />
            : activeTab === 'Viabilidade (EVEF)'
              ? <FeasibilityStudyPanel isDark={isDark} />
              : activeTab === 'Fiscal AGT & INSS'
                ? <FiscalValidationPanel isDark={isDark} />
                : activeTab === 'Pré-visualização'
              ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'stretch', flexWrap: 'wrap' }}>
                    <div
                      style={{
                        width: '260px',
                        flexShrink: 0,
                        maxHeight: '740px',
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        padding: '10px',
                        borderRadius: '12px',
                        border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1',
                        background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc'
                      }}
                    >
                      <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', color: isDark ? '#94a3b8' : '#64748b', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '2px' }}>
                        <FileText size={12} /> Documentos ({records.length})
                      </div>
                      {records.map(rec => {
                        const isSel = selectedRecord?.id === rec.id;
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => setSelectedDocId(rec.id)}
                            style={{
                              textAlign: 'left',
                              padding: '8px 10px',
                              borderRadius: '8px',
                              border: isSel ? '1px solid #38bdf8' : (isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0'),
                              background: isSel ? (isDark ? 'rgba(56,189,248,0.16)' : '#e0f2fe') : (isDark ? 'rgba(30,41,59,0.5)' : '#ffffff'),
                              color: isDark ? '#f1f5f9' : '#0f172a',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '3px'
                            }}
                          >
                            <div style={{ fontSize: '0.74rem', fontWeight: 700, lineHeight: 1.3 }}>{rec.title}</div>
                            <div style={{ fontSize: '0.65rem', color: isDark ? '#94a3b8' : '#64748b', display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                              <span>{rec.owner || 'Estúdio'}</span>
                              <span>{rec.taskId ? 'API' : 'Local'}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ flex: 1, minWidth: '320px' }}>
                      {selectedRecord ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              onClick={() => setModalSource(toPreviewSource(selectedRecord))}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '5px 10px',
                                borderRadius: '7px',
                                border: '1px solid rgba(56,189,248,0.45)',
                                background: isDark ? 'rgba(56,189,248,0.14)' : '#e0f2fe',
                                color: isDark ? '#7dd3fc' : '#0369a1',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              <Eye size={13} /> Abrir em Ecrã Inteiro
                            </button>
                          </div>
                          <DocumentPreviewModal
                            source={toPreviewSource(selectedRecord)}
                            isDark={isDark}
                            embedded={true}
                            onRevised={rev => {
                              if (rev.status !== 'REVISED' || !rev.output) return;
                              const revRec: StudioRecord = {
                                id: rev.taskId,
                                taskId: rev.taskId,
                                title: rev.title || `${selectedRecord.title} (v${rev.versionNumber || 2})`,
                                tab: 'Pré-visualização',
                                status: 'VALIDADO',
                                owner: selectedRecord.owner,
                                detail: rev.output,
                                updatedAt: nowTime()
                              };
                              setRecords(prev => [revRec, ...prev]);
                              setSelectedDocId(revRec.id);
                            }}
                          />
                        </div>
                      ) : (
                        <div style={{ padding: '24px', color: isDark ? '#94a3b8' : '#64748b', fontSize: '0.82rem' }}>
                          Seleccione um documento para visualizar na totalidade.
                        </div>
                      )}
                    </div>
                  </div>
                  {modalSource && (
                    <DocumentPreviewModal
                      source={modalSource}
                      isDark={isDark}
                      onClose={() => setModalSource(null)}
                      onRevised={rev => {
                        if (rev.status !== 'REVISED' || !rev.output) return;
                        const revRec: StudioRecord = {
                          id: rev.taskId,
                          taskId: rev.taskId,
                          title: rev.title || `Revisão (v${rev.versionNumber || 2})`,
                          tab: 'Pré-visualização',
                          status: 'VALIDADO',
                          owner: selectedRecord?.owner,
                          detail: rev.output,
                          updatedAt: nowTime()
                        };
                        setRecords(prev => [revRec, ...prev]);
                        setSelectedDocId(revRec.id);
                      }}
                    />
                  )}
                </div>
              )
              : (
                <ModuleWorkspacePanel
                  activeTab={activeTab}
                  records={records}
                  isDark={isDark}
                  onSelectStatus={mutateStatus}
                  actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Devolver', secondaryStatus: 'RASCUNHO' }}
                  onExportCsv={() => exportRecordsCsv('document_studio.csv', records)}
                />
              )
        }
      ]}
      promptsBase={['MPR-027', 'MPR-031']}
      inventoryButtons={['01 Gerar Documento', '02 Validar', '03 Aprovar', '04 Exportar', '05 Ver Versões']}
      inventoryKpis={['01 Documentos', '02 Validados', '03 Aprovados', '04 Pendentes']}
      inventoryTabs={['01 Templates', '02 Dados', '03 Layout', '04 Preview', '05 Validação', '06 Aprovações']}
    />
  );
};

export const BrandStationeryScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Logótipos');
  const isDark = useIsDark();
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'BRD-01', title: 'Logótipo Corporativo Principal', tab: 'Logótipos', status: 'VALIDADO', owner: 'Marca', detail: 'Formato vectorial/PNG para cabeçalhos e propostas.', updatedAt: nowTime() },
    { id: 'BRD-02', title: 'Paleta de Cores Oficial', tab: 'Paleta', status: 'APROVADO', owner: 'Design', detail: 'Azul Corporativo (#2563eb), Slate (#0f172a) e Esmeralda (#16a34a).', updatedAt: nowTime() },
    { id: 'BRD-03', title: 'Papel Timbrado & Rodapé Fiscal', tab: 'Papel Timbrado', status: 'PENDENTE', owner: 'Administração', detail: 'Inclui NIF, endereço, email e contactos oficiais da empresa.', updatedAt: nowTime() }
  ]);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowTime() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="DOC-02"
      title="Marca e Papelaria Corporativa"
      subtitle="Gerir identidade visual, logótipos, paleta e papel timbrado usados nos documentos gerados."
      breadcrumbs={['Documentos', 'Identidade Visual']}
      buttons={[
        {
          label: 'Carregar Logótipo',
          primary: true,
          onClick: () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.svg,.png,.jpg,.jpeg';
            input.onchange = (e: Event) => {
              const target = e.target as HTMLInputElement;
              const file = target.files?.[0];
              if (!file) return;
              setRecords(prev => [{ id: `BRD-${String(prev.length + 1).padStart(2, '0')}`, title: `Logótipo: ${file.name}`, tab: 'Logótipos', status: 'VALIDADO', owner: 'Upload Local', detail: `${Math.round(file.size / 1024)} KB · ${file.type || 'imagem'}`, updatedAt: nowTime() }, ...prev]);
              setActiveTab('Logótipos');
              emitToast({ title: `Logótipo "${file.name}" carregado`, variant: 'success' });
            };
            input.click();
          }
        },
        {
          label: 'Definir Paleta',
          onClick: async () => {
            const palette = await requestPrompt('Indique o código hexadecimal principal (Ex: #2563eb):');
            if (!palette) return;
            setRecords(prev => [{ id: `PAL-${Date.now().toString().slice(-3)}`, title: `Cor Principal: ${palette}`, tab: 'Paleta', status: 'VALIDADO', owner: 'Design', detail: 'Actualizada para os novos templates PDF/DOCX.', updatedAt: nowTime() }, ...prev]);
            setActiveTab('Paleta');
            emitToast({ title: `Paleta actualizada (${palette})`, variant: 'success' });
          }
        },
        { label: 'Ver Papel Timbrado', onClick: () => setActiveTab('Papel Timbrado') },
        {
          label: 'Aprovar Pacote de Marca',
          onClick: () => {
            setRecords(prev => prev.map(r => ({ ...r, status: 'APROVADO', updatedAt: nowTime() })));
            emitToast({ title: 'Pacote de marca aprovado para todos os documentos', variant: 'success' });
          }
        },
        { label: 'Exportar Kit de Marca', onClick: () => exportRecordsCsv('brand_pack.csv', records) }
      ]}
      kpis={[
        { label: 'Activos', value: records.length, change: 'No pacote de marca', statusColor: COLORS.operacao },
        { label: 'Aprovados', value: records.filter(r => r.status === 'APROVADO').length, change: 'Prontos para uso', statusColor: COLORS.sucesso },
        { label: 'Pendentes', value: records.filter(r => r.status === 'PENDENTE').length, change: 'A validar', statusColor: COLORS.revisao },
        { label: 'Modelos', value: 'PDF / DOCX', change: 'Sincronizado', statusColor: COLORS.ia }
      ]}
      tabs={['Logótipos', 'Paleta', 'Tipografia', 'Papel Timbrado', 'White-Label Parceiro', 'Assinaturas']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-BRD-01-01',
          title: `Marca e Papelaria — ${activeTab}`,
          content: activeTab === 'White-Label Parceiro'
            ? <WhiteLabelPartnerPanel isDark={isDark} />
            : activeTab === 'Papel Timbrado' || activeTab === 'Logótipos'
              ? <BrandingLetterheadPanel isDark={isDark} />
              : (
              <ModuleWorkspacePanel
                activeTab={activeTab}
                records={records}
                isDark={isDark}
                onSelectStatus={mutateStatus}
                actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Pendente', secondaryStatus: 'PENDENTE' }}
                onExportCsv={() => exportRecordsCsv('brand_pack.csv', records)}
              />
            )
        }
      ]}
      promptsBase={['MPR-027']}
      inventoryButtons={['01 Carregar Logótipo', '02 Definir Paleta', '03 Preview', '04 Aprovar Brand Pack', '05 Exportar']}
      inventoryKpis={['01 Activos', '02 Aprovados', '03 Pendentes', '04 Templates']}
      inventoryTabs={['01 Logótipos', '02 Paleta', '03 Tipografia', '04 Papel Timbrado', '05 Assinaturas']}
    />
  );
};
