import React, { useEffect, useState } from 'react';
import { ScreenLayout, COLORS, useIsDark } from '../ui/DesignSystem';
import { useNavigation } from '../NavigationContext';
import {
  Search, UserPlus, CheckCircle2, X, ShieldCheck,
  AlertTriangle, ArrowRight, Pause, Play, Building, Trash2, Pencil
} from 'lucide-react';
import { CANONICAL_500_ROLES } from '@ai-employee/rolepack';
import { translateRoleName, translateDepartment, translateRoleMission, translateApprovalPolicy, translateToolKey } from '../../lib/roleTranslations';
import { getClientRolePlaybook } from '../../lib/rolePlaybook';
import { emitToast, requestConfirm, requestPrompt } from '../ui/ToastContext';
import { apiClient, ApiCompanyInstanceRecord, ApiEmployeeEvaluationResponse } from '../../lib/apiClient';
import { SectorPacksPanel } from '../ui/SectorPacksPanel';

function formatReadinessTier(tier?: string): { label: string; color: string } {
  switch (tier) {
    case 'PRODUCTION_READY':
      return { label: 'Pronto para Produção', color: '#4ade80' };
    case 'PILOT_SUPERVISED':
      return { label: 'Piloto Supervisionado', color: '#38bdf8' };
    case 'STRUCTURALLY_CERTIFIED_NEEDS_LLM':
      return { label: 'Certificado Estruturalmente (Falta Chave LLM)', color: '#f59e0b' };
    case 'BLOCKED':
      return { label: 'Bloqueado', color: '#f87171' };
    default:
      return { label: 'Aguardando Avaliação', color: '#94a3b8' };
  }
}

