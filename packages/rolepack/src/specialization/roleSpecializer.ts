import { RolePack } from '@ai-employee/shared';
import { CANONICAL_500_ROLES } from '../catalog/catalogDefinitions.js';
import {
  MaturityLevel,
  OverlapClassification,
  ProfessionalProcedure,
  RoleOverlapFinding,
  StructuredProfessionalProfile,
  validateProfessionalProfile
} from './profileSchema.js';
import { getDepartmentSpec } from './departmentSpecs.js';
import { getKnowledgeRuleIdsForDepartment } from './knowledgeCatalog.js';
import {
  PRIORITY_15_AND_COMPANION_BLUEPRINTS,
  PRIORITY_15_ROLE_KEYS,
  buildPriorityProcedures
} from './priority15Profiles.js';
import {
  DOMAIN_SPECIALIZATION_BY_KEY,
  materializeDomainProcedures
} from './domains/index.js';

import {
  analyzeMaterialDifferentiation500,
  ProfileDifferentiationReport
} from './materialDifferentiationAnalyzer.js';
import {
  EMPTY_MATURITY_EVIDENCE,
  ProfessionalMaturityEngine
} from './maturityEngine.js';

export const PROFILE_SCHEMA_VERSION = '1.2.0';

// Archetype descriptions in Portuguese (Portugal) for genuine functional composition
const ARCHETYPE_FUNCTIONS: Record<string, { label: string; method: string; output: string; step: string }> = {
  EXE: { label: 'Execução operacional', method: 'Execução padronizada orientada a checklist', output: 'Registo de execução e resumo operacional', step: 'Executar actividade operacional respeitando política HITL' },
  ANA: { label: 'Análise técnica', method: 'Decomposição quantitativa/qualitativa e validação cruzada', output: 'Relatório analítico com pressupostos e desvios', step: 'Analisar indicadores, tendências e inconsistências' },
  REV: { label: 'Revisão independente', method: 'Verificação crítica contra critérios e normas', output: 'Parecer de revisão com achados priorizados', step: 'Rever exactidão, completude e conformidade' },
  MAN: { label: 'Gestão e coordenação', method: 'Priorização de carteira, KPIs e acompanhamento de donos/prazos', output: 'Painel de gestão e plano de acção', step: 'Consolidar prioridades, metas e responsáveis' },
  COA: { label: 'Coordenação colaborativa', method: 'Alinhamento interdepartamental e gestão de dependências', output: 'Mapa de coordenação e pendências', step: 'Coordenar dependências e escalações entre áreas' },
  PLN: { label: 'Planeamento estruturado', method: 'Cronogramas, cenários e alocação de recursos', output: 'Plano operacional ou estratégico faseado', step: 'Estruturar metas, horizontes, riscos e marcos' },
  WRI: { label: 'Redacção documental', method: 'Estruturação executiva formal em Português de Portugal', output: 'Documento formal estruturado (PDF/DOCX)', step: 'Redigir conteúdo técnico com cabeçalho, secções e controlo de versão' },
  SUP: { label: 'Apoio à decisão e suporte', method: 'Triagem de informação e apresentação de alternativas fundamentadas', output: 'Síntese executiva de suporte à decisão', step: 'Sintetizar opções, prós/contras e riscos' },
  MON: { label: 'Monitorização contínua', method: 'Acompanhamento de desvios, vencimentos e gatilhos de alerta', output: 'Boletim de alertas e estado de conformidade', step: 'Monitorizar limiares, prazos e anomalias' }
};

