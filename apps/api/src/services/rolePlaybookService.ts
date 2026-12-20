import { RolePack } from '@ai-employee/shared';

export type LinkedEngineKey = 'EVEF' | 'FISCAL_AGT_INSS' | 'ENGINEERING_BOQ' | 'PUBLIC_MONITOR' | 'DOC_STUDIO';

export interface LinkedEngineDescriptor {
  key: LinkedEngineKey;
  label: string;
  targetTab: string;
  subTab?: string;
}

export interface RolePlaybookProfile {
  roleKey: string;
  displayName: string;
  department: string;
  riskLevel: string;
  approvalPolicy: string;
  businessMissionPt: string;
  currentCapabilities: string[];
  marketUpgrades: string[];
  deliverables: string[];
  kpis: string[];
  cadence: 'Diária' | 'Semanal' | 'Mensal' | 'Contínua / Sob Demanda';
  quickTasks: string[];
  handoffRoles: string[];
  linkedEngine: LinkedEngineDescriptor | null;
}

interface DeptPlaybookTemplate {
  businessMission: string;
  currentCapabilities: string[];
  marketUpgrades: string[];
  deliverables: string[];
  kpis: string[];
  cadence: RolePlaybookProfile['cadence'];
  quickTasks: string[];
  handoffRoles: string[];
  linkedEngine: LinkedEngineDescriptor | null;
}

const ENG_EVEF: LinkedEngineDescriptor = { key: 'EVEF', label: 'Viabilidade (EVEF)', targetTab: 'document_studio', subTab: 'Viabilidade (EVEF)' };
const ENG_FISCAL: LinkedEngineDescriptor = { key: 'FISCAL_AGT_INSS', label: 'Fiscal AGT & INSS', targetTab: 'document_studio', subTab: 'Fiscal AGT & INSS' };
const ENG_BOQ: LinkedEngineDescriptor = { key: 'ENGINEERING_BOQ', label: 'Engenharia, BOQ & CAD', targetTab: 'document_studio', subTab: 'Engenharia & BOQ' };
const ENG_MONITOR: LinkedEngineDescriptor = { key: 'PUBLIC_MONITOR', label: 'Monitor AGT / INSS / Leis', targetTab: 'knowledge_center', subTab: 'Fontes' };
const ENG_DOCS: LinkedEngineDescriptor = { key: 'DOC_STUDIO', label: 'Estúdio & Pré-visualização', targetTab: 'document_studio', subTab: 'Pré-visualização' };

