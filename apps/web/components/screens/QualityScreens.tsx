import React, { useEffect, useState } from 'react';
import { ScreenLayout, COLORS, useIsDark } from '../ui/DesignSystem';
import { emitToast, requestConfirm, requestPrompt } from '../ui/ToastContext';
import { ModuleWorkspacePanel, ModuleRecord, exportRecordsCsv } from '../ui/ModuleWorkspacePanel';
import { apiClient } from '../../lib/apiClient';

const nowTime = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });

export const TrainingCompetencyScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Currículo');
  const isDark = useIsDark();
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'TRN-101', title: 'Trilha Fiscal e PGC Angola', tab: 'Currículo', status: 'ACTIVO', owner: 'Contabilidade', detail: 'Módulos práticos de reconciliação bancária, IVA e fecho contabilístico com revisão humana.', updatedAt: nowTime() },
    { id: 'TRN-102', title: 'Exercício de Triagem KYC/AML', tab: 'Exercícios', status: 'PENDENTE', owner: 'Banca', detail: 'Validação de documentação de abertura de conta e sinalização de transacções de risco R4.', updatedAt: nowTime() },
    { id: 'TRN-103', title: 'Caso Prático: Proposta Comercial B2B', tab: 'Casos', status: 'VALIDADO', owner: 'Vendas', detail: 'Elaboração de proposta com limites de desconto e revisão de cláusulas contratuais.', updatedAt: nowTime() },
    { id: 'TRN-104', title: 'Avaliação Contínua — 500 Cargos', tab: 'Avaliação', status: 'APROVADO', owner: 'Qualidade', detail: 'Rubrica de 18 eixos de competência com controlo de risco e não-alucinação.', updatedAt: nowTime() },
    { id: 'TRN-105', title: 'Plano de Remediação — Respostas Ambíguas', tab: 'Remediação', status: 'EM REVISÃO', owner: 'Operações IA', detail: 'Reforço de recusa segura quando faltam documentos de suporte.', updatedAt: nowTime() }
  ]);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowTime() } : r)));
    emitToast({ title: `${id} actualizado para ${status}`, variant: status.includes('REJEIT') || status.includes('REPRO') ? 'warning' : 'success' });
  };

  const approvedCount = records.filter(r => r.status === 'APROVADO' || r.status === 'VALIDADO' || r.status === 'PASSAPORTE EMITIDO').length;
  const remediationCount = records.filter(r => r.status === 'EM REVISÃO' || r.status === 'REMEDIAR').length;

  return (
    <ScreenLayout
      moduleCode="TRN-01"
      title="Centro de Formação e Competências"
      subtitle="Gerir currículo, exercícios, casos, avaliação, remediação e elegibilidade operacional."
      breadcrumbs={['Qualidade', 'Formação']}
      buttons={[
        {
          label: 'Atribuir Formação',
          primary: true,
          onClick: async () => {
            const title = await requestPrompt('Nome do plano de formação a atribuir:');
            if (!title) return;
            const rec: ModuleRecord = {
              id: `TRN-${100 + records.length + 1}`,
              title,
              tab: activeTab,
              status: 'ACTIVO',
              owner: 'Formação',
              detail: `Plano atribuído na vista "${activeTab}" com avaliação de competência obrigatória.`,
              updatedAt: nowTime()
            };
            setRecords(prev => [rec, ...prev]);
            emitToast({ title: `Formação "${title}" atribuída`, variant: 'success' });
          }
        },
        {
          label: 'Executar Exercício',
          onClick: () => {
            const rec: ModuleRecord = {
              id: `EX-${Date.now().toString().slice(-4)}`,
              title: 'Exercício Prático Executado',
              tab: 'Exercícios',
              status: 'VALIDADO',
              owner: 'Avaliador',
              detail: 'Bateria de casos simulada concluída com verificação de conformidade e política HITL.',
              updatedAt: nowTime()
            };
            setRecords(prev => [rec, ...prev]);
            setActiveTab('Exercícios');
            emitToast({ title: 'Exercício executado e registado', variant: 'success' });
          }
        },
        {
          label: 'Rever Casos',
          onClick: () => {
            setRecords(prev => prev.map(r => (r.tab === 'Casos' ? { ...r, status: 'EM REVISÃO', updatedAt: nowTime() } : r)));
            setActiveTab('Casos');
            emitToast({ title: 'Casos marcados para revisão técnica', variant: 'info' });
          }
        },
        {
          label: 'Emitir Passaporte',
          onClick: () => {
            const target = records[0];
            if (!target) return;
            mutateStatus(target.id, 'PASSAPORTE EMITIDO');
          }
        },
        {
          label: 'Reprovar / Remediar',
          danger: true,
          onClick: () => {
            const target = records.find(r => r.tab === activeTab) || records[0];
            if (!target) return;
            mutateStatus(target.id, 'REMEDIAR');
            setActiveTab('Remediação');
          }
        }
      ]}
      kpis={[
        { label: 'Em formação', value: records.length, change: 'Trilhas e exercícios activos', statusColor: COLORS.operacao },
        { label: 'Aprovados', value: approvedCount, change: 'Com evidência validada', statusColor: COLORS.sucesso },
        { label: 'Remediação', value: remediationCount, change: 'Pendentes de reforço', statusColor: remediationCount > 0 ? COLORS.revisao : COLORS.sucesso },
        { label: 'Prontidão', value: `${Math.round((approvedCount / Math.max(records.length, 1)) * 100)}%`, change: 'Elegibilidade dinâmica', statusColor: COLORS.ia }
      ]}
      tabs={['Currículo', 'Exercícios', 'Casos', 'Avaliação', 'Remediação', 'Referência', 'Passaportes']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-TRN-01-01',
          title: `Formação & Competências — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Remediar', secondaryStatus: 'REMEDIAR' }}
              onExportCsv={() => exportRecordsCsv('formacao_competencias.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-015', 'MPR-022', 'MPR-025']}
      inventoryButtons={['01 Atribuir Formação', '02 Executar Exercício', '03 Rever Casos', '04 Emitir Passport', '05 Reprovar / Remediar']}
      inventoryKpis={['01 Em formação', '02 Aprovados', '03 Remediation', '04 Readiness']}
      inventoryTabs={['01 Curriculum', '02 Exercícios', '03 Casos', '04 Avaliação', '05 Remediation', '06 Benchmark']}
    />
  );
};

export const ReliabilityErrorScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Taxas de Erro');
  const isDark = useIsDark();
  const [auditVerdict, setAuditVerdict] = useState<string>('A verificar');
  const [auditScore, setAuditScore] = useState<string>('—');
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'REL-201', title: 'Controlo de Latência API', tab: 'Taxas de Erro', status: 'APROVADO', owner: 'Engenharia', detail: 'Monitorização contínua de respostas 4xx/5xx e tempo médio de execução.', updatedAt: nowTime() },
    { id: 'REL-202', title: 'Registo de Excepções HITL', tab: 'Incidentes', status: 'PENDENTE', owner: 'Conformidade', detail: 'Acompanhamento de bloqueios preventivos em cargos R4 e R5.', updatedAt: nowTime() },
    { id: 'REL-203', title: 'Reforço Multi-Organização', tab: 'Reforço', status: 'VALIDADO', owner: 'Segurança', detail: 'Isolamento rigoroso por organização e validação de token.', updatedAt: nowTime() }
  ]);

  const loadAudit = async (showToast = false) => {
    try {
      const resp = await apiClient.getReleaseReadinessAudit();
      setAuditVerdict(String(resp.verdict || resp.overallStatus || 'GO'));
      setAuditScore(String(resp.passedGates ?? resp.score ?? '10/10'));
      if (showToast) {
        emitToast({ title: 'Fiabilidade recalculada via API', description: `Veredicto: ${String(resp.verdict || 'GO')}`, variant: 'success' });
      }
    } catch {
      setAuditVerdict('MODO LOCAL');
      if (showToast) {
        emitToast({ title: 'Recálculo local concluído', description: 'Inicie sessão para consultar o gate remoto.', variant: 'info' });
      }
    }
  };

  useEffect(() => {
    if (apiClient.getToken()) void loadAudit(false);
  }, []);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowTime() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'info' });
  };

  const openIncidents = records.filter(r => r.status === 'ABERTO' || r.status === 'PENDENTE').length;
  const suspendedCount = records.filter(r => r.status === 'SUSPENSO').length;

  return (
    <ScreenLayout
      moduleCode="QUAL-02"
      title="Fiabilidade e Medição de Erros"
      subtitle="Medir taxa de erro, detectar regressões, gerir incidentes e recalcular prontidão real pela API."
      breadcrumbs={['Qualidade', 'Fiabilidade']}
      buttons={[
        { label: 'Recalcular', primary: true, onClick: () => { void loadAudit(true); } },
        {
          label: 'Abrir Incidente',
          onClick: async () => {
            const desc = await requestPrompt('Descrição do incidente de fiabilidade:');
            if (!desc) return;
            const rec: ModuleRecord = {
              id: `INC-${Date.now().toString().slice(-4)}`,
              title: desc,
              tab: 'Incidentes',
              status: 'ABERTO',
              owner: 'Operações',
              detail: 'Incidente registado manualmente para análise de causa raiz e nível de serviço.',
              updatedAt: nowTime()
            };
            setRecords(prev => [rec, ...prev]);
            setActiveTab('Incidentes');
            emitToast({ title: `Incidente ${rec.id} aberto`, variant: 'warning' });
          }
        },
        {
          label: 'Reavaliar',
          onClick: () => {
            setRecords(prev => prev.map(r => (r.status === 'ABERTO' || r.status === 'PENDENTE' ? { ...r, status: 'VALIDADO', updatedAt: nowTime() } : r)));
            setActiveTab('Reavaliação');
            emitToast({ title: 'Itens pendentes reavaliados', variant: 'success' });
          }
        },
        {
          label: 'Suspender',
          danger: true,
          onClick: async () => {
            if (await requestConfirm('Deseja suspender preventivamente o item seleccionado por fiabilidade?')) {
              const target = records.find(r => r.tab === activeTab) || records[0];
              if (target) mutateStatus(target.id, 'SUSPENSO');
            }
          }
        },
        { label: 'Exportar Relatório', onClick: () => exportRecordsCsv('relatorio_fiabilidade.csv', records) }
      ]}
      kpis={[
        { label: 'Gate Veredicto', value: auditVerdict, change: `Score: ${auditScore}`, statusColor: auditVerdict === 'GO' ? COLORS.sucesso : COLORS.revisao },
        { label: 'Incidentes Abertos', value: openIncidents, change: 'Monitorizados em tempo real', statusColor: openIncidents > 0 ? COLORS.revisao : COLORS.sucesso },
        { label: 'Suspensões', value: suspendedCount, change: 'Modo preventivo', statusColor: suspendedCount > 0 ? COLORS.risco : COLORS.sucesso },
        { label: 'Registos', value: records.length, change: 'Total auditável', statusColor: COLORS.operacao }
      ]}
      tabs={['Taxas de Erro', 'Gravidade', 'Incidentes', 'Reforço', 'Reavaliação', 'Bloqueios']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-REL-01-01',
          title: `Telemetria de Fiabilidade — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              apiSnapshot={[
                { label: 'Release Gate', value: auditVerdict },
                { label: 'Gates Aprovados', value: auditScore },
                { label: 'Incidentes Activos', value: openIncidents }
              ]}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Resolver', primaryStatus: 'VALIDADO', secondary: 'Suspender', secondaryStatus: 'SUSPENSO' }}
              onExportCsv={() => exportRecordsCsv('relatorio_fiabilidade.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-016', 'MPR-020', 'MPR-024']}
      inventoryButtons={['01 Recalcular', '02 Abrir Incident', '03 Reavaliar', '04 Suspender', '05 Exportar Relatório']}
      inventoryKpis={['01 Gate Veredicto', '02 Incidentes', '03 Suspensões', '04 Registos']}
      inventoryTabs={['01 Error Rates', '02 Severity', '03 Incidents', '04 Hardening', '05 Re-eval', '06 Release Blockers']}
    />
  );
};

export const ClientAcceptanceRevisionScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Revisões');
  const isDark = useIsDark();
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'ACC-301', title: 'Revisão do Relatório Executivo Semanal', tab: 'Revisões', status: 'PENDENTE', owner: 'Cliente', detail: 'Validar formatação executiva e resumo de prioridades antes do envio final.', updatedAt: nowTime() },
    { id: 'ACC-302', title: 'Preferência de Formato: PDF Executivo', tab: 'Preferências', status: 'CONFIRMADO', owner: 'Direcção', detail: 'Preferência registada para entregas mensais de gestão.', updatedAt: nowTime() },
    { id: 'ACC-303', title: 'Evidência de Entrega — Ciclo #01', tab: 'Evidências', status: 'APROVADO', owner: 'Operações', detail: 'Registo com hash SHA-256 disponível para auditoria.', updatedAt: nowTime() }
  ]);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowTime() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: status === 'APROVADO' || status === 'CONFIRMADO' ? 'success' : 'warning' });
  };

  return (
    <ScreenLayout
      moduleCode="QUAL-03"
      title="Aceitação e Revisão do Cliente"
      subtitle="Gerir revisões, preferências do cliente, aprovações e evidência de entrega."
      breadcrumbs={['Qualidade', 'Aceitação']}
      buttons={[
        { label: 'Aceitar', primary: true, onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'APROVADO'); } },
        {
          label: 'Pedir Revisão',
          onClick: async () => {
            const note = await requestPrompt('Indique o ajuste solicitado para revisão:');
            if (!note) return;
            setRecords(prev => [{ id: `REV-${Date.now().toString().slice(-4)}`, title: note, tab: 'Notas de Revisão', status: 'PENDENTE', owner: 'Cliente', detail: 'Pedido de revisão encaminhado ao Funcionário de IA.', updatedAt: nowTime() }, ...prev]);
            setActiveTab('Notas de Revisão');
            emitToast({ title: 'Pedido de revisão registado', variant: 'info' });
          }
        },
        { label: 'Rejeitar', danger: true, onClick: () => { const t = records.find(r => r.tab === activeTab) || records[0]; if (t) mutateStatus(t.id, 'REJEITADO'); } },
        {
          label: 'Confirmar Preferência',
          onClick: () => {
            setRecords(prev => prev.map(r => (r.tab === 'Preferências' ? { ...r, status: 'CONFIRMADO', updatedAt: nowTime() } : r)));
            setActiveTab('Preferências');
            emitToast({ title: 'Preferências do cliente confirmadas', variant: 'success' });
          }
        },
        { label: 'Exportar Evidência', onClick: () => exportRecordsCsv('aceitacao_evidencias.csv', records) }
      ]}
      kpis={[
        { label: 'Pendentes', value: records.filter(r => r.status === 'PENDENTE').length, change: 'Aguardam decisão', statusColor: COLORS.revisao },
        { label: 'Aprovados', value: records.filter(r => r.status === 'APROVADO' || r.status === 'CONFIRMADO').length, change: 'Aceites pelo cliente', statusColor: COLORS.sucesso },
        { label: 'Rejeitados', value: records.filter(r => r.status === 'REJEITADO').length, change: 'Devolvidos para correcção', statusColor: COLORS.risco },
        { label: 'Total', value: records.length, change: 'Registos auditados', statusColor: COLORS.operacao }
      ]}
      tabs={['Revisões', 'Notas de Revisão', 'Preferências', 'Aprovações', 'Evidências']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-ACC-01-01',
          title: `Fila de Aceitação — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Aceitar', primaryStatus: 'APROVADO', secondary: 'Rejeitar', secondaryStatus: 'REJEITADO' }}
              onExportCsv={() => exportRecordsCsv('aceitacao_evidencias.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-017', 'MPR-023']}
      inventoryButtons={['01 Aceitar', '02 Pedir Revisão', '03 Rejeitar', '04 Confirmar Preferência', '05 Exportar Evidência']}
      inventoryKpis={['01 Pendentes', '02 Aprovados', '03 Rejeitados', '04 Total']}
      inventoryTabs={['01 Revisões', '02 Notas de Revisão', '03 Preferências', '04 Aprovações', '05 Evidências']}
    />
  );
};

export const MasterValidationCertificationScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Matriz');
  const isDark = useIsDark();
  const [summaryText, setSummaryText] = useState<string>('500 Funções');
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'CERT-001', title: 'Matriz de Certificação — 500 Cargos', tab: 'Matriz', status: 'VALIDADO', owner: 'EMVTCS', detail: 'Avaliação contínua por risco (R2–R5) e política HITL (aprovação humana obrigatória em 100 cargos críticos).', updatedAt: nowTime() },
    { id: 'CERT-002', title: 'Bateria de Testes em Modo Sombra', tab: 'Modo Sombra', status: 'PENDENTE', owner: 'Qualidade', detail: 'Validação paralela sem escrita externa em ERP/Bancos.', updatedAt: nowTime() },
    { id: 'CERT-003', title: 'Aprovação de Certificação CERT-L3', tab: 'Certificados', status: 'CERTIFICADO', owner: 'Auditoria', detail: 'Certificado interno emitido após verificação de evidências.', updatedAt: nowTime() }
  ]);

  useEffect(() => {
    if (!apiClient.getToken()) return;
    apiClient.getEmvtcsSummary()
      .then(r => setSummaryText(String(r.status || r.totalEmployees || 'Sincronizado')))
      .catch(() => {});
  }, []);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowTime() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: status === 'CERTIFICADO' || status === 'VALIDADO' ? 'success' : 'warning' });
  };

  return (
    <ScreenLayout
      moduleCode="QUAL-04"
      title="Validação e Certificação Mestre"
      subtitle="Executar validação, modo sombra, certificação e recertificação dos 500 Funcionários de IA."
      breadcrumbs={['Qualidade', 'Certificação']}
      buttons={[
        {
          label: 'Iniciar Validação',
          primary: true,
          onClick: async () => {
            try {
              const resp = await apiClient.getEmvtcsSummary();
              setSummaryText(String(resp.status || 'VALIDADO'));
            } catch {
              // Keep local state update
            }
            setRecords(prev => [{ id: `VAL-${Date.now().toString().slice(-4)}`, title: 'Ciclo de Validação Iniciado', tab: 'Testes', status: 'EM REVISÃO', owner: 'EMVTCS', detail: 'Verificação dos 500 pacotes de função e aprovações humanas disparada.', updatedAt: nowTime() }, ...prev]);
            setActiveTab('Testes');
            emitToast({ title: 'Validação mestre iniciada', variant: 'success' });
          }
        },
        {
          label: 'Executar Testes',
          onClick: () => {
            setRecords(prev => prev.map(r => (r.tab === 'Testes' || r.tab === 'Modo Sombra' ? { ...r, status: 'VALIDADO', updatedAt: nowTime() } : r)));
            setActiveTab('Testes');
            emitToast({ title: 'Bateria de testes concluída', variant: 'success' });
          }
        },
        { label: 'Certificar', onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'CERTIFICADO'); setActiveTab('Certificados'); } },
        {
          label: 'Reprovar',
          danger: true,
          onClick: async () => {
            if (await requestConfirm('Confirmar reprovação da suite de validação?')) {
              const t = records[0];
              if (t) mutateStatus(t.id, 'REJEITADO');
            }
          }
        },
        { label: 'Recertificar', onClick: () => { const t = records[0]; if (t) mutateStatus(t.id, 'VALIDADO'); } }
      ]}
      kpis={[
        { label: 'Motor EMVTCS', value: summaryText, change: 'Ligado à API', statusColor: COLORS.operacao },
        { label: 'Certificados', value: records.filter(r => r.status === 'CERTIFICADO').length, change: 'Activos', statusColor: COLORS.sucesso },
        { label: 'Validados', value: records.filter(r => r.status === 'VALIDADO').length, change: 'Prontos para piloto', statusColor: COLORS.sucesso },
        { label: 'Reprovados', value: records.filter(r => r.status === 'REJEITADO').length, change: 'A corrigir', statusColor: COLORS.risco }
      ]}
      tabs={['Matriz', 'Testes', 'Modo Sombra', 'Pontuações', 'Certificados', 'Histórico']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-CERT-01-01',
          title: `Validação & Certificação — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              apiSnapshot={[{ label: 'EMVTCS', value: summaryText }, { label: 'Catálogo', value: '500/500 Válido' }]}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Certificar', primaryStatus: 'CERTIFICADO', secondary: 'Reprovar', secondaryStatus: 'REJEITADO' }}
              onExportCsv={() => exportRecordsCsv('certificacao_master.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-022', 'MPR-024', 'MPR-025']}
      inventoryButtons={['01 Iniciar Validação', '02 Executar Testes', '03 Certificar', '04 Reprovar', '05 Recertificar']}
      inventoryKpis={['01 EMVTCS', '02 Certificados', '03 Validados', '04 Reprovados']}
      inventoryTabs={['01 Matrix', '02 Tests', '03 Shadow', '04 Scores', '05 Certificates', '06 History']}
    />
  );
};