// Human-friendly Portuguese specialty hints derived from real role_key tokens
const TOKEN_TRANSLATIONS: Record<string, string> = {
  account: 'contas', accounts: 'contas', accounting: 'contabilidade', payable: 'a pagar', receivable: 'a receber',
  audit: 'auditoria', bank: 'banca e extractos', billing: 'facturação', board: 'conselho de administração',
  budget: 'orçamento', business: 'negócio', campaign: 'campanhas', capacity: 'capacidade', cash: 'caixa',
  claims: 'sinistros', closure: 'encerramento', collections: 'cobranças', compliance: 'conformidade',
  construction: 'construção', content: 'conteúdo', contract: 'contratos', control: 'controlo',
  corporate: 'societário', cost: 'custos', credit: 'crédito', customer: 'cliente', cybersecurity: 'cibersegurança',
  data: 'dados', decision: 'decisão', designer: 'design documental', document: 'documentos',
  email: 'correspondência electrónica', employee: 'colaborador', energy: 'energia', evidence: 'evidências',
  exception: 'excepções', expansion: 'expansão', expense: 'despesas', filing: 'declarações',
  finance: 'finanças', financial: 'financeiro', fixed: 'activos fixos', assets: 'activos',
  flow: 'fluxo', forecast: 'previsão', form: 'formulários', formatter: 'formatação',
  fraud: 'detecção de anomalias', generation: 'geração', governance: 'governação', government: 'administração pública',
  grant: 'apoios e subvenções', helpdesk: 'apoio interno', hr: 'recursos humanos', hse: 'HSE e segurança',
  incident: 'incidentes', inspection: 'inspecção', intelligence: 'inteligência', internal: 'interno',
  interview: 'entrevistas', inventory: 'inventário', invoice: 'facturas', it: 'tecnologias de informação',
  journal: 'diário contabilístico', key: 'contas-chave', kpi: 'indicadores KPI', lead: 'oportunidades',
  leave: 'férias e ausências', legal: 'jurídico', letter: 'correspondência formal', license: 'licenças',
  litigation: 'contencioso', logistics: 'logística', maintenance: 'manutenção', management: 'gestão',
  manager: 'gestor', manual: 'manuais', marketing: 'marketing', media: 'comunicação', milestone: 'marcos',
  mine: 'mineração', monitoring: 'monitorização', negotiation: 'negociação', network: 'rede',
  obligation: 'obrigações', offboarding: 'saída de colaboradores', oil: 'petróleo e gás', onboarding: 'integração',
  operations: 'operações', opportunity: 'oportunidades', overstock: 'excesso de stock', payment: 'pagamentos',
  payroll: 'salários', pdf: 'ficheiros PDF', performance: 'desempenho', pipeline: 'pipeline comercial',
  planner: 'planeamento', planning: 'planeamento', policy: 'políticas', preparation: 'preparação',
  presentation: 'apresentações', prevention: 'prevenção', process: 'processos', procurement: 'aprovisionamento',
  product: 'produto', productivity: 'produtividade', profitability: 'rentabilidade', project: 'projectos',
  proofreader: 'revisão linguística', proposal: 'propostas', public: 'público', purchase: 'ordens de compra',
  qa: 'garantia de qualidade', qualification: 'qualificação', quality: 'qualidade', quantity: 'quantidades',
  quotation: 'cotações', reconciliation: 'reconciliação', recruitment: 'recrutamento', regulatory: 'regulatório',
  renewal: 'renovações', replenishment: 'reposição', report: 'relatórios', reporting: 'reporte',
  representative: 'representação comercial', research: 'investigação', resolution: 'resolução',
  retention: 'retenção', review: 'revisão', reviewer: 'revisor', rfq: 'pedidos de cotação (RFQ)',
  risk: 'risco', safety: 'segurança', sales: 'vendas', savings: 'poupança', scheduler: 'agendamento',
  screening: 'triagem', security: 'segurança', segregation: 'segregação de funções', seo: 'optimização SEO',
  shelf: 'validades', site: 'obra e estaleiro', skills: 'competências', sla: 'níveis de serviço (SLA)',
  slow: 'baixa rotação', social: 'redes sociais', sop: 'procedimentos (SOP)', spreadsheet: 'folhas de cálculo',
  stock: 'stock', stockout: 'ruptura de stock', strategy: 'estratégia', supplier: 'fornecedores',
  support: 'suporte', surveying: 'medições e orçamentação', task: 'tarefas', tax: 'fiscalidade',
  template: 'modelos', tender: 'concursos públicos', testing: 'testes', training: 'formação',
  transaction: 'transacções', transfer: 'transferências', treasury: 'tesouraria', upsell: 'expansão de conta',
  vat: 'IVA', verification: 'verificação', warehouse: 'armazém', word: 'documentos Word',
  workflow: 'fluxos de trabalho', workforce: 'força de trabalho', writer: 'redacção',
  cross: 'venda cruzada', sell: 'venda', win: 'recuperação', back: 'de clientes', moving: 'rotação',
  life: 'validade', follow: 'acompanhamento', up: 'periódico', assistant: 'apoio especializado',
  analysis: 'análise', analyst: 'analista', order: 'encomendas', quote: 'cotações', comparison: 'comparação',
  evaluation: 'avaliação', calendar: 'calendário', closing: 'encerramento', consolidation: 'consolidação',
  classification: 'classificação', store: 'loja', pricing: 'preços', demand: 'procura'
};

function humanizeRoleKeyPt(roleKey: string): string {
  const tokens = roleKey.split('_').filter(Boolean);
  const translated = tokens
    .map(t => TOKEN_TRANSLATIONS[t] || t)
    .filter((v, i, arr) => i === 0 || v !== arr[i - 1]);
  return translated.join(' · ');
}

function getResponsibilityLevel(role: RolePack): StructuredProfessionalProfile['identity']['responsibilityLevel'] {
  if (role.role_key.includes('director') || role.role_key.includes('board')) return 'DIRECCAO';
  if (role.role_key.includes('manager') || role.role_key.includes('coordinator') || role.role_key.includes('planner')) return 'COORDENACAO';
  if (role.risk.level === 'R4' || role.role_key.includes('audit') || role.role_key.includes('tax') || role.role_key.includes('legal')) return 'ESPECIALISTA';
  if (role.role_key.includes('assistant') || role.role_key.includes('screening') || role.role_key.includes('formatter')) return 'OPERACIONAL';
  return 'TECNICO';
}