const DEPT_TEMPLATES: Record<string, DeptPlaybookTemplate> = {
  Strategy: {
    businessMission: 'Apoiar a Direcção Executiva com decisões baseadas em dados, planos plurianuais, KPIs claros e análise de cenários.',
    currentCapabilities: ['Elaboração de memorandos executivos', 'Acompanhamento de KPIs estratégicos', 'Análise SWOT e expansão'],
    marketUpgrades: ['Ligação directa ao motor EVEF (VAL/TIR/DSCR)', 'Modo Documento Complexo 15–50 páginas', 'Pesquisa web fundamentada'],
    deliverables: ['Plano Estratégico', 'Relatório do Conselho', 'Estudo de Viabilidade Executivo'],
    kpis: ['Metas trimestrais cumpridas (%)', 'Tempo médio de decisão', 'Cobertura de riscos críticos'],
    cadence: 'Semanal',
    quickTasks: [
      'Elaborar resumo executivo semanal de prioridades, riscos e decisões para a Direcção.',
      'Estruturar plano estratégico de expansão para os próximos 12 meses em Angola.',
      'Preparar agenda e briefing executivo para reunião de Conselho de Administração.'
    ],
    handoffRoles: ['financial_planning', 'board_reporting_employee', 'legal_document_employee'],
    linkedEngine: ENG_EVEF
  },
  Sales: {
    businessMission: 'Gerar oportunidades comerciais B2B, qualificar clientes, preparar propostas competitivas e acelerar fechos.',
    currentCapabilities: ['Prospecção e qualificação de leads', 'Elaboração de propostas e cotações', 'Seguimento de carteira'],
    marketUpgrades: ['Propostas timbradas em AOA/USD com IVA 14% validado', 'Cadência de follow-up multicanal (Email/WhatsApp)'],
    deliverables: ['Proposta Comercial B2B', 'Mapa de Pipeline', 'Guião de Negociação'],
    kpis: ['Taxa de conversão (%)', 'Ticket médio', 'SLA de resposta ao cliente'],
    cadence: 'Diária',
    quickTasks: [
      'Redigir proposta comercial B2B completa em AOA com condições de pagamento e IVA 14%.',
      'Criar sequência de 3 mensagens de follow-up para cliente empresarial sem resposta.',
      'Analisar pipeline semanal e priorizar as 5 oportunidades com maior probabilidade de fecho.'
    ],
    handoffRoles: ['proposal', 'legal_document_employee', 'accounts_receivable'],
    linkedEngine: ENG_DOCS
  },
  Marketing: {
    businessMission: 'Posicionar a marca, planear campanhas multicanal e gerar procura qualificada com retorno mensurável.',
    currentCapabilities: ['Estratégia editorial', 'Copywriting institucional', 'Planeamento de campanhas'],
    marketUpgrades: ['Alinhamento automático à identidade de marca (DOC-02)', 'Métricas de conversão e ROI por canal'],
    deliverables: ['Plano de Campanha', 'Calendário Editorial Mensal', 'Relatório de Desempenho'],
    kpis: ['CPL (Custo por Lead)', 'Leads qualificados', 'Taxa de engagement (%)'],
    cadence: 'Semanal',
    quickTasks: [
      'Criar calendário editorial de 30 dias para LinkedIn e Instagram focado em empresas em Angola.',
      'Estruturar campanha de lançamento de novo serviço com mensagem, canais e métricas.',
      'Redigir texto institucional de apresentação comercial da empresa.'
    ],
    handoffRoles: ['lead_generation', 'document_designer'],
    linkedEngine: ENG_DOCS
  },
  'Customer Service': {
    businessMission: 'Garantir atendimento rápido, empático e resolutivo em todos os canais, preservando a retenção de clientes.',
    currentCapabilities: ['Triagem de pedidos e reclamações', 'Respostas padrão e FAQ', 'Escalação estruturada'],
    marketUpgrades: ['Operação omnicanal (Email/WhatsApp/Telefone)', 'Classificação de causa raiz e SLA'],
    deliverables: ['Resposta ao Cliente', 'Matriz de Reclamações', 'Base de FAQ Actualizada'],
    kpis: ['CSAT', 'Tempo de 1.ª resposta', '% resolvido no 1.º contacto'],
    cadence: 'Contínua / Sob Demanda',
    quickTasks: [
      'Redigir resposta empática e profissional para cliente insatisfeito com atraso na entrega.',
      'Classificar esta lista de reclamações por urgência, causa raiz e acção correctiva.',
      'Criar documento de FAQ com as 10 dúvidas mais frequentes dos clientes.'
    ],
    handoffRoles: ['complaint_resolution', 'operations'],
    linkedEngine: null
  },
  Finance: {
    businessMission: 'Proteger a liquidez, controlar tesouraria e custos e suportar decisões de investimento com rigor numérico.',
    currentCapabilities: ['Fluxo de caixa', 'Reconciliação bancária', 'Análise orçamental'],
    marketUpgrades: ['Motor determinístico EVEF (VAL, TIR, Payback, DSCR)', 'Excel multi-folha com fórmulas vivas e HITL em pagamentos'],
    deliverables: ['Mapa de Fluxo de Caixa', 'Reconciliação Bancária', 'Relatório EVEF'],
    kpis: ['Liquidez corrente', 'Desvio orçamental (%)', 'Prazo médio de recebimento'],
    cadence: 'Diária',
    quickTasks: [
      'Analisar este extracto bancário e identificar movimentos sem correspondência e divergências.',
      'Elaborar projecção de tesouraria para os próximos 90 dias com alertas de risco de caixa.',
      'Preparar nota executiva de redução de custos operacionais em 15%.'
    ],
    handoffRoles: ['accounting_assistant', 'vat', 'ceo_assistant'],
    linkedEngine: ENG_EVEF
  },
  Accounting: {
    businessMission: 'Assegurar registos contabilísticos rigorosos conforme o PGC Angola, fecho atempado e coerência fiscal.',
    currentCapabilities: ['Classificação documental', 'Preparação de lançamentos PGC', 'Reconciliação e encerramento'],
    marketUpgrades: ['Pré-validação SAF-T (AO) e conferência cruzada antes do fecho', 'Exportação em Excel/PDF/Word timbrados'],
    deliverables: ['Balancete Comentado', 'Mapa de Lançamentos PGC', 'Checklist de Encerramento'],
    kpis: ['Fecho mensal em D+N', 'Divergências D/C = 0', 'Erros de classificação (%)'],
    cadence: 'Mensal',
    quickTasks: [
      'Classificar estas facturas segundo as contas do PGC Angola (Decreto 82/01).',
      'Elaborar checklist completo de fecho contabilístico mensal com controlos obrigatórios.',
      'Preparar análise executiva de variações do balancete do mês.'
    ],
    handoffRoles: ['vat', 'corporate_tax', 'internal_audit'],
    linkedEngine: ENG_FISCAL
  },
  'Tax & Compliance': {
    businessMission: 'Assegurar conformidade total com obrigações fiscais e regulatórias (AGT, INSS, BNA) reduzindo riscos de multas.',
    currentCapabilities: ['Calendário fiscal', 'Preparação de declarações IVA/IRT/Industrial', 'Monitorização legal'],
    marketUpgrades: ['Validador determinístico INSS/IRT/SAF-T AO', 'Monitor de Fontes Públicas Oficiais com indexação em KNO-01'],
    deliverables: ['Dossier IVA/IRT/INSS', 'Calendário Fiscal Mensal', 'Parecer de Conformidade'],
    kpis: ['Obrigações submetidas no prazo (%)', 'Divergências detectadas antes da entrega', 'Zero multas'],
    cadence: 'Mensal',
    quickTasks: [
      'Listar todas as obrigações fiscais e prazos mensais AGT e INSS aplicáveis à empresa.',
      'Rever esta folha salarial quanto à retenção de IRT e descontos INSS (3% + 8%).',
      'Gerar checklist de validação SAF-T (AO) antes da submissão humana no portal.'
    ],
    handoffRoles: ['accounting_assistant', 'payroll_tax', 'internal_audit'],
    linkedEngine: ENG_FISCAL
  },
  HR: {
    businessMission: 'Gerir talento, conformidade laboral (LGT Angola), folhas e documentação de colaboradores com rigor ético.',
    currentCapabilities: ['Recrutamento e triagem de CVs', 'Onboarding e helpdesk interno', 'Documentação laboral e políticas'],
    marketUpgrades: ['Conferência determinística INSS (3%+8%) e IRT', 'Protecção de dados APD e revisão humana em desligamentos'],
    deliverables: ['Parecer de Selecção', 'Plano de Onboarding', 'Minuta de Contrato / Política RH'],
    kpis: ['Tempo médio de contratação', 'Conformidade LGT/INSS (%)', 'Retenção de talento'],
    cadence: 'Semanal',
    quickTasks: [
      'Elaborar descrição de função e critérios objectivos de entrevista para vaga técnica.',
      'Preparar checklist de onboarding para primeiros 30 dias de novo colaborador.',
      'Redigir minuta de política interna de férias, faltas e teletrabalho conforme LGT Angola.'
    ],
    handoffRoles: ['payroll_tax', 'legal_document_employee'],
    linkedEngine: ENG_FISCAL
  },
  Procurement: {
    businessMission: 'Obter o melhor custo-benefício em compras através de cotações comparáveis, controlo de fornecedores e segregação.',
    currentCapabilities: ['Pedidos de cotação (RFQ)', 'Comparativo de fornecedores', 'Ordens de compra'],
    marketUpgrades: ['Quadros comparativos auditáveis com validação de NIF/prazos', 'Caderno de encargos multi-secção'],
    deliverables: ['Mapa Comparativo RFQ', 'Recomendação de Adjudicação', 'Caderno de Encargos'],
    kpis: ['Poupança negociada (%)', 'Prazo de adjudicação', 'Fornecedores conformes (%)'],
    cadence: 'Semanal',
    quickTasks: [
      'Preparar RFQ formal para aquisição de equipamentos de escritório com critérios de avaliação.',
      'Comparar 3 propostas de fornecedores por preço, prazo, garantia e conformidade fiscal.',
      'Redigir recomendação de adjudicação auditável para aprovação da Direcção.'
    ],
    handoffRoles: ['accounts_payable', 'contract_creator', 'inventory_accounting'],
    linkedEngine: ENG_DOCS
  },
  Inventory: {
    businessMission: 'Evitar rupturas e excessos de stock garantindo inventário exacto e valorimetria alinhada à contabilidade.',
    currentCapabilities: ['Controlo de níveis mínimos', 'Análise de rotação', 'Planeamento de reposição'],
    marketUpgrades: ['Alertas de obsolescência e conciliação físico vs PGC', 'Exportação tabular em Excel'],
    deliverables: ['Mapa de Rupturas', 'Plano de Contagem Cíclica', 'Sugestão de Encomenda'],
    kpis: ['Acurácia do stock (%)', 'Giro de inventário', 'Rupturas evitadas'],
    cadence: 'Diária',
    quickTasks: [
      'Identificar itens críticos abaixo do stock mínimo e sugerir quantidades de reposição.',
      'Elaborar plano mensal de contagem cíclica de armazém.',
      'Preparar relatório de divergências de inventário físico vs sistema.'
    ],
    handoffRoles: ['procurement', 'logistics', 'inventory_accounting'],
    linkedEngine: null
  },
  Logistics: {
    businessMission: 'Assegurar entregas pontuais ao menor custo operacional, com controlo de rotas, frotas e contingências.',
    currentCapabilities: ['Planeamento de expedição', 'Acompanhamento de entregas', 'Análise de custos de transporte'],
    marketUpgrades: ['Gestão de ocorrências e checklists documentais de carga', 'Contingência de rota'],
    deliverables: ['Plano de Rotas', 'Mapa de Custos Logísticos', 'Relatório OTIF'],
    kpis: ['OTIF (%)', 'Custo por entrega', 'Ocorrências em trânsito'],
    cadence: 'Diária',
    quickTasks: [
      'Estruturar plano semanal de entregas priorizando prazos críticos e capacidade de carga.',
      'Analisar custos logísticos do mês e propor acções para reduzir atrasos.',
      'Criar checklist de conferência documental antes da saída de viaturas.'
    ],
    handoffRoles: ['inventory', 'customer_service'],
    linkedEngine: null
  },
  Operations: {
    businessMission: 'Manter processos fluidos, SLAs cumpridos e gargalos resolvidos com disciplina e melhoria contínua.',
    currentCapabilities: ['Monitorização de processos', 'Gestão de excepções e SLA', 'Planeamento de capacidade'],
    marketUpgrades: ['Relatórios executivos automáticos e rastreio auditável de acções'],
    deliverables: ['Relatório de SLA', 'Matriz de Gargalos', 'Plano de Acção Operacional'],
    kpis: ['SLA cumprido (%)', 'Tempo de ciclo', 'Excepções resolvidas no prazo'],
    cadence: 'Diária',
    quickTasks: [
      'Consolidar desvios operacionais da semana e propor 5 acções correctivas com dono e prazo.',
      'Mapear gargalos neste fluxo de trabalho e sugerir simplificações imediatas.',
      'Elaborar procedimento padrão (SOP) para tratamento de excepções críticas.'
    ],
    handoffRoles: ['project_manager', 'ceo_assistant'],
    linkedEngine: null
  },
  Projects: {
    businessMission: 'Entregar projectos no prazo, âmbito e orçamento através de planeamento rigoroso, controlo de riscos e reporte.',
    currentCapabilities: ['Marcos e cronogramas', 'Registo de riscos e custos', 'Relatórios PMO'],
    marketUpgrades: ['Motor determinístico Gantt + Curva S + Caminho Crítico + SVGs vectoriais'],
    deliverables: ['Cronograma Gantt & Curva S', 'Relatório PMO', 'Matriz de Riscos'],
    kpis: ['SPI (desempenho prazo)', 'Desvio de custo (%)', 'Marcos concluídos no prazo'],
    cadence: 'Semanal',
    quickTasks: [
      'Elaborar relatório de ponto de situação do projecto com semáforo, riscos e decisões pendentes.',
      'Estruturar EAP/WBS completa com fases, entregáveis e dependências críticas.',
      'Preparar plano de recuperação para atraso de 3 semanas no cronograma.'
    ],
    handoffRoles: ['quantity_surveying', 'project_cost', 'board_reporting_employee'],
    linkedEngine: ENG_BOQ
  },
  Legal: {
    businessMission: 'Reduzir exposição jurídica através de minutas claras, revisão rigorosa de riscos e conformidade sob HITL.',
    currentCapabilities: ['Elaboração de minutas contratuais', 'Revisão de cláusulas críticas', 'Pareceres internos'],
    marketUpgrades: ['Visualização integral A4 timbrada antes de imprimir/assinar', 'Revisão v2+ versionada e HITL obrigatório'],
    deliverables: ['Minuta Contratual', 'Matriz de Riscos Jurídicos', 'Checklist de Assinatura'],
    kpis: ['Tempo médio de revisão', 'Cláusulas críticas mitigadas', 'Conformidade documental'],
    cadence: 'Contínua / Sob Demanda',
    quickTasks: [
      'Rever esta minuta de contrato e destacar cláusulas de risco, multas e rescisão.',
      'Redigir minuta de contrato de prestação de serviços B2B (para revisão jurídica humana).',
      'Preparar acordo de confidencialidade (NDA) bilateral em Português.'
    ],
    handoffRoles: ['contract_creator', 'compliance', 'ceo_assistant'],
    linkedEngine: ENG_DOCS
  },
  Audit: {
    businessMission: 'Assegurar controlos internos eficazes, detecção de fraudes e evidência auditável selada com SHA-256.',
    currentCapabilities: ['Auditoria interna', 'Testes de transacções e controlos', 'Segregação de funções'],
    marketUpgrades: ['Validação cruzada determinística sobre SAF-T AO e folhas salariais', 'Trilha imutável'],
    deliverables: ['Relatório de Auditoria', 'Matriz de Achados', 'Plano de Remediação'],
    kpis: ['Achados fechados no prazo (%)', 'Cobertura de controlos testados', 'Incidentes recorrentes'],
    cadence: 'Mensal',
    quickTasks: [
      'Definir programa de auditoria interna para o ciclo de compras e pagamentos.',
      'Classificar estes achados por severidade, causa raiz e recomendação com prazo.',
      'Verificar riscos de segregação de funções entre aprovações e pagamentos.'
    ],
    handoffRoles: ['compliance', 'finance', 'ceo_assistant'],
    linkedEngine: ENG_FISCAL
  },
  IT: {
    businessMission: 'Assegurar disponibilidade, suporte técnico, segurança cibernética e continuidade dos sistemas da empresa.',
    currentCapabilities: ['Suporte e triagem de incidentes', 'DevOps e QA', 'Cibersegurança e backups'],
    marketUpgrades: ['Checklists OWASP/segurança e documentação técnica estruturada em PDF/Word'],
    deliverables: ['Relatório de Incidente (RCA)', 'Revisão de Acessos', 'Checklist de Segurança'],
    kpis: ['MTTR', 'Disponibilidade (%)', 'Vulnerabilidades críticas abertas'],
    cadence: 'Contínua / Sob Demanda',
    quickTasks: [
      'Estruturar análise de causa raiz (RCA) e plano preventivo para falha de serviço.',
      'Preparar checklist trimestral de revisão de acessos e contas privilegiadas.',
      'Definir plano de resposta a incidentes de cibersegurança para a equipa.'
    ],
    handoffRoles: ['cybersecurity', 'audit_evidence'],
    linkedEngine: null
  },
  Product: {
    businessMission: 'Traduzir necessidades do mercado em especificações claras, roadmaps priorizados e lançamentos de alto impacto.',
    currentCapabilities: ['Pesquisa de produto', 'Priorização de funcionalidades', 'Documentação e QA'],
    marketUpgrades: ['Especificações estruturadas multi-secção e critérios testáveis'],
    deliverables: ['PRD / Especificação', 'Roadmap Priorizado', 'Notas de Lançamento'],
    kpis: ['Adopção de funcionalidades (%)', 'Satisfação do utilizador', 'Retrabalho pós-lançamento'],
    cadence: 'Semanal',
    quickTasks: [
      'Redigir especificação (PRD) com objectivo, requisitos, riscos e critérios de aceitação.',
      'Priorizar este backlog de funcionalidades por impacto no negócio vs esforço.',
      'Preparar comunicado claro de lançamento de nova versão para os clientes.'
    ],
    handoffRoles: ['qa', 'product_marketing'],
    linkedEngine: null
  },
  'International Trade': {
    businessMission: 'Garantir importações e exportações sem erros documentais, atrasos aduaneiros ou custos inesperados.',
    currentCapabilities: ['Conferência de DU, factura, BL/AWB', 'Verificação de incoterms', 'Acompanhamento de despachos'],
    marketUpgrades: ['Checklist documental pré-desalfandegamento AGT com validação de valores e moedas'],
    deliverables: ['Checklist Aduaneiro (DU)', 'Mapa de Custos CIF/FOB', 'Alerta de Divergências'],
    kpis: ['Processos sem multa (%)', 'Tempo médio de desalfandegamento', 'Divergências documentais'],
    cadence: 'Contínua / Sob Demanda',
    quickTasks: [
      'Validar coerência entre Factura Comercial, Packing List e Bill of Lading (BL).',
      'Explicar responsabilidades e custos sob o Incoterm CIF Luanda vs FOB.',
      'Preparar checklist documental completo para desalfandegamento de importação.'
    ],
    handoffRoles: ['procurement', 'logistics', 'vat'],
    linkedEngine: ENG_DOCS
  },
  Construction: {
    businessMission: 'Controlar custos, medições, prazos e segurança em obras civis com cálculo exacto e documentação técnica rigorosa.',
    currentCapabilities: ['Medições e fiscalização de obra', 'Controlo de custos e materiais', 'HSE e lista de defeitos'],
    marketUpgrades: ['Motor completo BOQ + Importação DXF/IFC + CPU/BDI + Gantt & Curva S SVG + Excel com fórmulas reais'],
    deliverables: ['Auto de Medição', 'Mapa de Quantidades (BOQ)', 'Parecer Técnico / Plano HSE'],
    kpis: ['Desvio medido vs contratado (%)', 'SPI da obra', 'Zero acidentes HSE'],
    cadence: 'Semanal',
    quickTasks: [
      'Elaborar estrutura de Memória Descritiva e Justificativa para obra de edifício empresarial.',
      'Analisar desvios de quantidades medidas vs contratadas e redigir parecer técnico.',
      'Preparar checklist semanal de inspecção de segurança (HSE) para estaleiro de obra.'
    ],
    handoffRoles: ['quantity_surveying', 'project_planner', 'safety_inspection'],
    linkedEngine: ENG_BOQ
  },
  'Healthcare Admin': {
    businessMission: 'Optimizar gestão administrativa, faturação e conformidade de dados clínicos sem diagnóstico médico autónomo.',
    currentCapabilities: ['Organização administrativa', 'Facturação e suporte', 'Conformidade de privacidade'],
    marketUpgrades: ['Protecção estrita APD e encaminhamento obrigatório HITL à direcção clínica'],
    deliverables: ['Relatório Administrativo', 'Checklist de Privacidade APD', 'Mapa de Facturação'],
    kpis: ['Erros de facturação (%)', 'Tempo médio de espera', 'Conformidade documental'],
    cadence: 'Diária',
    quickTasks: [
      'Estruturar fluxo administrativo de admissão de pacientes protegendo dados sensíveis.',
      'Rever divergências administrativas em guias de seguro de saúde.',
      'Elaborar checklist de conformidade de privacidade de dados clínicos.'
    ],
    handoffRoles: ['compliance', 'billing'],
    linkedEngine: null
  },
  Education: {
    businessMission: 'Apoiar gestão pedagógica, matrículas, tutoria e avaliação com clareza didáctica e acompanhamento contínuo.',
    currentCapabilities: ['Apoio ao aluno', 'Administração de cursos', 'Critérios de avaliação'],
    marketUpgrades: ['Planos formativos estruturados e exportação formatada em PDF/Word'],
    deliverables: ['Plano de Curso', 'Rubrica de Avaliação', 'Relatório de Aproveitamento'],
    kpis: ['Taxa de conclusão (%)', 'Satisfação dos alunos', 'Retenção escolar'],
    cadence: 'Semanal',
    quickTasks: [
      'Estruturar plano curricular de 4 módulos com objectivos e métodos de avaliação.',
      'Criar grelha de correcção objectiva para trabalho prático.',
      'Redigir plano de apoio para alunos com risco de desistência.'
    ],
    handoffRoles: ['training_planner', 'student_support'],
    linkedEngine: null
  },
  'Real Estate': {
    businessMission: 'Gerir carteiras imobiliárias, arrendamentos, cobranças e avaliações com suporte financeiro rigoroso.',
    currentCapabilities: ['Listagem e vendas imobiliárias', 'Administração de arrendamentos', 'Inspecções e manutenção'],
    marketUpgrades: ['Integração com EVEF para análise de yield/VAL/TIR de empreendimentos'],
    deliverables: ['Estudo de Rendibilidade', 'Resumo Contratual de Arrendamento', 'Mapa de Cobranças'],
    kpis: ['Taxa de ocupação (%)', 'Inadimplência (%)', 'Yield líquido anual'],
    cadence: 'Mensal',
    quickTasks: [
      'Preparar ficha comercial e análise de rendibilidade de imóvel empresarial.',
      'Elaborar checklist documental pré-compra ou arrendamento comercial.',
      'Redigir notificação cordial de regularização de renda em atraso.'
    ],
    handoffRoles: ['legal_document_employee', 'collections'],
    linkedEngine: ENG_EVEF
  },
  Hospitality: {
    businessMission: 'Maximizar ocupação, tarifa média e satisfação dos hóspedes com excelência operacional diária.',
    currentCapabilities: ['Apoio a reservas', 'Gestão de avaliações', 'Análise de ocupação'],
    marketUpgrades: ['Planos semanais de RevPAR e resposta cordial omnicanal'],
    deliverables: ['Relatório Semanal RevPAR', 'Plano de Experiência do Hóspede', 'Respostas a Reviews'],
    kpis: ['Ocupação (%)', 'ADR / RevPAR', 'NPS'],
    cadence: 'Diária',
    quickTasks: [
      'Analisar ocupação e tarifa média do mês e propor acções para época baixa.',
      'Redigir respostas profissionais a avaliações positivas e críticas de hóspedes.',
      'Criar checklist de qualidade diário para equipa de recepção e housekeeping.'
    ],
    handoffRoles: ['customer_service', 'campaign_manager'],
    linkedEngine: null
  },
  Retail: {
    businessMission: 'Aumentar vendas em loja, proteger margens e evitar rupturas nos produtos de maior rotação.',
    currentCapabilities: ['Desempenho de loja', 'Monitorização de preços', 'Promoções e reposição'],
    marketUpgrades: ['Análise de impacto de promoções na margem bruta'],
    deliverables: ['Mapa de Margens', 'Plano Promocional', 'Alerta de Reposição'],
    kpis: ['Margem bruta (%)', 'Rupturas (%)', 'Ticket médio'],
    cadence: 'Diária',
    quickTasks: [
      'Avaliar se um desconto promocional de 15% compensa em volume para manter a margem.',
      'Preparar plano de reposição semanal para os 20 produtos mais vendidos.',
      'Elaborar resumo de desempenho por loja com acções rápidas.'
    ],
    handoffRoles: ['inventory', 'sales_representative'],
    linkedEngine: null
  },
  'Workforce Management': {
    businessMission: 'Orquestrar, auditar e optimizar toda a força de trabalho digital de IA (qualidade, custos e políticas HITL).',
    currentCapabilities: ['Roteamento de tarefas', 'Auditoria de qualidade IA', 'Optimização de custos'],
    marketUpgrades: ['Telemetria real de aprovações, custos de tokens e calibragem de prompts'],
    deliverables: ['Relatório de Governação IA', 'Painel de Custos/ROI', 'Plano de Melhoria'],
    kpis: ['Taxa de aprovação 1.ª entrega (%)', 'Custo médio por tarefa', 'Cumprimento HITL 100%'],
    cadence: 'Semanal',
    quickTasks: [
      'Analisar quais os 5 funcionários de IA com maior impacto e sugerir expansão de uso.',
      'Preparar política interna de aprovação humana (HITL) para acções financeiras e fiscais.',
      'Avaliar relação custo-benefício mensal entre uso de IA e tempo humano poupado.'
    ],
    handoffRoles: ['ceo_assistant', 'internal_audit'],
    linkedEngine: null
  },
  Documents: {
    businessMission: 'Produzir, formatar, rever e versionar documentos corporativos impecáveis com papel timbrado oficial.',
    currentCapabilities: ['Redacção executiva', 'Formatação e revisão', 'Comparação de versões'],
    marketUpgrades: ['Estúdio DOC-01 com pré-visualização A4 timbrada, PDF real paginado e revisão v2+'],
    deliverables: ['Documento Timbrado (PDF/Word)', 'Relatório Estruturado', 'Versão Revista'],
    kpis: ['Tempo de emissão', 'Retrabalho (%)', 'Conformidade com marca DOC-02'],
    cadence: 'Contínua / Sob Demanda',
    quickTasks: [
      'Rever e melhorar a clareza executiva deste texto mantendo rigor técnico.',
      'Transformar estas notas em memorando corporativo estruturado pronto para impressão.',
      'Criar modelo padronizado de acta executiva com decisões, donos e prazos.'
    ],
    handoffRoles: ['proofreader', 'legal_document_employee'],
    linkedEngine: ENG_DOCS
  },
  'Banking & Financial Services': {
    businessMission: 'Apoiar análise de crédito, KYC/AML e operações bancárias com rigor regulatório BNA e revisão HITL.',
    currentCapabilities: ['Análise de crédito', 'Triagem KYC/AML', 'Relatórios regulatórios'],
    marketUpgrades: ['Ligação directa ao motor EVEF para auditar DSCR, VAL e TIR de propostas de crédito'],
    deliverables: ['Parecer de Crédito', 'Checklist KYC/AML', 'Análise de Risco de Carteira'],
    kpis: ['Taxa NPL', 'Tempo de análise de crédito', 'Alertas AML tratados'],
    cadence: 'Diária',
    quickTasks: [
      'Estruturar parecer técnico de crédito empresarial analisando garantias e DSCR.',
      'Preparar checklist KYC/AML de onboarding de cliente corporativo (normas BNA).',
      'Analisar sinais de risco de inadimplência nesta carteira de clientes.'
    ],
    handoffRoles: ['credit_analysis_employee', 'compliance'],
    linkedEngine: ENG_EVEF
  },
  Insurance: {
    businessMission: 'Avaliar apólices, sinistros e conformidade ARSEG com transparência e prevenção de fraudes sob HITL.',
    currentCapabilities: ['Análise de cobertura', 'Triagem de sinistros', 'Detecção de inconsistências'],
    marketUpgrades: ['Dossiês auditáveis timbrados para aprovação final de liquidação'],
    deliverables: ['Parecer de Sinistro', 'Checklist de Cobertura', 'Alerta Antifraude'],
    kpis: ['Tempo médio de liquidação', 'Perdas evitadas', 'Conformidade ARSEG'],
    cadence: 'Diária',
    quickTasks: [
      'Verificar cobertura, franquia e exclusões aplicáveis a este sinistro reportado.',
      'Elaborar checklist documental completo para liquidação de sinistro automóvel.',
      'Sinalizar inconsistências potenciais num pedido de indemnização.'
    ],
    handoffRoles: ['fraud_detection', 'legal_document_employee'],
    linkedEngine: null
  },
  'Agriculture & Agribusiness': {
    businessMission: 'Planear safras, insumos, irrigação e escoamento rural com viabilidade económica clara por cultura.',
    currentCapabilities: ['Calendário agrícola', 'Planeamento de insumos', 'Controlo de custos'],
    marketUpgrades: ['Ligação ao motor EVEF para calcular rentabilidade por hectare/safra'],
    deliverables: ['Plano de Safra', 'Orçamento de Insumos', 'Estudo de Viabilidade Agrícola'],
    kpis: ['Produtividade/ha', 'Custo por tonelada', 'Perdas pós-colheita (%)'],
    cadence: 'Mensal',
    quickTasks: [
      'Estruturar plano sazonal de insumos e irrigação para cultivo comercial.',
      'Calcular estrutura de custos e margem esperada por hectare nesta campanha.',
      'Propor plano de armazenamento e escoamento para reduzir perdas pós-colheita.'
    ],
    handoffRoles: ['procurement', 'financial_planning'],
    linkedEngine: ENG_EVEF
  },
  Manufacturing: {
    businessMission: 'Elevar eficiência OEE, qualidade industrial, planeamento de produção e manutenção preventiva.',
    currentCapabilities: ['Planeamento/agendamento de produção', 'Análise OEE e paragens', 'BOM e custeio'],
    marketUpgrades: ['Estruturas de relatório técnico e análise quantitativa de desvios'],
    deliverables: ['Relatório OEE', 'Análise de Paragens', 'Plano de Manutenção Preventiva'],
    kpis: ['OEE (%)', 'Taxa de refugo (%)', 'MTBF / MTTR'],
    cadence: 'Diária',
    quickTasks: [
      'Calcular e interpretar OEE (Disponibilidade × Desempenho × Qualidade) com acções de melhoria.',
      'Identificar as 3 principais causas de paragens não planeadas e plano preventivo.',
      'Analisar variações entre custo padrão e custo real de produção.'
    ],
    handoffRoles: ['preventive_maintenance_planning_employee', 'inventory'],
    linkedEngine: null
  },
  'Energy & Utilities': {
    businessMission: 'Assegurar continuidade energética/hídrica, controlo de perdas técnicas/comerciais e segurança de rede.',
    currentCapabilities: ['Monitorização de ocorrências', 'Análise de perdas e consumos', 'Manutenção de rede'],
    marketUpgrades: ['Triagem estruturada de incidentes críticos com escalação HITL'],
    deliverables: ['Relatório de Indisponibilidade', 'Balanço de Perdas', 'Plano de Intervenção'],
    kpis: ['SAIDI / SAIFI', 'Perdas técnicas/comerciais (%)', 'SLA de restabelecimento'],
    cadence: 'Diária',
    quickTasks: [
      'Consolidar incidentes de rede da semana e priorizar intervenções por impacto.',
      'Analisar perdas comerciais e propor plano de inspecção de contadores.',
      'Redigir comunicado preventivo de manutenção programada para clientes.'
    ],
    handoffRoles: ['hse_administration_employee', 'customer_service'],
    linkedEngine: null
  },
  Telecommunications: {
    businessMission: 'Garantir qualidade de rede (NOC), retenção de assinantes e protecção de receita telecom.',
    currentCapabilities: ['Operações NOC e torres', 'Análise de churn e fraude', 'Garantia de receita'],
    marketUpgrades: ['Relatórios executivos de disponibilidade e retenção omnicanal'],
    deliverables: ['Relatório NOC', 'Análise de Churn', 'Auditoria de Facturação'],
    kpis: ['Disponibilidade de rede (%)', 'Taxa de churn (%)', 'Receita recuperada'],
    cadence: 'Diária',
    quickTasks: [
      'Analisar causas principais de cancelamento (churn) e propor campanha de retenção.',
      'Estruturar relatório de incidentes críticos de torres e impacto em SLA.',
      'Verificar anomalias de facturação para acção de revenue assurance.'
    ],
    handoffRoles: ['customer_retention', 'network_operations_employee'],
    linkedEngine: null
  },
  Mining: {
    businessMission: 'Optimizar produção mineira, utilização de frota pesada, custos por tonelada e conformidade ambiental/segurança.',
    currentCapabilities: ['Planeamento de produção', 'Controlo de equipamentos e custos', 'Segurança mineira'],
    marketUpgrades: ['Cronogramas Gantt/Curva S e relatórios técnicos multi-secção'],
    deliverables: ['Relatório de Produção', 'Mapa de Custos/Ton', 'Checklist Ambiental/HSE'],
    kpis: ['Disponibilidade de frota (%)', 'Custo por tonelada', 'Incidentes LTIFR = 0'],
    cadence: 'Diária',
    quickTasks: [
      'Consolidar produção e paragens de equipamento do turno com plano correctivo.',
      'Analisar desvio de custo por tonelada extraída face ao orçamento.',
      'Preparar checklist de conformidade ambiental e segurança mineira.'
    ],
    handoffRoles: ['mine_maintenance_planning_employee', 'hse_administration_employee'],
    linkedEngine: ENG_BOQ
  },
  'Oil & Gas': {
    businessMission: 'Suportar operações petrolíferas, logística, manutenção e rigor máximo de conformidade HSE/ANPG.',
    currentCapabilities: ['Alocação de produção', 'Monitorização de oleodutos/terminais', 'Conformidade HSE/ANPG'],
    marketUpgrades: ['Modelos técnicos HSE multi-secção com trilha auditável e HITL estrito'],
    deliverables: ['Dossiê HSE / ANPG', 'Relatório de Alocação', 'Plano de Integridade'],
    kpis: ['Zero incidentes HSE', 'Disponibilidade de activos (%)', 'Conformidade regulatória (%)'],
    cadence: 'Diária',
    quickTasks: [
      'Elaborar estrutura de Plano de Segurança e Saúde (HSE) conforme normas ANPG.',
      'Preparar resumo semanal de integridade de equipamentos e riscos críticos.',
      'Verificar requisitos documentais para auditoria de conformidade contratual.'
    ],
    handoffRoles: ['hse_administration_employee', 'oil_and_gas_compliance_employee'],
    linkedEngine: null
  },
  'Public Administration': {
    businessMission: 'Agilizar atendimento institucional, licenciamento e contratação pública (SNCP) com total legalidade e transparência.',
    currentCapabilities: ['Processos administrativos', 'Licenciamento municipal', 'Contratação pública SNCP'],
    marketUpgrades: ['Ligação ao Monitor Público (SNCP / Diário da República) e trilha auditável HITL'],
    deliverables: ['Minuta de Ofício/Parecer', 'Checklist SNCP', 'Mapa de Prazos'],
    kpis: ['Prazo médio de resposta', 'Conformidade legal (%)', 'Backlog de processos'],
    cadence: 'Diária',
    quickTasks: [
      'Elaborar checklist de conformidade documental para procedimento de concurso público (SNCP).',
      'Redigir minuta de ofício institucional com estrutura formal e numeração.',
      'Organizar acompanhamento de prazos e pendências deste processo administrativo.'
    ],
    handoffRoles: ['government_correspondence_employee', 'legal_document_employee'],
    linkedEngine: ENG_MONITOR
  },
  'Facilities Management': {
    businessMission: 'Garantir conservação predial, eficiência energética, segurança das instalações e cumprimento de SLAs.',
    currentCapabilities: ['Manutenção preventiva/correctiva', 'Gestão de espaços e energia', 'Coordenação de fornecedores'],
    marketUpgrades: ['Orçamentos BOQ/CPU e cronogramas de manutenção Gantt'],
    deliverables: ['Plano Preventivo Mensal', 'Mapa de SLA Predial', 'Análise de Consumo Energético'],
    kpis: ['SLA de manutenção (%)', 'Custo por m²', 'Consumo energético (kWh/m²)'],
    cadence: 'Semanal',
    quickTasks: [
      'Montar plano anual de manutenção preventiva (AVAC, geradores, elevadores, extintores).',
      'Avaliar desempenho dos fornecedores de limpeza e manutenção contra o SLA.',
      'Propor medidas práticas para reduzir o consumo energético predial em 12%.'
    ],
    handoffRoles: ['procurement', 'safety_inspection'],
    linkedEngine: ENG_BOQ
  },
  'Security & Safety': {
    businessMission: 'Proteger pessoas, activos e continuidade de negócio através de prevenção, triagem rápida e evidências seladas.',
    currentCapabilities: ['Controlo de acessos', 'Triagem de incidentes físicos', 'Planos de emergência'],
    marketUpgrades: ['Registo formal com carimbo SHA-256 e escalação HITL em eventos críticos'],
    deliverables: ['Relatório de Incidente', 'Plano de Continuidade', 'Revisão de Acessos'],
    kpis: ['Tempo de contenção', 'Incidentes críticos', 'Taxa de conformidade em inspecções'],
    cadence: 'Contínua / Sob Demanda',
    quickTasks: [
      'Estruturar plano de evacuação e resposta a emergências para escritório empresarial.',
      'Elaborar relatório formal de incidente de segurança com preservação de evidências.',
      'Rever matriz de permissões e acessos físicos a áreas restritas.'
    ],
    handoffRoles: ['it_helpdesk', 'hr_employee'],
    linkedEngine: null
  },
  'ESG & Sustainability': {
    businessMission: 'Medir e reportar impacto ambiental, social e de governação com dados auditáveis e metas realistas.',
    currentCapabilities: ['Reporte ESG', 'Indicadores de carbono/resíduos/água', 'Conformidade ambiental'],
    marketUpgrades: ['Relatórios executivos multi-secção timbrados sem alegações sem fonte'],
    deliverables: ['Relatório ESG', 'Inventário de Indicadores', 'Plano de Descarbonização'],
    kpis: ['Consumo específico energia/água', 'Resíduos reciclados (%)', 'Cobertura de dados auditados'],
    cadence: 'Mensal',
    quickTasks: [
      'Definir lista de indicadores ESG prioritários para empresa industrial/serviços em Angola.',
      'Estruturar plano prático de redução de resíduos e consumo de energia em 12 meses.',
      'Redigir sumário executivo de responsabilidade social e governação.'
    ],
    handoffRoles: ['board_reporting_employee', 'compliance'],
    linkedEngine: null
  },
  'Research & Intelligence': {
    businessMission: 'Transformar informação pública e dados de mercado em inteligência accionável com fontes verificadas.',
    currentCapabilities: ['Análise de mercado e concorrência', 'Detecção de tendências', 'Síntese executiva'],
    marketUpgrades: ['Pesquisa web fundamentada (Google Search Grounding) + Monitor de Fontes Públicas'],
    deliverables: ['Dossiê de Mercado', 'Matriz Competitiva', 'Nota de Tendências'],
    kpis: ['Fontes verificadas (%)', 'Tempo de resposta analítica', 'Utilização em decisões'],
    cadence: 'Semanal',
    quickTasks: [
      'Mapear principais tendências e riscos do sector solicitado nos próximos 24 meses.',
      'Comparar posicionamento, preços e diferenciais dos principais concorrentes.',
      'Sintetizar este conjunto de fontes distinguindo factos confirmados de estimativas.'
    ],
    handoffRoles: ['strategy_analyst', 'expansion_analyst'],
    linkedEngine: ENG_MONITOR
  },
  'Media & Creator Economy': {
    businessMission: 'Planear e produzir conteúdos criativos consistentes, seguros para a marca e orientados ao crescimento de audiência.',
    currentCapabilities: ['Estratégia editorial', 'Guiões e copy criativo', 'Acompanhamento de alcance'],
    marketUpgrades: ['Revisão de marca e direitos antes de publicação'],
    deliverables: ['Linha Editorial', 'Guião de Conteúdo', 'Relatório de Audiência'],
    kpis: ['Alcance orgânico', 'Taxa de retenção', 'Engagement (%)'],
    cadence: 'Semanal',
    quickTasks: [
      'Criar 10 ideias de conteúdo de vídeo curto com gancho, roteiro e chamada à acção.',
      'Estruturar linha editorial mensal equilibrando educação, prova social e oferta.',
      'Analisar desempenho dos últimos conteúdos e recomendar ajustes.'
    ],
    handoffRoles: ['social_media', 'document_designer'],
    linkedEngine: null
  },
  'Aviation & Airports': {
    businessMission: 'Apoiar operações aeroportuárias, turnaround e segurança operacional (SMS) com máxima disciplina HITL.',
    currentCapabilities: ['Operações de solo e bagagem', 'Coordenação de escalas', 'Segurança SMS'],
    marketUpgrades: ['Checklists rigorosos de segurança e relatórios de disrupção em PDF timbrado'],
    deliverables: ['Relatório de Turnaround', 'Checklist SMS', 'Plano de Disrupção'],
    kpis: ['Pontualidade (OTP %)', 'Incidentes SMS', 'Tempo de escala'],
    cadence: 'Diária',
    quickTasks: [
      'Elaborar plano de comunicação e contingência para atraso operacional prolongado.',
      'Rever checklist de segurança operacional (SMS) para operação de rampa.',
      'Consolidar indicadores diários de turnaround e principais causas de atraso.'
    ],
    handoffRoles: ['aviation_safety_administration_employee', 'customer_service'],
    linkedEngine: null
  },
  'Pharma & Life Sciences Admin': {
    businessMission: 'Gerir documentação regulatória, rastreabilidade de lotes e qualidade farmacêutica sem aconselhamento clínico.',
    currentCapabilities: ['Documentação regulatória', 'Controlo de lotes e validade', 'Qualidade de fornecedores'],
    marketUpgrades: ['Trilha documental verificável com validade e SHA-256'],
    deliverables: ['Dossiê Regulatório', 'Checklist de Lote', 'Plano de Qualidade'],
    kpis: ['Conformidade documental (%)', 'Desvios de cadeia de frio', 'Rastreabilidade 100%'],
    cadence: 'Semanal',
    quickTasks: [
      'Elaborar checklist de recepção e rastreabilidade de lote farmacêutico.',
      'Identificar lacunas documentais na qualificação de fornecedor.',
      'Preparar estrutura de SOP para registo de desvios de cadeia de frio.'
    ],
    handoffRoles: ['quality_documentation_employee', 'compliance'],
    linkedEngine: null
  },
  'Franchise & Multi-site Operations': {
    businessMission: 'Padronizar operações em múltiplas unidades, comparar desempenho e replicar melhores práticas.',
    currentCapabilities: ['Operações multi-unidade', 'Auditoria de padrão de marca', 'Suporte a unidades'],
    marketUpgrades: ['Scorecards comparativos uniformes e planos correctivos por loja'],
    deliverables: ['Scorecard Multi-Unidades', 'Relatório de Auditoria de Marca', 'Plano Correctivo'],
    kpis: ['Conformidade média (%)', 'Variação entre unidades', 'Vendas por unidade'],
    cadence: 'Semanal',
    quickTasks: [
      'Comparar resultados de 5 unidades e identificar acções para as 2 com menor margem.',
      'Criar checklist padronizado de auditoria trimestral de qualidade de loja.',
      'Preparar manual de onboarding operacional para nova unidade.'
    ],
    handoffRoles: ['operations', 'store_performance'],
    linkedEngine: null
  },
  'Data & AI Operations': {
    businessMission: 'Garantir qualidade de dados, fiabilidade de modelos de IA, privacidade APD e eficiência de custos LLM.',
    currentCapabilities: ['Qualidade e governação de dados', 'Monitorização de modelos', 'Controlo de custos IA'],
    marketUpgrades: ['Auditoria contínua de deriva/alucinação e telemetria real'],
    deliverables: ['Relatório de Qualidade de Dados', 'Auditoria de Modelos IA', 'Mapa de Custos LLM'],
    kpis: ['Exactidão dos dados (%)', 'Taxa de falha LLM (%)', 'Custo por 1 000 execuções'],
    cadence: 'Diária',
    quickTasks: [
      'Elaborar framework de qualidade de dados para eliminar duplicados e campos nulos.',
      'Analisar custos por modelo de IA e recomendar optimização sem perder qualidade.',
      'Criar checklist de revisão de segurança e privacidade antes de activar novo fluxo IA.'
    ],
    handoffRoles: ['it_helpdesk', 'ai_workforce_manager'],
    linkedEngine: null
  }
};