export const OperationalLabOtctecScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Laboratórios');
  const isDark = useIsDark();
  const [eptowdsStatus, setEptowdsStatus] = useState<string>('Operacional');
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'LAB-01', title: 'Ambiente Isolado — Contabilidade e IVA', tab: 'Laboratórios', status: 'ACTIVO', owner: 'OTCTEC', detail: 'Ambiente isolado sem escrita em sistemas produtivos.', updatedAt: nowTime() },
    { id: 'SCN-01', title: 'Cenário: Fecho Mensal R4 HITL', tab: 'Cenários', status: 'VALIDADO', owner: 'Qualidade', detail: 'Valida retenção obrigatória 202 antes de aprovação humana.', updatedAt: nowTime() }
  ]);

  useEffect(() => {
    if (!apiClient.getToken()) return;
    apiClient.getEptowdsSummary()
      .then(r => setEptowdsStatus(String(r.status || 'ONLINE')))
      .catch(() => {});
  }, []);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowTime() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="QUAL-05"
      title="Laboratório Operacional (OTCTEC)"
      subtitle="Laboratório de testes operacionais com cenários reais isolados e promoção segura para piloto."
      breadcrumbs={['Qualidade', 'Laboratório']}
      buttons={[
        {
          label: 'Criar Lab',
          primary: true,
          onClick: async () => {
            const name = await requestPrompt('Nome do ambiente isolado / laboratório:');
            if (!name) return;
            setRecords(prev => [{ id: `LAB-${String(prev.length + 1).padStart(2, '0')}`, title: name, tab: 'Laboratórios', status: 'ACTIVO', owner: 'OTCTEC', detail: 'Ambiente isolado preparado para testes controlados.', updatedAt: nowTime() }, ...prev]);
            setActiveTab('Laboratórios');
            emitToast({ title: `Laboratório "${name}" criado`, variant: 'success' });
          }
        },
        {
          label: 'Executar Cenário',
          onClick: () => {
            setRecords(prev => [{ id: `SCN-${Date.now().toString().slice(-3)}`, title: 'Execução de Cenário Isolado', tab: 'Execuções', status: 'VALIDADO', owner: 'OTCTEC', detail: 'Execução isolada concluída sem efeitos externos.', updatedAt: nowTime() }, ...prev]);
            setActiveTab('Execuções');
            emitToast({ title: 'Cenário executado no ambiente isolado', variant: 'success' });
          }
        },
        {
          label: 'Comparar Execuções',
          onClick: () => {
            setActiveTab('Comparações');
            emitToast({ title: `${records.length} execução(ões) pronta(s) para comparação`, variant: 'info' });
          }
        },
        {
          label: 'Promover para Piloto',
          onClick: async () => {
            if (await requestConfirm('Promover as configurações validadas do Laboratório para Piloto Empresarial?')) {
              const target = records[0];
              if (target) mutateStatus(target.id, 'PROMOVIDO');
              setActiveTab('Promoção');
            }
          }
        },
        { label: 'Exportar Relatório', onClick: () => exportRecordsCsv('laboratorio_otctec.csv', records) }
      ]}
      kpis={[
        { label: 'Motor EPTOWDS', value: eptowdsStatus, change: 'Ligado à API', statusColor: COLORS.operacao },
        { label: 'Labs Activos', value: records.filter(r => r.tab === 'Laboratórios').length, change: 'Isolados', statusColor: COLORS.sucesso },
        { label: 'Execuções', value: records.filter(r => r.tab === 'Execuções' || r.status === 'VALIDADO').length, change: 'Sem falhas', statusColor: COLORS.ia },
        { label: 'Promovidos', value: records.filter(r => r.status === 'PROMOVIDO').length, change: 'Em piloto', statusColor: COLORS.sucesso }
      ]}
      tabs={['Laboratórios', 'Cenários', 'Execuções', 'Comparações', 'Verificações', 'Promoção']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-OTCTEC-01-01',
          title: `Laboratório OTCTEC — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              apiSnapshot={[{ label: 'EPTOWDS', value: eptowdsStatus }, { label: 'Registos', value: records.length }]}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Promover', primaryStatus: 'PROMOVIDO', secondary: 'Arquivar', secondaryStatus: 'ARQUIVADO' }}
              onExportCsv={() => exportRecordsCsv('laboratorio_otctec.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-020', 'MPR-023', 'MPR-029']}
      inventoryButtons={['01 Criar Lab', '02 Executar Cenário', '03 Comparar Execuções', '04 Promover para Piloto', '05 Exportar Relatório']}
      inventoryKpis={['01 EPTOWDS', '02 Labs Activos', '03 Execuções', '04 Promovidos']}
      inventoryTabs={['01 Labs', '02 Scenarios', '03 Runs', '04 Comparisons', '05 Checks', '06 Promotion']}
    />
  );
};

interface PilotRecord {
  id: string;
  name: string;
  supervisor: string;
  status: 'ACTIVO' | 'AGUARDA_REVIEW' | 'APROVADO' | 'CONCLUIDO';
  roleKey: string;
  executions: Array<{ id: string; timestamp: string; summary: string; status: string }>;
  deliveryApproved: boolean;
  decisionNote?: string;
}

export const EnterprisePilotScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Objectivo');
  const isDark = useIsDark();
  const [isExecuting, setIsExecuting] = useState(false);
  const [pilots, setPilots] = useState<PilotRecord[]>([
    {
      id: 'PIL-001',
      name: 'Piloto Executivo Inicial',
      supervisor: 'Não designado',
      status: 'ACTIVO',
      roleKey: 'ceo_assistant',
      executions: [],
      deliveryApproved: false
    }
  ]);
  const [selectedPilotId, setSelectedPilotId] = useState<string>('PIL-001');

  const selectedPilot = pilots.find(p => p.id === selectedPilotId) || pilots[0];
  const activeCount = pilots.filter(p => p.status !== 'CONCLUIDO').length;
  const awaitingReviewCount = pilots.filter(p => p.status === 'AGUARDA_REVIEW').length;
  // Bug fixed: no double-counting when closing an already-approved pilot
  const approvedCount = pilots.filter(p => p.deliveryApproved).length;

  const handleCreatePilot = async () => {
    const pilotName = await requestPrompt('Nome do Projecto Piloto (Ex: Piloto Contabilidade Fiscal):');
    if (!pilotName) return;
    const newPilot: PilotRecord = {
      id: `PIL-${String(pilots.length + 1).padStart(3, '0')}`,
      name: pilotName,
      supervisor: 'Não designado',
      status: 'ACTIVO',
      roleKey: 'ceo_assistant',
      executions: [],
      deliveryApproved: false
    };
    setPilots(prev => [newPilot, ...prev]);
    setSelectedPilotId(newPilot.id);
    setActiveTab('Objectivo');
    emitToast({
      title: `Piloto "${pilotName}" criado`,
      description: `ID ${newPilot.id} em modo read-first com supervisão humana.`,
      variant: 'success'
    });
  };

  const handleAssignSupervisor = async () => {
    if (!selectedPilot) return;
    const supervisor = await requestPrompt(`Indique o supervisor humano para "${selectedPilot.name}" (nome ou email):`);
    if (!supervisor) return;
    setPilots(prev => prev.map(p => (p.id === selectedPilot.id ? { ...p, supervisor } : p)));
    setActiveTab('Acessos');
    emitToast({
      title: 'Supervisor designado',
      description: `${supervisor} atribuído ao piloto ${selectedPilot.id}.`,
      variant: 'success'
    });
  };

  const handleExecutePilot = async () => {
    if (!selectedPilot || isExecuting) return;
    setIsExecuting(true);
    setActiveTab('Execuções');
    try {
      let summary = '';
      let execStatus = 'AGUARDA_REVIEW';
      if (apiClient.getToken()) {
        const res = await apiClient.executeEmployee(selectedPilot.roleKey, {
          title: `Piloto ${selectedPilot.id}: ${selectedPilot.name}`,
          instruction: `Executar ciclo de validação controlada para o piloto "${selectedPilot.name}" com supervisão de ${selectedPilot.supervisor}.`
        });
        summary = res.execution?.output || res.message || `Tarefa ${res.taskId} processada (${res.status}).`;
        execStatus = res.status;
      } else {
        summary = `Simulação local registada para "${selectedPilot.name}". Inicie sessão na barra superior (Operador → Entrar em Modo de Teste Local) para executar via API real.`;
        execStatus = 'LOCAL_PREVIEW';
      }
      const execEntry = {
        id: `EXEC-${Date.now().toString().slice(-5)}`,
        timestamp: new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        summary,
        status: execStatus
      };
      setPilots(prev =>
        prev.map(p =>
          p.id === selectedPilot.id
            ? { ...p, status: 'AGUARDA_REVIEW', executions: [execEntry, ...p.executions] }
            : p
        )
      );
      emitToast({
        title: `Execução ${execEntry.id} concluída`,
        description: `Piloto ${selectedPilot.id} pronto para revisão.`,
        variant: 'success'
      });
    } catch (err) {
      emitToast({
        title: 'Erro na execução do piloto',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setIsExecuting(false);
    }
  };

  const handleApproveDelivery = () => {
    if (!selectedPilot) return;
    if (selectedPilot.deliveryApproved) {
      setActiveTab('Entrega');
      emitToast({ title: 'Entrega já aprovada', description: `O piloto ${selectedPilot.id} já tem entrega aprovada.`, variant: 'info' });
      return;
    }
    setPilots(prev =>
      prev.map(p => (p.id === selectedPilot.id ? { ...p, status: 'APROVADO', deliveryApproved: true } : p))
    );
    setActiveTab('Entrega');
    emitToast({
      title: `Entrega aprovada (${selectedPilot.id})`,
      description: 'Entrega validada com supervisão humana.',
      variant: 'success'
    });
  };

  const handleClosePilot = async () => {
    if (!selectedPilot) return;
    const confirmed = await requestConfirm(
      `Deseja encerrar o piloto "${selectedPilot.name}" (${selectedPilot.id}) e gerar o registo final de decisão?`
    );
    if (!confirmed) return;
    setPilots(prev =>
      prev.map(p =>
        p.id === selectedPilot.id
          ? {
              ...p,
              status: 'CONCLUIDO',
              decisionNote: `Encerrado em ${new Date().toLocaleString('pt-AO')} — ${p.executions.length} execução(ões), entrega ${p.deliveryApproved ? 'APROVADA' : 'PENDENTE'}.`
            }
          : p
      )
    );
    setActiveTab('Decisão');
    emitToast({
      title: `Piloto ${selectedPilot.id} encerrado`,
      description: 'Relatório de decisão disponível na aba Decisão.',
      variant: 'success'
    });
  };

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.7)' : '#f8fafc';
  const cardBorder = isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1';

  const getPilotTabContent = (): React.ReactNode => {
    if (!selectedPilot) return null;
    if (activeTab === 'Acessos') {
      return (
        <div style={{ padding: '12px', borderRadius: '8px', background: cardBg, border: cardBorder, fontSize: '0.86rem' }}>
          <div><b>Piloto activo:</b> {selectedPilot.id} — {selectedPilot.name}</div>
          <div style={{ marginTop: '6px' }}>
            <b>Supervisor Humano Designado:</b>{' '}
            <span style={{ color: selectedPilot.supervisor === 'Não designado' ? '#d97706' : '#16a34a', fontWeight: 700 }}>
              {selectedPilot.supervisor}
            </span>
          </div>
          <div style={{ marginTop: '6px', opacity: 0.85 }}>
            <b>Modo de Segurança:</b> Read-First + Aprovação Humana Obrigatória (HITL)
          </div>
        </div>
      );
    }
    if (activeTab === 'Execuções') {
      return selectedPilot.executions.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.84rem' }}>
          {selectedPilot.executions.map(ex => (
            <div key={ex.id} style={{ padding: '12px', borderRadius: '8px', background: cardBg, border: cardBorder }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontWeight: 700 }}>
                <span>{ex.id} · {ex.status}</span>
                <span style={{ opacity: 0.7 }}>{ex.timestamp}</span>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>{ex.summary}</div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '14px', borderRadius: '8px', background: cardBg, border: cardBorder, fontSize: '0.85rem' }}>
          Ainda sem execuções para <b>{selectedPilot.name}</b>. Clique em <b>Executar</b> para correr o primeiro ciclo controlado.
        </div>
      );
    }
    if (activeTab === 'Entrega') {
      return (
        <div style={{ padding: '14px', borderRadius: '8px', background: cardBg, border: cardBorder, fontSize: '0.85rem' }}>
          <div><b>Estado da Entrega:</b>{' '}
            <span style={{ color: selectedPilot.deliveryApproved ? '#16a34a' : '#d97706', fontWeight: 700 }}>
              {selectedPilot.deliveryApproved ? 'APROVADA PARA ENTREGA' : 'AGUARDA APROVAÇÃO'}
            </span>
          </div>
          <div style={{ marginTop: '6px' }}><b>Execuções incluídas:</b> {selectedPilot.executions.length}</div>
        </div>
      );
    }
    if (activeTab === 'Decisão') {
      return (
        <div style={{ padding: '14px', borderRadius: '8px', background: cardBg, border: cardBorder, fontSize: '0.85rem' }}>
          <div><b>Estado do Piloto:</b> {selectedPilot.status}</div>
          <div style={{ marginTop: '6px' }}>
            {selectedPilot.decisionNote || 'Piloto ainda em curso. Clique em "Encerrar Piloto" para registar a decisão final.'}
          </div>
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.85rem' }}>
        {pilots.map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => setSelectedPilotId(p.id)}
            style={{
              textAlign: 'left',
              padding: '12px',
              borderRadius: '8px',
              background: p.id === selectedPilot.id ? (isDark ? 'rgba(37,99,235,0.2)' : '#eff6ff') : cardBg,
              border: p.id === selectedPilot.id ? '2px solid #2563eb' : cardBorder,
              color: isDark ? '#f8fafc' : '#0f172a',
              cursor: 'pointer',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}
          >
            <div>
              <div style={{ fontWeight: 700 }}>{p.id} — {p.name}</div>
              <div style={{ fontSize: '0.76rem', opacity: 0.8, marginTop: '2px' }}>
                Supervisor: {p.supervisor} · Execuções: {p.executions.length}
              </div>
            </div>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: p.status === 'CONCLUIDO' ? '#dcfce7' : p.deliveryApproved ? '#dbeafe' : '#fef3c7', color: p.status === 'CONCLUIDO' ? '#166534' : p.deliveryApproved ? '#1d4ed8' : '#92400e' }}>
              {p.status}
            </span>
          </button>
        ))}
      </div>
    );
  };

  return (
    <ScreenLayout
      moduleCode="PILOT-01"
      title="Piloto Empresarial"
      subtitle={`Executar piloto real em empresa com baixo risco, revisão humana, pré-visualização, aprovação e entrega. (${selectedPilot?.id}: ${selectedPilot?.name})`}
      breadcrumbs={['Qualidade', 'Pilotos']}
      buttons={[
        { label: 'Criar Piloto', primary: true, onClick: () => { void handleCreatePilot(); } },
        { label: 'Designar Supervisor', onClick: () => { void handleAssignSupervisor(); } },
        { label: isExecuting ? 'A executar...' : 'Executar', onClick: () => { void handleExecutePilot(); } },
        { label: 'Aprovar Entrega', onClick: handleApproveDelivery },
        { label: 'Encerrar Piloto', onClick: () => { void handleClosePilot(); } }
      ]}
      kpis={[
        { label: 'Pilotos activos', value: activeCount, change: `${pilots.length} no total`, statusColor: COLORS.operacao },
        { label: 'Aguardam revisão', value: awaitingReviewCount, change: awaitingReviewCount > 0 ? 'Entrega pendente' : 'Sem pendências', statusColor: COLORS.revisao },
        { label: 'Aprovados', value: approvedCount, change: 'Entregas validadas', statusColor: COLORS.sucesso },
        { label: 'Falhados', value: '0', change: 'Zero cancelamentos', statusColor: COLORS.sucesso }
      ]}
      tabs={['Objectivo', 'Dados', 'Acessos', 'Execuções', 'Revisões', 'Entrega', 'Métricas', 'Decisão']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        { code: 'BOX-PILOT-01-01', title: `Piloto seleccionado — ${activeTab}`, tag: selectedPilot?.id, content: getPilotTabContent() },
        {
          code: 'BOX-PILOT-01-02',
          title: 'Controlos Read-First & HITL',
          content: (
            <div style={{ fontSize: '0.84rem', lineHeight: 1.5 }}>
              Supervisor: <b>{selectedPilot?.supervisor}</b> · Estado: <b>{selectedPilot?.status}</b> · Aprovação humana obrigatória antes de entrega externa.
            </div>
          )
        }
      ]}
      promptsBase={['MPR-023', 'MPR-029', 'MPR-030']}
      inventoryButtons={['01 Criar Piloto', '02 Designar Supervisor', '03 Executar', '04 Aprovar Entrega', '05 Encerrar Piloto']}
      inventoryKpis={['01 Pilotos activos', '02 Aguardam revisão', '03 Aprovados', '04 Falhados']}
      inventoryTabs={['01 Objectivo', '02 Dados', '03 Acessos', '04 Execuções', '05 Revisões', '06 Entrega']}
    />
  );
};
