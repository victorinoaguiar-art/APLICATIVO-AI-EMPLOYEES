'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  CheckCircle2,
  Cpu,
  Search,
  Activity,
  AlertTriangle,
  Lock,
  ShieldCheck,
  Award,
  X,
  ShoppingCart,
  Coins,
  Shield,
  Sun,
  Moon,
  Network,
  Database,
  Link as LinkIcon,
  Layers,
  CheckSquare,
  Zap,
  Sliders,
  Settings,
  FileCode,
  BookOpen,
  BarChart3,
  Sparkles,
  ChevronDown,
  Building,
  HelpCircle,
  Bell,
  SlidersHorizontal,
  MessageSquare,
  FlaskConical
} from 'lucide-react';
import { CANONICAL_500_ROLES } from '@ai-employee/rolepack';
import {
  apiClient,
  ApiHealthResponse,
  ApiUserProfile,
  ApiApprovalItem,
  ApiExecuteEmployeeResponse,
  ApiCompanyRecord,
  ApiSsoConfig
} from '../lib/apiClient';
import { translateRoleName, translateDepartment } from '../lib/roleTranslations';
import { emitToast } from '../components/ui/ToastContext';
import { NavigationContext, AREA_TO_TAB_MAP } from '../components/NavigationContext';

const ALL_44_SCREENS: ReadonlyArray<{ key: string; name: string; category: string }> = [
  { key: 'dashboard', name: 'Dashboard Executivo', category: 'Início' },
  { key: 'shell', name: 'Consola Global e Telemetria', category: 'Início' },
  { key: 'marketplace', name: 'Catálogo de Funcionários de IA (500)', category: 'Funcionários de IA' },
  { key: 'workforce_command', name: 'Meus Funcionários de IA', category: 'Funcionários de IA' },
  { key: 'employee_detail', name: 'Detalhe do Funcionário de IA', category: 'Funcionários de IA' },
  { key: 'role_packs', name: 'Equipas e Pacotes de Função', category: 'Funcionários de IA' },
  { key: 'work_center', name: 'Conversas', category: 'Trabalho' },
  { key: 'task_detail', name: 'Tarefas e Execuções', category: 'Trabalho' },
  { key: 'approvals_center', name: 'Centro de Aprovações (HITL)', category: 'Trabalho' },
  { key: 'knowledge_center', name: 'Biblioteca de Conhecimento', category: 'Conhecimento' },
  { key: 'source_explorer', name: 'Explorador de Fontes', category: 'Conhecimento' },
  { key: 'add_knowledge_wizard', name: 'Adicionar Conhecimento', category: 'Conhecimento' },
  { key: 'omnichannel', name: 'Central Omnicanal', category: 'Comunicações' },
  { key: 'whatsapp_operations', name: 'Operações WhatsApp', category: 'Comunicações' },
  { key: 'email_intelligence', name: 'Inteligência de Email', category: 'Comunicações' },
  { key: 'social_media', name: 'Redes Sociais', category: 'Comunicações' },
  { key: 'daily_briefing', name: 'Resumo Executivo Diário', category: 'Comunicações' },
  { key: 'integrations', name: 'Integrações e Conectores ERP', category: 'Plataforma' },
  { key: 'companies', name: 'Empresas e Organizações', category: 'Administração' },
  { key: 'company_detail', name: 'Detalhe 360 da Empresa', category: 'Administração' },
  { key: 'company_provisioning', name: 'Configuração Inicial (Assistente)', category: 'Administração' },
  { key: 'security_permissions', name: 'Utilizadores e Permissões', category: 'Administração' },
  { key: 'plans_subscriptions', name: 'Planos e Subscrições', category: 'Comercial' },
  { key: 'billing_payments', name: 'Facturação e Pagamentos', category: 'Comercial' },
  { key: 'discovery_expansion', name: 'Descoberta e Expansão', category: 'Comercial' },
  { key: 'audit_evidence', name: 'Segurança e Auditoria', category: 'Administração' },
  { key: 'settings_scheduler', name: 'Configurações e Agendador', category: 'Administração' },
  { key: 'runtime_router', name: 'Roteador de Modelos e Execução', category: 'Avançado' },
  { key: 'evidence_gate', name: 'Porta de Evidências', category: 'Avançado' },
  { key: 'remote_commands', name: 'Comandos Remotos e Fila Offline', category: 'Avançado' },
  { key: 'knowledge_necessity', name: 'Necessidade de Conhecimento', category: 'Avançado' },
  { key: 'mnca_500', name: 'Auditoria MNCA-500', category: 'Avançado' },
  { key: 'passports_eligibility', name: 'Passaportes e Elegibilidade', category: 'Avançado' },
  { key: 'regulatory_watch', name: 'Vigilância Regulatória', category: 'Avançado' },
  { key: 'client_policies', name: 'Políticas do Cliente (CPEAA)', category: 'Avançado' },
  { key: 'training_center', name: 'Formação e Competências', category: 'Qualidade' },
  { key: 'reliability_measurement', name: 'Fiabilidade e Taxa de Erro', category: 'Qualidade' },
  { key: 'client_acceptance', name: 'Aceitação e Revisão do Cliente', category: 'Qualidade' },
  { key: 'master_certification', name: 'Validação e Certificação Mestre', category: 'Qualidade' },
  { key: 'otctec_lab', name: 'Laboratório OTCTEC', category: 'Qualidade' },
  { key: 'enterprise_pilot', name: 'Piloto Empresarial', category: 'Qualidade' },
  { key: 'document_studio', name: 'Estúdio de Documentos', category: 'Documentos' },
  { key: 'brand_stationery', name: 'Marca e Papelaria', category: 'Documentos' },
  { key: 'master_prompt_registry', name: 'Registo de Prompts Mestre', category: 'Avançado' }
];

function getCompanyLabel(company: ApiCompanyRecord): string {
  return company.identification?.tradeName || company.identification?.legalName || company.companyId || company.id || 'Empresa';
}