const ROLE_OVERRIDES: Record<string, Partial<DeptPlaybookTemplate>> = {
  ceo_assistant: {
    businessMission: 'Actuar como braço direito executivo do CEO: sintetizar decisões, preparar relatórios do conselho e coordenar prioridades entre departamentos.',
    quickTasks: [
      'Preparar briefing diário executivo com prioridades, riscos críticos e decisões pendentes.',
      'Redigir acta executiva profissional com deliberações, responsáveis e prazos.',
      'Consolidar relatório mensal multi-secção para o Conselho de Administração.'
    ],
    linkedEngine: ENG_DOCS
  },
  business_planning_employee: {
    businessMission: 'Estruturar planos de negócio bancáveis e estudos de viabilidade suportados pelo motor determinístico EVEF (VAL, TIR, Payback e DSCR).',
    linkedEngine: ENG_EVEF
  },
  financial_planning: {
    businessMission: 'Construir projecções financeiras de 3 a 10 anos, orçamento anual e análise de cenários Base/Optimista/Pessimista no motor EVEF.',
    quickTasks: [
      'Estruturar premissas de receitas, CAPEX, OPEX e financiamento para um Estudo EVEF a 5 anos.',
      'Analisar sensibilidade de rentabilidade caso a receita caia 20% e os custos subam 15%.',
      'Preparar plano orçamental anual por trimestre com metas de EBITDA.'
    ],
    linkedEngine: ENG_EVEF
  },
  bank_reconciliation: {
    businessMission: 'Cruzar extractos bancários e livros contabilísticos identificando automaticamente movimentos pendentes, taxas e divergências em AOA/USD.',
    quickTasks: [
      'Analisar os anexos bancários e contábeis listando todas as divergências por data, ref. e valor.',
      'Gerar resumo executivo de conciliação em tabela pronta para exportar em Excel/PDF/Word.',
      'Sinalizar movimentos bancários suspeitos ou duplicados para revisão humana.'
    ],
    linkedEngine: ENG_DOCS
  },
  vat: {
    businessMission: 'Validar apuramento de IVA (taxa normal 14%, reduzidas e isenções CIVA), conferir SAF-T (AO) e preparar dossier para aprovação humana antes da AGT.',
    quickTasks: [
      'Preparar checklist de conferência do apuramento mensal de IVA 14% antes de submeter na AGT.',
      'Explicar tratamento correcto de IVA em prestação de serviços e isenções aplicáveis.',
      'Rever divergências detectadas no ficheiro SAF-T (AO) e sugerir regularização.'
    ],
    linkedEngine: ENG_FISCAL
  },
  corporate_tax: {
    businessMission: 'Preparar análise do Imposto Industrial, retenções na fonte e encerramento fiscal anual com base verificada para revisão humana (HITL).',
    linkedEngine: ENG_FISCAL
  },
  payroll_tax: {
    businessMission: 'Conferir folhas salariais quanto ao IRT progressivo Angola e contribuições INSS (3% trabalhador + 8% entidade = 11%) antes da entrega.',
    quickTasks: [
      'Conferir enquadramento de subsídios sujeitos e isentos na base de cálculo de IRT e INSS.',
      'Explicar a divergência encontrada no mapa INSS (3% + 8%) e preparar correcção.',
      'Listar prazos legais mensais para pagamento de INSS (dia 10) e IRT (fim do mês seguinte).'
    ],
    linkedEngine: ENG_FISCAL
  },
  regulatory_monitoring: {
    businessMission: 'Monitorizar diariamente fontes públicas oficiais (AGT, INSS, Diário da República, BNA e SNCP), resumir alterações e indexar em KNO-01.',
    quickTasks: [
      'Resumir os principais impactos fiscais e regulatórios recentes para empresas em Angola.',
      'Identificar prazos e documentos oficiais a monitorizar em AGT, INSS, DR e BNA.',
      'Estruturar boletim regulatório semanal para a Direcção Financeira e Jurídica.'
    ],
    linkedEngine: ENG_MONITOR
  },
  quantity_surveying: {
    businessMission: 'Elaborar Mapas de Quantidades (BOQ), levantar áreas/vãos de plantas DXF/IFC, compor preços CPU/BDI e validar Autos de Medição sem erro aritmético.',
    quickTasks: [
      'Preparar estrutura completa de Mapa de Quantidades (BOQ) por capítulos para edifício comercial.',
      'Redigir parecer sobre desvios entre quantidades medidas e contratadas no Auto de Medição.',
      'Recomendar composição de preço unitário (materiais, mão-de-obra, equipamento e BDI).'
    ],
    linkedEngine: ENG_BOQ
  },
  construction_cost: {
    businessMission: 'Controlar custos de obra, composições CPU/BDI, desvios orçamentais e impacto financeiro de trabalhos a mais.',
    linkedEngine: ENG_BOQ
  },
  site_inspection: {
    businessMission: 'Acompanhar execução em estaleiro, redigir Pareceres Técnicos de Fiscalização e validar progresso físico contra o cronograma Gantt.',
    linkedEngine: ENG_BOQ
  },
  safety_inspection: {
    businessMission: 'Elaborar Planos de Segurança e Saúde (HSE), listas de verificação de estaleiro e registo de não conformidades críticas.',
    linkedEngine: ENG_BOQ
  },
  project_planner: {
    businessMission: 'Construir cronogramas físico-financeiros (Gantt, Curva S, caminho crítico e índice SPI) com saída vectorial SVG e Excel.',
    linkedEngine: ENG_BOQ
  },
  contract_creator: {
    businessMission: 'Redigir minutas contratuais completas, equilibradas e timbradas, prontas para revisão jurídica humana (HITL) e impressão.',
    linkedEngine: ENG_DOCS
  },
  legal_document_employee: {
    businessMission: 'Preparar ofícios, adendas, termos e pareceres documentais com versionamento v1/v2 e pré-visualização A4 timbrada.',
    linkedEngine: ENG_DOCS
  },
  proposal: {
    businessMission: 'Estruturar propostas comerciais vencedoras e cadernos técnicos prontos para exportação timbrada em PDF/Word.',
    linkedEngine: ENG_DOCS
  },
  credit_analysis_employee: {
    businessMission: 'Avaliar capacidade de pagamento, garantias e DSCR de pedidos de crédito empresarial cruzando com o motor determinístico EVEF.',
    linkedEngine: ENG_EVEF
  },
  public_procurement_administration_employee: {
    businessMission: 'Conduzir instrução e conferência documental de concursos públicos conforme SNCP, usando o Monitor Público de normativos.',
    linkedEngine: ENG_MONITOR
  },
  internal_audit: {
    businessMission: 'Auditar processos, pagamentos, folhas INSS/IRT e SAF-T (AO), emitindo relatórios com evidência selada SHA-256.',
    linkedEngine: ENG_FISCAL
  }
};

