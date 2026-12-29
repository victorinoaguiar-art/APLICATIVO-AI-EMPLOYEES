export type MobileScreenId =
  | 'login'
  | 'company_select'
  | 'dashboard'
  | 'catalog'
  | 'employee_profile'
  | 'hiring'
  | 'chat'
  | 'voice'
  | 'tasks'
  | 'departments'
  | 'documents'
  | 'approvals'
  | 'notifications'
  | 'integrations'
  | 'indicators'
  | 'training'
  | 'subscription'
  | 'settings_security';

export interface MobileScreenDefinition {
  id: MobileScreenId;
  title: string;
  section: string;
  offlineAllowed: boolean;
  requiresAuth: boolean;
}

export const MOBILE_SCREENS_18: readonly MobileScreenDefinition[] = [
  { id: 'login', title: 'Login', section: 'Acesso', offlineAllowed: false, requiresAuth: false },
  { id: 'company_select', title: 'Selecção de Empresa', section: 'Acesso', offlineAllowed: true, requiresAuth: true },
  { id: 'dashboard', title: 'Dashboard', section: 'Principal', offlineAllowed: true, requiresAuth: true },
  { id: 'catalog', title: 'Catálogo de Funcionários', section: 'Equipa', offlineAllowed: true, requiresAuth: true },
  { id: 'employee_profile', title: 'Perfil Profissional', section: 'Equipa', offlineAllowed: true, requiresAuth: true },
  { id: 'hiring', title: 'Contratação', section: 'Equipa', offlineAllowed: false, requiresAuth: true },
  { id: 'chat', title: 'Conversação', section: 'Trabalho', offlineAllowed: true, requiresAuth: true },
  { id: 'voice', title: 'Comunicação por Voz', section: 'Trabalho', offlineAllowed: false, requiresAuth: true },
  { id: 'tasks', title: 'Tarefas', section: 'Trabalho', offlineAllowed: true, requiresAuth: true },
  { id: 'departments', title: 'Departamentos', section: 'Organização', offlineAllowed: true, requiresAuth: true },
  { id: 'documents', title: 'Documentos', section: 'Organização', offlineAllowed: true, requiresAuth: true },
  { id: 'approvals', title: 'Aprovações', section: 'Segurança', offlineAllowed: false, requiresAuth: true },
  { id: 'notifications', title: 'Notificações', section: 'Principal', offlineAllowed: true, requiresAuth: true },
  { id: 'integrations', title: 'Integrações', section: 'Organização', offlineAllowed: false, requiresAuth: true },
  { id: 'indicators', title: 'Indicadores', section: 'Gestão', offlineAllowed: true, requiresAuth: true },
  { id: 'training', title: 'Formação', section: 'Equipa', offlineAllowed: true, requiresAuth: true },
  { id: 'subscription', title: 'Subscrição', section: 'Gestão', offlineAllowed: false, requiresAuth: true },
  { id: 'settings_security', title: 'Configurações e Segurança', section: 'Segurança', offlineAllowed: true, requiresAuth: true }
] as const;
