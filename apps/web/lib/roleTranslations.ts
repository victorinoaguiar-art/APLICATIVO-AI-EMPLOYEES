import roleNameTranslations from '../app/roleNameTranslations.json';
import { getClientRolePlaybook } from './rolePlaybook';

const ROLE_NAME_MAP: Record<string, string> = roleNameTranslations as Record<string, string>;

const DEPARTMENT_MAP: Record<string, string> = {
  Strategy: 'Estratégia',
  Sales: 'Vendas',
  Marketing: 'Marketing',
  'Customer Service': 'Atendimento ao Cliente',
  Finance: 'Finanças',
  Accounting: 'Contabilidade',
  'Tax & Compliance': 'Fiscalidade e Conformidade',
  HR: 'Recursos Humanos',
  Procurement: 'Compras e Aprovisionamento',
  Inventory: 'Inventário',
  Logistics: 'Logística',
  Operations: 'Operações',
  Projects: 'Projectos',
  Legal: 'Jurídico',
  Audit: 'Auditoria',
  IT: 'Tecnologias de Informação',
  Product: 'Produto',
  'International Trade': 'Comércio Internacional',
  Construction: 'Construção Civil',
  'Healthcare Admin': 'Administração de Saúde',
  Education: 'Educação',
  'Real Estate': 'Imobiliário',
  Hospitality: 'Hotelaria e Turismo',
  Retail: 'Retalho',
  'Workforce Management': 'Gestão de Força de Trabalho',
  Documents: 'Documentação',
  'Banking & Financial Services': 'Banca e Serviços Financeiros',
  Insurance: 'Seguros',
  'Agriculture & Agribusiness': 'Agricultura e Agronegócio',
  Manufacturing: 'Indústria e Manufactura',
  'Energy & Utilities': 'Energia e Serviços Públicos',
  Telecommunications: 'Telecomunicações',
  Mining: 'Mineração',
  'Oil & Gas': 'Petróleo e Gás',
  'Public Administration': 'Administração Pública',
  'Facilities Management': 'Gestão de Instalações',
  'Security & Safety': 'Segurança e Protecção',
  'ESG & Sustainability': 'ESG e Sustentabilidade',
  'Research & Intelligence': 'Investigação e Inteligência',
  'Media & Creator Economy': 'Média e Economia Criativa',
  'Aviation & Airports': 'Aviação e Aeroportos',
  'Pharma & Life Sciences Admin': 'Farmacêutica e Ciências da Vida',
  'Franchise & Multi-site Operations': 'Franchising e Multi-Unidades',
  'Data & AI Operations': 'Operações de Dados e IA'
};

const TOOL_KEY_MAP: Record<string, string> = {
  'T.ERP.MULTI': 'ERP Multi-Sistema',
  'T.ERP.PRIMAVERA': 'ERP Primavera',
  'T.ERP.SAP': 'ERP SAP',
  'T.ERP.ODOO': 'ERP Odoo',
  'T.ERP.PHC': 'ERP PHC',
  'T.ERP.SAGE': 'ERP Sage',
  'T.ERP.DYNAMICS': 'ERP Dynamics 365',
  'T.DOCS.GENERATOR': 'Gerador de Documentos',
  'T.COMM.GMAIL': 'Email Corporativo',
  'T.COMM.WHATSAPP': 'WhatsApp',
  'T.COMM.SLACK': 'Slack',
  'T.CRM.HUBSPOT': 'CRM HubSpot',
  'T.DEV.GITHUB': 'GitHub',
  'T.RUNTIME.LLM': 'Motor de IA',
  'T.DATA.SQL': 'Base de Dados SQL',
  'T.FIN.BILLING': 'Facturação e Pagamentos',
  'T.STORAGE.FILES': 'Armazenamento de Ficheiros',
  'T.COMM.WHATSAPP.CLOUD': 'WhatsApp Business Cloud',
  'T.GOV.AGT.OFFICIAL_API': 'API Oficial AGT (Read-Only / HITL)',
  'T.GOV.INSS.OFFICIAL_API': 'API Oficial INSS (Read-Only / HITL)'
};

export function translateRoleName(displayName: string): string {
  return ROLE_NAME_MAP[displayName] || displayName;
}

export function translateDepartment(department: string): string {
  return DEPARTMENT_MAP[department] || department;
}

export function translateApprovalPolicy(policy: string): string {
  if (policy === 'AP.HUMAN_REQUIRED') return 'Aprovação Humana Obrigatória';
  if (policy === 'AP.NONE') return 'Execução Autónoma';
  return policy;
}

export function translateRoleMission(role: {
  role_key?: string;
  display_name: string;
  department: string;
  risk: { level: string };
  approval_policy: string;
}): string {
  const pb = getClientRolePlaybook({
    role_key: role.role_key || '',
    display_name: role.display_name,
    department: role.department,
    risk: role.risk,
    approval_policy: role.approval_policy
  });
  const deliverables = pb.deliverables.slice(0, 2).join(', ');
  return `${pb.businessMissionPt} Entregáveis: ${deliverables}.`;
}

export function translateToolKey(toolKey: string): string {
  return TOOL_KEY_MAP[toolKey] || toolKey;
}