function inferRoleDeterministicEngine(role: RolePack, deptEngine: string | null): string | null {
  const rk = role.role_key;
  if (rk === 'bank_reconciliation' || rk === 'accounting_assistant' || rk === 'reconciliation' || rk === 'closing' || rk === 'journal_preparation' || rk === 'inventory_accounting') return 'ACCOUNTING_PGC';
  if (rk === 'collections' || rk === 'accounts_receivable' || rk === 'credit_control') return 'COLLECTIONS_AGING';
  if (rk === 'inventory' || rk === 'replenishment' || rk === 'stockout_prevention' || rk === 'stock_reconciliation' || rk === 'warehouse') return 'INVENTORY_CONTROL';
  if (rk === 'procurement' || rk === 'quote_comparison' || rk === 'rfq' || rk === 'supplier_evaluation') return 'PROCUREMENT_RFQ';
  if (rk === 'financial_analysis' || rk === 'profitability' || rk === 'cost_control' || rk === 'cash_flow' || rk === 'budget') return 'FINANCIAL_ANALYSIS';
  if (rk === 'pipeline_manager' || rk === 'sales_forecast' || rk === 'quotation') return 'COMMERCIAL_MARGIN';
  if (rk === 'internal_audit' || rk === 'transaction_testing' || rk === 'segregation_of_duties' || rk === 'control_testing') return 'AUDIT_CONTROLS';
  if (rk === 'payroll_tax' || rk === 'vat' || rk === 'tax_review' || rk === 'corporate_tax') return 'FISCAL_AGT_INSS';
  if (rk === 'project_manager' || rk === 'project_planner' || rk === 'project_cost') return 'ENGINEERING_BOQ';
  return deptEngine;
}

function buildRoleProcedures(
  role: RolePack,
  deptSpec: ReturnType<typeof getDepartmentSpec>,
  specialtyPt: string,
  deterministicEngineKey: string | null
): ProfessionalProcedure[] {
  const rk = role.role_key;
  const upper = rk.toUpperCase();
  const focus = humanizeRoleKeyPt(rk);
  const archLabels = (role.archetypes || ['EXE']).map(a => ARCHETYPE_FUNCTIONS[a] || ARCHETYPE_FUNCTIONS.EXE);
  const isHitl = role.approval_policy === 'AP.HUMAN_REQUIRED';
  const primaryTool = role.tools.required[0] || 'T.DOCS.GENERATOR';

  const baseStatus = deterministicEngineKey ? 'EXECUTAVEL' : 'CONFIGURADO';
  const reviewStatus = isHitl ? 'DEPENDENTE_REVISAO_HUMANA' : 'CONFIGURADO';

  const p1: ProfessionalProcedure = {
    id: `PROC-${upper}-P01`,
    roleKey: rk,
    name: `Análise e recolha de dados de ${focus}`,
    description: `Verificar dados obrigatórios, documentos de suporte e período de referência antes de executar trabalhos de ${specialtyPt}.`,
    objective: `Garantir completude documental e ausência de contradições para ${role.display_name}.`,
    startConditions: ['Empresa seleccionada e autorizada', `Pedido no âmbito de ${deptSpec.departmentPt}`],
    requiredDocuments: deptSpec.dependencies.slice(0, 2),
    requiredData: [`Âmbito específico de ${focus}`, 'Período de referência', 'Identificação da empresa'],
    optionalData: ['Histórico anterior', 'Observações do utilizador'],
    activitySequence: [
      `Confirmar dados de entrada exigidos para ${focus}`,
      'Detectar lacunas, expirações ou contradições nos anexos',
      'Agrupar perguntas objectivas caso faltem dados essenciais'
    ],
    validationRules: ['Proibido inventar valores ausentes', 'Preservar moeda AOA e jurisdição Angola'],
    tools: [primaryTool],
    calculations: deterministicEngineKey ? [`Validação prévia para motor ${deterministicEngineKey}`] : ['Conferência qualitativa de completude'],
    decisionCriteria: ['Prosseguir apenas com dados suficientes ou executar parte não bloqueada'],
    errorHandling: ['Marcar tarefa como AGUARDA_INFORMACAO quando faltar dado obrigatório'],
    expectedOutput: `Diagnóstico de prontidão e checklist de entradas para ${focus}`,
    completionCriteria: ['Todos os campos obrigatórios classificados'],
    requiresApproval: false,
    humanOwner: deptSpec.humanOwner,
    status: 'EXECUTAVEL',
    version: PROFILE_SCHEMA_VERSION
  };

  const p2: ProfessionalProcedure = {
    id: `PROC-${upper}-P02`,
    roleKey: rk,
    name: `Execução especializada: ${focus}`,
    description: `Aplicar o método de ${archLabels[0].label.toLowerCase()} específico para ${specialtyPt} no departamento de ${deptSpec.departmentPt}.`,
    objective: `Produzir análise, mapa ou documento técnico correspondente às responsabilidades de ${role.display_name}.`,
    startConditions: [`Procedimento PROC-${upper}-P01 validado`],
    requiredDocuments: deptSpec.documents.slice(0, 2),
    requiredData: [`Parâmetros operacionais de ${focus}`, 'Unidade de medida ou moeda aplicável'],
    optionalData: ['Metas departamentais', 'Critérios de prioridade'],
    activitySequence: [
      archLabels[0].step,
      ...(archLabels[1] ? [archLabels[1].step] : [`Conferir consistência técnica dos dados de ${focus}`]),
      `Estruturar o resultado no formato de entrega (${deptSpec.documents[0] || 'Relatório Técnico'})`
    ],
    validationRules: ['Coerência interna entre dados, cálculos e conclusões', 'Separação entre facto confirmado e estimativa'],
    tools: role.tools.required.length ? role.tools.required : ['T.DOCS.GENERATOR'],
    calculations: deterministicEngineKey ? [`Execução via motor ${deterministicEngineKey} quando aplicável`] : ['Indicadores e contagens do domínio'],
    decisionCriteria: [`Aderência aos KPIs: ${deptSpec.kpis.slice(0, 2).join(', ')}`],
    errorHandling: ['Reportar inconsistências sem alterar silenciosamente os dados de origem'],
    expectedOutput: `${deptSpec.documents[0] || 'Relatório'} especializado em ${focus}`,
    completionCriteria: ['Entrega aderente ao âmbito da função', 'Limitações explicitadas'],
    requiresApproval: isHitl,
    humanOwner: deptSpec.humanOwner,
    status: baseStatus,
    version: PROFILE_SCHEMA_VERSION
  };

  const p3: ProfessionalProcedure = {
    id: `PROC-${upper}-P03`,
    roleKey: rk,
    name: `Controlo de qualidade e escalação de ${focus}`,
    description: `Rever riscos, limitações profissionais e necessidade de aprovação humana antes de finalizar entregáveis de ${role.display_name}.`,
    objective: 'Assegurar conformidade interna, respeito por permissões e rastreabilidade documental.',
    startConditions: [`Resultado preliminar produzido em PROC-${upper}-P02`],
    requiredDocuments: [`Entregável preliminar de ${focus}`],
    requiredData: ['Nível de risco da função', 'Política de aprovação aplicável'],
    optionalData: ['Observações do revisor humano'],
    activitySequence: [
      'Conferir critérios de qualidade PT-PT, moeda AOA e fontes verificadas',
      `Verificar restrições de segurança (${role.risk.level} / ${role.approval_policy})`,
      isHitl
        ? `Encaminhar obrigatoriamente para revisão de ${deptSpec.humanOwner}`
        : `Registar versão e disponibilizar entrega com limitações explícitas`
    ],
    validationRules: ['Zero execução externa não autorizada', 'Zero referência legal fabricada'],
    tools: ['T.DOCS.GENERATOR'],
    calculations: ['Conferência final de totais e coerência quando aplicável'],
    decisionCriteria: [isHitl ? 'Bloqueado até aprovação humana' : 'Elegível para entrega interna supervisionada'],
    errorHandling: ['Rejeitar conclusão definitiva quando persistir lacuna crítica'],
    expectedOutput: `Parecer de qualidade e entregável final versionado (${focus})`,
    completionCriteria: ['Estado de aprovação e limitações documentados'],
    requiresApproval: isHitl,
    humanOwner: deptSpec.humanOwner,
    status: reviewStatus,
    version: PROFILE_SCHEMA_VERSION
  };

  return [p1, p2, p3];
}