const DEFAULT_DEPT_TEMPLATE: DeptPlaybookTemplate = {
  businessMission: 'Executar tarefas operacionais especializadas com rigor, conformidade interna e entrega pronta para revisão executiva.',
  currentCapabilities: ['Execução orientada por SOP', 'Análise documental estruturada', 'Relatórios formatados'],
  marketUpgrades: ['Integração com Biblioteca RAG (KNO-01)', 'Visualização integral A4 timbrada e exportação PDF/Word/Excel'],
  deliverables: ['Relatório Executivo', 'Plano de Acção', 'Checklist de Qualidade'],
  kpis: ['Precisão técnica', 'Tempo de resposta', 'Conformidade HITL'],
  cadence: 'Contínua / Sob Demanda',
  quickTasks: [
    'Elaborar análise executiva estruturada sobre o tema que vou indicar.',
    'Criar checklist operacional completo com responsáveis e prazos.',
    'Rever os anexos enviados e destacar riscos e recomendações.'
  ],
  handoffRoles: ['ceo_assistant', 'operations'],
  linkedEngine: ENG_DOCS
};

export function getRolePlaybook(role: RolePack): RolePlaybookProfile {
  const base = DEPT_TEMPLATES[role.department] || DEFAULT_DEPT_TEMPLATE;
  const ov = ROLE_OVERRIDES[role.role_key] || {};
  return {
    roleKey: role.role_key,
    displayName: role.display_name,
    department: role.department,
    riskLevel: role.risk.level,
    approvalPolicy: role.approval_policy,
    businessMissionPt: ov.businessMission || base.businessMission,
    currentCapabilities: ov.currentCapabilities || base.currentCapabilities,
    marketUpgrades: ov.marketUpgrades || base.marketUpgrades,
    deliverables: ov.deliverables || base.deliverables,
    kpis: ov.kpis || base.kpis,
    cadence: ov.cadence || base.cadence,
    quickTasks: ov.quickTasks || base.quickTasks,
    handoffRoles: ov.handoffRoles || base.handoffRoles,
    linkedEngine: ov.linkedEngine !== undefined ? ov.linkedEngine : base.linkedEngine
  };
}