function getUserInitials(userId: string | undefined): string {
  if (!userId) return 'OP';
  const clean = userId.split('@')[0] || userId;
  const parts = clean.split(/[._\-\s]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

// Imports of Design System and Screen Components
import {
  ExecutiveDashboardScreen,
  GlobalShellScreen
} from '../components/screens/OverviewScreens';

import {
  CompaniesTenantsScreen,
  CompanyDetail360Screen,
  ProvisioningWizardScreen
} from '../components/screens/OrganizationScreens';

import {
  WorkforceCommandCenterScreen,
  MarketplaceScreen,
  EmployeeDetailScreen,
  RolePackSopScreen
} from '../components/screens/WorkforceScreens';

import {
  WorkCenterScreen,
  TaskDetailScreen,
  RuntimeRouterScreen,
  EvidenceGateScreen,
  RemoteCommandsScreen,
  ApprovalsCenterScreen
} from '../components/screens/WorkScreens';

import {
  KnowledgeCenterScreen,
  AddKnowledgeWizardScreen,
  SourceExplorerScreen,
  KnowledgeNecessityScreen,
  Mnca500Screen,
  PassportsEligibilityScreen,
  RegulatoryWatchScreen,
  ClientPoliciesCpeaaScreen
} from '../components/screens/KnowledgeScreens';

import {
  TrainingCompetencyScreen,
  ReliabilityErrorScreen,
  ClientAcceptanceRevisionScreen,
  MasterValidationCertificationScreen,
  OperationalLabOtctecScreen,
  EnterprisePilotScreen
} from '../components/screens/QualityScreens';

import {
  DocumentStudioScreen,
  BrandStationeryScreen
} from '../components/screens/DocumentScreens';

import {
  OmnichannelScreen,
  WhatsappOperationsScreen,
  EmailIntelligenceScreen,
  SocialMediaOperationsScreen,
  DailyExecutiveBriefingScreen
} from '../components/screens/CommunicationScreens';

import {
  PlansSubscriptionsScreen,
  BillingPaymentsScreen,
  DiscoveryExpansionScreen
} from '../components/screens/CommerceScreens';

import {
  IntegrationsConnectorsScreen,
  SecurityPermissionsScreen,
  AuditEvidenceReceiptsScreen,
  SettingsSchedulerScreen,
  MasterPromptRegistryScreen
} from '../components/screens/PlatformScreens';
import { SecurityControlCenterPanel } from '../components/ui/SecurityControlCenterPanel';
import { DataBackupRecoveryPanel } from '../components/ui/DataBackupRecoveryPanel';
import { ProfessionalCompetencyCenterPanel } from '../components/ui/ProfessionalCompetencyCenterPanel';
import { MemoryLearningTrainingPanel } from '../components/ui/MemoryLearningTrainingPanel';
import { OrgChartAndTeamsPanel } from '../components/ui/OrgChartAndTeamsPanel';
import { EnterpriseOperationsPanel } from '../components/ui/EnterpriseOperationsPanel';
import { BusinessIntelligenceControlPanel } from '../components/ui/BusinessIntelligenceControlPanel';
import { IntegrationHubPanel } from '../components/ui/IntegrationHubPanel';
import { ProductStudioPanel } from '../components/ui/ProductStudioPanel';
import { DigitalCompanyCommercePanel } from '../components/ui/DigitalCompanyCommercePanel';

export default function PlatformMasterPage() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const mainContentRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mainContentRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);
  const [tenant, setTenant] = useState<string>('Empresa Activa');
  const [companies, setCompanies] = useState<ApiCompanyRecord[]>([]);
  const [ssoConfig, setSsoConfig] = useState<ApiSsoConfig | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTopModal, setActiveTopModal] = useState<string | null>(null);
  const [advancedMode, setAdvancedMode] = useState<boolean>(false);
  const [apiHealth, setApiHealth] = useState<ApiHealthResponse | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean>(false);
  const [apiBaseUrlLabel, setApiBaseUrlLabel] = useState<string>('');

  useEffect(() => {
    setApiBaseUrlLabel(apiClient.baseUrl);
  }, []);
  const [authUser, setAuthUser] = useState<ApiUserProfile | null>(null);
  const [authInput, setAuthInput] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'invite' | 'sso'>('login');
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authFullName, setAuthFullName] = useState<string>('');
  const [authCompanyName, setAuthCompanyName] = useState<string>('');
  const [authInviteCode, setAuthInviteCode] = useState<string>('');
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [whiteLabel, setWhiteLabel] = useState<{ brandName: string; tagline: string; primaryColor: string; accentColor: string } | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<ApiApprovalItem[]>([]);
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>(CANONICAL_500_ROLES[0]?.role_key || 'ceo_assistant');
  const [selectedChatRoleKey, setSelectedChatRoleKey] = useState<string>(CANONICAL_500_ROLES[0]?.role_key || 'ceo_assistant');
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [pendingDocumentSubTab, setPendingDocumentSubTab] = useState<string | null>(null);
  const [pendingKnowledgeSubTab, setPendingKnowledgeSubTab] = useState<string | null>(null);
  const [commandInstruction, setCommandInstruction] = useState<string>('');
  const [commandSubmitting, setCommandSubmitting] = useState<boolean>(false);
  const [commandResult, setCommandResult] = useState<ApiExecuteEmployeeResponse | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);

  const [expandedNav, setExpandedNav] = useState<Record<string, boolean>>({
    mod_inicio: true,
    mod_employees: true,
    mod_trabalho: true,
    mod_documentos: true,
    mod_conhecimento: true,
    mod_comunicacoes: true,
    mod_administracao: true,
    mod_avancado: false
  });

  useEffect(() => {
    document.body.className = isDark ? 'theme-dark' : 'theme-light';
  }, [isDark]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTopModal(prev => (prev === 'palette' ? null : 'palette'));
      } else if (e.key === 'Escape') {
        setActiveTopModal(prev => (prev === 'palette' ? null : prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    let active = true;
    const loadAuthenticatedContext = () => {
      if (!apiClient.getToken()) return;
      apiClient.getMe().then(u => active && setAuthUser(u)).catch(() => active && setAuthUser(null));
      apiClient.listApprovals().then(r => active && setPendingApprovals(r.approvals || [])).catch(() => {});
      apiClient.getWhiteLabelConfig().then(wl => {
        if (active && wl?.configured && wl.config) {
          setWhiteLabel({
            brandName: wl.config.brandName,
            tagline: wl.config.tagline,
            primaryColor: wl.config.primaryColor,
            accentColor: wl.config.accentColor
          });
        }
      }).catch(() => {});
      apiClient.listCompanies().then(r => {
        if (!active) return;
        const list = r.companies || [];
        setCompanies(list);
        if (list.length > 0) {
          setTenant(prev => (prev === 'Empresa Activa' ? getCompanyLabel(list[0]) : prev));
        }
      }).catch(() => {});
    };
    const checkApi = () => {
      apiClient.getHealth()
        .then(data => {
          if (active) {
            setApiHealth(data);
            setApiOnline(data.status === 'HEALTHY');
            apiClient.getSsoConfig().then(cfg => active && setSsoConfig(cfg)).catch(() => {});
            loadAuthenticatedContext();
          }
        })
        .catch(() => {
          if (active) setApiOnline(false);
        });
    };
    checkApi();
    const interval = setInterval(checkApi, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const toggleCategory = (cat: string) => {
    setExpandedNav(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  const navItemStyle = (tabKey: string) => {
    const isActive = activeTab === tabKey;
    return {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '10px',
      padding: '8px 12px',
      borderRadius: '10px',
      fontSize: '0.82rem',
      fontWeight: isActive ? 700 : 500,
      color: isActive ? (isDark ? '#f8fafc' : '#4338ca') : (isDark ? '#94a3b8' : '#334155'),
      background: isActive
        ? (isDark ? 'linear-gradient(90deg, rgba(56,189,248,0.18) 0%, rgba(99,102,241,0.1) 100%)' : 'linear-gradient(90deg, rgba(79,70,229,0.12) 0%, rgba(14,165,233,0.06) 100%)')
        : 'transparent',
      borderTop: 'none',
      borderRight: 'none',
      borderBottom: 'none',
      borderLeft: isActive ? '3px solid #38bdf8' : '3px solid transparent',
      width: '100%',
      textAlign: 'left' as const,
      cursor: 'pointer'
    };
  };

  const categoryHeaderStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 10px',
    fontSize: '0.67rem',
    fontWeight: 700,
    color: isDark ? '#64748b' : '#64748b',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.09em',
    cursor: 'pointer',
    marginTop: '10px'
  };

  const navigateToArea = (codeOrTab: string) => {
    const target = AREA_TO_TAB_MAP[codeOrTab] || codeOrTab;
    setActiveTab(target);
  };

  const openChatWithRole = (roleKey: string, initialPrompt?: string) => {
    if (roleKey) {
      setSelectedChatRoleKey(roleKey);
      setSelectedRoleKey(roleKey);
    }
    if (initialPrompt && initialPrompt.trim()) {
      setPendingChatPrompt(initialPrompt.trim());
    }
    setActiveTab('work_center');
  };

  const openDocumentStudioTab = (tab: string) => {
    setPendingDocumentSubTab(tab);
    setActiveTab('document_studio');
  };

  const openKnowledgeTab = (tab: string) => {
    setPendingKnowledgeSubTab(tab);
    setActiveTab('knowledge_center');
  };

  const openEmployeeDetail = (roleKey: string) => {
    if (roleKey) {
      setSelectedRoleKey(roleKey);
      setSelectedChatRoleKey(roleKey);
    }
    setActiveTab('employee_detail');
  };

  const navContextValue = {
    activeTab,
    setActiveTab,
    activeTopModal,
    setActiveTopModal,
    openModal: (modal: string) => setActiveTopModal(modal),
    closeModal: () => setActiveTopModal(null),
    navigateToArea,
    selectedChatRoleKey,
    setSelectedChatRoleKey,
    openChatWithRole,
    pendingChatPrompt,
    clearPendingChatPrompt: () => setPendingChatPrompt(null),
    pendingDocumentSubTab,
    openDocumentStudioTab,
    clearPendingDocumentSubTab: () => setPendingDocumentSubTab(null),
    pendingKnowledgeSubTab,
    openKnowledgeTab,
    clearPendingKnowledgeSubTab: () => setPendingKnowledgeSubTab(null),
    selectedEmployeeRoleKey: selectedRoleKey,
    openEmployeeDetail,
    activeCompanyName: tenant
  };

  return (
    <NavigationContext.Provider value={navContextValue}>
      <div className="platform-shell" style={{ display: 'flex', minHeight: '100vh', background: 'transparent', color: isDark ? '#f1f5f9' : '#0b1120', fontFamily: "'Outfit', system-ui, sans-serif" }}>
      
      {/* COMMAND PALETTE (Cmd+K / Ctrl+K) */}
      {activeTopModal === 'palette' && (() => {
        const q = searchQuery.trim().toLowerCase();
        const matchingScreens = ALL_44_SCREENS.filter(s =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.key.toLowerCase().includes(q)
        );
        const matchingRoles = q
          ? CANONICAL_500_ROLES.filter(r =>
              translateRoleName(r.display_name).toLowerCase().includes(q) ||
              r.display_name.toLowerCase().includes(q) ||
              translateDepartment(r.department).toLowerCase().includes(q) ||
              r.role_key.toLowerCase().includes(q)
            ).slice(0, 12)
          : [];
        return (
          <div className="modal-overlay" onClick={() => setActiveTopModal(null)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1100, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '10vh', paddingLeft: '16px', paddingRight: '16px' }}>
            <div onClick={e => e.stopPropagation()} style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '18px', maxWidth: '640px', width: '100%', maxHeight: '75vh', display: 'flex', flexDirection: 'column', gap: '12px', boxShadow: '0 24px 48px rgba(0,0,0,0.5)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0', paddingBottom: '10px' }}>
                <Search size={18} color="#3b82f6" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Pesquisar nos 44 ecrãs ou nos 500 Funcionários de IA..."
                  style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', fontSize: '0.92rem', color: isDark ? '#f8fafc' : '#0f172a' }}
                />
                <button type="button" onClick={() => setActiveTopModal(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
              </div>
              <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', padding: '4px 6px' }}>
                  Ecrãs da Plataforma ({matchingScreens.length}/44)
                </div>
                {matchingScreens.map(screen => (
                  <button
                    key={screen.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(screen.key);
                      setActiveTopModal(null);
                    }}
                    style={{ padding: '9px 12px', borderRadius: '8px', border: 'none', background: activeTab === screen.key ? (isDark ? 'rgba(59,130,246,0.22)' : '#eff6ff') : 'transparent', color: isDark ? '#e2e8f0' : '#0f172a', textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}
                  >
                    <span style={{ fontWeight: 600 }}>{screen.name}</span>
                    <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>{screen.category}</span>
                  </button>
                ))}
                {matchingRoles.length > 0 && (
                  <>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', padding: '8px 6px 4px' }}>
                      Funcionários de IA ({matchingRoles.length})
                    </div>
                    {matchingRoles.map(role => (
                      <button
                        key={role.role_key}
                        type="button"
                        onClick={() => {
                          setSelectedRoleKey(role.role_key);
                          setActiveTopModal('command');
                        }}
                        style={{ padding: '9px 12px', borderRadius: '8px', border: 'none', background: 'transparent', color: isDark ? '#cbd5e1' : '#334155', textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}
                      >
                        <span style={{ fontWeight: 600 }}>#{role.id} {translateRoleName(role.display_name)}</span>
                        <span style={{ fontSize: '0.7rem', opacity: 0.75 }}>{translateDepartment(role.department)} · {role.risk.level}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TOPBAR MODALS (Empresa, Alerts, Help) */}
      {activeTopModal === 'tenant' && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '24px', maxWidth: '420px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800 }}>Seleccionar Empresa</div>
              <button onClick={() => setActiveTopModal(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {companies.length > 0 ? companies.map(company => {
                const label = getCompanyLabel(company);
                const cId = company.companyId || company.id || label;
                return (
                  <button
                    key={cId}
                    onClick={() => {
                      setTenant(label);
                      setActiveTopModal(null);
                    }}
                    style={{
                      padding: '12px 16px',
                      borderRadius: '10px',
                      border: tenant === label ? '2px solid #2563eb' : (isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #cbd5e1'),
                      background: tenant === label ? (isDark ? 'rgba(37, 99, 235, 0.2)' : '#eff6ff') : (isDark ? 'rgba(30, 41, 59, 0.6)' : '#f8fafc'),
                      color: isDark ? '#f8fafc' : '#0f172a',
                      fontWeight: 600,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    {label} {tenant === label && ' (Activa)'}
                  </button>
                );
              }) : (
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#f1f5f9', fontSize: '0.8rem', color: isDark ? '#cbd5e1' : '#475569' }}>
                  {authUser
                    ? 'Nenhuma empresa encontrada na API para esta organização.'
                    : 'Inicie sessão SSO para carregar as empresas reais da API.'}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('company_provisioning');
                  setActiveTopModal(null);
                }}
                style={{ marginTop: '6px', padding: '10px 14px', borderRadius: '10px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.82rem' }}
              >
                + Criar Nova Empresa
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTopModal === 'alerts' && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '24px', maxWidth: '480px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}><Bell size={18} color="#eab308" /> Alertas do Sistema</div>
              <button onClick={() => setActiveTopModal(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {pendingApprovals.length > 0 ? (
                pendingApprovals.map(appr => (
                  <div key={appr.id} style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(234, 179, 8, 0.12)' : '#fef9c3', border: '1px solid rgba(234, 179, 8, 0.3)', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div>
                      ⚠️ <b>Aprovação HITL ({appr.riskLevel || 'R4/R5'}):</b> {appr.title || appr.roleKey || appr.taskId}
                    </div>
                    <div style={{ fontSize: '0.76rem', opacity: 0.85 }}>{appr.instruction || appr.actionDescription}</div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.decideApproval(appr.id, 'APPROVED');
                          const refreshed = await apiClient.listApprovals();
                          setPendingApprovals(refreshed.approvals || []);
                        }}
                        style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.75rem' }}
                      >
                        Aprovar
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.decideApproval(appr.id, 'REJECTED');
                          const refreshed = await apiClient.listApprovals();
                          setPendingApprovals(refreshed.approvals || []);
                        }}
                        style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.75rem' }}
                      >
                        Rejeitar
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(34, 197, 94, 0.12)' : '#dcfce7', border: '1px solid rgba(34, 197, 94, 0.3)', fontSize: '0.82rem' }}>
                  ✅ <b>Sem aprovações HITL pendentes</b> na fila da API.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTopModal === 'help' && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '24px', maxWidth: '480px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}><HelpCircle size={18} color="#2563eb" /> Centro de Ajuda — Funcionários de IA</div>
              <button onClick={() => setActiveTopModal(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <p style={{ fontSize: '0.85rem', color: isDark ? '#cbd5e1' : '#475569', lineHeight: '1.5' }}>
              Bem-vindo à Plataforma de Funcionários de IA. A experiência de utilização foi simplificada para apresentar linguagem de negócio clara em português. Os motores internos continuam a operar no servidor e no Modo Avançado.
            </p>
          </div>
        </div>
      )}

      {/* NOVO PEDIDO MODAL */}
      {activeTopModal === 'command' && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <form onSubmit={async e => {
            e.preventDefault();
            setCommandError(null);
            setCommandResult(null);
            setCommandSubmitting(true);
            try {
              const res = await apiClient.executeEmployee(selectedRoleKey, {
                title: `Pedido Operacional (${tenant})`,
                instruction: commandInstruction
              });
              setCommandResult(res);
              if (res.status === 'PENDING_HUMAN_APPROVAL') {
                const refreshed = await apiClient.listApprovals().catch(() => ({ approvals: [] as ApiApprovalItem[] }));
                setPendingApprovals(refreshed.approvals || []);
              }
            } catch (err: unknown) {
              setCommandError(err instanceof Error ? err.message : 'Falha ao executar na API');
            } finally {
              setCommandSubmitting(false);
            }
          }} style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '28px', maxWidth: '580px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px', color: isDark ? '#f8fafc' : '#0f172a' }}>
                <Zap size={22} color="#eab308" /> Novo Pedido Operacional (500 Funcionários de IA)
              </div>
              <button type="button" onClick={() => setActiveTopModal(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={20} /></button>
            </div>

            <div style={{ padding: '10px 14px', borderRadius: '8px', background: isDark ? 'rgba(37, 99, 235, 0.15)' : '#eff6ff', border: isDark ? '1px solid rgba(37, 99, 235, 0.3)' : '1px solid #bfdbfe', fontSize: '0.8rem', color: isDark ? '#93c5fd' : '#1e40af' }}>
              🏢 Empresa: <b>{tenant}</b> · Sessão: <b>{authUser ? `${authUser.user_id} (${authUser.tenant_id})` : 'Não autenticado'}</b>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Seleccionar Funcionário de IA (500 disponíveis) *</label>
                <select
                  value={selectedRoleKey}
                  onChange={e => setSelectedRoleKey(e.target.value)}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.85rem' }}
                >
                  {CANONICAL_500_ROLES.map(role => (
                    <option key={role.role_key} value={role.role_key}>
                      #{role.id} {translateRoleName(role.display_name)} ({translateDepartment(role.department)} · {role.risk.level}{role.approval_policy === 'AP.HUMAN_REQUIRED' ? ' · HITL' : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#475569', marginBottom: '6px', display: 'block' }}>Instrução Operacional / Pedido *</label>
                <textarea
                  required
                  rows={3}
                  value={commandInstruction}
                  onChange={e => setCommandInstruction(e.target.value)}
                  placeholder="Descreva a tarefa ou pedido para o funcionário digital..."
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.85rem', resize: 'none' }}
                />
              </div>

              {commandError && (
                <div style={{ padding: '10px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#fca5a5', fontSize: '0.8rem' }}>
                  {commandError}
                </div>
              )}

              {commandResult && (
                <div style={{ padding: '12px', borderRadius: '8px', background: commandResult.status === 'PENDING_HUMAN_APPROVAL' ? 'rgba(234, 179, 8, 0.14)' : 'rgba(34, 197, 94, 0.14)', border: commandResult.status === 'PENDING_HUMAN_APPROVAL' ? '1px solid rgba(234, 179, 8, 0.4)' : '1px solid rgba(34, 197, 94, 0.4)', fontSize: '0.8rem' }}>
                  {commandResult.status === 'PENDING_HUMAN_APPROVAL' ? (
                    <div>
                      <b>⏳ Aprovação Humana Obrigatória ({commandResult.riskLevel}):</b> {commandResult.message} (ID: <code>{commandResult.approvalId}</code>)
                    </div>
                  ) : (
                    <div>
                      <b>✅ Concluído ({commandResult.execution?.provider} / {commandResult.execution?.modelUsed}):</b>
                      <div style={{ marginTop: '6px', whiteSpace: 'pre-wrap' }}>{commandResult.execution?.output}</div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" onClick={() => setActiveTopModal('auth')} style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'transparent', color: isDark ? '#cbd5e1' : '#334155', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}>
                {authUser ? 'Sessão API' : 'Autenticar (SSO)'}
              </button>
              <button type="submit" disabled={commandSubmitting} style={{ padding: '10px 18px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.82rem' }}>
                {commandSubmitting ? 'A executar...' : 'Executar Pedido'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PRODUCTION MULTI-USER / SSO / INVITE AUTH MODAL */}
      {activeTopModal === 'auth' && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '24px', maxWidth: '500px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}><Lock size={18} color="#3b82f6" /> Acesso à Plataforma</div>
              <button type="button" onClick={() => setActiveTopModal(null)} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            {authUser && (
              <div style={{ padding: '10px', borderRadius: '8px', background: 'rgba(34, 197, 94, 0.14)', border: '1px solid rgba(34, 197, 94, 0.35)', fontSize: '0.78rem' }}>
                Sessão activa: <b>{authUser.user_id}</b> · Organização: <b>{authUser.tenant_id}</b> · Perfis: {authUser.roles.join(', ')}
              </div>
            )}

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { key: 'login', label: 'Entrar' },
                { key: 'register', label: 'Criar Conta' },
                { key: 'invite', label: 'Aceitar Convite' },
                { key: 'sso', label: 'SSO / Token' }
              ].map(t => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => { setAuthMode(t.key as 'login' | 'register' | 'invite' | 'sso'); setAuthError(null); }}
                  style={{
                    flex: 1,
                    padding: '7px 8px',
                    borderRadius: '8px',
                    border: authMode === t.key ? '1px solid #3b82f6' : (isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #cbd5e1'),
                    background: authMode === t.key ? 'rgba(59,130,246,0.18)' : 'transparent',
                    color: authMode === t.key ? '#60a5fa' : (isDark ? '#cbd5e1' : '#334155'),
                    fontWeight: 700,
                    fontSize: '0.74rem',
                    cursor: 'pointer'
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {authMode === 'login' && (
              <form onSubmit={async e => {
                e.preventDefault();
                setAuthError(null);
                setAuthBusy(true);
                try {
                  const res = await apiClient.loginWithPassword({ email: authEmail, password: authPassword });
                  setAuthUser(res.user);
                  const compResp = await apiClient.listCompanies().catch(() => ({ count: 0, companies: [] as ApiCompanyRecord[] }));
                  setCompanies(compResp.companies || []);
                  if (compResp.companies.length > 0) setTenant(getCompanyLabel(compResp.companies[0]));
                  const apprResp = await apiClient.listApprovals().catch(() => ({ count: 0, approvals: [] as ApiApprovalItem[] }));
                  setPendingApprovals(apprResp.approvals || []);
                  emitToast({ title: 'Sessão iniciada com sucesso', description: res.user.user_id, variant: 'success' });
                  setActiveTopModal(null);
                } catch (err: unknown) {
                  setAuthError(err instanceof Error ? err.message : 'Credenciais inválidas');
                } finally {
                  setAuthBusy(false);
                }
              }} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <input type="email" required value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="email@empresa.ao" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <input type="password" required value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Palavra-passe" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <button type="submit" disabled={authBusy} style={{ padding: '9px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}>
                  {authBusy ? 'A entrar...' : 'Entrar'}
                </button>
              </form>
            )}

            {authMode === 'register' && (
              <form onSubmit={async e => {
                e.preventDefault();
                setAuthError(null);
                setAuthBusy(true);
                try {
                  const res = await apiClient.registerAccount({ email: authEmail, password: authPassword, fullName: authFullName, companyName: authCompanyName });
                  setAuthUser(res.user);
                  setTenant(authCompanyName);
                  emitToast({ title: 'Conta e empresa criadas com sucesso', description: res.user.tenant_id, variant: 'success' });
                  setActiveTopModal(null);
                } catch (err: unknown) {
                  setAuthError(err instanceof Error ? err.message : 'Erro ao criar conta');
                } finally {
                  setAuthBusy(false);
                }
              }} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <input required value={authFullName} onChange={e => setAuthFullName(e.target.value)} placeholder="Nome completo" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <input required value={authCompanyName} onChange={e => setAuthCompanyName(e.target.value)} placeholder="Nome da empresa" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <input type="email" required value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="email@empresa.ao" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <input type="password" minLength={8} required value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Palavra-passe (mín. 8 caracteres)" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <button type="submit" disabled={authBusy} style={{ padding: '9px 14px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}>
                  {authBusy ? 'A criar...' : 'Criar Conta e Empresa'}
                </button>
              </form>
            )}

            {authMode === 'invite' && (
              <form onSubmit={async e => {
                e.preventDefault();
                setAuthError(null);
                setAuthBusy(true);
                try {
                  const res = await apiClient.acceptTeamInvite({ inviteCode: authInviteCode, fullName: authFullName, password: authPassword });
                  setAuthUser(res.user);
                  emitToast({ title: 'Convite aceite com sucesso', description: `${res.user.user_id} (${res.user.roles.join(', ')})`, variant: 'success' });
                  setActiveTopModal(null);
                } catch (err: unknown) {
                  setAuthError(err instanceof Error ? err.message : 'Convite inválido');
                } finally {
                  setAuthBusy(false);
                }
              }} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <input required value={authInviteCode} onChange={e => setAuthInviteCode(e.target.value)} placeholder="Código do Convite (Ex: INV-A1B2C3D4)" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', fontFamily: 'monospace' }} />
                <input required value={authFullName} onChange={e => setAuthFullName(e.target.value)} placeholder="Nome completo" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <input type="password" minLength={8} required value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Definir palavra-passe (mín. 8 caracteres)" style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem' }} />
                <button type="submit" disabled={authBusy} style={{ padding: '9px 14px', borderRadius: '8px', border: 'none', background: '#6366f1', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}>
                  {authBusy ? 'A validar...' : 'Activar Acesso'}
                </button>
              </form>
            )}

            {authMode === 'sso' && (
              <>
                <div style={{ fontSize: '0.74rem', padding: '8px 10px', borderRadius: '8px', background: isDark ? 'rgba(30,41,59,0.7)' : '#f1f5f9', color: isDark ? '#cbd5e1' : '#334155', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <span>Google OAuth: <b>{ssoConfig?.google.configured ? 'Configurado' : 'Pendente (.env)'}</b></span>
                  <span>OIDC: <b>{ssoConfig?.oidc.configured ? 'Configurado' : 'Pendente (.env)'}</b></span>
                </div>
                {ssoConfig?.oidc.configured && ssoConfig.oidc.authorizeUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = ssoConfig.oidc.authorizeUrl || '';
                    }}
                    style={{ padding: '9px 14px', borderRadius: '8px', border: '1px solid #3b82f6', background: 'rgba(59,130,246,0.12)', color: isDark ? '#93c5fd' : '#1d4ed8', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}
                  >
                    Continuar com SSO Corporativo (OIDC)
                  </button>
                )}
                <textarea
                  rows={3}
                  value={authInput}
                  onChange={e => setAuthInput(e.target.value)}
                  placeholder="Cole um Google/OIDC idToken para troca SSO ou um Bearer JWT emitido pelo IdP..."
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem' }}
                />
                <button
                  type="button"
                  onClick={async () => {
                    setAuthError(null);
                    try {
                      apiClient.setToken(authInput);
                      const me = await apiClient.getMe();
                      setAuthUser(me);
                      const compResp = await apiClient.listCompanies().catch(() => ({ count: 0, companies: [] as ApiCompanyRecord[] }));
                      setCompanies(compResp.companies || []);
                      if (compResp.companies.length > 0) setTenant(getCompanyLabel(compResp.companies[0]));
                      const apprResp = await apiClient.listApprovals().catch(() => ({ count: 0, approvals: [] as ApiApprovalItem[] }));
                      setPendingApprovals(apprResp.approvals || []);
                      setActiveTopModal(null);
                    } catch {
                      try {
                        const sso = await apiClient.ssoExchange(authInput, 'google');
                        setAuthUser(sso.user);
                        const compResp = await apiClient.listCompanies().catch(() => ({ count: 0, companies: [] as ApiCompanyRecord[] }));
                        setCompanies(compResp.companies || []);
                        if (compResp.companies.length > 0) setTenant(getCompanyLabel(compResp.companies[0]));
                        setActiveTopModal(null);
                      } catch (err: unknown) {
                        apiClient.clearToken();
                        setAuthError(err instanceof Error ? err.message : 'Token inválido');
                      }
                    }
                  }}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.78rem' }}
                >
                  Validar & Entrar com Token
                </button>
              </>
            )}

            {ssoConfig?.devTestLoginAvailable && (
              <button
                type="button"
                onClick={async () => {
                  setAuthError(null);
                  try {
                    await apiClient.issueLocalTestToken({
                      tenantId: 'tenant_local_demo',
                      userId: 'operador@empresa.ao',
                      roles: ['ADMIN'],
                      permissions: ['READ', 'WRITE']
                    });
                    const me = await apiClient.getMe();
                    setAuthUser(me);
                    const compResp = await apiClient.listCompanies().catch(() => ({ count: 0, companies: [] as ApiCompanyRecord[] }));
                    setCompanies(compResp.companies || []);
                    if (compResp.companies.length > 0) setTenant(getCompanyLabel(compResp.companies[0]));
                    const apprResp = await apiClient.listApprovals().catch(() => ({ count: 0, approvals: [] as ApiApprovalItem[] }));
                    setPendingApprovals(apprResp.approvals || []);
                    emitToast({ title: 'Sessão de teste local iniciada', description: `${me.user_id} (${me.tenant_id})`, variant: 'success' });
                    setActiveTopModal(null);
                  } catch (err: unknown) {
                    setAuthError(err instanceof Error ? err.message : 'Falha ao emitir token de teste local');
                  }
                }}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #16a34a', background: 'rgba(22,163,74,0.12)', color: isDark ? '#86efac' : '#15803d', fontWeight: 700, cursor: 'pointer', fontSize: '0.76rem' }}
              >
                Entrar em Modo de Teste Local (ADMIN)
              </button>
            )}

            {authError && <div style={{ color: '#fca5a5', fontSize: '0.78rem' }}>{authError}</div>}
            {authUser && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => {
                    apiClient.clearToken();
                    setAuthUser(null);
                  }}
                  style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', fontWeight: 700, cursor: 'pointer', fontSize: '0.76rem' }}
                >
                  Terminar Sessão
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GLOBAL SIDEBAR (OBSIDIAN AURORA / PORCELAIN TITANIUM) */}
      <aside className="platform-sidebar" style={{
        width: '276px',
        borderRight: isDark ? '1px solid rgba(148,163,184,0.12)' : '1px solid rgba(15,23,42,0.08)',
        background: isDark ? 'rgba(6, 11, 24, 0.88)' : 'rgba(255, 255, 255, 0.92)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        padding: '20px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        flexShrink: 0,
        height: '100vh',
        overflowY: 'auto',
        boxShadow: isDark ? '4px 0 32px rgba(0,0,0,0.28)' : '4px 0 24px rgba(15,23,42,0.04)'
      }}>

        {/* APP BRAND */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '0 6px 16px 6px', borderBottom: isDark ? '1px solid rgba(148,163,184,0.12)' : '1px solid rgba(15,23,42,0.07)' }}>
          <div style={{
            width: '38px',
            height: '38px',
            borderRadius: '12px',
            background: whiteLabel ? `linear-gradient(135deg, ${whiteLabel.primaryColor} 0%, ${whiteLabel.accentColor} 100%)` : 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 55%, #7c3aed 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            boxShadow: '0 0 22px rgba(99,102,241,0.45), inset 0 1px 0 rgba(255,255,255,0.25)',
            flexShrink: 0
          }}>
            <Cpu size={21} />
          </div>
          <div>
            <div style={{ fontFamily: "'Space Grotesk', 'Outfit', sans-serif", fontSize: '0.98rem', fontWeight: 700, color: isDark ? '#f8fafc' : '#0b1120', letterSpacing: '-0.02em' }}>{whiteLabel ? whiteLabel.brandName.toUpperCase() : 'FUNCIONÁRIOS IA'}</div>
            <div style={{ fontSize: '0.67rem', color: isDark ? (whiteLabel?.primaryColor || '#38bdf8') : '#4f46e5', fontWeight: 700, letterSpacing: '0.02em' }}>{whiteLabel?.tagline || 'Força de Trabalho Digital'}</div>
          </div>
        </div>

        {/* EMPRESA SELECTOR */}
        <div onClick={() => setActiveTopModal('tenant')} className="ui-btn" style={{
          padding: '10px 12px',
          borderRadius: '12px',
          background: isDark ? 'linear-gradient(135deg, rgba(16,25,48,0.82), rgba(10,16,32,0.82))' : '#f4f7fc',
          border: isDark ? '1px solid rgba(56,189,248,0.2)' : '1px solid rgba(15,23,42,0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
            <Building size={16} color={isDark ? '#38bdf8' : '#4f46e5'} />
            <div>
              <div style={{ fontSize: '0.79rem', fontWeight: 700, color: isDark ? '#f1f5f9' : '#0b1120' }}>{tenant}</div>
              <div style={{ fontSize: '0.64rem', color: isDark ? '#34d399' : '#047857', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#10b981' }} />
                Empresa Activa
              </div>
            </div>
          </div>
          <ChevronDown size={14} color={isDark ? '#64748b' : '#475569'} />
        </div>

        {/* NAVIGATION PILLARS — PURIFIED HUMAN LABELS */}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '8px' }}>
          
          {/* INÍCIO */}
          <div style={categoryHeaderStyle} onClick={() => toggleCategory('mod_inicio')}>
            <span>Início</span>
            <ChevronDown size={12} style={{ transform: expandedNav.mod_inicio ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
          </div>
          {expandedNav.mod_inicio && (
            <>
              <button onClick={() => setActiveTab('dashboard')} style={navItemStyle('dashboard')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><BarChart3 size={15} /> Dashboard</span>
              </button>
            </>
          )}

          {/* FUNCIONÁRIOS DE IA */}
          <div style={categoryHeaderStyle} onClick={() => toggleCategory('mod_employees')}>
            <span>Funcionários de IA</span>
            <ChevronDown size={12} style={{ transform: expandedNav.mod_employees ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
          </div>
          {expandedNav.mod_employees && (
            <>
              <button onClick={() => setActiveTab('marketplace')} style={navItemStyle('marketplace')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><ShoppingCart size={15} /> Catálogo</span>
              </button>
              <button onClick={() => setActiveTab('workforce_command')} style={navItemStyle('workforce_command')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Activity size={15} /> Meus Funcionários de IA</span>
              </button>
              <button onClick={() => setActiveTab('employee_detail')} style={navItemStyle('employee_detail')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Users size={15} /> Detalhe do Funcionário</span>
              </button>
              <button onClick={() => setActiveTab('role_packs')} style={navItemStyle('role_packs')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><FileCode size={15} /> Equipas</span>
              </button>
            </>
          )}

          {/* TRABALHO */}
          <div style={categoryHeaderStyle} onClick={() => toggleCategory('mod_trabalho')}>
            <span>Trabalho</span>
            <ChevronDown size={12} style={{ transform: expandedNav.mod_trabalho ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
          </div>
          {expandedNav.mod_trabalho && (
            <>
              <button onClick={() => setActiveTab('work_center')} style={navItemStyle('work_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><MessageSquare size={15} color="#2563eb" /> Conversas</span>
              </button>
              <button onClick={() => setActiveTab('task_detail')} style={navItemStyle('task_detail')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><CheckSquare size={15} /> Tarefas</span>
              </button>
              <button onClick={() => setActiveTab('approvals_center')} style={navItemStyle('approvals_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><CheckCircle2 size={15} /> Resultados & Aprovações</span>
              </button>
            </>
          )}

          {/* DOCUMENTOS & MOTORES */}
          <div style={categoryHeaderStyle} onClick={() => toggleCategory('mod_documentos')}>
            <span>Documentos & Motores</span>
            <ChevronDown size={12} style={{ transform: expandedNav.mod_documentos ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
          </div>
          {expandedNav.mod_documentos && (
            <>
              <button onClick={() => openDocumentStudioTab('Pré-visualização')} style={navItemStyle('document_studio')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Database size={15} color="#38bdf8" /> Estúdio & Pré-visualização</span>
              </button>
              <button onClick={() => openDocumentStudioTab('Viabilidade (EVEF)')} style={navItemStyle('__evef')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><BarChart3 size={15} color="#4ade80" /> Viabilidade (EVEF)</span>
              </button>
              <button onClick={() => openDocumentStudioTab('Fiscal AGT & INSS')} style={navItemStyle('__fiscal')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><ShieldCheck size={15} color="#fbbf24" /> Fiscal AGT & INSS</span>
              </button>
              <button onClick={() => openDocumentStudioTab('Engenharia & BOQ')} style={navItemStyle('__boq')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Layers size={15} color="#a78bfa" /> Engenharia, BOQ & CAD</span>
              </button>
              <button onClick={() => setActiveTab('brand_stationery')} style={navItemStyle('brand_stationery')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Sparkles size={15} /> Marca & Papel Timbrado</span>
              </button>
            </>
          )}

          {/* CONHECIMENTO */}
          <div style={categoryHeaderStyle} onClick={() => toggleCategory('mod_conhecimento')}>
            <span>Conhecimento</span>
            <ChevronDown size={12} style={{ transform: expandedNav.mod_conhecimento ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
          </div>
          {expandedNav.mod_conhecimento && (
            <>
              <button onClick={() => openKnowledgeTab('Biblioteca')} style={navItemStyle('knowledge_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><BookOpen size={15} /> Biblioteca de Conhecimento</span>
              </button>
              <button onClick={() => openKnowledgeTab('Fontes')} style={navItemStyle('__kno_sources')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Search size={15} color="#38bdf8" /> Monitor AGT / INSS / Leis</span>
              </button>
              <button onClick={() => setActiveTab('source_explorer')} style={navItemStyle('source_explorer')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><FileCode size={15} /> Detalhe da Fonte</span>
              </button>
            </>
          )}

          {/* COMUNICAÇÕES & INTEGRAÇÕES */}
          <div style={categoryHeaderStyle} onClick={() => toggleCategory('mod_comunicacoes')}>
            <span>Comunicações & Integrações</span>
            <ChevronDown size={12} style={{ transform: expandedNav.mod_comunicacoes ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
          </div>
          {expandedNav.mod_comunicacoes && (
            <>
              <button onClick={() => setActiveTab('omnichannel')} style={navItemStyle('omnichannel')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Network size={15} /> Comunicações</span>
              </button>
              <button onClick={() => setActiveTab('integrations')} style={navItemStyle('integrations')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><LinkIcon size={15} /> Integrações</span>
              </button>
            </>
          )}

          {/* EMPRESA & ADMINISTRAÇÃO */}
          <div style={categoryHeaderStyle} onClick={() => toggleCategory('mod_administracao')}>
            <span>Empresa & Administração</span>
            <ChevronDown size={12} style={{ transform: expandedNav.mod_administracao ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
          </div>
          {expandedNav.mod_administracao && (
            <>
              <button onClick={() => setActiveTab('companies')} style={navItemStyle('companies')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Building size={15} /> Empresa</span>
              </button>
              <button onClick={() => setActiveTab('security_permissions')} style={navItemStyle('security_permissions')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Shield size={15} /> Utilizadores & Permissões</span>
              </button>
              <button onClick={() => setActiveTab('security_control_center')} style={navItemStyle('security_control_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><ShieldCheck size={15} color="#3b82f6" /> Centro de Controlo & Segurança</span>
              </button>
              <button onClick={() => setActiveTab('data_backup_recovery')} style={navItemStyle('data_backup_recovery')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Database size={15} color="#38bdf8" /> Dados, Backups & Recuperação</span>
              </button>
              <button onClick={() => setActiveTab('competency_center')} style={navItemStyle('competency_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Award size={15} color="#a78bfa" /> Centro de Competências</span>
              </button>
              <button data-testid="nav-intelligence-memory-center" onClick={() => setActiveTab('intelligence_memory_center')} style={navItemStyle('intelligence_memory_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Sparkles size={15} color="#818cf8" /> Memória, Aprendizagem & Formação</span>
              </button>
              <button data-testid="nav-org-teams-center" onClick={() => setActiveTab('org_teams_center')} style={navItemStyle('org_teams_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Network size={15} color="#38bdf8" /> Organograma & Equipas Digitais</span>
              </button>
              <button data-testid="nav-enterprise-ops-center" onClick={() => setActiveTab('enterprise_ops_center')} style={navItemStyle('enterprise_ops_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Zap size={15} color="#60a5fa" /> Operações & Processos (M17–M24)</span>
              </button>
              <button data-testid="nav-bi-performance-center" onClick={() => setActiveTab('bi_performance_center')} style={navItemStyle('bi_performance_center')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><BarChart3 size={15} color="#34d399" /> Inteligência, Tesouraria & ROI</span>
              </button>
              <button data-testid="nav-integration-hub" onClick={() => setActiveTab('integration_hub')} style={navItemStyle('integration_hub')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><LinkIcon size={15} color="#38bdf8" /> Integration Hub (M49–M54)</span>
              </button>
              <button data-testid="nav-product-studio" onClick={() => setActiveTab('product_studio')} style={navItemStyle('product_studio')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Sparkles size={15} color="#c084fc" /> Entrevista, Voz & Marketplace</span>
              </button>
              <button data-testid="nav-digital-company-commerce" onClick={() => setActiveTab('digital_company_commerce')} style={navItemStyle('digital_company_commerce')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Building size={15} color="#fbbf24" /> Criar Empresa Digital & Planos</span>
              </button>
              <button onClick={() => setActiveTab('plans_subscriptions')} style={navItemStyle('plans_subscriptions')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Coins size={15} /> Plano & Facturação</span>
              </button>
              <button onClick={() => setActiveTab('audit_evidence')} style={navItemStyle('audit_evidence')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Lock size={15} /> Segurança & Auditoria</span>
              </button>
              <button onClick={() => setActiveTab('settings_scheduler')} style={navItemStyle('settings_scheduler')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Settings size={15} /> Configurações</span>
              </button>
            </>
          )}

          {/* MODO AVANÇADO (EXPOSIÇÃO CONTROLADA DE CÓDIGOS TÉCNICOS) */}
          {advancedMode && (
            <>
              <div style={{ ...categoryHeaderStyle, color: isDark ? '#eab308' : '#ca8a04' }} onClick={() => toggleCategory('mod_avancado')}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><SlidersHorizontal size={13} /> Modo Avançado (IDs Internos)</span>
                <ChevronDown size={12} style={{ transform: expandedNav.mod_avancado ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
              </div>
              {expandedNav.mod_avancado && (
                <>
                  <button onClick={() => setActiveTab('runtime_router')} style={navItemStyle('runtime_router')}><Cpu size={14} /> Roteador de Modelos (TASK-03)</button>
                  <button onClick={() => setActiveTab('evidence_gate')} style={navItemStyle('evidence_gate')}><ShieldCheck size={14} /> Porta de Evidências (TASK-04)</button>
                  <button onClick={() => setActiveTab('mnca_500')} style={navItemStyle('mnca_500')}><Sparkles size={14} /> Auditoria MNCA-500 (KNO-05)</button>
                  <button onClick={() => setActiveTab('knowledge_necessity')} style={navItemStyle('knowledge_necessity')}><Sliders size={14} /> Motor de Necessidade (KNO-04)</button>
                  <button onClick={() => setActiveTab('passports_eligibility')} style={navItemStyle('passports_eligibility')}><Award size={14} /> Passaportes (KNO-06)</button>
                  <button onClick={() => setActiveTab('reliability_measurement')} style={navItemStyle('reliability_measurement')}><AlertTriangle size={14} /> Fiabilidade e Erros (QUAL-02)</button>
                  <button onClick={() => setActiveTab('otctec_lab')} style={navItemStyle('otctec_lab')}><FlaskConical size={14} /> Laboratório OTCTEC (QUAL-05)</button>
                  <button onClick={() => setActiveTab('master_prompt_registry')} style={navItemStyle('master_prompt_registry')}><Database size={14} /> Registo de Prompts Mestre (INT-05)</button>
                </>
              )}
            </>
          )}

        </nav>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main ref={mainContentRef} style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100vh', overflowY: 'auto', minWidth: 0 }}>

        {/* TOP GLOBAL BAR */}
        <header style={{
          padding: '11px 22px',
          borderBottom: isDark ? '1px solid rgba(148,163,184,0.12)' : '1px solid rgba(15,23,42,0.08)',
          background: isDark ? 'rgba(6, 11, 24, 0.78)' : 'rgba(255, 255, 255, 0.86)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          position: 'sticky',
          top: 0,
          zIndex: 20,
          backdropFilter: 'blur(22px)',
          WebkitBackdropFilter: 'blur(22px)',
          boxShadow: isDark ? '0 4px 24px rgba(0,0,0,0.22)' : '0 2px 14px rgba(15,23,42,0.04)'
        }}>
          
          {/* QUICK SELECTOR & SEARCH */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: isDark ? 'rgba(30, 41, 59, 0.8)' : '#eff6ff', padding: '5px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid #bfdbfe' }}>
              <Layers size={15} color={isDark ? '#60a5fa' : '#1d4ed8'} />
              <select
                value={activeTab}
                onChange={e => setActiveTab(e.target.value)}
                style={{
                  padding: '3px 6px',
                  borderRadius: '6px',
                  border: 'none',
                  background: 'transparent',
                  color: isDark ? '#60a5fa' : '#1d4ed8',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  outline: 'none',
                  cursor: 'pointer',
                  maxWidth: '175px'
                }}
              >
                {ALL_44_SCREENS.map(area => (
                  <option key={area.key} value={area.key}>
                    {area.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: isDark ? 'rgba(30, 41, 59, 0.6)' : '#f1f5f9', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', padding: '6px 10px', borderRadius: '8px', width: '175px' }}>
              <Search size={14} color="#64748b" />
              <input
                type="text"
                placeholder="Pesquisar..."
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim()) setActiveTopModal('palette');
                }}
                onFocus={() => setActiveTopModal('palette')}
                style={{ background: 'transparent', border: 'none', color: isDark ? '#f8fafc' : '#0f172a', outline: 'none', fontSize: '0.78rem', width: '100%', fontWeight: 500 }}
              />
              <button
                type="button"
                onClick={() => setActiveTopModal('palette')}
                style={{ fontSize: '0.62rem', padding: '2px 5px', borderRadius: '4px', background: isDark ? 'rgba(255,255,255,0.1)' : '#cbd5e1', color: isDark ? '#94a3b8' : '#334155', fontFamily: 'monospace', border: 'none', cursor: 'pointer', flexShrink: 0 }}
              >
                ⌘K
              </button>
            </div>
          </div>

          {/* TOP RIGHT CONTROLS & ADVANCED MODE TOGGLE */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div
              title={
                apiOnline && apiHealth?.readiness
                  ? `API Ligada (${apiBaseUrlLabel}) | BD: ${apiHealth.readiness.database.driver} | Fila: ${apiHealth.readiness.queue.provider}`
                  : `API Desligada (${apiBaseUrlLabel}) — a operar em modo de visualização local`
              }
              style={{
                padding: '5px 10px',
                borderRadius: '8px',
                fontSize: '0.72rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: apiOnline ? 'rgba(34, 197, 94, 0.14)' : 'rgba(245, 158, 11, 0.14)',
                border: apiOnline ? '1px solid rgba(34, 197, 94, 0.4)' : '1px solid rgba(245, 158, 11, 0.4)',
                color: apiOnline ? '#4ade80' : '#fbbf24'
              }}
            >
              <span className={apiOnline ? 'status-dot-live' : undefined} style={{ width: '7px', height: '7px', borderRadius: '50%', background: apiOnline ? '#10b981' : '#f59e0b' }} />
              {apiOnline ? 'API LIGADA' : 'MODO LOCAL'}
            </div>

            {/* ADVANCED MODE TOGGLE */}
            <button
              className="ui-btn"
              onClick={() => setAdvancedMode(!advancedMode)}
              title="Activar visibilidade dos códigos técnicos de arquitectura e identificadores internos"
              style={{
                background: advancedMode ? (isDark ? 'rgba(245, 158, 11, 0.16)' : '#fef3c7') : (isDark ? 'rgba(15, 23, 42, 0.72)' : '#f4f7fc'),
                border: advancedMode ? '1px solid #f59e0b' : (isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid rgba(15,23,42,0.12)'),
                color: advancedMode ? (isDark ? '#fde68a' : '#92400e') : (isDark ? '#cbd5e1' : '#475569'),
                padding: '6px 12px',
                borderRadius: '10px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.76rem',
                fontWeight: 700
              }}
            >
              <SlidersHorizontal size={14} color={advancedMode ? '#f59e0b' : undefined} />
              {advancedMode ? 'Modo Avançado (ACTIVO)' : 'Modo Avançado'}
            </button>

            <button
              className="ui-btn"
              onClick={() => setActiveTopModal('command')}
              style={{
                background: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 55%, #7c3aed 100%)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#ffffff',
                padding: '7px 14px',
                borderRadius: '10px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.78rem',
                fontWeight: 700,
                boxShadow: '0 4px 16px rgba(99,102,241,0.36)'
              }}
            >
              <Zap size={14} color="#ffffff" /> Novo Pedido
            </button>

            <button onClick={() => setActiveTopModal('help')} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#475569', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 500 }}>
              <HelpCircle size={16} /> Ajuda
            </button>

            <button onClick={() => setActiveTopModal('alerts')} style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#475569', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', position: 'relative', fontWeight: 500 }}>
              <Bell size={16} /> Alertas
              <span style={{ position: 'absolute', top: '-2px', right: '-2px', width: '7px', height: '7px', borderRadius: '50%', background: '#ef4444' }}></span>
            </button>

            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} style={{ background: isDark ? 'rgba(30, 41, 59, 0.8)' : '#f1f5f9', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#f8fafc' : '#0f172a', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer' }}>
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTopModal('auth')}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '10px', borderLeft: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', background: 'transparent', borderTop: 'none', borderRight: 'none', borderBottom: 'none', cursor: 'pointer', textAlign: 'left' }}
            >
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: '0.8rem' }}>
                {getUserInitials(authUser?.user_id)}
              </div>
              <div style={{ fontSize: '0.78rem' }}>
                <div style={{ fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{authUser?.user_id || 'Operador'}</div>
                <div style={{ fontSize: '0.68rem', color: isDark ? '#64748b' : '#64748b', fontWeight: 500 }}>{authUser?.roles?.[0] || 'Iniciar Sessão'}</div>
              </div>
            </button>
          </div>
        </header>

        {/* SCREEN CONTAINER */}
        <div style={{ padding: '26px 32px', flex: 1, width: '100%', maxWidth: '1560px', margin: '0 auto' }}>
          
          {/* INÍCIO */}
          {activeTab === 'dashboard' && <ExecutiveDashboardScreen />}
          {activeTab === 'shell' && <GlobalShellScreen />}

          {/* AI EMPLOYEES */}
          {activeTab === 'marketplace' && <MarketplaceScreen />}
          {activeTab === 'workforce_command' && <WorkforceCommandCenterScreen />}
          {activeTab === 'employee_detail' && <EmployeeDetailScreen />}
          {activeTab === 'role_packs' && <RolePackSopScreen />}

          {/* TRABALHO */}
          {activeTab === 'work_center' && <WorkCenterScreen />}
          {activeTab === 'task_detail' && <TaskDetailScreen />}
          {activeTab === 'approvals_center' && <ApprovalsCenterScreen />}

          {/* CONHECIMENTO */}
          {activeTab === 'knowledge_center' && <KnowledgeCenterScreen />}
          {activeTab === 'source_explorer' && <SourceExplorerScreen />}
          {activeTab === 'add_knowledge_wizard' && <AddKnowledgeWizardScreen />}

          {/* COMUNICAÇÕES & INTEGRAÇÕES */}
          {activeTab === 'omnichannel' && <OmnichannelScreen />}
          {activeTab === 'integrations' && <IntegrationsConnectorsScreen />}
          {activeTab === 'whatsapp_operations' && <WhatsappOperationsScreen />}
          {activeTab === 'email_intelligence' && <EmailIntelligenceScreen />}
          {activeTab === 'social_media' && <SocialMediaOperationsScreen />}
          {activeTab === 'daily_briefing' && <DailyExecutiveBriefingScreen />}

          {/* EMPRESA & ADMINISTRAÇÃO */}
          {activeTab === 'companies' && <CompaniesTenantsScreen />}
          {activeTab === 'company_detail' && <CompanyDetail360Screen />}
          {activeTab === 'company_provisioning' && <ProvisioningWizardScreen />}
          {activeTab === 'security_permissions' && <SecurityPermissionsScreen />}
          {activeTab === 'security_control_center' && <SecurityControlCenterPanel isDark={isDark} />}
          {activeTab === 'data_backup_recovery' && <DataBackupRecoveryPanel isDark={isDark} />}
          {activeTab === 'competency_center' && <ProfessionalCompetencyCenterPanel isDark={isDark} />}
          {activeTab === 'intelligence_memory_center' && <MemoryLearningTrainingPanel isDark={isDark} />}
          {activeTab === 'org_teams_center' && <OrgChartAndTeamsPanel isDark={isDark} />}
          {activeTab === 'enterprise_ops_center' && <EnterpriseOperationsPanel isDark={isDark} />}
          {activeTab === 'bi_performance_center' && <BusinessIntelligenceControlPanel isDark={isDark} />}
          {activeTab === 'integration_hub' && <IntegrationHubPanel isDark={isDark} />}
          {activeTab === 'product_studio' && <ProductStudioPanel isDark={isDark} />}
          {activeTab === 'digital_company_commerce' && <DigitalCompanyCommercePanel isDark={isDark} />}
          {activeTab === 'plans_subscriptions' && <PlansSubscriptionsScreen />}
          {activeTab === 'billing_payments' && <BillingPaymentsScreen />}
          {activeTab === 'discovery_expansion' && <DiscoveryExpansionScreen />}
          {activeTab === 'audit_evidence' && <AuditEvidenceReceiptsScreen />}
          {activeTab === 'settings_scheduler' && <SettingsSchedulerScreen />}

          {/* MOTORES TÉCNICOS (EXIBIDOS APENAS NO MODO AVANÇADO) */}
          {activeTab === 'runtime_router' && <RuntimeRouterScreen />}
          {activeTab === 'evidence_gate' && <EvidenceGateScreen />}
          {activeTab === 'remote_commands' && <RemoteCommandsScreen />}
          {activeTab === 'knowledge_necessity' && <KnowledgeNecessityScreen />}
          {activeTab === 'mnca_500' && <Mnca500Screen />}
          {activeTab === 'passports_eligibility' && <PassportsEligibilityScreen />}
          {activeTab === 'regulatory_watch' && <RegulatoryWatchScreen />}
          {activeTab === 'client_policies' && <ClientPoliciesCpeaaScreen />}
          {activeTab === 'training_center' && <TrainingCompetencyScreen />}
          {activeTab === 'reliability_measurement' && <ReliabilityErrorScreen />}
          {activeTab === 'client_acceptance' && <ClientAcceptanceRevisionScreen />}
          {activeTab === 'master_certification' && <MasterValidationCertificationScreen />}
          {activeTab === 'otctec_lab' && <OperationalLabOtctecScreen />}
          {activeTab === 'enterprise_pilot' && <EnterprisePilotScreen />}
          {activeTab === 'document_studio' && <DocumentStudioScreen />}
          {activeTab === 'brand_stationery' && <BrandStationeryScreen />}
          {activeTab === 'master_prompt_registry' && <MasterPromptRegistryScreen />}

        </div>
      </main>
    </div>
    </NavigationContext.Provider>
  );
}