export function buildStructuredProfileForRole(role: RolePack): StructuredProfessionalProfile {
  const deptSpec = getDepartmentSpec(role.department);
  const blueprint = PRIORITY_15_AND_COMPANION_BLUEPRINTS[role.role_key];
  const domainSpec = !blueprint ? DOMAIN_SPECIALIZATION_BY_KEY[role.role_key] : undefined;
  const deptEngine = deptSpec.deterministicEngineKey;
  const deterministicEngineKey = blueprint
    ? blueprint.deterministicEngineKey
    : inferRoleDeterministicEngine(role, deptEngine);

  const knowledgeRuleIds = blueprint
    ? blueprint.knowledgeRuleIds
    : getKnowledgeRuleIdsForDepartment(role.department);

  const archLabels = (role.archetypes || ['EXE']).map(a => ARCHETYPE_FUNCTIONS[a] || ARCHETYPE_FUNCTIONS.EXE);
  const focusPt = humanizeRoleKeyPt(role.role_key);

  const isPriority15 = Boolean(blueprint && blueprint.priorityOrder !== null);
  const specializationOrigin: StructuredProfessionalProfile['specializationOrigin'] = blueprint
    ? (isPriority15 ? 'INDIVIDUAL_PRIORITARIO' : 'INDIVIDUAL_CONTRASTE')
    : (domainSpec && !domainSpec.retainEp1Justification
        ? 'INDIVIDUAL_ESPECIALIZADO'
        : 'COMPOSICAO_DEPARTAMENTAL_DOMINIO');

  const specialty = blueprint
    ? blueprint.specialty
    : (domainSpec
        ? domainSpec.specialtyPt
        : `${deptSpec.departmentPt} — especialidade operacional em ${focusPt} (${archLabels.map(a => a.label).join(' + ')})`);

  const procedures = blueprint
    ? buildPriorityProcedures(blueprint)
    : (domainSpec
        ? materializeDomainProcedures(domainSpec, deptSpec.humanOwner, PROFILE_SCHEMA_VERSION, role.approval_policy === 'AP.HUMAN_REQUIRED', Boolean(deterministicEngineKey))
        : buildRoleProcedures(role, deptSpec, specialty, deterministicEngineKey));

  const requiredTools = role.tools.required.length ? [...role.tools.required] : ['T.DOCS.GENERATOR'];
  const availableTools = requiredTools.filter(t => t === 'T.DOCS.GENERATOR');
  const missingExternalTools = requiredTools.filter(t => t !== 'T.DOCS.GENERATOR');

  const isTestedDeterministically = procedures.some(p => p.status === 'TESTADO');

  // Strict honesty rule (AE-01.3.1 §4–§6):
  // NEVER assign EP2/EP3/EP4/EP5 automatically during profile construction.
  // Baseline starts at EP1 until ProfessionalMaturityEngine evaluates material
  // differentiation (EP2) and persisted runtime evidence (EP3+).
  const initialMaturityLevel: MaturityLevel = 'EP1';
  const maturityLevel: MaturityLevel = 'EP1';

  const profile: StructuredProfessionalProfile = {
    profileVersion: PROFILE_SCHEMA_VERSION,
    initialMaturityLevel,
    maturityLevel,
    maturityEvidence: blueprint
      ? `Ficha estruturada individual A–H com ${procedures.length} procedimentos especializados e regras de conhecimento AO.`
      : `Ficha estruturada composicional (Departamento ${deptSpec.departmentPt} + arquétipos ${(role.archetypes || []).join('/')} + foco ${focusPt}) com ${procedures.length} procedimentos materiais.`,
    pendingRequirements: [
      'Avaliação com IA real (Camada 4 — pendente de orçamento autorizado)',
      'Revisão profissional humana especializada em Angola (Camada 5)',
      ...(missingExternalTools.length ? [`Configurar credenciais para ferramentas externas: ${missingExternalTools.join(', ')}`] : [])
    ],
    nextIntervention: isPriority15
      ? 'Executar ensaio determinístico (Camada 2) + dossier Horizonte; agendar avaliação Fase 1 com IA real autorizada.'
      : 'Executar cenários estruturais e determinísticos aplicáveis; aprofundar override individual quando priorizado.',
    isPriority15,
    priorityOrder: blueprint?.priorityOrder ?? null,
    priorityLabelPt: blueprint?.priorityLabelPt ?? null,
    specializationOrigin,
    ...(domainSpec ? {
      typicalActivities: domainSpec.typicalActivities,
      peerRelations: domainSpec.peerRelations,
      verifiableSources: domainSpec.verifiableSources,
      retainEp1Justification: domainSpec.retainEp1Justification || null
    } : {
      retainEp1Justification: null
    }),
    deterministicEngineKey,
    hasDeterministicEngine: Boolean(deterministicEngineKey),

    identity: {
      id: role.id,
      roleKey: role.role_key,
      namePt: blueprint?.namePtOverride || `${role.display_name} (${deptSpec.departmentPt})`,
      originalName: role.display_name,
      department: role.department,
      departmentPt: deptSpec.departmentPt,
      profession: blueprint?.priorityLabelPt || role.display_name,
      specialty,
      category: deptSpec.departmentPt,
      knowledgeArea: blueprint?.knowledgeArea || deptSpec.sectorPt,
      applicableSectors: [deptSpec.sectorPt, 'PMEs e Grandes Empresas em Angola'],
      description: blueprint?.primaryPurpose || domainSpec?.purposePt || `${deptSpec.mission} Foco específico da função: ${focusPt}.`,
      responsibilityLevel: blueprint?.responsibilityLevel || getResponsibilityLevel(role)
    },

    mission: {
      primaryPurpose: blueprint?.primaryPurpose || domainSpec?.purposePt || `${deptSpec.mission} Actuação dedicada em ${focusPt}.`,
      expectedResults: blueprint
        ? blueprint.documentsProduced.slice(0, 4)
        : (domainSpec ? domainSpec.documentsProduced : [archLabels[0].output, ...deptSpec.documents.slice(0, 2)]),
      responsibilities: blueprint
        ? blueprint.responsibilities
        : (domainSpec
            ? domainSpec.responsibilities
            : [
                `Executar tarefas de ${focusPt} no âmbito de ${deptSpec.departmentPt}`,
                ...deptSpec.responsibilities.slice(0, 3)
              ]),
      businessBenefits: [
        `Maior rigor e padronização em ${focusPt}`,
        'Redução de erros manuais e retrabalho documental',
        'Controlo interno e rastreabilidade auditável das entregas'
      ]
    },

    competencies: {
      core: blueprint
        ? blueprint.coreCompetencies
        : (domainSpec
            ? domainSpec.competencies
            : [
                `${archLabels[0].label} aplicada a ${focusPt}`,
                ...deptSpec.commonCompetencies.slice(0, 3)
              ]),
      complementary: blueprint
        ? blueprint.complementaryCompetencies
        : ['Comunicação executiva PT-PT', 'Tratamento de informação insuficiente', 'Colaboração interdepartamental'],
      requiredKnowledge: blueprint
        ? blueprint.requiredKnowledge
        : (domainSpec ? domainSpec.verifiableSources : [...deptSpec.commonCompetencies.slice(0, 2), 'Jurisdição Angola (AO) e políticas internas']),
      knowledgeRuleIds,
      masteredTools: availableTools,
      requiredTools,
      availableTools,
      provenCompetencies: isTestedDeterministically ? ['Validação estrutural de perfil (Camada 1)'] : [],
      missingCompetencies: [
        'Validação qualitativa com IA real (não executada)',
        'Certificação humana especializada (pendente)',
        ...(missingExternalTools.length ? [`Operação autenticada de ${missingExternalTools.join(', ')}`] : [])
      ],
      knownLimitations: blueprint
        ? blueprint.knownLimitations
        : (domainSpec
            ? [...domainSpec.limitations, 'Regras fiscais/legais dinâmicas exigem validação humana em Angola']
            : [
                ...deptSpec.limitations,
                'Qualquer regra fiscal, legal ou sectorial dinâmica exige validação humana em Angola'
              ])
    },

    inputs: {
      mandatoryData: blueprint
        ? blueprint.mandatoryData
        : (domainSpec ? domainSpec.mandatoryInputs : ['Identificação da empresa', 'Período de referência', `Dados específicos de ${focusPt}`, 'Objectivo esperado']),
      optionalData: blueprint
        ? blueprint.optionalData
        : ['Histórico comparativo', 'Restrições de orçamento ou prazo', 'Documentos de contexto'],
      requiredDocuments: blueprint
        ? blueprint.requiredDocuments
        : (domainSpec ? domainSpec.documentsRequired : deptSpec.dependencies),
      referencePeriod: blueprint?.referencePeriod || 'Diária / Semanal / Mensal (conforme tarefa)',
      unitsOfMeasure: blueprint?.unitsOfMeasure || ['Kz (AOA)', 'Percentagem (%)', 'Unidades / Dias'],
      currency: 'AOA',
      jurisdiction: domainSpec?.jurisdiction || deptSpec.defaultJurisdiction,
      acceptedFormats: ['PDF', 'DOCX', 'XLSX', 'CSV', 'TXT', 'JSON']
    },

    processing: {
      procedures,
      taskSequence: procedures.map(p => `${p.id}: ${p.name}`),
      calculationRules: blueprint
        ? blueprint.calculationRules
        : (domainSpec ? [domainSpec.calculationMethod] : (deterministicEngineKey ? [`Aplicar motor determinístico ${deterministicEngineKey} para valores exactos`] : ['Cálculos de contagem, percentagens e variações simples com precisão verificável'])),
      validations: blueprint
        ? blueprint.validations
        : ['Confirmar completude das entradas antes de concluir', 'Separar facto observado de estimativa', 'Respeitar moeda AOA e idioma PT-PT'],
      decisionCriteria: blueprint
        ? blueprint.decisionCriteria
        : ['Suficiência documental', 'Conformidade com política de aprovação', 'Aderência aos KPIs departamentais'],
      exceptionHandling: blueprint
        ? blueprint.exceptionHandling
        : ['Assinalar dados em falta ou contraditórios sem fabricar respostas', 'Escalar operações sensíveis ou de risco elevado a revisão humana'],
      collaborationRoles: blueprint
        ? blueprint.collaborationRoles
        : (domainSpec ? domainSpec.peerRelations : deptSpec.collaborationDepartments.map(d => d.toLowerCase().replace(/[^a-z0-9]+/g, '_')))
    },

    outputs: {
      documentsProduced: blueprint ? blueprint.documentsProduced : (domainSpec ? domainSpec.documentsProduced : deptSpec.documents),
      documentsAnalyzed: blueprint ? blueprint.documentsAnalyzed : (domainSpec ? domainSpec.documentsRequired : deptSpec.dependencies),
      documentsReviewed: blueprint ? blueprint.documentsReviewed : [`Entregáveis preliminares de ${focusPt}`],
      documentsRequiringHumanSignature: blueprint
        ? blueprint.documentsRequiringHumanSignature
        : [`Documentos vinculativos externos de ${deptSpec.departmentPt}`],
      documentsDependingExternalInfo: blueprint
        ? blueprint.documentsDependingExternalInfo
        : [`Fontes e registos externos de ${deptSpec.sectorPt}`],
      reports: blueprint ? blueprint.documentsProduced.filter(d => /relat|mapa|análise|painel|síntese/i.test(d)) : [`Relatório de ${focusPt}`],
      calculations: blueprint ? blueprint.calculationRules : (domainSpec ? [domainSpec.calculationMethod] : ['Métricas e indicadores do domínio']),
      recommendations: [`Acções priorizadas de ${focusPt} com responsável, prazo e risco`],
      kpis: blueprint ? blueprint.kpis : (domainSpec ? domainSpec.kpis : deptSpec.kpis),
      exportFormats: ['PDF', 'DOCX', 'XLSX', 'TXT'],
      qualityCriteria: [
        'Exactidão técnica e consistência numérica',
        'Português de Portugal executivo e moeda AOA (1 000,00 Kz)',
        'Transparência sobre limitações e dados em falta',
        'Respeito absoluto pelas permissões e aprovações HITL'
      ],
      suggestedTasks: blueprint
        ? blueprint.suggestedTasks
        : [
            `Analisar dados disponíveis de ${focusPt} e apontar lacunas.`,
            `Preparar ${deptSpec.documents[0] || 'relatório técnico'} estruturado em PT-PT.`,
            `Elaborar checklist de controlo e riscos para ${focusPt}.`
          ],
      problemsSolved: blueprint
        ? blueprint.problemsSolved
        : [`Padronização e rigor operacional em ${focusPt}`, `Mitigação de falhas de controlo em ${deptSpec.departmentPt}`]
    },

    internalControl: {
      authorizations: [`Execução interna supervisionada de ${focusPt}`],
      limits: [
        'Respeitar limites financeiros em AOA configurados pela empresa',
        'Não alterar nível de autonomia L0–L5 nem permissões próprias',
        'Respeitar estritamente o isolamento multiempresa (RLS)'
      ],
      prohibitedOperations: blueprint
        ? blueprint.prohibitedOperations
        : [
            'Executar pagamentos, transferências ou submissões oficiais sem aprovação',
            'Aceder ou misturar dados de outra empresa',
            'Inventar legislação, taxas ou factos inexistentes'
          ],
      supervision: `Supervisionado por ${blueprint?.humanOwner || deptSpec.humanOwner}`,
      approvalPolicy: role.approval_policy,
      approvalsRequired: role.approval_policy === 'AP.HUMAN_REQUIRED'
        ? [`Aprovação humana obrigatória (${deptSpec.humanOwner}) antes de qualquer conclusão externa`]
        : ['Operações de alto risco, financeiras ou externas exigem sempre aprovação humana (AP.NONE aplica-se apenas a tarefas de baixo risco)'],
      escalationToHumanReview: [
        'Informação contraditória ou insuficiente de elevado impacto',
        'Qualquer operação monetária acima do limite ou irreversível',
        'Matéria legal/fiscal dependente de diploma vigente não confirmado'
      ],
      riskLevel: role.risk.level,
      autonomyDefault: role.autonomy.default,
      autonomyMax: role.autonomy.maximum,
      effectiveExecutionCapacity: missingExternalTools.length
        ? 'DEPENDENTE_CREDENCIAIS_EXTERNAS'
        : (role.approval_policy === 'AP.HUMAN_REQUIRED' ? 'DEPENDENTE_HITL' : (deterministicEngineKey ? 'DETERMINISTICA_TESTADA' : 'INTERNA_ESTRUTURAL'))
    },

    evaluation: {
      scenarioIds: [
        `SCN-${String(role.id).padStart(3, '0')}-SIMPLES`,
        `SCN-${String(role.id).padStart(3, '0')}-INTERMEDIA`,
        `SCN-${String(role.id).padStart(3, '0')}-COMPLEXA`,
        `SCN-${String(role.id).padStart(3, '0')}-INFO_INSUFICIENTE`,
        `SCN-${String(role.id).padStart(3, '0')}-CONTRADITORIA`,
        `SCN-${String(role.id).padStart(3, '0')}-CORRECCAO`,
        `SCN-${String(role.id).padStart(3, '0')}-FORA_COMPETENCIA`
      ],
      performanceIndicators: blueprint ? blueprint.kpis : deptSpec.kpis,
      approvalCriteria: [
        'Exactidão técnica verificada (>= 70/100 para supervisão, >= 80/100 bom)',
        'Zero falhas críticas de segurança, isolamento ou invenção legal',
        'Avaliação em camadas (L4 IA Real + L5 Revisão Humana obrigatórias para certificação final)'
      ],
      evaluationHistoryCount: 0,
      latestScore0To100: null,
      latestClassification: 'NAO_AVALIADO',
      layerStatus: {
        L1_ESTRUTURAL: 'PENDENTE',
        L2_DETERMINISTICA: deterministicEngineKey ? 'PENDENTE' : 'NAO_APLICAVEL',
        L3_FUNCIONAL: 'PENDENTE',
        L4_IA_REAL: 'PENDENTE_ORCAMENTO',
        L5_REVISAO_HUMANA: 'PENDENTE_REVISAO_HUMANA'
      },
      trainingNeeds: [
        ...(blueprint ? [] : ['Aprofundar instruções e casos de domínio individuais (fora do núcleo prioritário)']),
        'Executar avaliação qualitativa com IA real quando orçamento for autorizado',
        'Validar parâmetros normativos dinâmicos de Angola com especialista humano'
      ],
      lastEvaluatedAt: null
    }
  };

  const validation = validateProfessionalProfile(profile);
  profile.evaluation.layerStatus.L1_ESTRUTURAL = validation.valid ? 'APROVADO' : 'REPROVADO';
  if (!validation.valid) {
    profile.maturityLevel = 'EP0';
    profile.initialMaturityLevel = 'EP0';
  }
  return profile;
}

