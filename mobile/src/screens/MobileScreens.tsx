import React from 'react';
import type { MobileScreenId } from './index';

export interface MobileAppViewModel {
  screen: MobileScreenId;
  activeCompany: string;
  isOnline: boolean;
  biometricLocked: boolean;
  emergencySuspended: boolean;
  offlineQueueCount: number;
  statusMessage: string | null;
  onNavigate: (id: MobileScreenId) => void;
  onLogin: () => void;
  onLogout: () => void;
  onToggleOffline: () => void;
  onToggleBiometric: () => void;
  onEnqueueDraft: (label: string) => void;
  onSyncQueue: () => void;
  onEmergencySuspend: () => void;
}

export function renderActiveMobileScreen(vm: MobileAppViewModel): React.ReactElement {
  const boxStyle: React.CSSProperties = {
    backgroundColor: '#0f172a',
    border: '1px solid rgba(148,163,184,0.22)',
    borderRadius: 12,
    padding: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 10
  };
  const btnStyle: React.CSSProperties = {
    padding: '10px 14px',
    borderRadius: 8,
    border: 'none',
    backgroundColor: '#2563eb',
    color: '#ffffff',
    fontWeight: 700,
    cursor: 'pointer'
  };

  switch (vm.screen) {
    case 'login':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'login' },
        React.createElement('h2', null, 'Início de Sessão Seguro'),
        React.createElement('p', null, 'Autenticação por sessão cifrada (expo-secure-store) com suporte a biometria local.'),
        React.createElement('button', { style: btnStyle, onClick: vm.onLogin }, 'Entrar na Plataforma')
      );
    case 'company_select':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'company_select' },
        React.createElement('h2', null, 'Selecção de Empresa'),
        React.createElement('p', null, `Empresa activa: ${vm.activeCompany}`),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onNavigate('dashboard') }, 'Abrir Dashboard')
      );
    case 'dashboard':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'dashboard' },
        React.createElement('h2', null, 'Dashboard Executivo (AOA)'),
        React.createElement('p', null, `Estado de rede: ${vm.isOnline ? 'Online' : 'Offline controlado'} · Fila offline: ${vm.offlineQueueCount}`),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onNavigate('catalog') }, 'Ver 500 Funcionários'),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onNavigate('approvals') }, 'Aprovações (Online)'),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onNavigate('integrations') }, 'Centro Universal de Integrações')
      );
    case 'catalog':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'catalog' },
        React.createElement('h2', null, 'Catálogo de Funcionários (500)'),
        React.createElement('p', null, 'Consulta offline/online de especialidades por departamento.'),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onNavigate('employee_profile') }, 'Abrir Perfil Profissional')
      );
    case 'employee_profile':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'employee_profile' },
        React.createElement('h2', null, 'Perfil Profissional'),
        React.createElement('p', null, 'Competências, procedimentos, nível de maturidade EP e limites financeiros AOA.'),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onNavigate('hiring') }, 'Contratar Funcionário')
      );
    case 'hiring':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'hiring' },
        React.createElement('h2', null, 'Contratação (Online)'),
        React.createElement('p', null, 'Contratação supervisionada com entrevista simulada e definição de política HITL.')
      );
    case 'chat':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'chat' },
        React.createElement('h2', null, 'Conversação'),
        React.createElement('p', null, 'Rascunhos offline são guardados na fila idempotente e sincronizados quando a rede regressa.'),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onEnqueueDraft('Rascunho de conversa móvel') }, 'Guardar Rascunho')
      );
    case 'voice':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'voice' },
        React.createElement('h2', null, 'Comunicação por Voz (PT-AO / PT-PT)'),
        React.createElement('p', null, 'Operações sensíveis ou pagamentos exigem confirmação visual obrigatória — nunca apenas por voz.')
      );
    case 'tasks':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'tasks' },
        React.createElement('h2', null, 'Tarefas'),
        React.createElement('p', null, 'Acompanhamento de tarefas pendentes, em execução e concluídas.'),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onEnqueueDraft('Tarefa em rascunho') }, 'Adicionar Rascunho Offline'),
        React.createElement('button', { style: btnStyle, onClick: vm.onSyncQueue }, 'Sincronizar Fila')
      );
    case 'departments':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'departments' },
        React.createElement('h2', null, 'Departamentos'),
        React.createElement('p', null, '44 departamentos e organograma digital com delegações autorizadas.')
      );
    case 'documents':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'documents' },
        React.createElement('h2', null, 'Documentos, Câmara & Digitalização'),
        React.createElement('p', null, 'Captura de documentos, digitalização e fila de upload com controlo SHA-256.'),
        React.createElement('button', { style: btnStyle, onClick: () => vm.onEnqueueDraft('Captura documental câmara') }, 'Simular Digitalização')
      );
    case 'approvals':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'approvals' },
        React.createElement('h2', null, 'Aprovações (Online Apenas)'),
        React.createElement('p', null, 'Aprovação humana obrigatória para operações financeiras e lançamentos definitivos.')
      );
    case 'notifications':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'notifications' },
        React.createElement('h2', null, 'Notificações'),
        React.createElement('p', null, 'Alertas de prazos fiscais, aprovações pendentes e falhas de sincronização.')
      );
    case 'integrations':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'integrations' },
        React.createElement('h2', null, 'Integrações (Centro Universal)'),
        React.createElement('p', null, 'Estado de conectores: ContaAI, Primavera multiversão, bancos Angola e Microsoft/Google.')
      );
    case 'indicators':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'indicators' },
        React.createElement('h2', null, 'Indicadores (AOA)'),
        React.createElement('p', null, 'KPIs financeiros, produtividade e reconciliações em moeda Kwanza (AOA).')
      );
    case 'training':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'training' },
        React.createElement('h2', null, 'Formação'),
        React.createElement('p', null, 'Manuais internos, procedimentos aprovados e avaliações práticas.')
      );
    case 'subscription':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'subscription' },
        React.createElement('h2', null, 'Subscrição'),
        React.createElement('p', null, 'Gestão de plano, créditos e limites financeiros em AOA.')
      );
    case 'settings_security':
      return React.createElement(
        'section',
        { style: boxStyle, 'data-screen': 'settings_security' },
        React.createElement('h2', null, 'Configurações e Segurança'),
        React.createElement('p', null, `Biometria local: ${vm.biometricLocked ? 'BLOQUEADA' : 'DESBLOQUEADA'} · Suspensão de emergência: ${vm.emergencySuspended ? 'ACTIVA' : 'INACTIVA'}`),
        React.createElement('button', { style: btnStyle, onClick: vm.onToggleBiometric }, vm.biometricLocked ? 'Desbloquear Biometria' : 'Bloquear com Biometria'),
        React.createElement('button', { style: btnStyle, onClick: vm.onToggleOffline }, vm.isOnline ? 'Simular Modo Offline' : 'Voltar a Online'),
        React.createElement('button', { style: { ...btnStyle, backgroundColor: '#dc2626' }, onClick: vm.onEmergencySuspend }, 'Suspensão de Emergência'),
        React.createElement('button', { style: { ...btnStyle, backgroundColor: '#475569' }, onClick: vm.onLogout }, 'Encerrar Sessão')
      );
  }
}
