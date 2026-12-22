import React, { useEffect, useState } from 'react';
import { ScreenLayout, COLORS, useIsDark } from '../ui/DesignSystem';
import { useNavigation } from '../NavigationContext';
import { CANONICAL_500_ROLES } from '@ai-employee/rolepack';
import { translateRoleName, translateDepartment, translateRoleMission } from '../../lib/roleTranslations';
import { apiClient } from '../../lib/apiClient';
import { SectorPacksPanel } from '../ui/SectorPacksPanel';
import { Search, MessageSquare, TrendingUp, ShieldCheck, Layers, Eye, Globe, ArrowRight } from 'lucide-react';

const CANONICAL_44_AREAS = [
  { code: 'APP-01', name: 'Dashboard', cat: 'Início' },
  { code: 'APP-02', name: 'Estrutura Global', cat: 'Início' },
  { code: 'ORG-01', name: 'Empresas', cat: 'Empresas' },
  { code: 'ORG-02', name: 'Detalhe da Empresa', cat: 'Empresas' },
  { code: 'ORG-03', name: 'Configuração Inicial', cat: 'Empresas' },
  { code: 'WF-01', name: 'Meus Funcionários de IA', cat: 'Funcionários de IA' },
  { code: 'WF-02', name: 'Catálogo de Funcionários de IA', cat: 'Funcionários de IA' },
  { code: 'WF-03', name: 'Detalhe do Funcionário de IA', cat: 'Funcionários de IA' },
  { code: 'WF-04', name: 'Equipas e Perfis', cat: 'Funcionários de IA' },
  { code: 'TASK-01', name: 'Conversas e Central de Trabalho', cat: 'Trabalho' },
  { code: 'TASK-02', name: 'Tarefas', cat: 'Trabalho' },
  { code: 'TASK-03', name: 'Roteador de Execução e Modelos', cat: 'Trabalho' },
  { code: 'TASK-04', name: 'Verificação de Execução', cat: 'Trabalho' },
  { code: 'TASK-05', name: 'Comandos Remotos', cat: 'Trabalho' },
  { code: 'TASK-06', name: 'Resultados e Aprovações', cat: 'Trabalho' },
  { code: 'KNO-01', name: 'Biblioteca de Conhecimento', cat: 'Conhecimento' },
  { code: 'KNO-02', name: 'Adicionar Fonte de Conhecimento', cat: 'Conhecimento' },
  { code: 'KNO-03', name: 'Detalhe da Fonte de Conhecimento', cat: 'Conhecimento' },
  { code: 'KNO-04', name: 'Análise de Necessidade de Fonte', cat: 'Conhecimento' },
  { code: 'KNO-05', name: 'Conformidade de Conhecimento Autorizado', cat: 'Conhecimento' },
  { code: 'KNO-06', name: 'Passaportes e Elegibilidade', cat: 'Conhecimento' },
  { code: 'KNO-07', name: 'Monitorização Regulatória', cat: 'Conhecimento' },
  { code: 'KNO-08', name: 'Políticas da Empresa', cat: 'Conhecimento' },
  { code: 'QUAL-01', name: 'Formação e Competências', cat: 'Qualidade' },
  { code: 'QUAL-02', name: 'Fiabilidade e Medição de Erro', cat: 'Qualidade' },
  { code: 'QUAL-03', name: 'Revisão e Aceitação do Cliente', cat: 'Qualidade' },
  { code: 'QUAL-04', name: 'Certificação Profissional', cat: 'Qualidade' },
  { code: 'QUAL-05', name: 'Laboratório de Testes', cat: 'Qualidade' },
  { code: 'QUAL-06', name: 'Piloto Empresarial', cat: 'Qualidade' },
  { code: 'DOC-01', name: 'Estúdio de Documentos', cat: 'Documentos' },
  { code: 'DOC-02', name: 'Marca e Papel Timbrado', cat: 'Documentos' },
  { code: 'COM-01', name: 'Comunicações Omnicanal', cat: 'Comunicações' },
  { code: 'COM-02', name: 'WhatsApp Business', cat: 'Comunicações' },
  { code: 'COM-03', name: 'Inteligência de Email', cat: 'Comunicações' },
  { code: 'COM-04', name: 'Redes Sociais', cat: 'Comunicações' },
  { code: 'COM-05', name: 'Resumo Executivo Diário', cat: 'Comunicações' },
  { code: 'COMMERCE-01', name: 'Planos e Subscrições', cat: 'Comercial' },
  { code: 'COMMERCE-02', name: 'Facturação e Pagamentos', cat: 'Comercial' },
  { code: 'COMMERCE-03', name: 'Expansão e Descoberta', cat: 'Comercial' },
  { code: 'INT-01', name: 'Integrações e Conectores', cat: 'Plataforma' },
  { code: 'INT-02', name: 'Segurança e Permissões', cat: 'Plataforma' },
  { code: 'INT-03', name: 'Segurança e Auditoria', cat: 'Plataforma' },
  { code: 'INT-04', name: 'Configurações', cat: 'Plataforma' },
  { code: 'INT-05', name: 'Catálogo de Prompts Mestres', cat: 'Plataforma' }
];