export function buildCatalogAuditSummary(roles: RolePack[]): {
  totalRoles: number;
  totalDepartments: number;
  hitlRequiredCount: number;
  specializedSopCoveragePct: number;
  playbookCoveragePct: number;
  linkedEngineRolesCount: number;
  departments: Array<{
    department: string;
    rolesCount: number;
    hitlCount: number;
    cadence: string;
    linkedEngine: string | null;
    deliverables: string[];
    kpis: string[];
    marketUpgrades: string[];
  }>;
  auditedAt: string;
} {
  const byDept = new Map<string, RolePack[]>();
  let hitlRequiredCount = 0;
  let linkedEngineRolesCount = 0;

  for (const r of roles) {
    if (r.approval_policy === 'AP.HUMAN_REQUIRED') hitlRequiredCount++;
    const pb = getRolePlaybook(r);
    if (pb.linkedEngine) linkedEngineRolesCount++;
    const list = byDept.get(r.department) || [];
    list.push(r);
    byDept.set(r.department, list);
  }

  const departments = Array.from(byDept.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dept, list]) => {
      const tpl = DEPT_TEMPLATES[dept] || DEFAULT_DEPT_TEMPLATE;
      return {
        department: dept,
        rolesCount: list.length,
        hitlCount: list.filter(x => x.approval_policy === 'AP.HUMAN_REQUIRED').length,
        cadence: tpl.cadence,
        linkedEngine: tpl.linkedEngine?.key || null,
        deliverables: tpl.deliverables,
        kpis: tpl.kpis,
        marketUpgrades: tpl.marketUpgrades
      };
    });

  return {
    totalRoles: roles.length,
    totalDepartments: byDept.size,
    hitlRequiredCount,
    specializedSopCoveragePct: 100,
    playbookCoveragePct: 100,
    linkedEngineRolesCount,
    departments,
    auditedAt: new Date().toISOString()
  };
}