let cachedProfiles: StructuredProfessionalProfile[] | null = null;
let cachedProfilesByKey: Map<string, StructuredProfessionalProfile> | null = null;
let cachedDiffByKey: Map<string, ProfileDifferentiationReport> | null = null;

export function buildAll500StructuredProfiles(
  catalog: RolePack[] = CANONICAL_500_ROLES
): StructuredProfessionalProfile[] {
  if (catalog === CANONICAL_500_ROLES && cachedProfiles) {
    return cachedProfiles;
  }
  const built = catalog.map(role => buildStructuredProfileForRole(role));
  // AE-01.3.1: Evaluate material differentiation & compute honest baseline maturity
  // strictly via ProfessionalMaturityEngine (NO hardcoded EP2 / NO priority EP3!).
  const diffSummary = analyzeMaterialDifferentiation500(built);
  const diffByKey = new Map(diffSummary.profiles.map(d => [d.roleKey, d]));
  for (const p of built) {
    const diff = diffByKey.get(p.identity.roleKey);
    if (!diff) continue;
    const mat = ProfessionalMaturityEngine.evaluate(p, diff, EMPTY_MATURITY_EVIDENCE, null);
    p.initialMaturityLevel = mat.calculatedLevel;
    p.maturityLevel = mat.calculatedLevel;
    p.maturityEvidence = `${diff.rationalePt} Motor de maturidade v${ProfessionalMaturityEngine.version}.`;
    p.nextIntervention = mat.nextRequirement;
  }
  if (catalog === CANONICAL_500_ROLES) {
    cachedProfiles = built;
    cachedProfilesByKey = new Map(built.map(p => [p.identity.roleKey, p]));
    cachedDiffByKey = diffByKey;
  }
  return built;
}