export const ExecutiveDashboardScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Resumo');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [liveStats, setLiveStats] = useState<{ hired: number; tasks: number; approvals: number; knowledge: number } | null>(null);
  const [roi, setRoi] = useState<{
    tasksTotal: number;
    tasksCompleted: number;
    liveGeminiTasks: number;
    hiredEmployees: number;
    pendingApprovals: number;
    activeRoutines: number;
    knowledgeSources: number;
    totalTokens: number;
    totalLlmCostUsd: number;
    totalLlmCostAoa: number;
    estimatedHumanHoursSaved: number;
    equivalentHumanCostUsd: number;
    equivalentHumanCostAoa: number;
    netSavingsUsd: number;
    netSavingsAoa: number;
    savingsPercent: number;
    roiMultiple: number;
    avgLatencyMs: number;
    topEmployees: Array<{ roleKey: string; displayName: string; department: string; tasks: number; hoursSaved: number; costUsd: number }>;
    topDepartments: Array<{ department: string; tasks: number; hoursSaved: number; costUsd: number }>;
    providerBreakdown: Array<{ provider: string; count: number; costUsd: number; tokens: number }>;
  } | null>(null);
  const isDark = useIsDark();
  const nav = useNavigation();

  const refreshDashboard = React.useCallback(() => {
    if (!apiClient.getToken()) return;
    Promise.all([
      apiClient.listHiredEmployees().catch(() => ({ count: 0 })),
      apiClient.listTasks().catch(() => ({ count: 0 })),
      apiClient.listApprovals().catch(() => ({ count: 0 })),
      apiClient.listKnowledgeSources().catch(() => ({ count: 0 })),
      apiClient.getRoiAnalytics().catch(() => null)
    ]).then(([h, t, a, k, roiData]) => {
      setLiveStats({
        hired: Number(h.count || 0),
        tasks: Number(t.count || 0),
        approvals: Number(a.count || 0),
        knowledge: Number(k.count || 0)
      });
      if (roiData) setRoi(roiData);
    });
  }, []);

  useEffect(() => {
    refreshDashboard();
  }, [refreshDashboard]);

  const filteredRoles = CANONICAL_500_ROLES.filter(r => {
    const q = employeeSearch.toLowerCase();
    return (
      !employeeSearch ||
      translateRoleName(r.display_name).toLowerCase().includes(q) ||
      translateDepartment(r.department).toLowerCase().includes(q) ||
      r.display_name.toLowerCase().includes(q) ||
      r.department.toLowerCase().includes(q) ||
      r.role_key.toLowerCase().includes(q)
    );
  });

  const getBoxesForActiveTab = () => {
    switch (activeTab) {
      case 'Equipa Digital':
        return [
          {
            code: 'BOX-APP-01-WF',
            title: 'Equipa Digital — Catálogo Integral dos 500 Funcionários de IA',
            tag: `${filteredRoles.length} Funções Disponíveis`,
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#f1f5f9', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', padding: '8px 14px', borderRadius: '8px', flex: 1 }}>
                    <Search size={15} color="#64748b" />
                    <input
                      type="text"
                      placeholder="Pesquisar entre os 500 Funcionários de IA por cargo, departamento ou sigla..."
                      value={employeeSearch}
                      onChange={e => setEmployeeSearch(e.target.value)}
                      style={{ background: 'transparent', border: 'none', outline: 'none', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', width: '100%' }}
                    />
                  </div>
                  <button
                    onClick={() => nav?.setActiveTab('marketplace')}
                    style={{ padding: '8px 16px', borderRadius: '8px', background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', fontWeight: 700, fontSize: '0.8rem', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    Ver Catálogo Completo
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px', maxHeight: '450px', overflowY: 'auto', paddingRight: '4px' }}>
                  {filteredRoles.slice(0, 48).map((role, idx) => (
                    <div
                      key={idx}
                      onClick={() => nav?.setActiveTab('marketplace')}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '8px',
                        background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc',
                        border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      title="Clique para abrir no Catálogo"
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: isDark ? '#60a5fa' : '#1d4ed8', fontFamily: 'monospace' }}>
                          {role.role_key}
                        </span>
                        <span style={{ fontSize: '0.65rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>{translateDepartment(role.department)}</span>
                      </div>
                      <div style={{ fontSize: '0.86rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{translateRoleName(role.display_name)}</div>
                      <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{translateRoleMission(role)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          }
        ];

      case 'Operações':
        return [
          {
            code: 'BOX-APP-01-OPS-01',
            title: 'Mapa Operacional das 44 Áreas de Negócio (Navegação Direta)',
            tag: '44 Áreas 100% Operacionais',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>
                  Clique em qualquer área para abrir diretamente o respectivo módulo de trabalho:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', maxHeight: '420px', overflowY: 'auto', paddingRight: '4px' }}>
                  {CANONICAL_44_AREAS.map((area, idx) => (
                    <div
                      key={idx}
                      onClick={() => nav?.navigateToArea(area.code)}
                      style={{
                        padding: '12px',
                        borderRadius: '8px',
                        background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc',
                        border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: isDark ? '#60a5fa' : '#1d4ed8', fontFamily: 'monospace' }}>
                          {area.code}
                        </span>
                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#4ade80' }}>● LIGADO</span>
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{area.name}</div>
                      <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b' }}>Módulo: {area.cat}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          },
          {
            code: 'BOX-APP-01-OPS-02',
            title: 'Throughput e Fila Global de Trabalho',
            tag: 'SLA 98% Cumprido',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(15, 23, 42, 0.5)' : '#eff6ff' }}>
                  <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Tarefas Concluídas Hoje</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#4ade80' }}>1,890</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(15, 23, 42, 0.5)' : '#eff6ff' }}>
                  <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Em Processamento</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#60a5fa' }}>18</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(15, 23, 42, 0.5)' : '#eff6ff' }}>
                  <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b' }}>Tempo Médio Resolução</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#a855f7' }}>42 seg</div>
                </div>
              </div>
            )
          }
        ];

      case 'Custos':
        return [
          {
            code: 'BOX-APP-01-COSTS',
            title: 'Dashboard de ROI, Economia Gerada & Unit Economics (Dados Reais PostgreSQL)',
            tag: roi ? `${roi.savingsPercent.toFixed(1)}% Poupança · ${roi.roiMultiple}x ROI` : 'Aguardando Sessão',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {!roi ? (
                  <div style={{ padding: '18px', borderRadius: '10px', border: isDark ? '1px dashed rgba(148,163,184,0.3)' : '1px dashed #cbd5e1', fontSize: '0.82rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                    Inicie sessão para calcular em tempo real o custo LLM (USD/AOA), horas humanas poupadas e retorno financeiro da sua equipa de IA.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
                      <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b' }}>Custo Real IA (Acumulado)</div>
                        <div style={{ fontSize: '1.38rem', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>${roi.totalLlmCostUsd.toFixed(4)}</div>
                        <div style={{ fontSize: '0.72rem', color: '#4ade80', marginTop: '4px' }}>{roi.totalLlmCostAoa.toLocaleString('pt-PT')} AOA · {roi.totalTokens.toLocaleString('pt-PT')} tokens</div>
                      </div>
                      <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b' }}>Horas Humanas Poupadas</div>
                        <div style={{ fontSize: '1.38rem', fontWeight: 900, color: '#a78bfa', marginTop: '4px' }}>{roi.estimatedHumanHoursSaved.toLocaleString('pt-PT')} h</div>
                        <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px' }}>Equiv. ${roi.equivalentHumanCostUsd.toLocaleString('pt-PT')} ({roi.tasksCompleted} entregas)</div>
                      </div>
                      <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b' }}>Economia Líquida Estimada</div>
                        <div style={{ fontSize: '1.38rem', fontWeight: 900, color: '#4ade80', marginTop: '4px' }}>${roi.netSavingsUsd.toLocaleString('pt-PT')}</div>
                        <div style={{ fontSize: '0.72rem', color: '#4ade80', marginTop: '4px' }}>{roi.netSavingsAoa.toLocaleString('pt-PT')} AOA ({roi.savingsPercent.toFixed(1)}% poupança)</div>
                      </div>
                      <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b' }}>Latência Média & Rotinas</div>
                        <div style={{ fontSize: '1.38rem', fontWeight: 900, color: '#fbbf24', marginTop: '4px' }}>{roi.avgLatencyMs ? `${(roi.avgLatencyMs / 1000).toFixed(1)} s` : '—'}</div>
                        <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px' }}>{roi.activeRoutines} rotinas activas · {roi.hiredEmployees} contratados</div>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
                      <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(15, 23, 42, 0.6)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #cbd5e1' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.84rem', marginBottom: '8px' }}>Top Funcionários por Entrega</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '0.78rem' }}>
                          {roi.topEmployees.length === 0 ? <span style={{ color: '#94a3b8' }}>Sem tarefas concluídas ainda.</span> : roi.topEmployees.map(e => (
                            <div key={e.roleKey} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                              <span>{translateRoleName(e.displayName)}</span>
                              <strong style={{ color: '#38bdf8' }}>{e.tasks} ({e.hoursSaved}h)</strong>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(15, 23, 42, 0.6)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #cbd5e1' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.84rem', marginBottom: '8px' }}>Consumo por Provedor LLM</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '0.78rem' }}>
                          {roi.providerBreakdown.length === 0 ? <span style={{ color: '#94a3b8' }}>Sem execuções registadas.</span> : roi.providerBreakdown.map(p => (
                            <div key={p.provider} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                              <span>{p.provider} ({p.count}x)</span>
                              <strong style={{ color: '#4ade80' }}>${p.costUsd.toFixed(4)}</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )
          }
        ];

      case 'Riscos':
        return [
          {
            code: 'BOX-APP-01-RISK-01',
            title: 'Matriz de Riscos, Governação & Controlo de Segurança',
            tag: 'Risco Global: BAIXO',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                  <div style={{ padding: '14px', borderRadius: '10px', background: 'rgba(34, 197, 94, 0.12)', border: '1px solid rgba(34, 197, 94, 0.3)' }}>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#86efac' : '#15803d', fontWeight: 700 }}>Risco Fiscal & Contábil</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#22c55e', marginTop: '4px' }}>0.2% UMER</div>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#cbd5e1' : '#475569', marginTop: '2px' }}>Zero autuações detectadas</div>
                  </div>

                  <div style={{ padding: '14px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#93c5fd' : '#1d4ed8', fontWeight: 700 }}>Risco de Autonomia</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#3b82f6', marginTop: '4px' }}>Nível 3 (Certificado)</div>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#cbd5e1' : '#475569', marginTop: '2px' }}>HITL activado para acções críticas</div>
                  </div>

                  <div style={{ padding: '14px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                    <div style={{ fontSize: '0.72rem', color: isDark ? '#fde68a' : '#b45309', fontWeight: 700 }}>Aprovações Pendentes</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#f59e0b', marginTop: '4px' }}>2 Itens na Fila</div>
                    <div style={{ fontSize: '0.68rem', color: isDark ? '#cbd5e1' : '#475569', marginTop: '2px' }}>Submissões fiscais de valor elevado</div>
                  </div>
                </div>

                <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>Protecção Criptográfica SHA-256 Imutável</div>
                    <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b' }}>68,500 recibos de evidência selados com carimbo de integridade temporal.</div>
                  </div>
                  <button
                    onClick={() => nav?.navigateToArea('INT-03')}
                    style={{ padding: '6px 14px', borderRadius: '6px', background: isDark ? 'rgba(59, 130, 246, 0.2)' : '#eff6ff', color: '#2563eb', border: '1px solid rgba(37, 99, 235, 0.3)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Ver Auditoria
                  </button>
                </div>
              </div>
            )
          }
        ];

      case 'Resumo':
      default:
        return [
          {
            code: 'BOX-APP-01-PACKS',
            title: 'Equipas Prontas por Sector — Activar em 1 Clique & Modo Demonstração (60s)',
            tag: 'Onboarding Rápido · Angola & CPLP',
            content: (
              <SectorPacksPanel
                isDark={isDark}
                onPackActivated={refreshDashboard}
                onDemoSeeded={() => {
                  refreshDashboard();
                  if (nav?.openDocumentStudioTab) {
                    nav.openDocumentStudioTab('Pré-visualização');
                  } else {
                    nav?.setActiveTab('document_studio');
                  }
                }}
              />
            )
          },
          {
            code: 'BOX-APP-01-GUIDE',
            title: 'Guia Rápido — Como Trabalhar em 3 Passos',
            tag: liveStats ? `${liveStats.hired} contratados · ${liveStats.tasks} tarefas` : 'Início Rápido',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                  {[
                    { step: '1', title: 'Escolha ou contrate um Funcionário', desc: 'Explore as 500 funções com missão, entregáveis e KPIs reais.', cta: 'Abrir Catálogo', onClick: () => nav?.setActiveTab('marketplace'), color: '#38bdf8' },
                    { step: '2', title: 'Atribua a tarefa em 1 clique', desc: 'Use Conversas com sugestões prontas, anexos (PDF/Excel/Word) ou Voz.', cta: 'Abrir Conversas', onClick: () => nav?.setActiveTab('work_center'), color: '#60a5fa' },
                    { step: '3', title: 'Visualize, altere e imprima', desc: 'Reveja o documento integral em papel A4 timbrado antes de imprimir ou exportar.', cta: 'Ver Documentos', onClick: () => nav?.openDocumentStudioTab ? nav.openDocumentStudioTab('Pré-visualização') : nav?.setActiveTab('document_studio'), color: '#4ade80' }
                  ].map(item => (
                    <div
                      key={item.step}
                      style={{
                        padding: '14px',
                        borderRadius: '10px',
                        background: isDark ? 'rgba(30, 41, 59, 0.55)' : '#f8fafc',
                        border: isDark ? '1px solid rgba(148,163,184,0.18)' : '1px solid #cbd5e1',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ width: '24px', height: '24px', borderRadius: '999px', background: `${item.color}22`, color: item.color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.78rem' }}>{item.step}</span>
                        <span style={{ fontWeight: 800, fontSize: '0.84rem' }}>{item.title}</span>
                      </div>
                      <div style={{ fontSize: '0.74rem', color: isDark ? '#94a3b8' : '#475569', lineHeight: 1.45 }}>{item.desc}</div>
                      <button
                        type="button"
                        onClick={item.onClick}
                        style={{ alignSelf: 'flex-start', marginTop: 'auto', display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', borderRadius: '7px', border: `1px solid ${item.color}55`, background: `${item.color}16`, color: item.color, fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        {item.cta} <ArrowRight size={12} />
                      </button>
                    </div>
                  ))}
                </div>

                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '10px' }}>O que pretende fazer hoje?</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                    {[
                      { icon: MessageSquare, color: '#38bdf8', title: 'Conversar com Funcionário', desc: 'Tarefas prontas, anexos, voz e PDF', onClick: () => nav?.setActiveTab('work_center') },
                      { icon: TrendingUp, color: '#4ade80', title: 'Estudo de Viabilidade (EVEF)', desc: 'VAL, TIR, Payback, DSCR e Excel', onClick: () => nav?.openDocumentStudioTab ? nav.openDocumentStudioTab('Viabilidade (EVEF)') : nav?.setActiveTab('document_studio') },
                      { icon: ShieldCheck, color: '#fbbf24', title: 'Validar AGT & INSS', desc: 'INSS 3%+8%, IRT e SAF-T (AO) XML', onClick: () => nav?.openDocumentStudioTab ? nav.openDocumentStudioTab('Fiscal AGT & INSS') : nav?.setActiveTab('document_studio') },
                      { icon: Layers, color: '#a78bfa', title: 'Engenharia, BOQ & CAD', desc: 'DXF/IFC, CPU/BDI, Gantt e Curva S', onClick: () => nav?.openDocumentStudioTab ? nav.openDocumentStudioTab('Engenharia & BOQ') : nav?.setActiveTab('document_studio') },
                      { icon: Eye, color: '#60a5fa', title: 'Visualizar & Imprimir', desc: 'Folha A4 timbrada, PDF real e v2+', onClick: () => nav?.openDocumentStudioTab ? nav.openDocumentStudioTab('Pré-visualização') : nav?.setActiveTab('document_studio') },
                      { icon: Globe, color: '#34d399', title: 'Monitor AGT / INSS / Leis', desc: 'Fontes públicas indexadas em KNO-01', onClick: () => nav?.openKnowledgeTab ? nav.openKnowledgeTab('Fontes') : nav?.setActiveTab('knowledge_center') }
                    ].map(sc => {
                      const Icon = sc.icon;
                      return (
                        <button
                          key={sc.title}
                          type="button"
                          onClick={sc.onClick}
                          style={{
                            textAlign: 'left',
                            padding: '12px',
                            borderRadius: '10px',
                            background: isDark ? 'rgba(15, 23, 42, 0.72)' : '#ffffff',
                            border: isDark ? '1px solid rgba(148,163,184,0.18)' : '1px solid #cbd5e1',
                            color: isDark ? '#f8fafc' : '#0f172a',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '10px'
                          }}
                        >
                          <Icon size={18} color={sc.color} style={{ flexShrink: 0, marginTop: '2px' }} />
                          <div>
                            <div style={{ fontSize: '0.8rem', fontWeight: 800 }}>{sc.title}</div>
                            <div style={{ fontSize: '0.7rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '2px' }}>{sc.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )
          },
          {
            code: 'BOX-APP-01-01',
            title: 'Mapa de Cobertura das Áreas Operacionais',
            tag: '44 Áreas de Negócio',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>
                  Todas as 44 áreas operacionais da plataforma estão activas e integradas:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', maxHeight: '260px', overflowY: 'auto', paddingRight: '4px' }}>
                  {CANONICAL_44_AREAS.map((area, idx) => (
                    <div
                      key={idx}
                      onClick={() => nav?.navigateToArea(area.code)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc',
                        border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      title={`Abrir área ${area.name}`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: isDark ? '#60a5fa' : '#1d4ed8' }}>
                          {area.cat}
                        </span>
                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#4ade80' }}>ACTIVO</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{area.name}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          },
          {
            code: 'BOX-APP-01-02',
            title: 'Resumo da Equipa Digital (500 Funcionários de IA)',
            tag: '500 Funções Disponíveis',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ fontSize: '0.82rem', color: isDark ? '#cbd5e1' : '#475569' }}>
                  Amostra das 500 funções preparadas para atribuição imediata:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '10px' }}>
                  {CANONICAL_500_ROLES.slice(0, 6).map((role, idx) => (
                    <div
                      key={idx}
                      onClick={() => nav?.setActiveTab('marketplace')}
                      style={{
                        padding: '12px',
                        borderRadius: '8px',
                        background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc',
                        border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      title="Ver no Catálogo"
                    >
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#60a5fa' : '#1d4ed8' }}>{translateDepartment(role.department)}</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{translateRoleName(role.display_name)}</div>
                      <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{translateRoleMission(role)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          }
        ];
    }
  };

  return (
    <ScreenLayout
      moduleCode="APP-01"
      title="Dashboard"
      subtitle="Visão executiva consolidada da força de trabalho digital, tarefas, aprovações, custos e alertas."
      breadcrumbs={['Início', 'Dashboard']}
      buttons={[
        { label: 'Novo Pedido', primary: true, onClick: () => nav?.openModal('command') },
        { label: 'Contratar Funcionário', onClick: () => nav?.setActiveTab('marketplace') },
        { label: 'Adicionar Conhecimento', onClick: () => nav?.setActiveTab('add_knowledge_wizard') },
        { label: 'Ver Aprovações', onClick: () => nav?.setActiveTab('approvals_center') },
        { label: 'Gerar Resumo', onClick: () => nav?.setActiveTab('daily_briefing') }
      ]}
      kpis={[
        { label: 'Funcionários de IA', value: roi ? `${roi.hiredEmployees} / 500` : '500 / 500', change: roi ? 'Contratados na empresa' : 'Catálogo Integral', statusColor: COLORS.sucesso },
        { label: 'Entregas concluídas', value: roi ? String(roi.tasksCompleted) : '—', change: roi ? `${roi.liveGeminiTasks} Gemini live` : 'Inicie sessão p/ dados reais', statusColor: COLORS.operacao },
        { label: 'Poupança estimada (ROI)', value: roi ? `$${roi.netSavingsUsd.toLocaleString('pt-PT')}` : '—', change: roi ? `${roi.estimatedHumanHoursSaved}h poupadas (${roi.savingsPercent}%)` : 'Ver aba Custos', statusColor: COLORS.sucesso },
        { label: 'Aprovações / Rotinas', value: roi ? `${roi.pendingApprovals} / ${roi.activeRoutines}` : (liveStats ? `${liveStats.approvals} / 0` : '—'), change: roi ? 'HITL pendentes / rotinas activas' : 'Controlo humano activo', statusColor: roi && roi.pendingApprovals > 0 ? COLORS.revisao : COLORS.sucesso }
      ]}
      tabs={['Resumo', 'Equipa Digital', 'Operações', 'Custos', 'Riscos']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForActiveTab()}
      promptsBase={['MPR-001', 'MPR-002', 'MPR-031', 'MPR-033']}
      inventoryButtons={['01 Novo Pedido', '02 Contratar Funcionário de IA', '03 Adicionar Conhecimento', '04 Ver Aprovações', '05 Gerar Briefing']}
      inventoryKpis={['01 Funcionários activos', '02 Tarefas hoje', '03 Aguardam aprovação', '04 Alertas críticos']}
      inventoryTabs={['01 Resumo', '02 Força de Trabalho', '03 Operações', '04 Custos', '05 Riscos']}
    />
  );
};

export const GlobalShellScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Navegação');
  const nav = useNavigation();
  const isDark = useIsDark();

  const getBoxesForShell = () => {
    switch (activeTab) {
      case 'Atalhos':
        return [
          {
            code: 'BOX-APP-02-ATALHOS',
            title: 'Atalhos de Teclado & Comandos Rápidos do Sistema',
            tag: 'Produtividade',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                {[
                  { keys: 'Ctrl + K', label: 'Pesquisa Global & Comandos' },
                  { keys: 'Ctrl + N', label: 'Novo Pedido / Tarefa' },
                  { keys: 'Ctrl + B', label: 'Resumo Executivo do Dia' },
                  { keys: 'Ctrl + E', label: 'Catálogo de Funcionários de IA' },
                  { keys: 'Ctrl + A', label: 'Centro de Aprovações HITL' },
                  { keys: 'Esc', label: 'Fechar Modal ou Painel' }
                ].map((s, idx) => (
                  <div key={idx} style={{ padding: '12px 14px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{s.label}</span>
                    <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', background: isDark ? '#1e293b' : '#e2e8f0', fontFamily: 'monospace', fontWeight: 700 }}>{s.keys}</span>
                  </div>
                ))}
              </div>
            )
          }
        ];

      case 'Favoritos':
        return [
          {
            code: 'BOX-APP-02-FAV',
            title: 'Áreas Favoritas & Acesso Rápido',
            tag: 'Personalizado',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                {[
                  { code: 'TASK-01', name: 'Conversas & Central de Trabalho', cat: 'Trabalho' },
                  { code: 'WF-01', name: 'Centro de Comando da Força de Trabalho', cat: 'Funcionários de IA' },
                  { code: 'COM-02', name: 'Operações WhatsApp Business', cat: 'Comunicações' },
                  { code: 'KNO-02', name: 'Assistente Adicionar Conhecimento', cat: 'Conhecimento' }
                ].map((f, idx) => (
                  <div key={idx} onClick={() => nav?.navigateToArea(f.code)} style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', cursor: 'pointer' }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#2563eb' }}>{f.cat}</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 700, marginTop: '2px' }}>{f.name}</div>
                  </div>
                ))}
              </div>
            )
          }
        ];

      case 'Navegação':
      default:
        return [
          {
            code: 'BOX-APP-02-NAV',
            title: 'Estrutura Completa de Navegação da Plataforma',
            tag: '44 Módulos',
            content: (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', maxHeight: '420px', overflowY: 'auto' }}>
                {CANONICAL_44_AREAS.map((a, idx) => (
                  <div key={idx} onClick={() => nav?.navigateToArea(a.code)} style={{ padding: '10px 12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', cursor: 'pointer' }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#60a5fa' }}>{a.code} — {a.cat}</div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{a.name}</div>
                  </div>
                ))}
              </div>
            )
          }
        ];
    }
  };

  return (
    <ScreenLayout
      moduleCode="APP-02"
      title="Estrutura Global da Aplicação"
      subtitle="Estrutura comum: navegação lateral, empresa seleccionada, pesquisa, atalhos rápidos, notificações e perfil."
      breadcrumbs={['Início', 'Estrutura Global']}
      buttons={[
        { label: 'Novo Pedido', primary: true, onClick: () => nav?.openModal('command') },
        { label: 'Pesquisar', onClick: () => (document.querySelector('header input') as HTMLInputElement)?.focus() },
        { label: 'Trocar Empresa', onClick: () => nav?.openModal('tenant') },
        { label: 'Notificações', onClick: () => nav?.openModal('alerts') },
        { label: 'Ajuda', onClick: () => nav?.openModal('help') }
      ]}
      kpis={[
        { label: 'Empresa actual', value: 'Empresa Activa', change: 'Empresa Principal', statusColor: COLORS.operacao },
        { label: 'Ambiente', value: 'PRIVADO', change: 'Activo', statusColor: COLORS.sucesso },
        { label: 'Modo de Operação', value: 'PRODUÇÃO', change: 'Execução Directa', statusColor: COLORS.sucesso },
        { label: 'Estado da plataforma', value: 'SAUDÁVEL', change: '99.9% Uptime', statusColor: COLORS.sucesso }
      ]}
      tabs={['Navegação', 'Atalhos', 'Favoritos']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForShell()}
      promptsBase={['MPR-001', 'MPR-009', 'MPR-010']}
      inventoryButtons={['01 Novo Pedido', '02 Pesquisar', '03 Trocar Empresa', '04 Notificações', '05 Ajuda']}
      inventoryKpis={['01 Empresa actual', '02 Ambiente', '03 Modo de Operação', '04 Estado da plataforma']}
      inventoryTabs={['01 Navegação', '02 Atalhos', '03 Favoritos']}
    />
  );
};