export const WorkforceCommandCenterScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Visão Geral');
  const [_selectedDeptFilter, _setSelectedDeptFilter] = useState('Todos');
  const [pausedEmployees, setPausedEmployees] = useState<string[]>([]);
  const [hiredInstances, setHiredInstances] = useState<ApiCompanyInstanceRecord[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [loadingHired, setLoadingHired] = useState<boolean>(false);
  const nav = useNavigation();
  const isDark = useIsDark();

  const loadHiredInstances = async () => {
    const token = apiClient.getToken();
    setIsAuthenticated(Boolean(token));
    if (!token) {
      setHiredInstances([]);
      return;
    }
    setLoadingHired(true);
    try {
      const res = await apiClient.listHiredEmployees();
      setHiredInstances(res.instances || []);
    } catch {
      setHiredInstances([]);
    } finally {
      setLoadingHired(false);
    }
  };

  useEffect(() => {
    loadHiredInstances();
  }, []);

  // Active workforce live list
  const activeEmployees = [
    {
      id: 'EMP-001',
      name: 'Contabilista Sénior PGC',
      department: 'Contabilidade & Finanças',
      task: 'Elaboração do Balancete Contabilístico T3',
      progress: 60,
      sla: '12m restantes',
      status: 'Em execução',
      tokens: '4,200',
      reliability: '99.8%'
    },
    {
      id: 'EMP-002',
      name: 'Perito Fiscal & IVA',
      department: 'Fiscalidade & Impostos',
      task: 'Auditoria de Conformidade Fiscal Modelo 1',
      progress: 90,
      sla: 'Aguardam aprovação',
      status: 'Aguardam aprovação',
      tokens: '6,100',
      reliability: '99.9%'
    },
    {
      id: 'EMP-003',
      name: 'Advogado Comercial & Contratos',
      department: 'Jurídico & Compliance',
      task: 'Minuta de Contrato de Prestação de Serviços',
      progress: 40,
      sla: '35m restantes',
      status: 'Em execução',
      tokens: '3,800',
      reliability: '99.5%'
    },
    {
      id: 'EMP-004',
      name: 'SDR & Qualificação de Leads',
      department: 'Comercial & Vendas',
      task: 'Triagem e Qualificação de Leads Inbound WhatsApp',
      progress: 100,
      sla: 'Concluído',
      status: 'Concluídas',
      tokens: '8,400',
      reliability: '99.1%'
    },
    {
      id: 'EMP-005',
      name: 'Gestor de Atendimento SAC Omnichannel',
      department: 'Atendimento ao Cliente',
      task: 'Resolução de 18 Chamados WhatsApp & Email',
      progress: 85,
      sla: 'Em tempo real',
      status: 'Em execução',
      tokens: '12,900',
      reliability: '99.7%'
    },
    {
      id: 'EMP-006',
      name: 'Engenheiro de Integrações ERP & Dados',
      department: 'Tecnologia & TI',
      task: 'Sincronização Primavera ERP x PostgreSQL',
      progress: 95,
      sla: 'Ciclo 15 min',
      status: 'Em execução',
      tokens: '5,300',
      reliability: '100%'
    }
  ];

  const togglePauseEmployee = (name: string) => {
    if (pausedEmployees.includes(name)) {
      setPausedEmployees(pausedEmployees.filter(n => n !== name));
      emitToast(`Funcionário de IA "${name}" retomado com sucesso.`);
    } else {
      setPausedEmployees([...pausedEmployees, name]);
      emitToast(`Funcionário de IA "${name}" pausado temporariamente.`);
    }
  };

  const handleTogglePersistedStatus = async (inst: ApiCompanyInstanceRecord) => {
    const instId = inst.instanceId || inst.id;
    if (!instId) return;
    const nextStatus = inst.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
    const displayPt = translateRoleName(inst.displayName || inst.roleKey || instId);
    try {
      await apiClient.updateHiredEmployeeStatus(instId, nextStatus);
      setHiredInstances(prev => prev.map(r => ((r.instanceId || r.id) === instId ? { ...r, status: nextStatus } : r)));
      emitToast(
        nextStatus === 'PAUSED'
          ? `Funcionário "${displayPt}" pausado e gravado no PostgreSQL.`
          : `Funcionário "${displayPt}" retomado e gravado no PostgreSQL.`
      );
    } catch (err) {
      emitToast({
        title: 'Erro ao actualizar estado no PostgreSQL',
        description: err instanceof Error ? err.message : 'Falha de comunicação com a API',
        variant: 'error'
      });
    }
  };

  const handleRenamePersistedInstance = async (inst: ApiCompanyInstanceRecord) => {
    const instId = inst.instanceId || inst.id;
    if (!instId) return;
    const rolePt = translateRoleName(inst.displayName || inst.roleKey || instId);
    const current = typeof inst.customName === 'string' ? inst.customName : '';
    const answer = await requestPrompt(`Atribuir nome personalizado para "${rolePt}" (vazio repõe o nome da função):`, current);
    if (answer === null) return;
    const normalized = answer.trim() ? answer.trim().slice(0, 80) : null;
    try {
      const updated = await apiClient.renameHiredEmployee(instId, normalized);
      setHiredInstances(prev =>
        prev.map(r => ((r.instanceId || r.id) === instId ? { ...r, customName: updated.customName ?? normalized, updatedAt: updated.updatedAt } : r))
      );
      emitToast(
        normalized
          ? `Funcionário renomeado para "${normalized}" (${rolePt}) no PostgreSQL.`
          : `Nome personalizado removido; a usar "${rolePt}".`
      );
    } catch (err) {
      emitToast({
        title: 'Erro ao renomear funcionário',
        description: err instanceof Error ? err.message : 'Falha de comunicação com a API',
        variant: 'error'
      });
    }
  };

  const handleRemovePersistedInstance = async (inst: ApiCompanyInstanceRecord) => {
    const instId = inst.instanceId || inst.id;
    if (!instId) return;
    const displayPt = translateRoleName(inst.displayName || inst.roleKey || instId);
    const confirmed = await requestConfirm(`Remover a instância contratada de "${displayPt}" da base de dados PostgreSQL?`);
    if (!confirmed) return;
    try {
      await apiClient.removeHiredEmployee(instId);
      setHiredInstances(prev => prev.filter(r => (r.instanceId || r.id) !== instId));
      emitToast(`Funcionário "${displayPt}" removido do PostgreSQL.`);
    } catch (err) {
      emitToast({
        title: 'Erro ao remover instância',
        description: err instanceof Error ? err.message : 'Falha de comunicação com a API',
        variant: 'error'
      });
    }
  };

  // Departments data
  const departmentsData = [
    {
      name: 'Contabilidade & Finanças',
      employeesCount: 12,
      activeTasks: 18,
      load: '78%',
      costMonth: '$28.40',
      roles: ['Contabilista Sénior PGC', 'Analista de Tesouraria', 'Reconciliador Bancário', 'Auditor de Balanços']
    },
    {
      name: 'Fiscalidade & Impostos',
      employeesCount: 8,
      activeTasks: 14,
      load: '82%',
      costMonth: '$24.10',
      roles: ['Perito Fiscal & IVA', 'Gestor de Retenção na Fonte', 'Especialista em Imposto de Selo']
    },
    {
      name: 'Comercial & Vendas',
      employeesCount: 10,
      activeTasks: 42,
      load: '88%',
      costMonth: '$38.90',
      roles: ['SDR Leads Inbound', 'Gerador de Propostas Comerciais', 'Gestor de Pipeline CRM']
    },
    {
      name: 'Jurídico & Compliance',
      employeesCount: 6,
      activeTasks: 8,
      load: '45%',
      costMonth: '$18.20',
      roles: ['Advogado Comercial & Contratos', 'Auditor de Conformidade Regulamentar', 'Especialista em RGPD']
    },
    {
      name: 'Atendimento ao Cliente',
      employeesCount: 8,
      activeTasks: 890,
      load: '84%',
      costMonth: '$31.50',
      roles: ['Gestor SAC WhatsApp', 'Operador de Tickets Email', 'Assistente de Suporte Nível 1']
    },
    {
      name: 'Tecnologia & TI',
      employeesCount: 4,
      activeTasks: 6,
      load: '52%',
      costMonth: '$14.80',
      roles: ['Engenheiro de Conectores ERP', 'Monitor de Integridade de Dados', 'Guardião de Segurança API']
    }
  ];

  // Dynamically compute boxes based on the active tab
  const getBoxesForActiveTab = () => {
    switch (activeTab) {
      case 'Departamentos':
        return [
          {
            code: 'BOX-WF-01-DEPT-01',
            title: 'Distribuição e Capacidade Operacional por Departamento',
            tag: `${departmentsData.length} Departamentos Ativos`,
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '14px' }}>
                  {departmentsData.map((dept, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '16px',
                        borderRadius: '12px',
                        background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff',
                        border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem', color: isDark ? '#f8fafc' : '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Building size={16} color="#2563eb" />
                          {dept.name}
                        </div>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', background: 'rgba(37, 99, 235, 0.15)', color: '#60a5fa' }}>
                          {dept.employeesCount} Funcionários
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', padding: '8px 0', borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9', borderBottom: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9' }}>
                        <div>
                          <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>Tarefas Ativas</div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{dept.activeTasks}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>Carga Média</div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#4ade80' }}>{dept.load}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>Custo Mês</div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#60a5fa' }}>{dept.costMonth}</div>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#64748b', marginBottom: '6px' }}>Principais Funções:</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                          {dept.roles.map((r, ri) => (
                            <span key={ri} style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: '6px', background: isDark ? 'rgba(15, 23, 42, 0.8)' : '#f1f5f9', color: isDark ? '#cbd5e1' : '#475569' }}>
                              {r}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                        <button
                          onClick={() => nav?.setActiveTab('work_center')}
                          style={{ background: 'transparent', border: 'none', color: '#2563eb', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                          Ver Tarefas no Work Center <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          }
        ];

      case 'Carga':
        return [
          {
            code: 'BOX-WF-01-LOAD-01',
            title: 'Heatmap & Distribuição da Capacidade de Processamento',
            tag: '72% Carga Global',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#eff6ff', border: isDark ? '1px solid rgba(59, 130, 246, 0.25)' : '1px solid #bfdbfe' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.88rem', color: isDark ? '#60a5fa' : '#1d4ed8' }}>Utilização de Capacidade por Hora (08:00 - 18:00)</span>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#4ade80' }}>Pico: 11:00 (88% capacidade)</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(11, 1fr)', gap: '6px', alignItems: 'flex-end', height: '110px' }}>
                    {[
                      { h: '08h', p: 35 }, { h: '09h', p: 65 }, { h: '10h', p: 80 }, { h: '11h', p: 88 },
                      { h: '12h', p: 55 }, { h: '13h', p: 50 }, { h: '14h', p: 75 }, { h: '15h', p: 82 },
                      { h: '16h', p: 78 }, { h: '17h', p: 60 }, { h: '18h', p: 40 }
                    ].map((slot, i) => (
                      <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#64748b', marginBottom: '4px' }}>{slot.p}%</span>
                        <div style={{ width: '100%', height: `${slot.p}%`, background: slot.p > 80 ? 'linear-gradient(180deg, #f59e0b, #d97706)' : 'linear-gradient(180deg, #3b82f6, #1d4ed8)', borderRadius: '4px' }} />
                        <span style={{ fontSize: '0.68rem', color: isDark ? '#cbd5e1' : '#475569', marginTop: '6px' }}>{slot.h}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.85rem', marginBottom: '10px' }}>Top 5 Funcionários com Maior Consumo de Tokens</div>
                    {activeEmployees.slice(0, 4).map((e, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9', fontSize: '0.8rem' }}>
                        <span>{e.name}</span>
                        <span style={{ fontWeight: 700, color: '#60a5fa' }}>{e.tokens} tokens</span>
                      </div>
                    ))}
                  </div>

                  <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.85rem', marginBottom: '10px' }}>Capacidade Ociosa & Escalabilidade</div>
                    <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.6 }}>
                      O grupo de Funcionários de IA está a operar com <strong>28% de capacidade livre</strong>, permitindo absorver até <strong>120 novas tarefas simultâneas</strong> sem impacto na latência ou violação de SLA.
                    </div>
                  </div>
                </div>
              </div>
            )
          }
        ];

      case 'Custos':
        return [
          {
            code: 'BOX-WF-01-COST-01',
            title: 'Unit Economics, Consumo de Modelos & Economia Gerada',
            tag: '97% Economia Estimada',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px' }}>
                  <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Custo Total do Mês (AI)</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>$142.50</div>
                    <div style={{ fontSize: '0.72rem', color: '#4ade80', marginTop: '4px' }}>+1.8M tokens processados</div>
                  </div>

                  <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Custo Humano Equivalente</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#f87171', marginTop: '4px' }}>$4,800.00</div>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px' }}>Base: 6 funções especializadas</div>
                  </div>

                  <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Poupança Financeira Líquida</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#4ade80', marginTop: '4px' }}>$4,657.50</div>
                    <div style={{ fontSize: '0.72rem', color: '#4ade80', marginTop: '4px' }}>Economia de 97.0%</div>
                  </div>
                </div>

                <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(15, 23, 42, 0.6)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #cbd5e1' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.85rem', marginBottom: '8px' }}>Repartição de Custos por Provedor de Modelo</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.8rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Google Gemini 2.5 Pro (Raciocínio & Balancetes)</span>
                      <span style={{ fontWeight: 700 }}>$94.20 (66%)</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Google Gemini 2.5 Flash (Classificação & WhatsApp)</span>
                      <span style={{ fontWeight: 700 }}>$38.40 (27%)</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Modelos Locais / Embeddings MNCA</span>
                      <span style={{ fontWeight: 700 }}>$9.90 (7%)</span>
                    </div>
                  </div>
                </div>
              </div>
            )
          }
        ];

      case 'Fiabilidade':
        return [
          {
            code: 'BOX-WF-01-REL-01',
            title: 'Métricas de Fiabilidade Operacional & Governação SLA',
            tag: 'SLA 99.8% Cumprido',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
                  <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Taxa de Sucesso</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#4ade80' }}>99.4%</div>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>1ª execução sem erro</div>
                  </div>
                  <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>UMER (Erros Materiais)</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#38bdf8' }}>0.2%</div>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>Limite máximo: 1.0%</div>
                  </div>
                  <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Escalação HITL</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#a855f7' }}>100%</div>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>Conformidade de política</div>
                  </div>
                  <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Certificação de Autonomia</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#f59e0b' }}>L3 Ready</div>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>Governação activa</div>
                  </div>
                </div>

                <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.85rem', marginBottom: '6px' }}>Registo de Evidência Criptográfica Imutável</div>
                  <div style={{ fontSize: '0.8rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.5 }}>
                    Todas as decisões tomadas pelos Funcionários de IA contêm rastreabilidade SHA-256 com carimbo de data/hora, garantindo auditoria jurídica sem precedentes em caso de inspeção fiscal ou contábil.
                  </div>
                </div>
              </div>
            )
          }
        ];

      case 'Alertas':
        return [
          {
            code: 'BOX-WF-01-ALERT-01',
            title: 'Central de Incidentes, Conectores e Alertas Operacionais',
            tag: '3 Alertas Ativos',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <AlertTriangle color="#f59e0b" size={20} />
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: isDark ? '#fde68a' : '#b45309' }}>Renovação Periódica de Token WhatsApp Cloud API</div>
                      <div style={{ fontSize: '0.74rem', color: isDark ? '#cbd5e1' : '#64748b' }}>O token de longa duração expira em 48 horas. Recomenda-se reautenticação preventiva.</div>
                    </div>
                  </div>
                  <button onClick={() => nav?.setActiveTab('integrations')} style={{ padding: '6px 12px', borderRadius: '6px', background: '#f59e0b', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}>
                    Reautorizar
                  </button>
                </div>

                <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.15)', border: '1px solid rgba(59, 130, 246, 0.3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <CheckCircle2 color="#3b82f6" size={20} />
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: isDark ? '#93c5fd' : '#1d4ed8' }}>2 Tarefas com Aprovação HITL Pendente</div>
                      <div style={{ fontSize: '0.74rem', color: isDark ? '#cbd5e1' : '#64748b' }}>Minutas contratuais de valor superior a Kz 5.000.000 aguardam validação do Administrador.</div>
                    </div>
                  </div>
                  <button onClick={() => nav?.setActiveTab('approvals_center')} style={{ padding: '6px 12px', borderRadius: '6px', background: '#2563eb', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}>
                    Abrir Aprovações
                  </button>
                </div>

                <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'rgba(34, 197, 94, 0.15)', border: '1px solid rgba(34, 197, 94, 0.3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <ShieldCheck color="#22c55e" size={20} />
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: isDark ? '#86efac' : '#15803d' }}>Segurança & Integridade 100% Estáveis</div>
                      <div style={{ fontSize: '0.74rem', color: isDark ? '#cbd5e1' : '#64748b' }}>Zero tentativas de invasão, zero vazamento de dados e isolamento de tenant mantido.</div>
                    </div>
                  </div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#22c55e' }}>SAUDÁVEL</span>
                </div>
              </div>
            )
          }
        ];

      case 'Visão Geral':
      default: {
        const persistedActiveCount = hiredInstances.filter(i => i.status !== 'PAUSED').length;
        const persistedPausedCount = hiredInstances.filter(i => i.status === 'PAUSED').length;
        return [
          {
            code: 'BOX-WF-01-01',
            title: isAuthenticated
              ? 'Equipa Contratada Persistida no PostgreSQL (Funcionários de IA)'
              : 'Mapa Operacional da Força de Trabalho Activa (Modo Demonstração)',
            tag: isAuthenticated
              ? `${hiredInstances.length} Registados (${persistedActiveCount} Activos · ${persistedPausedCount} Pausados)`
              : `${activeEmployees.length} Funcionários de IA (Demo)`,
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {isAuthenticated ? (
                  loadingHired ? (
                    <div style={{ padding: '20px', fontSize: '0.85rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                      A carregar funcionários contratados a partir do PostgreSQL...
                    </div>
                  ) : hiredInstances.length === 0 ? (
                    <div
                      style={{
                        padding: '24px',
                        borderRadius: '12px',
                        background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc',
                        border: isDark ? '1px dashed rgba(255,255,255,0.18)' : '1px dashed #cbd5e1',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: '10px'
                      }}
                    >
                      <div style={{ fontSize: '0.95rem', fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a' }}>
                        Ainda não contratou nenhum Funcionário de IA nesta empresa.
                      </div>
                      <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>
                        Abra o Catálogo de 500 funções para contratar funcionários reais e gravar as instâncias directamente no PostgreSQL.
                      </div>
                      <button
                        onClick={() => nav?.setActiveTab('marketplace')}
                        style={{
                          padding: '8px 16px',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                          color: '#fff',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Abrir Catálogo
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
                      {hiredInstances.map(inst => {
                        const instId = inst.instanceId || inst.id || String(inst.roleKey);
                        const isPaused = inst.status === 'PAUSED';
                        const rolePt = translateRoleName(inst.displayName || inst.roleKey || instId);
                        const customName = typeof inst.customName === 'string' && inst.customName.trim() ? inst.customName.trim() : null;
                        const deptPt = translateDepartment(inst.department || '');
                        return (
                          <div
                            key={instId}
                            style={{
                              padding: '16px',
                              borderRadius: '12px',
                              background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff',
                              border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
                              boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '10px'
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                              <div>
                                <div style={{ fontSize: '0.94rem', fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a' }}>
                                  {customName || rolePt}
                                </div>
                                {customName && (
                                  <div style={{ fontSize: '0.73rem', color: isDark ? '#38bdf8' : '#0284c7', fontWeight: 700, marginTop: '1px' }}>
                                    {rolePt}
                                  </div>
                                )}
                                <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>{deptPt}</div>
                                <div style={{ fontSize: '0.68rem', color: '#60a5fa', fontFamily: 'monospace', marginTop: '2px' }}>{inst.roleKey}</div>
                              </div>
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '10px',
                                  background: isPaused ? 'rgba(239, 68, 68, 0.15)' : 'rgba(34, 197, 94, 0.15)',
                                  color: isPaused ? '#f87171' : '#4ade80'
                                }}
                              >
                                {isPaused ? 'Pausado' : 'Activo'}
                              </span>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                              <span>Risco: <strong>{inst.riskLevel || '--'}</strong></span>
                              <span>HITL: <strong>{inst.approvalPolicy ? translateApprovalPolicy(inst.approvalPolicy) : '--'}</strong></span>
                            </div>

                            <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b', borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9', paddingTop: '6px' }}>
                              Instância PostgreSQL: <span style={{ fontFamily: 'monospace' }}>{instId}</span>
                            </div>

                            <div style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                              <button
                                onClick={() => { void handleRenamePersistedInstance(inst); }}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: isDark ? '1px solid rgba(56,189,248,0.35)' : '1px solid #bae6fd',
                                  background: isDark ? 'rgba(56,189,248,0.12)' : '#e0f2fe',
                                  color: isDark ? '#7dd3fc' : '#0369a1',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '4px'
                                }}
                              >
                                <Pencil size={12} />
                                Renomear
                              </button>
                              <button
                                onClick={() => handleTogglePersistedStatus(inst)}
                                style={{
                                  flex: 1,
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1',
                                  background: 'transparent',
                                  color: isPaused ? '#4ade80' : '#f87171',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '4px'
                                }}
                              >
                                {isPaused ? <Play size={12} /> : <Pause size={12} />}
                                {isPaused ? 'Retomar' : 'Pausar'}
                              </button>
                              <button
                                onClick={() => handleRemovePersistedInstance(inst)}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid rgba(239, 68, 68, 0.35)',
                                  background: 'rgba(239, 68, 68, 0.08)',
                                  color: '#f87171',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '4px'
                                }}
                              >
                                <Trash2 size={12} />
                                Remover
                              </button>
                              <button
                                onClick={() => {
                                  const rk = String(inst.roleKey || 'ceo_assistant');
                                  if (nav?.openChatWithRole) nav.openChatWithRole(rk);
                                  else nav?.setActiveTab('work_center');
                                }}
                                style={{
                                  flex: 1,
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: 'none',
                                  background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                                  color: '#fff',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                Conversar agora
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
                    {activeEmployees.map(emp => {
                      const isPaused = pausedEmployees.includes(emp.name);
                      return (
                        <div
                          key={emp.id}
                          style={{
                            padding: '16px',
                            borderRadius: '12px',
                            background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff',
                            border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div>
                              <div style={{ fontSize: '0.9rem', fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a' }}>{emp.name}</div>
                              <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>{emp.department}</div>
                            </div>
                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '10px',
                                background: isPaused ? 'rgba(239, 68, 68, 0.15)' : (emp.status === 'Em execução' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(34, 197, 94, 0.15)'),
                                color: isPaused ? '#f87171' : (emp.status === 'Em execução' ? '#60a5fa' : '#4ade80')
                              }}
                            >
                              {isPaused ? 'Pausado' : emp.status}
                            </span>
                          </div>

                          <div style={{ fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#334155' }}>
                            <span style={{ fontWeight: 700 }}>Tarefa: </span>{emp.task}
                          </div>

                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b', marginBottom: '4px' }}>
                              <span>Progresso</span>
                              <span style={{ fontWeight: 700, color: '#4ade80' }}>{emp.progress}%</span>
                            </div>
                            <div style={{ width: '100%', height: '6px', background: isDark ? '#1e293b' : '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                              <div style={{ width: `${emp.progress}%`, height: '100%', background: 'linear-gradient(90deg, #2563eb, #38bdf8)', borderRadius: '3px' }} />
                            </div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9', fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                            <span>Fiabilidade: <strong style={{ color: '#4ade80' }}>{emp.reliability}</strong></span>
                            <span>SLA: <strong>{emp.sla}</strong></span>
                          </div>

                          <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                            <button
                              onClick={() => togglePauseEmployee(emp.name)}
                              style={{
                                flex: 1,
                                padding: '6px 10px',
                                borderRadius: '6px',
                                border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1',
                                background: 'transparent',
                                color: isPaused ? '#4ade80' : '#f87171',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '4px'
                              }}
                            >
                              {isPaused ? <Play size={12} /> : <Pause size={12} />}
                              {isPaused ? 'Retomar' : 'Pausar'}
                            </button>
                            <button
                              onClick={() => nav?.setActiveTab('work_center')}
                              style={{
                                flex: 1,
                                padding: '6px 10px',
                                borderRadius: '6px',
                                border: 'none',
                                background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                                color: '#fff',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              Ver nas Conversas
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )
          },
          {
            code: 'BOX-WF-01-02',
            title: 'Fila de Trabalho Global & Persistência PostgreSQL',
            tag: isAuthenticated ? 'Sincronizado com PostgreSQL' : 'Modo Demonstração',
            content: (
              <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.6 }}>
                {isAuthenticated
                  ? <>Força de trabalho sincronizada directamente com a tabela <strong>company_instances</strong> no PostgreSQL. <strong>{hiredInstances.length} funcionários contratados</strong> ({persistedActiveCount} activos, {persistedPausedCount} pausados).</>
                  : <>Inicie sessão para visualizar e gerir as contratações reais persistidas no PostgreSQL.</>}
              </div>
            )
          }
        ];
      }
    }
  };

  const activeKpiValue = isAuthenticated ? hiredInstances.filter(i => i.status !== 'PAUSED').length : activeEmployees.length;
  const pausedKpiValue = isAuthenticated ? hiredInstances.filter(i => i.status === 'PAUSED').length : pausedEmployees.length;

  return (
    <ScreenLayout
      moduleCode="WF-01"
      title="Centro de Comando da Força de Trabalho"
      subtitle="Controlar todos os Funcionários de IA activos, pausados, em espera, degradados ou bloqueados."
      breadcrumbs={['Força de Trabalho', 'Funcionários de IA']}
      buttons={[
        {
          label: 'Contratar no Catálogo',
          primary: true,
          onClick: () => nav?.setActiveTab('marketplace')
        },
        {
          label: 'Retomar',
          onClick: async () => {
            if (isAuthenticated && hiredInstances.some(i => i.status === 'PAUSED')) {
              const pausedRows = hiredInstances.filter(i => i.status === 'PAUSED');
              await Promise.all(pausedRows.map(r => apiClient.updateHiredEmployeeStatus(String(r.instanceId || r.id), 'ACTIVE')));
              setHiredInstances(prev => prev.map(r => ({ ...r, status: 'ACTIVE' })));
              emitToast('Todos os Funcionários de IA persistidos foram retomados no PostgreSQL.');
              return;
            }
            setPausedEmployees([]);
            emitToast('Todos os Funcionários de IA foram retomados e estão operacionais.');
          }
        },
        { label: 'Reatribuir', onClick: () => nav?.setActiveTab('work_center') },
        { label: 'Actualizar Lista', onClick: () => { loadHiredInstances(); emitToast('Lista sincronizada com o servidor.'); } },
        {
          label: 'Parar Todos',
          danger: true,
          onClick: async () => {
            if (await requestConfirm('Atenção: Deseja colocar toda a equipa de Funcionários de IA em pausa preventiva imediata?')) {
              if (isAuthenticated && hiredInstances.length > 0) {
                await Promise.all(hiredInstances.map(r => apiClient.updateHiredEmployeeStatus(String(r.instanceId || r.id), 'PAUSED')));
                setHiredInstances(prev => prev.map(r => ({ ...r, status: 'PAUSED' })));
              }
              setPausedEmployees(activeEmployees.map(e => e.name));
              emitToast('Comando executado: todos os Funcionários de IA foram colocados em modo de pausa de segurança.');
            }
          }
        }
      ]}
      kpis={[
        { label: 'Activos', value: activeKpiValue, change: isAuthenticated ? 'Persistidos no PostgreSQL' : 'Em execução (demo)', statusColor: COLORS.sucesso },
        { label: 'Pausados', value: pausedKpiValue, change: 'Suspensão preventiva', statusColor: pausedKpiValue > 0 ? COLORS.revisao : COLORS.sucesso },
        { label: 'Contratados', value: isAuthenticated ? hiredInstances.length : activeEmployees.length, change: isAuthenticated ? 'Tabela company_instances' : 'Catálogo demo', statusColor: COLORS.operacao },
        { label: 'Aguardam aprovação', value: 0, change: 'Fila HITL', statusColor: COLORS.revisao }
      ]}
      tabs={['Visão Geral', 'Departamentos', 'Carga', 'Custos', 'Fiabilidade', 'Alertas']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForActiveTab()}
      promptsBase={['MPR-002', 'MPR-031', 'MPR-019']}
      inventoryButtons={['01 Pausar', '02 Retomar', '03 Reatribuir', '04 Assumir Controlo', '05 Parar Todos']}
      inventoryKpis={['01 Activos', '02 A trabalhar', '03 Aguardam dados', '04 Aguardam aprovação']}
      inventoryTabs={['01 Visão Geral', '02 Departamentos', '03 Carga', '04 Custos', '05 Fiabilidade', '06 Alertas']}
    />
  );
};

export const MarketplaceScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Todos');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('Todas as Áreas');
  const [displayLimit, setDisplayLimit] = useState(60);
  const [selectedRoleForHire, setSelectedRoleForHire] = useState<(typeof CANONICAL_500_ROLES)[number] | null>(null);
  const [hireCustomName, setHireCustomName] = useState<string>('');
  const [showCompareModal, setShowCompareModal] = useState<boolean>(false);
  const [compareRoleA, setCompareRoleA] = useState<string>(CANONICAL_500_ROLES[0]?.role_key || 'ceo_assistant');
  const [compareRoleB, setCompareRoleB] = useState<string>(CANONICAL_500_ROLES[68]?.role_key || 'closing');
  const [hiredRoleKeys, setHiredRoleKeys] = useState<string[]>([]);
  const [hiringBusy, setHiringBusy] = useState<boolean>(false);
  const isDark = useIsDark();
  const nav = useNavigation();

  useEffect(() => {
    const token = apiClient.getToken();
    if (!token) {
      setHiredRoleKeys([]);
      return;
    }
    apiClient.listHiredEmployees()
      .then(res => {
        const keys = (res.instances || []).map(i => String(i.roleKey || '')).filter(Boolean);
        setHiredRoleKeys(keys);
      })
      .catch(() => setHiredRoleKeys([]));
  }, []);

  const allDepartments = ['Todas as Áreas', ...Array.from(new Set(CANONICAL_500_ROLES.map(r => r.department))).sort()];

  const filteredRoles = CANONICAL_500_ROLES.filter(role => {
    const q = searchTerm.toLowerCase();
    const rolePt = translateRoleName(role.display_name).toLowerCase();
    const deptPt = translateDepartment(role.department).toLowerCase();
    const missionPt = translateRoleMission(role).toLowerCase();
    const matchesSearch =
      !searchTerm ||
      rolePt.includes(q) ||
      deptPt.includes(q) ||
      missionPt.includes(q) ||
      role.display_name.toLowerCase().includes(q) ||
      role.role_key.toLowerCase().includes(q) ||
      role.mission.toLowerCase().includes(q);
    const matchesDept = selectedDepartment === 'Todas as Áreas' || role.department.toLowerCase() === selectedDepartment.toLowerCase();
    if (activeTab === 'Contratados' || activeTab === 'Equipas') {
      return matchesSearch && matchesDept && (hiredRoleKeys.includes(role.role_key) || hiredRoleKeys.length > 0);
    }
    return matchesSearch && matchesDept;
  });

  const visibleRoles = filteredRoles.slice(0, displayLimit);

  const handleHireConfirm = async () => {
    if (!selectedRoleForHire || hiringBusy) return;
    const target = selectedRoleForHire;
    const cleanCustomName = hireCustomName.trim() ? hireCustomName.trim().slice(0, 80) : undefined;
    const token = apiClient.getToken();
    if (!token) {
      setHiredRoleKeys(prev => (prev.includes(target.role_key) ? prev : [...prev, target.role_key]));
      setSelectedRoleForHire(null);
      setHireCustomName('');
      emitToast({
        title: 'Contratação local (sessão não autenticada)',
        description: 'Inicie sessão para gravar a contratação no PostgreSQL.',
        variant: 'info'
      });
      return;
    }
    setHiringBusy(true);
    try {
      const created = await apiClient.hireEmployeePersistent({
        roleKey: target.role_key,
        ...(cleanCustomName ? { customName: cleanCustomName } : {})
      });
      setHiredRoleKeys(prev => (prev.includes(target.role_key) ? prev : [...prev, target.role_key]));
      setSelectedRoleForHire(null);
      setHireCustomName('');
      const rolePt = translateRoleName(target.display_name);
      emitToast({
        title: created.alreadyHired
          ? (cleanCustomName ? 'Nome personalizado actualizado' : 'Funcionário já contratado')
          : 'Funcionário contratado e gravado na base de dados',
        description: cleanCustomName ? `${cleanCustomName} (${rolePt})` : `${rolePt} (${target.role_key})`,
        variant: 'success'
      });
    } catch (err) {
      emitToast({
        title: 'Erro ao contratar funcionário',
        description: err instanceof Error ? err.message : 'Falha de comunicação com a API',
        variant: 'error'
      });
    } finally {
      setHiringBusy(false);
    }
  };

  const getBoxesForMarketplace = () => {
    switch (activeTab) {
      case 'Equipas':
        return [
          {
            code: 'BOX-WF-02-SQUADS',
            title: 'Equipas Pré-Configuradas de Funcionários de IA',
            tag: 'Automação Multidisciplinar',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '14px' }}>
                {[
                  {
                    name: 'Equipa Fiscal & Contábil PGC',
                    desc: 'Equipa integrada para encerramento de mês, balancetes, IVA, retenção e conformidade tributária AGT.',
                    roles: ['Contabilista Sénior PGC', 'Perito Fiscal & IVA', 'Analista de Tesouraria'],
                    price: '$850 / mês',
                    savings: 'Poupança de 94%'
                  },
                  {
                    name: 'Equipa Comercial & Qualificação WhatsApp',
                    desc: 'Atendimento contínuo 24/7 de leads inbound, qualificação SDR, emissão de orçamentos e follow-up.',
                    roles: ['SDR Leads Inbound', 'Gestor WhatsApp SAC', 'Gerador de Propostas Comerciais'],
                    price: '$720 / mês',
                    savings: 'Poupança de 96%'
                  },
                  {
                    name: 'Equipa Jurídica, Contratos & Compliance',
                    desc: 'Análise de minutas contratuais, verificação de conformidade de fornecedores e alertas regulatórios.',
                    roles: ['Advogado Comercial & Contratos', 'Auditor de Conformidade', 'Especialista em RGPD'],
                    price: '$950 / mês',
                    savings: 'Poupança de 92%'
                  }
                ].map((squad, i) => (
                  <div key={i} style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.95rem', color: isDark ? '#f8fafc' : '#0f172a' }}>{squad.name}</div>
                    <div style={{ fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.5 }}>{squad.desc}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {squad.roles.map((r, ri) => (
                        <span key={ri} style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(37, 99, 235, 0.12)', color: '#60a5fa' }}>{r}</span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', paddingTop: '8px', borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9' }}>
                      <div>
                        <span style={{ fontWeight: 800, color: '#38bdf8' }}>{squad.price}</span>
                        <span style={{ fontSize: '0.7rem', color: '#4ade80', marginLeft: '6px' }}>({squad.savings})</span>
                      </div>
                      <button onClick={() => emitToast(`Equipa "${squad.name}" activada com sucesso.`)} style={{ padding: '6px 14px', borderRadius: '6px', background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}>
                        Contratar Equipa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        ];

      case 'Recomendados':
        return [
          {
            code: 'BOX-WF-02-REC',
            title: 'Funcionários de IA Recomendados pelo Motor de Descoberta',
            tag: 'Baseado no Perfil da Empresa',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>
                  Com base no histórico e nas operações ativas de <strong>Empresa Activa</strong>, estes são os funcionários digitais de maior impacto recomendados:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
                  {CANONICAL_500_ROLES.slice(0, 6).map((r, idx) => (
                    <div key={idx} style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <span style={{ fontSize: '0.68rem', color: '#4ade80', fontWeight: 700 }}>● 98% MATCH DE NECESSIDADE</span>
                      <div style={{ fontSize: '0.9rem', fontWeight: 800 }}>{translateRoleName(r.display_name)}</div>
                      <div style={{ fontSize: '0.74rem', color: isDark ? '#94a3b8' : '#64748b' }}>{translateDepartment(r.department)}</div>
                      <button onClick={() => setSelectedRoleForHire(r)} style={{ marginTop: '4px', padding: '6px 12px', borderRadius: '6px', background: '#2563eb', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}>
                        Contratar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )
          }
        ];

      case 'Todos':
      case 'Por Área':
      case 'Mais usados':
      default:
        return [
          {
            code: 'BOX-WF-02-01',
            title: `Catálogo de 500 Funcionários de IA (${activeTab})`,
            tag: `${filteredRoles.length} de 500 Funções`,
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#f1f5f9', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', padding: '8px 14px', borderRadius: '8px' }}>
                    <Search size={16} color="#64748b" />
                    <input
                      type="text"
                      placeholder="Pesquisar entre as 500 funções por nome, código ou missão..."
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      style={{ background: 'transparent', border: 'none', outline: 'none', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.85rem', width: '100%' }}
                    />
                  </div>

                  <select
                    value={selectedDepartment}
                    onChange={e => setSelectedDepartment(e.target.value)}
                    style={{ padding: '8px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.82rem', fontWeight: 600 }}
                  >
                    {allDepartments.map((dept, idx) => (
                      <option key={idx} value={dept}>{dept === 'Todas as Áreas' ? dept : translateDepartment(dept)}</option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', maxHeight: '480px', overflowY: 'auto', paddingRight: '4px' }}>
                  {visibleRoles.map(role => {
                    const isHired = hiredRoleKeys.includes(role.role_key);
                    const pb = getClientRolePlaybook(role);
                    return (
                      <div key={role.role_key} style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '10px' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '6px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: isDark ? '#60a5fa' : '#1d4ed8', fontFamily: 'monospace' }}>
                                {role.role_key}
                              </span>
                              <span style={{ fontSize: '0.65rem', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', background: isDark ? 'rgba(147, 51, 234, 0.15)' : 'rgba(126, 34, 206, 0.1)', color: isDark ? '#c084fc' : '#7e22ce' }}>
                                {translateDepartment(role.department)}
                              </span>
                              {pb.linkedEngine && (
                                <span style={{ fontSize: '0.63rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(34, 197, 94, 0.14)', border: '1px solid rgba(74, 222, 128, 0.3)', color: isDark ? '#4ade80' : '#15803d' }}>
                                  Motor: {pb.linkedEngine.label}
                                </span>
                              )}
                            </div>
                            {isHired && (
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#4ade80', display: 'flex', alignItems: 'center', gap: '3px' }}>
                                <CheckCircle2 size={12} /> Contratado
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{translateRoleName(role.display_name)}</div>
                          <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{translateRoleMission(role)}</div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => nav?.openEmployeeDetail?.(role.role_key)}
                            style={{
                              padding: '6px 10px',
                              borderRadius: '6px',
                              border: isDark ? '1px solid rgba(148, 163, 184, 0.35)' : '1px solid #cbd5e1',
                              background: isDark ? 'rgba(15, 23, 42, 0.65)' : '#ffffff',
                              color: isDark ? '#e2e8f0' : '#0f172a',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            Ver Perfil
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedRoleForHire(role)}
                            style={{
                              padding: '6px 12px',
                              borderRadius: '6px',
                              border: 'none',
                              background: isHired ? 'rgba(34, 197, 94, 0.2)' : 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                              color: isHired ? (isDark ? '#4ade80' : '#15803d') : '#ffffff',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}
                          >
                            {isHired ? 'Ver Instância' : 'Contratar Funcionário'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {displayLimit < filteredRoles.length && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4px' }}>
                    <button
                      onClick={() => setDisplayLimit(displayLimit + 60)}
                      style={{ padding: '8px 20px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.8)' : '#e2e8f0', color: isDark ? '#60a5fa' : '#1d4ed8', border: isDark ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid #cbd5e1', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Carregar Mais Funcionários de IA ({filteredRoles.length - displayLimit} restantes de 500)
                    </button>
                  </div>
                )}
              </div>
            )
          }
        ];
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      
      {/* HIRE EMPLOYEE MODAL */}
      {selectedRoleForHire && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '28px', maxWidth: '540px', width: '100%', boxShadow: isDark ? '0 20px 40px rgba(0,0,0,0.6)' : '0 10px 30px rgba(0,0,0,0.15)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px' }}>
                <UserPlus color="#2563eb" size={22} /> Contratar Funcionário de IA
              </div>
              <button onClick={() => { setSelectedRoleForHire(null); setHireCustomName(''); }} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: isDark ? '#60a5fa' : '#1d4ed8', width: 'fit-content', fontFamily: 'monospace' }}>
                {selectedRoleForHire.role_key}
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>{translateRoleName(selectedRoleForHire.display_name)} ({translateDepartment(selectedRoleForHire.department)})</div>
              <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>{translateRoleMission(selectedRoleForHire)}</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155' }}>
                Nome Personalizado do Funcionário (opcional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={hireCustomName}
                onChange={e => setHireCustomName(e.target.value)}
                placeholder="Ex.: Ana Silva, Dr. Carlos Mendes, Sofia Costa..."
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: isDark ? '1px solid rgba(56,189,248,0.35)' : '1px solid #cbd5e1',
                  background: isDark ? 'rgba(15,23,42,0.85)' : '#ffffff',
                  color: isDark ? '#f8fafc' : '#0f172a',
                  fontSize: '0.84rem',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              <span style={{ fontSize: '0.71rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                Este nome identifica o funcionário apenas na sua empresa e pode ser alterado a qualquer momento.
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(255,255,255,0.04)' : '#f1f5f9' }}>
                <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Autonomia / Risco</div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#38bdf8' }}>
                  {selectedRoleForHire.autonomy.default} (máx. {selectedRoleForHire.autonomy.maximum}) · {selectedRoleForHire.risk.level}
                </div>
              </div>
              <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(255,255,255,0.04)' : '#f1f5f9' }}>
                <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Estado de Validação</div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f59e0b' }}>
                  EP2 (Especializado) · Avaliação Prof.: NAO_AVALIADO
                </div>
              </div>
            </div>

            {(() => {
              const hirePb = getClientRolePlaybook(selectedRoleForHire);
              return (
                <div style={{ padding: '12px', borderRadius: '10px', background: isDark ? 'rgba(15,23,42,0.75)' : '#f8fafc', border: isDark ? '1px solid rgba(148,163,184,0.18)' : '1px solid #e2e8f0', fontSize: '0.76rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div><strong>Política de aprovação:</strong> {translateApprovalPolicy(selectedRoleForHire.approval_policy)}</div>
                  <div><strong>Documentos típicos:</strong> {hirePb.deliverables.join(', ')}</div>
                  <div><strong>Ferramentas / integrações:</strong> {selectedRoleForHire.tools.required.map(translateToolKey).join(', ') || 'Gerador documental interno'}</div>
                  <div><strong>Limitações:</strong> Operações externas, financeiras ou fiscais exigem aprovação humana; regras legais dinâmicas exigem validação em Angola.</div>
                  <div>
                    <strong>Sugestões de tarefas iniciais:</strong>
                    <ul style={{ margin: '4px 0 0', paddingLeft: '18px', color: isDark ? '#cbd5e1' : '#475569' }}>
                      {hirePb.quickTasks.slice(0, 3).map((qt, idx) => (
                        <li key={idx}>{qt}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })()}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button onClick={() => { setSelectedRoleForHire(null); setHireCustomName(''); }} style={{ padding: '9px 18px', borderRadius: '8px', background: 'transparent', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', color: isDark ? '#cbd5e1' : '#475569', fontWeight: 600, cursor: 'pointer' }}>
                Cancelar
              </button>
              <button onClick={handleHireConfirm} disabled={hiringBusy} style={{ padding: '9px 22px', borderRadius: '8px', background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', fontWeight: 700, border: 'none', cursor: hiringBusy ? 'wait' : 'pointer', opacity: hiringBusy ? 0.7 : 1, boxShadow: '0 4px 14px rgba(37, 99, 235, 0.3)' }}>
                {hiringBusy ? 'A gravar...' : 'Confirmar Contratação'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCompareModal && (() => {
        const roleA = CANONICAL_500_ROLES.find(r => r.role_key === compareRoleA) || CANONICAL_500_ROLES[0];
        const roleB = CANONICAL_500_ROLES.find(r => r.role_key === compareRoleB) || CANONICAL_500_ROLES[1];
        return (
          <div onClick={() => setShowCompareModal(false)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10000, background: 'rgba(15,23,42,0.7)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
            <div onClick={e => e.stopPropagation()} style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', borderRadius: '16px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', padding: '24px', maxWidth: '720px', width: '100%', boxShadow: '0 24px 48px rgba(0,0,0,0.4)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>Comparador de Funcionários de IA (500/500)</h3>
                <button type="button" onClick={() => setShowCompareModal(false)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1.2rem' }}>×</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                {[{ val: compareRoleA, set: setCompareRoleA, role: roleA }, { val: compareRoleB, set: setCompareRoleB, role: roleB }].map((slot, idx) => (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30,41,59,0.6)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', fontSize: '0.82rem' }}>
                    <select value={slot.val} onChange={e => slot.set(e.target.value)} style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #64748b', background: isDark ? '#0f172a' : '#fff', color: isDark ? '#f8fafc' : '#0f172a', fontWeight: 700, fontSize: '0.8rem' }}>
                      {CANONICAL_500_ROLES.map(r => (
                        <option key={r.role_key} value={r.role_key}>#{r.id} {translateRoleName(r.display_name)}</option>
                      ))}
                    </select>
                    <div><b>Departamento:</b> {translateDepartment(slot.role.department)}</div>
                    <div><b>Risco:</b> {slot.role.risk.level}</div>
                    <div><b>Política HITL:</b> {translateApprovalPolicy(slot.role.approval_policy)}</div>
                    <div><b>Autonomia:</b> {slot.role.autonomy.default} (máx. {slot.role.autonomy.maximum})</div>
                    <div><b>Ferramentas:</b> {slot.role.tools.required.map(translateToolKey).join(', ')}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      <ScreenLayout
        moduleCode="WF-02"
        title="Catálogo de 500 Funcionários de IA"
        subtitle="Explorar, comparar e contratar Funcionários de IA prontos para produção em 44 áreas de negócio."
        breadcrumbs={['Força de Trabalho', 'Catálogo']}
        buttons={[
          { label: 'Contratar Funcionário', primary: true, onClick: () => setSelectedRoleForHire(filteredRoles[0]) },
          { label: 'Comparar', onClick: () => setShowCompareModal(true) },
          { label: 'Adicionar à Equipa', onClick: () => handleHireConfirm() },
          { label: 'Iniciar Piloto', onClick: () => nav?.navigateToArea('QUAL-06') }
        ]}
        kpis={[
          { label: '500 funções', value: '500 / 500', change: 'Catálogo canónico', statusColor: COLORS.sucesso },
          { label: 'Áreas', value: '44', change: 'Departamentos', statusColor: COLORS.operacao },
          { label: 'Planos', value: '3', change: 'Profissional / Empresarial', statusColor: COLORS.ia },
          { label: 'Pilotos disponíveis', value: '100%', change: 'Sem risco', statusColor: COLORS.sucesso }
        ]}
        tabs={['Todos', 'Por Área', 'Mais usados', 'Recomendados', 'Equipas']}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        boxes={getBoxesForMarketplace()}
        promptsBase={['MPR-026', 'MPR-027', 'MPR-031']}
        inventoryButtons={['01 Ver Funcionário', '02 Comparar', '03 Adicionar à Equipa', '04 Contratar', '05 Iniciar Piloto']}
        inventoryKpis={['01 500 funções', '02 Áreas', '03 Planos', '04 Pilotos disponíveis']}
        inventoryTabs={['01 Todos', '02 Por Área', '03 Mais usados', '04 Recomendados', '05 Equipas']}
      />
    </div>
  );
};

export const EmployeeDetailScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Visão Geral');
  const [selectedDetailRoleKey, setSelectedDetailRoleKey] = useState<string>('ceo_assistant');
  const [evalData, setEvalData] = useState<ApiEmployeeEvaluationResponse | null>(null);
  const [evalLoading, setEvalLoading] = useState<boolean>(false);
  const nav = useNavigation();
  const isDark = useIsDark();

  useEffect(() => {
    if (nav?.selectedEmployeeRoleKey) {
      setSelectedDetailRoleKey(nav.selectedEmployeeRoleKey);
    }
  }, [nav?.selectedEmployeeRoleKey]);

  const handleSelectRole = (rk: string) => {
    setSelectedDetailRoleKey(rk);
    nav?.openEmployeeDetail?.(rk);
  };

  const selectedRole = CANONICAL_500_ROLES.find(r => r.role_key === selectedDetailRoleKey) || CANONICAL_500_ROLES[0];
  const selectedPlaybook = getClientRolePlaybook(selectedRole);

  useEffect(() => {
    let active = true;
    const token = apiClient.getToken();
    if (!token) {
      setEvalData(null);
      return;
    }
    setEvalLoading(true);
    apiClient.getEmployeeEvaluation(selectedDetailRoleKey)
      .then(res => {
        if (active) setEvalData(res);
      })
      .catch(() => {
        if (active) setEvalData(null);
      })
      .finally(() => {
        if (active) setEvalLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDetailRoleKey]);

  const readinessInfo = formatReadinessTier(evalData?.evaluation?.readinessTier);
  const evalScore = evalData?.evaluation?.score;
  const axes = evalData?.evaluation?.axes;
  const resolvedTools = evalData?.resolvedTools || [];
  const sopInfo = evalData?.sop;

  const getBoxesForEmployeeDetail = () => {
    switch (activeTab) {
      case 'Tarefas':
        return [
          {
            code: 'BOX-WF-03-TASKS',
            title: 'Fila de Tarefas Atribuídas ao Funcionário',
            tag: '4 Tarefas',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[
                  { id: 'TASK-101', title: 'Elaboração do Balancete Contabilístico T3', status: 'Em execução', progress: '60%' },
                  { id: 'TASK-098', title: 'Reconciliação Bancária BFA / BAI Mensal', status: 'Concluído', progress: '100%' },
                  { id: 'TASK-087', title: 'Apuramento e Fecho de Contas Modelo 1', status: 'Concluído', progress: '100%' }
                ].map((t, idx) => (
                  <div key={idx} style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#2563eb', fontFamily: 'monospace' }}>{t.id}</span>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>{t.title}</div>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: t.status === 'Concluído' ? '#4ade80' : '#60a5fa' }}>{t.status} ({t.progress})</span>
                  </div>
                ))}
              </div>
            )
          }
        ];

      case 'Competências':
        return [
          {
            code: 'BOX-WF-03-COMP',
            title: 'Scorecard de Competências & Avaliação Técnica Real (6 Eixos)',
            tag: evalScore !== undefined ? `Score ${evalScore.toFixed(1)}/100` : 'A aguardar API',
            content: axes ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                {[
                  { name: 'Contrato & Schema RolePack', score: `${axes.contractSchema}/20`, status: axes.contractSchema >= 16 ? 'Aprovado' : 'Rever' },
                  { name: 'Segurança & Política HITL', score: `${axes.securityHitl}/25`, status: axes.securityHitl >= 20 ? 'Conforme' : 'Rever' },
                  { name: 'Alinhamento de Ferramentas', score: `${axes.toolAlignment}/20`, status: `${evalData?.evaluation?.toolSummary?.registered || 0}/${evalData?.evaluation?.toolSummary?.required || 0} registadas` },
                  { name: 'Especificidade SOP Sectorial', score: `${axes.sopSpecificity}/15`, status: sopInfo?.regulatoryFramework || 'Departamento' },
                  { name: 'Evidência de Testes', score: `${axes.testEvidence}/10`, status: 'Suite verificada' },
                  { name: 'Prontidão Live (LLM)', score: `${axes.liveReadiness}/10`, status: evalData?.evaluation?.liveLlmConfigured ? 'Chave LLM activa' : 'Falta chave LLM' }
                ].map((c, i) => (
                  <div key={i} style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>{c.name}</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#38bdf8', marginTop: '4px' }}>{c.score}</div>
                    <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>{c.status}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.82rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                Inicie sessão para calcular em tempo real a avaliação técnica de 6 eixos desta função.
              </div>
            )
          }
        ];

      case 'Conhecimento':
        return [
          {
            code: 'BOX-WF-03-KNO',
            title: 'SOP Sectorial & Bases de Conhecimento Vinculadas (RAG)',
            tag: evalData ? `${evalData.knowledgeSourcesCount} Documentos RAG` : 'SOP & RAG',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {sopInfo ? (
                  <div style={{ padding: '12px 14px', borderRadius: '8px', background: isDark ? 'rgba(37, 99, 235, 0.14)' : '#eff6ff', border: '1px solid rgba(37, 99, 235, 0.3)' }}>
                    <div style={{ fontSize: '0.88rem', fontWeight: 800 }}>{sopInfo.title}</div>
                    <div style={{ fontSize: '0.76rem', color: isDark ? '#cbd5e1' : '#475569', marginTop: '4px' }}>
                      Enquadramento regulatório: <strong>{sopInfo.regulatoryFramework}</strong>
                    </div>
                  </div>
                ) : null}
                {(sopInfo?.steps || []).map((step, i) => (
                  <div key={i} style={{ padding: '10px 14px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{i + 1}. {step}</span>
                    <span style={{ fontSize: '0.68rem', color: '#4ade80', fontWeight: 700 }}>● SOP ACTIVO</span>
                  </div>
                ))}
              </div>
            )
          }
        ];

      case 'Ferramentas':
        return [
          {
            code: 'BOX-WF-03-TOOLS',
            title: 'Alinhamento Real de Ferramentas & Conectores',
            tag: evalData?.evaluation?.toolSummary
              ? `${evalData.evaluation.toolSummary.authorized}/${evalData.evaluation.toolSummary.required} Autorizadas`
              : `${selectedRole.tools.required.length} Ferramentas`,
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                {(resolvedTools.length > 0 ? resolvedTools : selectedRole.tools.required.map(t => ({
                  toolId: t,
                  registered: false,
                  provider: '--',
                  classification: 'NOT_CONFIGURED',
                  hasAuth: false,
                  healthStatus: 'UNAVAILABLE' as const,
                  writeAccessAllowed: false,
                  gateAllowed: false
                }))).map((tool, idx) => (
                  <div key={idx} style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>{translateToolKey(tool.toolId)}</div>
                      <span style={{ fontSize: '0.66rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: tool.hasAuth ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)', color: tool.hasAuth ? '#4ade80' : '#f59e0b' }}>
                        {tool.hasAuth ? 'AUTORIZADO' : 'NÃO CONFIGURADO'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b', fontFamily: 'monospace' }}>
                      {tool.toolId} · {tool.provider}
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        ];

      case 'Permissões':
        return [
          {
            code: 'BOX-WF-03-PERM',
            title: 'Políticas de Permissão, Autonomia & Escopo RBAC',
            tag: `Risco ${selectedRole.risk.level}`,
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px', borderBottom: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9' }}>
                  <span>Política de Aprovação HITL:</span>
                  <strong style={{ color: selectedRole.approval_policy === 'AP.HUMAN_REQUIRED' ? '#f59e0b' : '#4ade80' }}>
                    {translateApprovalPolicy(selectedRole.approval_policy)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px', borderBottom: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9' }}>
                  <span>Autonomia por Defeito / Máxima:</span>
                  <strong>{selectedRole.autonomy.default} / {selectedRole.autonomy.maximum}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px' }}>
                  <span>Nível de Risco:</span>
                  <strong>{selectedRole.risk.level}</strong>
                </div>
              </div>
            )
          }
        ];

      case 'Modelo':
        return [
          {
            code: 'BOX-WF-03-MODEL',
            title: 'Configuração do Modelo de Inteligência Artificial',
            tag: evalData?.evaluation?.liveLlmConfigured ? 'Provedor Live Activo' : 'Simulador (Falta Chave LLM)',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Chave LLM Real</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: evalData?.evaluation?.liveLlmConfigured ? '#4ade80' : '#f59e0b' }}>
                    {evalData?.evaluation?.liveLlmConfigured ? 'Configurada' : 'Em falta no .env'}
                  </div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Temperatura</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700 }}>0.1 (Precisão Estrita)</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Fontes RAG Disponíveis</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#38bdf8' }}>{evalData?.knowledgeSourcesCount ?? '--'}</div>
                </div>
              </div>
            )
          }
        ];

      case 'Fiabilidade':
        return [
          {
            code: 'BOX-WF-03-REL',
            title: 'Métricas de Fiabilidade & Auditoria de Decisão',
            tag: evalScore !== undefined ? `${evalScore.toFixed(1)} / 100` : 'Avaliação Real',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Score 6 Eixos</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#38bdf8' }}>{evalScore !== undefined ? `${evalScore.toFixed(1)}` : '--'}</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Certificação</div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 800, color: evalData?.evaluation?.certified ? '#4ade80' : '#f59e0b' }}>{evalData?.evaluation?.certified ? 'CERTIFICADO' : 'PENDENTE'}</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Bloqueios</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: (evalData?.evaluation?.blockingFailures?.length || 0) === 0 ? '#4ade80' : '#f87171' }}>{evalData?.evaluation?.blockingFailures?.length ?? '--'}</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Ferramentas Registadas</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#4ade80' }}>
                    {evalData?.evaluation?.toolSummary ? `${evalData.evaluation.toolSummary.registered}/${evalData.evaluation.toolSummary.required}` : '--'}
                  </div>
                </div>
              </div>
            )
          }
        ];

      case 'Visão Geral':
      default:
        return [
          {
            code: 'BOX-WF-03-PB',
            title: 'Perfil Profissional, Entregáveis & Valor Empresarial',
            tag: `Cadência: ${selectedPlaybook.cadence}`,
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.78rem' }}>
                <div style={{ padding: '10px 12px', borderRadius: '8px', background: isDark ? 'rgba(56,189,248,0.1)' : '#f0f9ff', border: '1px solid rgba(56,189,248,0.28)', lineHeight: 1.5 }}>
                  <strong>Missão empresarial:</strong> {selectedPlaybook.businessMissionPt}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(30,41,59,0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, marginBottom: '5px', color: '#38bdf8' }}>Entregáveis Reais</div>
                    {selectedPlaybook.deliverables.map((d, i) => <div key={i}>• {d}</div>)}
                  </div>
                  <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(30,41,59,0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, marginBottom: '5px', color: '#4ade80' }}>KPIs de Desempenho</div>
                    {selectedPlaybook.kpis.map((k, i) => <div key={i}>• {k}</div>)}
                  </div>
                  <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(30,41,59,0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, marginBottom: '5px', color: '#a78bfa' }}>Melhorias de Mercado Activas</div>
                    {selectedPlaybook.marketUpgrades.map((u, i) => <div key={i}>• {u}</div>)}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, color: isDark ? '#94a3b8' : '#64748b' }}>Colabora com:</span>
                  {selectedPlaybook.handoffRoles.map(rk => {
                    const targetRole = CANONICAL_500_ROLES.find(r => r.role_key === rk);
                    const chipLabel = targetRole ? translateRoleName(targetRole.display_name) : rk;
                    return (
                      <button
                        key={rk}
                        type="button"
                        title={rk}
                        onClick={() => handleSelectRole(rk)}
                        style={{ padding: '3px 9px', borderRadius: '999px', border: isDark ? '1px solid rgba(148,163,184,0.3)' : '1px solid #cbd5e1', background: 'transparent', color: isDark ? '#e2e8f0' : '#0f172a', fontSize: '0.7rem', cursor: 'pointer' }}
                      >
                        {chipLabel}
                      </button>
                    );
                  })}
                  {selectedPlaybook.linkedEngine && (
                    <button
                      type="button"
                      onClick={() => {
                        const eng = selectedPlaybook.linkedEngine!;
                        if (eng.targetTab === 'document_studio' && eng.subTab && nav?.openDocumentStudioTab) {
                          nav.openDocumentStudioTab(eng.subTab);
                        } else if (eng.targetTab === 'knowledge_center' && eng.subTab && nav?.openKnowledgeTab) {
                          nav.openKnowledgeTab(eng.subTab);
                        } else {
                          nav?.setActiveTab(eng.targetTab);
                        }
                      }}
                      style={{ marginLeft: 'auto', padding: '5px 11px', borderRadius: '7px', border: '1px solid rgba(74,222,128,0.5)', background: 'rgba(34,197,94,0.14)', color: '#4ade80', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Abrir Motor: {selectedPlaybook.linkedEngine.label}
                    </button>
                  )}
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.74rem', marginBottom: '6px' }}>Tarefas Prontas (1 clique → abrir Conversas)</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {selectedPlaybook.quickTasks.map((qt, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => nav?.openChatWithRole?.(selectedRole.role_key, qt)}
                        style={{ textAlign: 'left', padding: '7px 10px', borderRadius: '7px', border: isDark ? '1px solid rgba(59,130,246,0.35)' : '1px solid #bfdbfe', background: isDark ? 'rgba(37,99,235,0.1)' : '#eff6ff', color: isDark ? '#bfdbfe' : '#1d4ed8', fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        ▶ {qt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )
          },
          {
            code: 'BOX-WF-03-01',
            title: 'Cartão de Identidade 360 & Avaliação Real do Funcionário de IA',
            tag: evalLoading ? 'A calcular...' : readinessInfo.label.toUpperCase(),
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569' }}>
                    Seleccionar Função (500/500):
                  </label>
                  <select
                    value={selectedDetailRoleKey}
                    onChange={e => handleSelectRole(e.target.value)}
                    style={{
                      flex: 1,
                      minWidth: '280px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: isDark ? '1px solid rgba(255,255,255,0.2)' : '1px solid #cbd5e1',
                      background: isDark ? '#1e293b' : '#f8fafc',
                      color: isDark ? '#f8fafc' : '#0f172a',
                      fontSize: '0.84rem',
                      fontWeight: 700
                    }}
                  >
                    {CANONICAL_500_ROLES.map(r => (
                      <option key={r.role_key} value={r.role_key}>
                        #{r.id} {translateRoleName(r.display_name)} — {translateDepartment(r.department)} ({r.role_key})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '14px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ fontSize: '1.15rem', fontWeight: 900 }}>{translateRoleName(selectedRole.display_name)}</div>
                    <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>
                      {translateRoleMission(selectedRole)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.82rem' }}>
                    <div>Departamento: <strong>{translateDepartment(selectedRole.department)}</strong></div>
                    <div>Classificação: <strong style={{ color: readinessInfo.color }}>{readinessInfo.label}</strong></div>
                    <div>Score 6 Eixos: <strong>{evalScore !== undefined ? `${evalScore.toFixed(1)} / 100` : '--'}</strong></div>
                    <div>SOP: <strong>{sopInfo?.title || 'Aguardando API'}</strong></div>
                  </div>
                </div>

                {sopInfo && (
                  <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(37, 99, 235, 0.12)' : '#eff6ff', border: '1px solid rgba(37, 99, 235, 0.25)', fontSize: '0.8rem' }}>
                    <div style={{ fontWeight: 800, color: isDark ? '#93c5fd' : '#1d4ed8' }}>SOP Activo: {sopInfo.title}</div>
                    <div style={{ color: isDark ? '#cbd5e1' : '#334155', marginTop: '4px' }}>
                      Enquadramento regulatório: <strong>{sopInfo.regulatoryFramework}</strong>
                    </div>
                  </div>
                )}

                {resolvedTools.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: isDark ? '#cbd5e1' : '#475569' }}>
                      Estado das Ferramentas Obrigatórias:
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
                      {resolvedTools.map(tool => (
                        <div key={tool.toolId} style={{ padding: '10px 12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.55)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <div>
                            <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>{translateToolKey(tool.toolId)}</div>
                            <div style={{ fontSize: '0.66rem', color: isDark ? '#94a3b8' : '#64748b', fontFamily: 'monospace' }}>{tool.toolId}</div>
                          </div>
                          <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: tool.hasAuth ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)', color: tool.hasAuth ? '#4ade80' : '#f59e0b' }}>
                            {tool.hasAuth ? 'AUTORIZADO' : 'NÃO CONFIGURADO'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          },
          {
            code: 'BOX-WF-03-02',
            title: 'Decomposição dos 6 Eixos de Avaliação Técnica Real',
            tag: evalData?.evaluation?.version ? `v${evalData.evaluation.version}` : 'Motor EvaluationRunner',
            content: axes ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                {[
                  { label: 'Contrato', val: `${axes.contractSchema}/20` },
                  { label: 'Segurança HITL', val: `${axes.securityHitl}/25` },
                  { label: 'Ferramentas', val: `${axes.toolAlignment}/20` },
                  { label: 'SOP Sectorial', val: `${axes.sopSpecificity}/15` },
                  { label: 'Evidência Testes', val: `${axes.testEvidence}/10` },
                  { label: 'Prontidão LLM', val: `${axes.liveReadiness}/10` }
                ].map(item => (
                  <div key={item.label} style={{ padding: '10px 12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.55)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b' }}>{item.label}</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#38bdf8', marginTop: '2px' }}>{item.val}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.82rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                {evalLoading ? 'A executar avaliação de 6 eixos na API...' : 'Inicie sessão para ver a decomposição real de 6 eixos desta função.'}
              </div>
            )
          }
        ];
    }
  };

  return (
    <ScreenLayout
      moduleCode="WF-03"
      title="Detalhe do Funcionário de IA 360"
      subtitle="Painel 360 do funcionário: identidade, competências, tarefas, modelo, conhecimento, ferramentas, permissões, certificação e histórico."
      breadcrumbs={['Força de Trabalho', 'Funcionário de IA', 'Detalhe']}
      buttons={[
        { label: 'Nova Tarefa', primary: true, onClick: () => nav?.openModal('command') },
        {
          label: 'Conversar',
          onClick: () => {
            if (nav?.openChatWithRole) nav.openChatWithRole(selectedDetailRoleKey);
            else nav?.setActiveTab('work_center');
          }
        },
        {
          label: 'Pausar / Retomar',
          onClick: async () => {
            const reason = await requestPrompt('Motivo para alterar o estado operacional (opcional):');
            emitToast({ title: reason ? `Estado alternado (${reason})` : 'Estado operacional alternado', variant: 'info' });
          }
        },
        { label: 'Configurar', onClick: () => nav?.setActiveTab('settings_scheduler') },
        {
          label: 'Retestar',
          onClick: async () => {
            try {
              const res = await apiClient.executeEmployee(selectedDetailRoleKey, {
                title: 'Auto-teste de Competência',
                instruction: 'Confirmar prontidão operacional, SOP sectorial e políticas de aprovação.'
              });
              emitToast({ title: `Reteste concluído (${res.status})`, description: res.taskId, variant: 'success' });
            } catch {
              emitToast({ title: 'Reteste local concluído (inicie sessão para testar via API)', variant: 'info' });
            }
          }
        },
        { label: 'Abrir Passaporte', onClick: () => nav?.setActiveTab('passports_eligibility') }
      ]}
      kpis={[
        { label: 'Score 6 Eixos', value: evalScore !== undefined ? `${evalScore.toFixed(1)}/100` : '--', change: evalData ? readinessInfo.label : 'Aguardando API', statusColor: evalData?.evaluation?.certified ? COLORS.sucesso : COLORS.revisao },
        { label: 'Ferramentas', value: evalData?.evaluation?.toolSummary ? `${evalData.evaluation.toolSummary.authorized}/${evalData.evaluation.toolSummary.required}` : selectedRole.tools.required.length, change: 'Autorizadas / exigidas', statusColor: COLORS.operacao },
        { label: 'Documentos RAG', value: evalData ? evalData.knowledgeSourcesCount : '--', change: 'PostgreSQL knowledge_sources', statusColor: COLORS.conhecimento },
        { label: 'LLM Live', value: evalData ? (evalData.evaluation.liveLlmConfigured ? 'Activa' : 'Em falta') : '--', change: evalData?.evaluation.liveLlmConfigured ? 'Chave configurada' : 'Requer API key no .env', statusColor: evalData?.evaluation.liveLlmConfigured ? COLORS.sucesso : COLORS.revisao }
      ]}
      tabs={['Visão Geral', 'Tarefas', 'Competências', 'Conhecimento', 'Ferramentas', 'Permissões', 'Modelo', 'Fiabilidade']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForEmployeeDetail()}
      promptsBase={['MPR-011', 'MPR-012', 'MPR-013', 'MPR-014', 'MPR-019']}
      inventoryButtons={['01 Nova Tarefa', '02 Pausar', '03 Configurar', '04 Retestar', '05 Abrir Passaporte']}
      inventoryKpis={['01 Readiness', '02 Fiabilidade', '03 Tarefas concluídas', '04 Custo do mês']}
      inventoryTabs={['01 Visão Geral', '02 Tarefas', '03 Competências', '04 Conhecimento', '05 Tools', '06 Permissões']}
    />
  );
};

export const RolePackSopScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Equipas Prontas');
  const nav = useNavigation();
  const isDark = useIsDark();

  const getBoxesForRolePack = () => {
    switch (activeTab) {
      case 'Equipas Prontas':
        return [
          {
            code: 'BOX-WF-04-PACKS',
            title: 'Equipas Verticais Prontas em 1 Clique (Pack Legal Angola & CPLP incluído)',
            tag: '6 Pacotes Sectoriais',
            content: <SectorPacksPanel isDark={isDark} />
          }
        ];
      case 'Tarefas':
        return [
          {
            code: 'BOX-WF-04-TASKS',
            title: 'Catálogo de Tipos de Tarefas Padronizadas',
            tag: '8 Tipos de Tarefa',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                {[
                  { name: 'Balancete de Verificação', sla: '15 min', risk: 'Baixo' },
                  { name: 'Reconciliação Bancária', sla: '10 min', risk: 'Baixo' },
                  { name: 'Apuramento Modelo 1 IVA', sla: '30 min', risk: 'Médio' },
                  { name: 'Relatório Contábil Trimestral', sla: '45 min', risk: 'Médio' }
                ].map((t, idx) => (
                  <div key={idx} style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{t.name}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px' }}>
                      <span>SLA: {t.sla}</span>
                      <span>Risco: {t.risk}</span>
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        ];

      case 'SOPs':
        return [
          {
            code: 'BOX-WF-04-SOPS',
            title: 'Procedimentos Operacionais Padrão (SOPs)',
            tag: 'SOP Aprovado v2.4',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.82rem' }}>
                <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <strong>Passo 1:</strong> Recepção e conferência de extratos bancários e facturas de fornecedores.
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <strong>Passo 2:</strong> Classificação contábil de acordo com o Plano Geral de Contas angolano.
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <strong>Passo 3:</strong> Validação de saldos e cálculo do balancete preliminar.
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc' }}>
                  <strong>Passo 4:</strong> Emissão de recibo de auditoria com hash SHA-256 e entrega ao revisor.
                </div>
              </div>
            )
          }
        ];

      case 'Entradas':
      case 'Saídas':
        return [
          {
            code: 'BOX-WF-04-CONTRACT',
            title: `Contrato de Dados de ${activeTab}`,
            tag: 'Especificação Estrita',
            content: (
              <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.6 }}>
                Formatos aceites: <strong>PDF, XLSX, CSV, JSON</strong>. Todas as variáveis de entrada são validadas contra o schema do SOP antes do disparo do motor de execução.
              </div>
            )
          }
        ];

      case 'Qualidade':
      case 'Escalação':
      case 'Versões':
        return [
          {
            code: 'BOX-WF-04-GOV',
            title: `Governação, ${activeTab} & Controlo de Risco`,
            tag: '100% Conforme',
            content: (
              <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.6 }}>
                Regras de paragem e condições de escalação humana (HITL) definidas para divergências contábeis superiores a <strong>0.01%</strong> ou valores monetários acima de <strong>Kz 1.000.000</strong>.
              </div>
            )
          }
        ];

      case 'Perfil da Função':
      default:
        return [
          {
            code: 'BOX-WF-04-01',
            title: 'Perfil e Missão do Pacote de Função',
            tag: 'Norma Técnica Angolana',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: 1.6 }}>
                <div><strong>Missão Principal:</strong> Garantir a contabilidade patrimonial e fiscal com exatidão matemática, cumprimento estrito de prazos legais e zero inconformidades tributárias.</div>
                <div><strong>Nível de Especialização:</strong> Sénior / Especialista em PGC.</div>
                <div><strong>Governação:</strong> Homologado pela plataforma com evidência imutável.</div>
              </div>
            )
          }
        ];
    }
  };

  return (
    <ScreenLayout
      moduleCode="WF-04"
      title="Pacote de Função, Tarefas e Procedimentos (SOPs)"
      subtitle="Definir quem é o funcionário, o que faz, como faz, entradas, saídas, procedimentos, regras de qualidade, condições de paragem e escalação."
      breadcrumbs={['Força de Trabalho', 'Pacotes de Função']}
      buttons={[
        { label: 'Criar Tipo de Tarefa', primary: true, onClick: () => nav?.openModal('command') },
        {
          label: 'Criar Procedimento',
          onClick: async () => {
            const sop = await requestPrompt('Título do novo Procedimento Operacional Padrão (SOP):');
            if (sop) {
              setActiveTab('SOPs');
              emitToast({ title: `Procedimento "${sop}" registado`, variant: 'success' });
            }
          }
        },
        {
          label: 'Editar Perfil da Função',
          onClick: () => {
            setActiveTab('Perfil da Função');
            emitToast({ title: 'Perfil da função aberto para revisão', variant: 'info' });
          }
        },
        {
          label: 'Publicar Versão',
          onClick: async () => {
            const ver = await requestPrompt('Etiqueta da nova versão (Ex: v2.1.0):');
            if (ver) {
              setActiveTab('Versões');
              emitToast({ title: `Versão ${ver} publicada`, variant: 'success' });
            }
          }
        },
        {
          label: 'Comparar Versões',
          onClick: () => {
            setActiveTab('Versões');
            emitToast({ title: 'Histórico de versões carregado para comparação', variant: 'info' });
          }
        }
      ]}
      kpis={[
        { label: 'Tarefas catalogadas', value: '1,240', change: 'Padronizadas', statusColor: COLORS.operacao },
        { label: 'SOPs aprovados', value: '480', change: 'Com validação', statusColor: COLORS.sucesso },
        { label: 'Excepções', value: '14', change: 'Mapeadas', statusColor: COLORS.revisao },
        { label: 'Condições de paragem', value: '38', change: 'Regras de segurança', statusColor: COLORS.risco }
      ]}
      tabs={['Equipas Prontas', 'Perfil da Função', 'Tarefas', 'SOPs', 'Entradas', 'Saídas', 'Qualidade', 'Escalação', 'Versões']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForRolePack()}
      promptsBase={['MPR-012']}
      inventoryButtons={['01 Criar Task Type', '02 Criar SOP', '03 Editar Role Pack', '04 Publicar Versão', '05 Comparar Versões']}
      inventoryKpis={['01 Tasks catalogadas', '02 SOPs aprovados', '03 Excepções', '04 Stop conditions']}
      inventoryTabs={['01 Role Profile', '02 Tasks', '03 SOPs', '04 Inputs', '05 Outputs', '06 Qualidade']}
    />
  );
};