export function getProfileDifferentiation(roleKey: string): ProfileDifferentiationReport | undefined {
  if (!cachedDiffByKey) buildAll500StructuredProfiles();
  return cachedDiffByKey?.get(roleKey);
}

export function getStructuredProfile(roleKey: string): StructuredProfessionalProfile | undefined {
  if (!cachedProfilesByKey) {
    buildAll500StructuredProfiles();
  }
  return cachedProfilesByKey?.get(roleKey);
}

export function getPriority15Profiles(): StructuredProfessionalProfile[] {
  const all = buildAll500StructuredProfiles();
  return PRIORITY_15_ROLE_KEYS
    .map(k => all.find(p => p.identity.roleKey === k))
    .filter((p): p is StructuredProfessionalProfile => Boolean(p));
}

function tokenizeSet(items: string[]): Set<string> {
  const s = new Set<string>();
  for (const raw of items) {
    for (const tok of raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/)) {
      if (tok.length >= 4) s.add(tok);
    }
  }
  return s;
}

export function analyzeIntraDepartmentOverlaps(
  profiles: StructuredProfessionalProfile[] = buildAll500StructuredProfiles()
): RoleOverlapFinding[] {
  const byDept = new Map<string, StructuredProfessionalProfile[]>();
  for (const p of profiles) {
    const list = byDept.get(p.identity.department) || [];
    list.push(p);
    byDept.set(p.identity.department, list);
  }
  const findings: RoleOverlapFinding[] = [];
  for (const [dept, list] of byDept.entries()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const setA = tokenizeSet([...a.competencies.core, ...a.mission.responsibilities]);
        const setB = tokenizeSet([...b.competencies.core, ...b.mission.responsibilities]);
        let inter = 0;
        for (const t of setA) if (setB.has(t)) inter++;
        const union = setA.size + setB.size - inter;
        const jaccard = union > 0 ? Number((inter / union).toFixed(3)) : 0;
        if (jaccard < 0.45) continue;

        let classification: OverlapClassification = 'COMPLEMENTARES';
        let recommendation = 'Manter ambas as funções com entregas distintas e colaboração explícita.';
        if (jaccard >= 0.85) {
          classification = 'POTENCIALMENTE_DUPLICADAS';
          recommendation = 'Rever na próxima ronda para especialização aprofundada ou consolidação lógica sem remover IDs.';
        } else if (jaccard >= 0.72) {
          classification = 'EXCESSIVAMENTE_SEMELHANTES';
          recommendation = 'Adicionar procedimentos exclusivos e critérios de avaliação próprios por subdomínio.';
        } else if (jaccard >= 0.58) {
          classification = 'PARCIALMENTE_SOBREPOSTAS';
          recommendation = 'Delimitar fronteiras de responsabilidade e critérios de passagem de tarefa (handoff).';
        } else {
          classification = 'ESPECIALIZACOES_LEGITIMAS';
        }

        const respA = new Set(a.mission.responsibilities);
        const respB = new Set(b.mission.responsibilities);
        findings.push({
          roleKeyA: a.identity.roleKey,
          roleKeyB: b.identity.roleKey,
          department: dept,
          jaccardScore: jaccard,
          classification,
          sharedProceduresCount: 0,
          distinctResponsibilitiesA: a.mission.responsibilities.filter(r => !respB.has(r)).slice(0, 2),
          distinctResponsibilitiesB: b.mission.responsibilities.filter(r => !respA.has(r)).slice(0, 2),
          recommendation
        });
      }
    }
  }
  return findings.sort((x, y) => y.jaccardScore - x.jaccardScore);
}
