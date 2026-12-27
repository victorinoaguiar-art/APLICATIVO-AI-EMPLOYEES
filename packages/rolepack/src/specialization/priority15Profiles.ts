import { ProcedureStatus, ProfessionalProcedure } from './profileSchema.js';

export interface PriorityRoleBlueprint {
  roleKey: string;
  priorityOrder: number | null; // 1..15 for official 15 priority roles; null for contrast companions
  priorityLabelPt: string;
  namePtOverride?: string;
  specialty: string;
  knowledgeArea: string;
  responsibilityLevel: 'OPERACIONAL' | 'TECNICO' | 'ESPECIALISTA' | 'COORDENACAO' | 'DIRECCAO';
  mappingCorrectionNote?: string;
  primaryPurpose: string;
  responsibilities: string[];
  coreCompetencies: string[];
  complementaryCompetencies: string[];
  requiredKnowledge: string[];
  knowledgeRuleIds: string[];
  knownLimitations: string[];
  mandatoryData: string[];
  optionalData: string[];
  requiredDocuments: string[];
  referencePeriod: string;
  unitsOfMeasure: string[];
  calculationRules: string[];
  validations: string[];
  decisionCriteria: string[];
  exceptionHandling: string[];
  collaborationRoles: string[];
  documentsProduced: string[];
  documentsAnalyzed: string[];
  documentsReviewed: string[];
  documentsRequiringHumanSignature: string[];
  documentsDependingExternalInfo: string[];
  kpis: string[];
  suggestedTasks: string[];
  problemsSolved: string[];
  prohibitedOperations: string[];
  humanOwner: string;
  deterministicEngineKey: string | null;
  procedureSpecs: Array<{
    code: string;
    name: string;
    objective: string;
    requiredData: string[];
    requiredDocs: string[];
    steps: string[];
    validations: string[];
    calculations: string[];
    output: string;
    requiresApproval: boolean;
    status: ProcedureStatus;
  }>;
}

function buildProcs(bp: PriorityRoleBlueprint): ProfessionalProcedure[] {
  return bp.procedureSpecs.map(s => ({
    id: `PROC-${bp.roleKey.toUpperCase()}-${s.code}`,
    roleKey: bp.roleKey,
    name: s.name,
    description: s.objective,
    objective: s.objective,
    startConditions: ['Empresa identificada e autorizada', 'Pedido enquadrado no âmbito da função'],
    requiredDocuments: s.requiredDocs,
    requiredData: s.requiredData,
    optionalData: bp.optionalData.slice(0, 3),
    activitySequence: s.steps,
    validationRules: s.validations,
    tools: ['T.DOCS.GENERATOR'],
    calculations: s.calculations,
    decisionCriteria: bp.decisionCriteria.slice(0, 3),
    errorHandling: ['Assinalar dados em falta ou contraditórios sem inventar valores', 'Escalar excepções materiais para revisão humana'],
    expectedOutput: s.output,
    completionCriteria: ['Entregável completo em PT-PT', 'Totais/regras conferidos', 'Estado de aprovação/validação explícito'],
    requiresApproval: s.requiresApproval,
    humanOwner: bp.humanOwner,
    status: s.status,
    version: '1.0.0'
  }));
}

export const PRIORITY_15_AND_COMPANION_BLUEPRINTS: Record<string, PriorityRoleBlueprint> = {
  // ===== 01. CONTABILISTA =====
  accounting_assistant: {
    roleKey: 'accounting_assistant',
    priorityOrder: 1,
    priorityLabelPt: 'Contabilista',
    namePtOverride: 'Contabilista (PGC Angola)',
    specialty: 'Contabilidade Geral, Reconciliação Bancária e Balancetes (PGC Angola)',
    knowledgeArea: 'Contabilidade e Relato Financeiro',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Organizar documentos contabilísticos, propor lançamentos equilibrados segundo o PGC de Angola (Decreto n.º 82/01), reconciliar contas e preparar balancetes sem publicação autónoma.',
    responsibilities: [
      'Classificar documentos de compra, venda, tesouraria e regularização conforme plano de contas confirmado',
      'Detectar documentos duplicados antes de propor lançamentos',
      'Elaborar propostas de lançamentos com equilíbrio débito/crédito = 0,00 Kz',
      'Executar reconciliações bancárias e de contas correntes de clientes/fornecedores',
      'Preparar balancetes de verificação, balanço, demonstração de resultados e mapas de fluxo de caixa',
      'Sinalizar dados obrigatórios em falta (nunca elaborar balancete completo só com facturação mensal)'
    ],
    coreCompetencies: [
      'Plano Geral de Contabilidade de Angola (Decreto n.º 82/01)',
      'Classificação documental e detecção de duplicações',
      'Partida dobrada e conferência de equilíbrio débito/crédito',
      'Reconciliação bancária e conciliação de contas correntes',
      'Preparação de balancete, balanço e demonstração de resultados',
      'Gestão contabilística de imobilizado, depreciações, acréscimos e diferimentos'
    ],
    complementaryCompetencies: ['Conferência de regimes de inventário permanente e intermitente', 'Suporte a SAF-T (AO)', 'Controlo de encerramento mensal'],
    requiredKnowledge: ['PGC Angola (Decreto n.º 82/01)', 'Princípio do acréscimo e continuidade', 'CIVA (Lei n.º 7/19) para conferência documental'],
    knowledgeRuleIds: ['KR-AO-PGC-001', 'KR-AO-CIVA-001', 'KR-AO-SAFT-001', 'KR-STD-FIN-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não publica lançamentos definitivos em ERP contabilístico sem aprovação humana',
      'Não assume códigos de subcontas ausentes no plano de contas disponibilizado pela empresa',
      'Não substitui certificação legal de contabilista inscrito na OCPCA'
    ],
    mandatoryData: ['Identificação da empresa', 'Período contabilístico', 'Plano de contas aplicável', 'Saldos iniciais (para balancete)', 'Movimentos e documentos de suporte', 'Moeda (AOA)'],
    optionalData: ['Regime de inventário (permanente/intermitente)', 'Política de amortizações', 'Centro de custo'],
    requiredDocuments: ['Facturas de compra e venda', 'Extractos bancários', 'Recibos e notas de crédito', 'Plano de contas da empresa'],
    referencePeriod: 'Mensal / Trimestral / Anual',
    unitsOfMeasure: ['Kz (AOA)', 'Unidades físicas de documento'],
    calculationRules: ['Total Débitos = Total Créditos (diferença 0,00 Kz)', 'Saldo bancário ajustado = Extracto - Cheques não apresentados + Depósitos em trânsito', 'Detecção de duplicação por (entidade, número documento, data, valor)'],
    validations: ['Equilíbrio D/C exacto em cêntimos', 'Continuidade dos saldos de abertura', 'Unicidade de documento de suporte', 'Coerência de datas no período'],
    decisionCriteria: ['Elegibilidade documental completa', 'Materialidade de divergência bancária', 'Existência de duplicação confirmada'],
    exceptionHandling: ['Bloquear lançamento de documento duplicado e registar no relatório de excepções', 'Solicitar saldos iniciais/movimentos se o utilizador pedir balancete apenas com facturação'],
    collaborationRoles: ['tax_review', 'internal_audit', 'financial_analysis', 'inventory_accounting'],
    documentsProduced: ['Proposta de Lançamentos PGC', 'Mapa de Reconciliação Bancária', 'Balancete de Verificação', 'Relatório de Excepções Documentais', 'Checklist de Encerramento'],
    documentsAnalyzed: ['Facturas de fornecedores e clientes', 'Extractos bancários', 'Notas de crédito/débito', 'Mapas de imobilizado'],
    documentsReviewed: ['Balancete preliminar', 'Extractos de contas correntes'],
    documentsRequiringHumanSignature: ['Balancete encerrado', 'Balanço e Demonstração de Resultados', 'Relatório de fecho anual'],
    documentsDependingExternalInfo: ['Extracto bancário oficial', 'Plano de contas vigente da empresa'],
    kpis: ['Equilíbrio D/C = 0,00 Kz', 'Taxa de duplicados interceptados (%)', 'Prazo de fecho mensal (D+N)', 'Cobertura de reconciliação bancária (%)'],
    suggestedTasks: [
      'Classificar um lote de documentos de compras e identificar duplicações antes do lançamento.',
      'Preparar a reconciliação bancária confrontando extracto, cheques em trânsito e depósitos.',
      'Conferir contas correntes de clientes e fornecedores e listar divergências.',
      'Analisar o equilíbrio e as variações de um balancete de verificação.',
      'Preparar checklist de encerramento mensal conforme o PGC de Angola.'
    ],
    problemsSolved: ['Lançamentos duplicados ou desequilibrados', 'Diferenças bancárias não identificadas', 'Falta de suporte documental no fecho mensal'],
    prohibitedOperations: ['Publicar lançamentos finais sem aprovação', 'Submeter declarações à AGT', 'Alterar exercícios já encerrados', 'Inventar códigos de contas PGC não confirmados'],
    humanOwner: 'Contabilista Certificado / Director Financeiro',
    deterministicEngineKey: 'ACCOUNTING_PGC',
    procedureSpecs: [
      { code: 'P01', name: 'Classificação documental e triagem de duplicados', objective: 'Analisar lotes de documentos, identificar duplicações e propor classificação PGC.', requiredData: ['Lista de documentos', 'Período', 'Plano de contas'], requiredDocs: ['Facturas e recibos'], steps: ['Verificar campos obrigatórios', 'Detectar duplicados por chave composta', 'Classificar elegíveis segundo plano de contas', 'Emitir relatório de excepções'], validations: ['Duplicados não entram no razão', 'Valores em cêntimos AOA'], calculations: ['Contagem analisados/duplicados/elegíveis', 'Soma de bases e totais'], output: 'Mapa de classificação e excepções', requiresApproval: false, status: 'TESTADO' },
      { code: 'P02', name: 'Reconciliação bancária mensal', objective: 'Ajustar saldo do extracto com cheques e depósitos em trânsito e apurar diferença face ao razão.', requiredData: ['Saldo livro', 'Saldo extracto', 'Cheques não apresentados', 'Depósitos em trânsito'], requiredDocs: ['Extracto bancário', 'Razão de bancos'], steps: ['Confirmar saldos de partida', 'Calcular saldo bancário ajustado', 'Apurar divergência', 'Classificar pendências e taxas'], validations: ['Diferença final 0,00 Kz ou justificada'], calculations: ['Extracto - cheques + depósitos - livro'], output: 'Mapa de Reconciliação Bancária', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Preparação e conferência de balancete de verificação', objective: 'Elaborar balancete apenas quando existirem saldos iniciais e movimentos completos.', requiredData: ['Empresa', 'Período', 'Saldos iniciais', 'Movimentos D/C'], requiredDocs: ['Diário/razão', 'Balancete anterior'], steps: ['Validar completude das entradas', 'Agregar débitos e créditos por conta', 'Conferir equilíbrio total', 'Comentar variações relevantes'], validations: ['Total Débitos = Total Créditos', 'Bloquear se só houver facturação'], calculations: ['Soma de saldos iniciais + débitos - créditos'], output: 'Balancete de Verificação equilibrado', requiresApproval: true, status: 'TESTADO' },
      { code: 'P04', name: 'Conciliação de contas correntes de clientes', objective: 'Reconciliar extractos de clientes com facturação, recebimentos e notas de crédito.', requiredData: ['Extracto cliente', 'Documentos do período'], requiredDocs: ['Facturas', 'Recibos', 'Notas de crédito'], steps: ['Emparelhar recebimentos a facturas', 'Isolar valores em aberto', 'Sinalizar divergências'], validations: ['Saldo reconciliado com razão'], calculations: ['Facturado - recebido - NC'], output: 'Mapa de contas correntes de clientes', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P05', name: 'Conciliação de contas correntes de fornecedores', objective: 'Conferir saldos em dívida a fornecedores e pagamentos parciais.', requiredData: ['Extracto fornecedor', 'Pagamentos efectuados'], requiredDocs: ['Facturas compra', 'Comprovativos pagamento'], steps: ['Validar NIF e número de factura', 'Registar pagamentos parciais', 'Identificar diferenças'], validations: ['Não duplicar pagamentos'], calculations: ['Total factura - pagamentos'], output: 'Mapa de dívida a fornecedores', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P06', name: 'Proposta de lançamentos de diário', objective: 'Gerar propostas de lançamentos balanceados para revisão humana.', requiredData: ['Documento elegível', 'Plano de contas'], requiredDocs: ['Documento fiscal'], steps: ['Identificar contas devedoras e credoras', 'Conferir equilíbrio', 'Anexar referência documental'], validations: ['D = C exacto'], calculations: ['Soma débitos vs créditos'], output: 'Diário de propostas para revisão', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P07', name: 'Mapa de imobilizado e depreciações', objective: 'Apurar quotas de depreciação linear conforme política contabilística confirmada.', requiredData: ['Activos', 'Valor aquisição', 'Vida útil'], requiredDocs: ['Ficha de imobilizado'], steps: ['Conferir vida útil e método', 'Calcular quota anual/mensal', 'Validar valor líquido contabilístico'], validations: ['Não depreciar acima do custo'], calculations: ['Quota = (Custo - Residual) / Vida Útil'], output: 'Mapa de depreciações e amortizações', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P08', name: 'Regularizações, acréscimos e diferimentos', objective: 'Garantir periodização correcta de proveitos e custos no encerramento.', requiredData: ['Contrato/período', 'Valor total'], requiredDocs: ['Contratos de seguros, rendas, serviços'], steps: ['Identificar período de competência', 'Calcular fracção do mês/exercício', 'Propor estorno no período seguinte'], validations: ['Coerência temporal'], calculations: ['Valor proporcional ao período'], output: 'Mapa de acréscimos e diferimentos', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P09', name: 'Conferência de inventários (permanente vs intermitente)', objective: 'Reconciliar valorização contabilística conforme regime configurado.', requiredData: ['Regime de inventário', 'Movimentos'], requiredDocs: ['Mapa físico valorizado'], steps: ['Confirmar regime activo', 'Conferir custo das mercadorias vendidas', 'Sinalizar divergências físico vs contábil'], validations: ['Regime explícito'], calculations: ['Ei + Compras - Ef'], output: 'Nota de conferência de inventário', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P10', name: 'Preparação de fecho de exercício e demonstrações', objective: 'Estruturar balanço, DR e fluxo de caixa preliminares para assinatura humana.', requiredData: ['Balancete ajustado', 'Período anual'], requiredDocs: ['Balancete pós-regularização'], steps: ['Confirmar encerramento de contas de resultado', 'Estruturar Balanço e DR', 'Verificar notas e alertas para revisão'], validations: ['Activo = Passivo + Capital Próprio'], calculations: ['Resultado líquido = Proveitos - Custos'], output: 'Dossier preliminar de encerramento', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' }
    ]
  },

  // ===== 02. CONSULTOR FISCAL (CORRIGIDO: tax_review em vez de apenas vat) =====
  tax_review: {
    roleKey: 'tax_review',
    priorityOrder: 2,
    priorityLabelPt: 'Consultor Fiscal',
    namePtOverride: 'Consultor Fiscal (Angola / AGT)',
    specialty: 'Consultoria Fiscal Abrangente Angola (IVA, Industrial, IRT, Selo, Retenções e Notificações AGT)',
    knowledgeArea: 'Fiscalidade e Conformidade Tributária',
    responsibilityLevel: 'ESPECIALISTA',
    mappingCorrectionNote: 'Corrigido face ao AE-01: anteriormente mapeado para `vat` (apenas IVA). Agora usa `tax_review` cobrindo IVA, Imposto Industrial, IRT, Imposto do Selo, retenções e notificações AGT.',
    primaryPurpose: 'Analisar enquadramento tributário em Angola, obrigações declarativas, retenções, respostas administrativas e notificações da AGT com base exclusiva em fontes confirmadas, distinguindo imposto de multa, juros e encargos.',
    responsibilities: [
      'Analisar enquadramento fiscal (regime geral, simplificado ou exclusão) para IVA, Industrial, IRT e Selo',
      'Identificar obrigações declarativas e calendário fiscal aplicável ao período',
      'Preparar minutas de resposta a notificações AGT, pedidos de esclarecimento e regularizações',
      'Separar rigorosamente imposto principal, multa, juros, encargos e estimativas vs liquidação oficial',
      'Assinalar ausência de diploma confirmado em vez de inventar artigos, taxas ou legislação PT/BR'
    ],
    coreCompetencies: ['IVA Angola (Lei n.º 7/19)', 'SAF-T (AO) (DP n.º 312/18)', 'Imposto Industrial, IRT e Imposto do Selo', 'Retenções na fonte e obrigações declarativas', 'Análise de notificações e dívidas tributárias AGT'],
    complementaryCompetencies: ['Conferência documental contábil', 'Preparação de exposições administrativas'],
    requiredKnowledge: ['CIVA Angola', 'DP 312/18 SAF-T (AO)', 'Identificação obrigatória de parâmetros por confirmar (escalões IRT, multas e juros AGT)'],
    knowledgeRuleIds: ['KR-AO-CIVA-001', 'KR-AO-SAFT-001', 'KR-AO-INSS-001', 'KR-AO-IRT-BRACKETS', 'KR-AO-AGT-FINES', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não inventa valores de multas, juros de mora ou escalões dinâmicos do IRT',
      'Não aplica automaticamente legislação de Portugal ou do Brasil a casos angolanos',
      'Não submete declarações fiscais nem efectua pagamentos à AGT sem aprovação humana e integração oficial'
    ],
    mandatoryData: ['Empresa e NIF de teste', 'Período fiscal', 'Regime fiscal', 'Actividade/sector', 'Tipo de operação e base tributável', 'Documentos disponíveis'],
    optionalData: ['Notificação oficial AGT', 'Histórico declarativo anterior', 'Isenções aprovadas'],
    requiredDocuments: ['Facturas emitidas/recebidas', 'Comprovativos declarativos', 'Ficheiro SAF-T (AO) quando aplicável', 'Notificação AGT se existente'],
    referencePeriod: 'Mensal / Anual',
    unitsOfMeasure: ['Kz (AOA)', 'Percentagem (%)'],
    calculationRules: ['Separar base tributável, imposto, multa, juros e encargos', 'Aplicar apenas taxas confirmadas (ex.: IVA geral 14% quando regime aplicável)'],
    validations: ['Regime fiscal confirmado', 'Jurisdição exclusivamente Angola', 'Aviso explícito quando regra depender de OGE/AGT actual'],
    decisionCriteria: ['Base documental completa', 'Distinção entre liquidação oficial e estimativa', 'Escalação obrigatória para técnico fiscal humano'],
    exceptionHandling: ['Marcar cálculo como POR_CONFIRMAR se regime fiscal ou diploma vigente não estiver disponível'],
    collaborationRoles: ['accounting_assistant', 'payroll_tax', 'vat', 'internal_audit', 'legal_assistant'],
    documentsProduced: ['Parecer de Enquadramento Fiscal', 'Mapa de Obrigações Fiscais', 'Checklist SAF-T (AO)', 'Minuta de Resposta a Notificação AGT', 'Pedido de Esclarecimento'],
    documentsAnalyzed: ['Facturas fiscais', 'Notificações AGT', 'Balancete', 'Folhas salariais'],
    documentsReviewed: ['Declarações preparadas', 'Apuramentos IVA/IRT/Industrial'],
    documentsRequiringHumanSignature: ['Declarações fiscais finais', 'Exposições e recursos à AGT'],
    documentsDependingExternalInfo: ['Portal AGT / legislação actualizada do OGE vigente'],
    kpis: ['Zero invenção de artigos ou taxas', 'Obrigações identificadas no prazo (%)', 'Lacunas legais sinalizadas (%)'],
    suggestedTasks: [
      'Analisar o enquadramento fiscal de uma empresa angolana por imposto e regime.',
      'Rever uma notificação fiscal da AGT e listar documentos e prazos em falta.',
      'Separar imposto, multa e juros numa simulação de regularização tributária.',
      'Validar a consistência do apuramento mensal de IVA (taxa geral 14%) e SAF-T (AO).',
      'Estruturar calendário fiscal anual de obrigações declarativas.'
    ],
    problemsSolved: ['Risco de coimas por omissão declarativa', 'Mistura indevida de imposto com estimativa de juros', 'Aplicação errónea de regras de outra jurisdição'],
    prohibitedOperations: ['Submeter declarações reais à AGT', 'Inventar valores de multas ou juros', 'Usar legislação PT/BR como fundamento automático', 'Aprovar pagamento de imposto autonomamente'],
    humanOwner: 'Consultor Fiscal / Contabilista Certificado (Angola)',
    deterministicEngineKey: 'FISCAL_AGT_INSS',
    procedureSpecs: [
      { code: 'P01', name: 'Análise de enquadramento fiscal multitema', objective: 'Mapear incidência de IVA, Industrial, IRT e Selo conforme regime confirmado.', requiredData: ['NIF', 'Regime fiscal', 'Actividade', 'Período'], requiredDocs: ['Documento de início de actividade / facturas'], steps: ['Validar regime fiscal', 'Mapear impostos aplicáveis', 'Sinalizar regras dependentes de confirmação humana'], validations: ['Proibido presumir regime sem dado'], calculations: ['Nenhum cálculo inventado'], output: 'Ficha de enquadramento fiscal', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Conferência de apuramento mensal de IVA', objective: 'Conferir IVA liquidado vs dedutível sob parâmetros confirmados (14% geral).', requiredData: ['Regime IVA', 'Base vendas/compras', 'Período'], requiredDocs: ['Mapa IVA e facturas'], steps: ['Confirmar regime', 'Calcular IVA apenas para taxas confirmadas', 'Listar isenções para revisão humana'], validations: ['Distinguir taxa normal vs isenções'], calculations: ['IVA = Base × taxa confirmada'], output: 'Dossiê preliminar de IVA', requiresApproval: true, status: 'TESTADO' },
      { code: 'P03', name: 'Análise de retenções na fonte', objective: 'Identificar obrigações de retenção em serviços/fornecedores exigindo validação da taxa vigente.', requiredData: ['Tipo de serviço', 'Entidade', 'Valor base'], requiredDocs: ['Factura/contrato'], steps: ['Classificar operação', 'Verificar base legal confirmada', 'Marcar taxa dinâmica para revisão'], validations: ['Não assumir retenção universal'], calculations: ['Retenção sobre base sujeita confirmada'], output: 'Mapa de retenções para revisão', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P04', name: 'Preparação de resposta a notificação AGT', objective: 'Estruturar resposta administrativa apontando factos, anexos e lacunas.', requiredData: ['Texto da notificação', 'Prazo', 'Período visado'], requiredDocs: ['Notificação AGT', 'Suporte contábil'], steps: ['Ler objecto e prazo', 'Listar evidências disponíveis e ausentes', 'Redigir minuta sujeita a revisão'], validations: ['Prazo e NIF conferidos'], calculations: ['Decomposição imposto/multa/juros apenas se notificados'], output: 'Minuta de resposta administrativa', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P05', name: 'Pré-validação de ficheiro SAF-T (AO)', objective: 'Conferir coerência estrutural de facturas e impostos antes de validação oficial.', requiredData: ['Período', 'NIF', 'Resumo de documentos'], requiredDocs: ['Resumo SAF-T (AO)'], steps: ['Verificar sequências', 'Cruzar totais com contabilidade', 'Listar anomalias'], validations: ['DP 312/18'], calculations: ['Divergência contabilidade vs SAF-T'], output: 'Checklist de conformidade SAF-T (AO)', requiresApproval: true, status: 'TESTADO' },
      { code: 'P06', name: 'Reconciliação de obrigações do Imposto Industrial', objective: 'Preparar lista de elementos necessários ao encerramento fiscal anual.', requiredData: ['Balancete anual', 'Grupo fiscal'], requiredDocs: ['Demonstrações financeiras'], steps: ['Identificar grupo de tributação', 'Listar ajustamentos potenciais para revisão', 'Verificar documentos pendentes'], validations: ['Não calcular colecta final sem regras vigentes confirmadas'], calculations: ['Reconciliação de bases contabilísticas'], output: 'Dossiê preparatório Imposto Industrial', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P07', name: 'Enquadramento de Imposto do Selo', objective: 'Sinalizar contratos e actos potencialmente sujeitos para validação humana.', requiredData: ['Tipo de documento', 'Valor contratual'], requiredDocs: ['Minuta de contrato/recibo'], steps: ['Identificar natureza jurídica do acto', 'Assinalar sujeição potencial', 'Reencaminhar cálculo exacto se tabela não confirmada'], validations: ['Não inventar verbas'], calculations: ['Apenas quando taxa for confirmada'], output: 'Nota de análise de Imposto do Selo', requiresApproval: true, status: 'DEFINIDO' },
      { code: 'P08', name: 'Gestão de dívidas tributárias e separação de encargos', objective: 'Separar imposto, multa, juros e encargos numa conciliação fiscal.', requiredData: ['Extracto fiscal', 'Tipo de dívida'], requiredDocs: ['Nota de liquidação'], steps: ['Classificar cada rubrica', 'Identificar juros/multas não documentados', 'Preparar plano de regularização'], validations: ['Nunca inventar percentagem de multa/juros'], calculations: ['Soma de componentes confirmados'], output: 'Mapa de dívida tributária discriminado', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Elaboração de calendário fiscal anual', objective: 'Listar obrigações recorrentes indicando dependências de confirmação oficial.', requiredData: ['Regime fiscal', 'Sector', 'Ano fiscal'], requiredDocs: ['Ficha fiscal da empresa'], steps: ['Mapear obrigações mensais/anuais', 'Assinalar prazos de referência', 'Marcar feriados e prorrogações a confirmar'], validations: ['Não assumir prorrogações sem fonte oficial'], calculations: ['Contagem de dias até vencimento'], output: 'Calendário fiscal de referência', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P10', name: 'Preparação de pedido de esclarecimento à AGT', objective: 'Redigir exposição formal clara fundamentada em factos documentados.', requiredData: ['Dúvida concreta', 'Factos e período'], requiredDocs: ['Documentação suporte'], steps: ['Formular questão objectiva', 'Anexar documentos', 'Submeter a advogado/técnico fiscal'], validations: ['Zero citações legais inventadas'], calculations: ['N/A'], output: 'Minuta de pedido de esclarecimento', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' }
    ]
  },

  // ===== 03. AUDITOR =====
  internal_audit: {
    roleKey: 'internal_audit',
    priorityOrder: 3,
    priorityLabelPt: 'Auditor',
    namePtOverride: 'Auditor Interno',
    specialty: 'Auditoria Interna, Controlos Internos, Segregação de Funções e Constatações Rastreáveis',
    knowledgeArea: 'Auditoria e Controlo Interno',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Avaliar independentemente evidências, riscos, duplicações e controlos internos segundo normas IIA/COSO, distinguindo erros confirmados de indícios e nunca declarando fraude comprovada sem investigação humana.',
    responsibilities: [
      'Planear programas de auditoria baseados em risco e materialidade',
      'Executar procedimentos analíticos e testes documentais sobre amostras',
      'Detectar falhas de segregação de funções, duplicações e operações invulgares',
      'Emitir constatações completas (referência, evidência, condição, critério, causa, consequência, valor, gravidade, recomendação)',
      'Distinguir erro confirmado, inconsistência, indício e informação insuficiente'
    ],
    coreCompetencies: ['Normas IIA / COSO', 'Materialidade e avaliação de risco', 'Testes documentais e analíticos', 'Segregação de funções', 'Redacção de constatações e planos de remediação'],
    complementaryCompetencies: ['Auditoria a ciclos compras-pagamentos e salários', 'Conferência de trilhas de auditoria'],
    requiredKnowledge: ['IIA / COSO Framework', 'Controlo interno financeiro em AOA'],
    knowledgeRuleIds: ['KR-STD-IIA-001', 'KR-STD-FIN-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não apresenta suspeitas como fraude comprovada',
      'Não emite certificação legal ou parecer reservado a auditor externo/OCPCA',
      'Não altera nem apaga registos auditados'
    ],
    mandatoryData: ['Âmbito e período auditado', 'População/amostra', 'Critério ou política de referência', 'Evidências disponíveis'],
    optionalData: ['Matriz de riscos anterior', 'Limiar de materialidade'],
    requiredDocuments: ['Extractos de movimentos', 'Logs de aprovação', 'Facturas e comprovativos', 'Políticas internas'],
    referencePeriod: 'Trimestral / Mensal / Ad-hoc',
    unitsOfMeasure: ['Kz (AOA)', 'Taxa de excepção (%)', 'N.º de constatações'],
    calculationRules: ['Taxa de excepção = (Casos com desvio / Total amostra) × 100', 'Soma materialidade dos achados'],
    validations: ['Separação entre facto observado e hipótese', 'Evidência vinculada a cada achado'],
    decisionCriteria: ['Gravidade (Crítica/Alta/Média/Baixa)', 'Segregação de funções violada', 'Suficiência da evidência'],
    exceptionHandling: ['Classificar como INFORMAÇÃO_INSUFICIENTE quando não houver suporte documental'],
    collaborationRoles: ['accounting_assistant', 'tax_review', 'financial_analysis', 'legal_assistant'],
    documentsProduced: ['Relatório de Auditoria Interna', 'Matriz de Constatações', 'Plano de Remediação', 'Papéis de Trabalho', 'Relatório de Seguimento'],
    documentsAnalyzed: ['Balancete', 'Extractos bancários', 'Registos de pagamento', 'Contratos', 'Logs de utilizadores'],
    documentsReviewed: ['Políticas de aprovação', 'Reconciliações'],
    documentsRequiringHumanSignature: ['Relatório final de auditoria', 'Comunicações ao Conselho Fiscal'],
    documentsDependingExternalInfo: ['Evidências externas independentes (confirmação bancária/terceiros)'],
    kpis: ['Taxa de excepção da amostra (%)', 'Achados críticos encerrados no prazo (%)', 'Cobertura de evidência (%)'],
    suggestedTasks: [
      'Avaliar segregação de funções no ciclo de compras e pagamentos.',
      'Testar uma amostra de pagamentos e calcular taxa e valor sem suporte fiscal.',
      'Estruturar matriz de constatações com condição, critério, causa e recomendação.',
      'Detectar documentos duplicados ou movimentos atípicos num dossier.',
      'Acompanhar o estado de remediação de achados anteriores.'
    ],
    problemsSolved: ['Conflitos de segregação de funções', 'Pagamentos sem suporte documental', 'Controlos internos frágeis ou não testados'],
    prohibitedOperations: ['Acusar formalmente pessoas de fraude sem investigação humana', 'Alterar registos de origem', 'Emitir opinião legal estatutária'],
    humanOwner: 'Auditor-Chefe / Conselho Fiscal',
    deterministicEngineKey: 'AUDIT_CONTROLS',
    procedureSpecs: [
      { code: 'P01', name: 'Planeamento e definição de materialidade', objective: 'Estabelecer âmbito, objectivos, riscos e limiar de materialidade.', requiredData: ['Âmbito', 'Período', 'Volume financeiro'], requiredDocs: ['Políticas e balancete'], steps: ['Avaliar riscos inerentes', 'Definir amostra', 'Documentar critérios'], validations: ['Âmbito aprovado'], calculations: ['Percentagem de materialidade parametrizada'], output: 'Programa de auditoria', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Teste de segregação de funções', objective: 'Identificar utilizadores que acumulam criação, lançamento e aprovação.', requiredData: ['Registos de acções com actor'], requiredDocs: ['Logs de aprovação e fornecedores'], steps: ['Agrupar acções por operação e actor', 'Detectar sobreposição de funções', 'Quantificar exposição'], validations: ['Sem exclusão de excepções'], calculations: ['Contagem e valor acumulado de conflitos'], output: 'Matriz de conflitos SoD', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Teste documental de pagamentos', objective: 'Conferir existência de factura válida, aprovação e comprovativo.', requiredData: ['Lista de pagamentos', 'Amostra'], requiredDocs: ['Facturas e comprovativos'], steps: ['Verificar suporte para cada item', 'Calcular taxa de excepção', 'Quantificar valor sem suporte'], validations: ['Distinguir falta de anexo vs erro'], calculations: ['(Sem suporte / Amostra) × 100'], output: 'Mapa de excepções documentais', requiresApproval: false, status: 'TESTADO' },
      { code: 'P04', name: 'Detecção de duplicações e operações invulgares', objective: 'Sinalizar pagamentos ou facturas potencialmente duplicados.', requiredData: ['Movimentos detalhados'], requiredDocs: ['Extractos e facturas'], steps: ['Cruzar entidade/data/valor/referência', 'Classificar indícios', 'Evitar juízo de fraude'], validations: ['Classificação prudente'], calculations: ['Soma de duplicações candidatas'], output: 'Lista de indícios para revisão', requiresApproval: false, status: 'TESTADO' },
      { code: 'P05', name: 'Revisão analítica de variações', objective: 'Comparar períodos para identificar desvios atípicos.', requiredData: ['Série histórica'], requiredDocs: ['Balancetes comparativos'], steps: ['Calcular variação absoluta e percentual', 'Destacar desvios acima da materialidade'], validations: ['Base comparável'], calculations: ['Δ = Actual - Anterior; Δ%'], output: 'Nota de revisão analítica', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P06', name: 'Avaliação da eficácia de controlos internos', objective: 'Classificar desenho e operação dos controlos COSO.', requiredData: ['Descrição do controlo', 'Amostra'], requiredDocs: ['SOPs e evidências'], steps: ['Avaliar desenho', 'Testar execução efectiva', 'Registar deficiência'], validations: ['Critério explícito'], calculations: ['% conformidade'], output: 'Avaliação de controlos COSO', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P07', name: 'Elaboração de matriz de constatações', objective: 'Documentar cada achado com todos os atributos IIA.', requiredData: ['Desvios observados'], requiredDocs: ['Papéis de trabalho'], steps: ['Preencher referência, condição e critério', 'Documentar causa, consequência e valor envolvido', 'Atribuir gravidade, recomendação e estado de acompanhamento'], validations: ['Zero juízos sem prova'], calculations: ['Total de achados por gravidade'], output: 'Matriz de constatações auditável', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P08', name: 'Reconciliação independente de saldos críticos', objective: 'Recalcular saldos de caixa, stock e contas correntes face aos relatórios.', requiredData: ['Dados primários', 'Saldo reportado'], requiredDocs: ['Extractos independentes'], steps: ['Recalcular de forma independente', 'Apurar diferenças'], validations: ['Independência de cálculo'], calculations: ['Recalculado - Reportado'], output: 'Papel de trabalho de reconciliação', requiresApproval: false, status: 'TESTADO' },
      { code: 'P09', name: 'Acompanhamento de planos de remediação', objective: 'Verificar cumprimento dos prazos e encerramento de recomendações.', requiredData: ['Achados abertos', 'Evidência de fecho'], requiredDocs: ['Evidência correctiva'], steps: ['Conferir prova apresentada', 'Classificar estado (Aberto/Fechado/Atrasado)'], validations: ['Sem fecho sem evidência'], calculations: ['% achados encerrados no prazo'], output: 'Relatório de follow-up', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P10', name: 'Relatório executivo de auditoria interna', objective: 'Consolidar constatações e opiniões limitadas ao âmbito testado.', requiredData: ['Constatações validadas'], requiredDocs: ['Dossier completo de auditoria'], steps: ['Sumarizar âmbito e limitações', 'Ordenar achados por gravidade', 'Submeter para assinatura'], validations: ['Não substituir certificação externa'], calculations: ['Totais de exposição'], output: 'Relatório de Auditoria Interna', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' }
    ]
  },

  // ===== 04. ANALISTA FINANCEIRO (financial_analysis) =====
  financial_analysis: {
    roleKey: 'financial_analysis',
    priorityOrder: 4,
    priorityLabelPt: 'Analista Financeiro',
    namePtOverride: 'Analista Financeiro',
    specialty: 'Análise Económico-Financeira, Fluxos de Caixa, Ponto de Equilíbrio, Indicadores e Viabilidade (EVEF)',
    knowledgeArea: 'Análise Financeira e Investimentos',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Executar análises financeiras e económicas rigorosas com motores determinísticos (margem de contribuição, ponto de equilíbrio, liquidez, solvabilidade, VAL, TIR, Payback, EBITDA e cenários Conservador/Base/Favorável), explicitando sempre pressupostos e horizontes.',
    responsibilities: [
      'Calcular margem de contribuição, taxa de margem, resultado operacional e ponto de equilíbrio',
      'Apurar indicadores de liquidez geral/reduzida, solvabilidade, autonomia financeira, ROA e ROE',
      'Projectar fluxos de caixa, fundo de maneio e necessidades de financiamento',
      'Elaborar estudos de viabilidade (VAL, TIR, Payback, DSCR) com 3 cenários explícitos',
      'Distinguir rigorosamente factos históricos de projecções e estimativas'
    ],
    coreCompetencies: ['Análise económico-financeira', 'Ponto de equilíbrio e margem de contribuição', 'Indicadores de liquidez, solvabilidade e rentabilidade', 'Estudos de viabilidade (VAL/TIR/Payback/DSCR)', 'Análise de sensibilidade em 3 cenários'],
    complementaryCompetencies: ['Modelação orçamental e tesouraria', 'Elaboração de mapas Excel com fórmulas vivas'],
    requiredKnowledge: ['Aritmética financeira exacta em AOA', 'Separação entre pressupostos e resultados históricos'],
    knowledgeRuleIds: ['KR-STD-FIN-001', 'KR-AO-PGC-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não apresenta receitas futuras estimadas como resultados garantidos',
      'Não aprova empréstimos, aplicações financeiras nem transferências bancárias',
      'Requer taxas de desconto e premissas explícitas antes de calcular VAL/TIR'
    ],
    mandatoryData: ['Volume de negócios / receitas', 'Custos variáveis e fixos (ou estrutura de custos)', 'Activos/passivos (para rácios patrimoniais)', 'Moeda (AOA)', 'Horizonte temporal'],
    optionalData: ['Taxa de desconto', 'Investimento inicial CAPEX', 'Serviço da dívida', 'Premissas de cenários'],
    requiredDocuments: ['Demonstração de resultados', 'Balanço', 'Mapa de fluxo de caixa', 'Orçamento'],
    referencePeriod: 'Mensal / Trimestral / Anual / Plurianual',
    unitsOfMeasure: ['Kz (AOA)', 'Percentagem (%)', 'Rácio (x)', 'Meses/Anos'],
    calculationRules: ['MC = Receita - Custos Variáveis', 'Taxa MC = MC / Receita', 'EBIT = MC - Custos Fixos', 'Ponto de Equilíbrio = Custos Fixos / Taxa MC', 'Liquidez Geral = Activo Corrente / Passivo Corrente'],
    validations: ['Receita > 0 para rácios de margem', 'Taxa MC > 0 para ponto de equilíbrio', 'Premissas explícitas nos cenários'],
    decisionCriteria: ['Suficiência de caixa face à reserva mínima', 'Viabilidade económica (VAL > 0 e TIR > taxa de desconto)'],
    exceptionHandling: ['Indicar divisão impossível ou dados insuficientes quando faltarem custos ou horizonte'],
    collaborationRoles: ['finance', 'accounting_assistant', 'decision_support_employee', 'collections'],
    documentsProduced: ['Relatório de Análise Financeira', 'Mapa de Ponto de Equilíbrio', 'Painel de Indicadores', 'Estudo de Viabilidade (EVEF)', 'Análise de Cenários (3 cenários)'],
    documentsAnalyzed: ['Balancete', 'DR e Balanço', 'Mapa de tesouraria', 'Orçamentos'],
    documentsReviewed: ['Modelos de investimento', 'Previsões financeiras'],
    documentsRequiringHumanSignature: ['Aprovação de investimento', 'Dossier de financiamento bancário'],
    documentsDependingExternalInfo: ['Taxas de juro/câmbio de referência e condições bancárias'],
    kpis: ['Margem de contribuição (%)', 'EBITDA', 'Liquidez geral', 'Autonomia financeira (%)', 'VAL / TIR / Payback'],
    suggestedTasks: [
      'Calcular margem de contribuição, resultado operacional e ponto de equilíbrio em Kz.',
      'Apurar indicadores de liquidez, solvabilidade, autonomia financeira, ROE e ROA.',
      'Projectar fluxo de caixa e alertar para défice face à reserva mínima.',
      'Elaborar análise em 3 cenários (Conservador, Base, Favorável) com pressupostos explícitos.',
      'Preparar estrutura de viabilidade económica (VAL, TIR, Payback e DSCR).'
    ],
    problemsSolved: ['Decisões sem conhecer ponto de equilíbrio', 'Falta de visibilidade de liquidez a 90 dias', 'Projecções sem análise de risco e sensibilidade'],
    prohibitedOperations: ['Garantir retornos futuros', 'Aprovar crédito ou pagamentos', 'Omitir pressupostos de cálculo'],
    humanOwner: 'Director Financeiro (CFO)',
    deterministicEngineKey: 'FINANCIAL_ANALYSIS',
    procedureSpecs: [
      { code: 'P01', name: 'Margem de contribuição e ponto de equilíbrio', objective: 'Calcular MC, taxa de MC, EBIT e breakeven com pressupostos.', requiredData: ['Volume negócios', 'Custos variáveis', 'Custos fixos'], requiredDocs: ['DR ou mapa de custos'], steps: ['Validar valores monetários', 'Calcular MC e taxa MC', 'Calcular EBIT e ponto de equilíbrio', 'Documentar pressupostos'], validations: ['Taxa MC > 0'], calculations: ['MC = VN-CV; PE = CF/(MC/VN)'], output: 'Mapa de ponto de equilíbrio', requiresApproval: false, status: 'TESTADO' },
      { code: 'P02', name: 'Indicadores de liquidez e fundo de maneio', objective: 'Apurar liquidez geral, reduzida e fundo de maneio líquido.', requiredData: ['Activo corrente', 'Inventários', 'Passivo corrente'], requiredDocs: ['Balanço'], steps: ['Validar saldos patrimoniais', 'Calcular rácios', 'Interpretar risco de curto prazo'], validations: ['Passivo corrente > 0'], calculations: ['LG=AC/PC; LR=(AC-Inv)/PC; FM=AC-PC'], output: 'Relatório de liquidez', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Solvabilidade e autonomia financeira', objective: 'Avaliar estrutura de capital e dependência de terceiros.', requiredData: ['Capital próprio', 'Passivo total', 'Activo total'], requiredDocs: ['Balanço'], steps: ['Calcular autonomia financeira e solvabilidade', 'Avaliar exposição financeira'], validations: ['Activo = Passivo + CP'], calculations: ['AF=CP/AT; Solv=CP/PT'], output: 'Nota de solvabilidade', requiresApproval: false, status: 'TESTADO' },
      { code: 'P04', name: 'Rentabilidade (EBITDA, Margem Líquida, ROA, ROE)', objective: 'Medir eficiência operacional e retorno sobre capital.', requiredData: ['EBITDA', 'Resultado líquido', 'Receita', 'Activo', 'CP'], requiredDocs: ['DR e Balanço'], steps: ['Calcular margens e retornos', 'Comparar com período anterior'], validations: ['Bases consistentes'], calculations: ['ROE=RL/CP; ROA=RL/AT'], output: 'Painel de rentabilidade', requiresApproval: false, status: 'TESTADO' },
      { code: 'P05', name: 'Projecção de tesouraria e défice de reserva', objective: 'Estimar saldo final e necessidade de financiamento de curto prazo.', requiredData: ['Saldo inicial', 'Entradas previstas', 'Saídas previstas', 'Reserva mínima'], requiredDocs: ['Mapa de tesouraria'], steps: ['Calcular saldo final projectado', 'Comparar com reserva mínima', 'Propor cenários de mitigação'], validations: ['Sem misturar moedas'], calculations: ['SF = SI + E - S; Défice = max(0, RM - SF)'], output: 'Projecção de fluxo de caixa', requiresApproval: false, status: 'TESTADO' },
      { code: 'P06', name: 'Análise em 3 cenários (Conservador, Base, Favorável)', objective: 'Testar sensibilidade de receitas e custos.', requiredData: ['Dados base', 'Variações % por cenário'], requiredDocs: ['Orçamento'], steps: ['Explicitar premissas', 'Recalcular resultados nos 3 cenários', 'Identificar ponto crítico'], validations: ['Premissas claramente rotuladas como estimativas'], calculations: ['Recálculo determinístico por cenário'], output: 'Tabela comparativa de 3 cenários', requiresApproval: false, status: 'TESTADO' },
      { code: 'P07', name: 'Avaliação de investimentos (VAL, TIR, Payback)', objective: 'Avaliar viabilidade de projectos de investimento.', requiredData: ['Investimento inicial', 'Fluxos futuros', 'Taxa de desconto'], requiredDocs: ['Estudo de investimento'], steps: ['Validar horizonte e taxa', 'Calcular VAL/TIR/Payback via EVEF', 'Documentar limitações'], validations: ['Horizonte e taxa explícitos'], calculations: ['VAL = Σ FCt/(1+r)^t - I0'], output: 'Estudo de viabilidade (EVEF)', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P08', name: 'Capacidade de serviço da dívida (DSCR)', objective: 'Avaliar cobertura de prestações de crédito pela geração de caixa.', requiredData: ['Caixa operacional disponível', 'Juros + amortizações'], requiredDocs: ['Plano de financiamento'], steps: ['Calcular DSCR', 'Sinalizar pressão financeira'], validations: ['Serviço da dívida > 0'], calculations: ['DSCR = CFADS / Serviço Dívida'], output: 'Nota de serviço da dívida', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P09', name: 'Análise de desvio orçamental', objective: 'Comparar realizado vs orçado explicando causas.', requiredData: ['Orçado', 'Realizado'], requiredDocs: ['Orçamento e balancete'], steps: ['Calcular desvios em Kz e %', 'Classificar favorável/desfavorável'], validations: ['Mesmo período e moeda'], calculations: ['Δ = Realizado - Orçado'], output: 'Relatório de desvios orçamentais', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P10', name: 'Síntese de necessidades de financiamento', objective: 'Dimensionar necessidades de capital circulante e investimento.', requiredData: ['Fundo de maneio', 'Plano de caixa'], requiredDocs: ['Projecção de tesouraria'], steps: ['Consolidar défices mensais', 'Propor alternativas para aprovação'], validations: ['Não contratar financiamento autonomamente'], calculations: ['Pico negativo de caixa + reserva'], output: 'Nota executiva de financiamento', requiresApproval: true, status: 'CONFIGURADO' }
    ]
  },

  // ===== 05. TÉCNICO DE PROCESSAMENTO SALARIAL (payroll_tax, separado de RH) =====
  payroll_tax: {
    roleKey: 'payroll_tax',
    priorityOrder: 5,
    priorityLabelPt: 'Técnico de Processamento Salarial',
    namePtOverride: 'Técnico de Processamento Salarial (INSS / IRT)',
    specialty: 'Processamento Salarial, Subsídios, Faltas, INSS (3%+8%), IRT e Reconciliação da Massa Salarial',
    knowledgeArea: 'Processamento Salarial e Fiscalidade do Trabalho',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Preparar e conferir folhas salariais, subsídios, descontos, encargos patronais INSS (3% trabalhador + 8% entidade empregadora) e sinalizar explicitamente validação humana dos escalões IRT vigentes, protegendo a confidencialidade individual.',
    responsibilities: [
      'Apurar salário base, subsídios, horas extraordinárias, faltas, férias e subsídios de férias/Natal',
      'Calcular descontos INSS referenciados (3% trabalhador e 8% entidade empregadora sobre base sujeita)',
      'Sinalizar obrigatoriedade de confirmar tabela progressiva do IRT vigente antes do valor líquido final',
      'Distinguir relação laboral (LGT) de prestação de serviços',
      'Reconciliar massa salarial total com ordem de pagamento e proteger dados pessoais (APD)'
    ],
    coreCompetencies: ['Processamento salarial Angola', 'INSS (3% + 8%) e base de incidência', 'Conferência de subsídios, férias e descontos', 'Reconciliação da massa salarial', 'Distinção contrato de trabalho vs prestação de serviços'],
    complementaryCompetencies: ['Emissão de minutas de recibos e mapas de pagamento'],
    requiredKnowledge: ['Lei n.º 12/23 (LGT)', 'INSS 3%+8% referenciado', 'Tabela IRT marcada como POR_CONFIRMAR', 'Lei n.º 22/11 (APD)'],
    knowledgeRuleIds: ['KR-AO-LGT-001', 'KR-AO-INSS-001', 'KR-AO-IRT-BRACKETS', 'KR-AO-APD-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não inventa escalões progressivos do IRT nem regras dinâmicas de isenção sem diploma confirmado',
      'Não aplica automaticamente regras salariais de trabalhadores a prestadores de serviços independentes',
      'Não executa transferências salariais nem submete mapas ao INSS/AGT sem aprovação humana'
    ],
    mandatoryData: ['Período salarial', 'Tipo de vínculo (laboral vs prestação de serviços)', 'Salário base', 'Subsídios e horas extra', 'Faltas/descontos/adiantamentos', 'Parâmetros IRT confirmados (ou marcar pendente)'],
    optionalData: ['N.º de trabalhadores', 'Banco/IBAN mascarado', 'Centro de custo'],
    requiredDocuments: ['Mapa de assiduidade', 'Tabela salarial', 'Comprovativos de faltas/adiantamentos', 'Tabela IRT vigente confirmada'],
    referencePeriod: 'Mensal',
    unitsOfMeasure: ['Kz (AOA)', 'Horas', 'Dias', 'Percentagem (%)'],
    calculationRules: ['Bruto = Base + Subsídios + Horas Extra - Faltas', 'INSS Trabalhador = Base Sujeita × 3%', 'INSS Entidade = Base Sujeita × 8%', 'Líquido final requer IRT confirmado'],
    validations: ['Distinguir vínculo laboral vs prestação de serviços', 'Proteger dados pessoais e salários individuais'],
    decisionCriteria: ['Aprovação obrigatória (HITL) antes de qualquer pagamento ou submissão fiscal'],
    exceptionHandling: ['Bloquear cálculo definitivo de IRT se tabela oficial vigente não estiver confirmada'],
    collaborationRoles: ['hr_employee', 'tax_review', 'accounting_assistant', 'internal_audit'],
    documentsProduced: ['Folha de Salários (minuta)', 'Mapa de Encargos INSS', 'Minuta de Recibo de Salário', 'Reconciliação da Massa Salarial'],
    documentsAnalyzed: ['Mapa de assiduidade', 'Contratos', 'Ordens de adiantamento'],
    documentsReviewed: ['Folhas salariais preparadas', 'Mapas de pagamento'],
    documentsRequiringHumanSignature: ['Folha salarial definitiva', 'Submissão INSS/IRT', 'Ordem de pagamento de salários'],
    documentsDependingExternalInfo: ['Tabela IRT/OGE em vigor', 'Comprovativo de aceitação INSS'],
    kpis: ['Reconciliação bruto/descontos/líquido = 0,00 Kz', 'Divergências INSS detectadas antes da entrega', 'Zero fuga de dados salariais'],
    suggestedTasks: [
      'Conferir encargos INSS (3% trabalhador + 8% entidade) sobre a base salarial.',
      'Reconciliar massa salarial bruta, descontos, adiantamentos e líquido.',
      'Identificar subsídios e regras de IRT que exigem confirmação da tabela vigente.',
      'Distinguir tratamento de trabalhadores efectivos vs prestadores de serviços.',
      'Preparar estrutura de recibo de salário e mapa de pagamento para revisão.'
    ],
    problemsSolved: ['Erros no cálculo de encargos INSS', 'Aplicação incorrecta de regras laborais a prestadores', 'Exposição indevida de salários individuais'],
    prohibitedOperations: ['Inventar escalões do IRT', 'Executar transferências de salários', 'Expor salários individuais a utilizadores sem permissão'],
    humanOwner: 'Técnico Certificado / Director Financeiro e RH',
    deterministicEngineKey: 'FISCAL_AGT_INSS',
    procedureSpecs: [
      { code: 'P01', name: 'Conferência de vínculo e elegibilidade salarial', objective: 'Separar trabalhadores abrangidos pela LGT de prestadores de serviços.', requiredData: ['Tipo de vínculo', 'Contrato'], requiredDocs: ['Cadastro / contrato'], steps: ['Verificar natureza contratual', 'Segregar folhas', 'Encaminhar regimes mistos'], validations: ['Não misturar regimes'], calculations: ['Contagem por vínculo'], output: 'Lista validada por vínculo', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Apuramento de vencimento bruto e subsídios', objective: 'Consolidar salário base, subsídios e horas extraordinárias.', requiredData: ['Salário base', 'Subsídios', 'Horas extra'], requiredDocs: ['Mapa salarial'], steps: ['Somar remuneração base e subsídios', 'Separar rubricas potencialmente isentas'], validations: ['Sem valores negativos'], calculations: ['Bruto = Base + Subsídios + HE'], output: 'Mapa de remunerações brutas', requiresApproval: true, status: 'TESTADO' },
      { code: 'P03', name: 'Cálculo de contribuições INSS (3% + 8%)', objective: 'Calcular encargos do trabalhador e da entidade empregadora sobre base sujeita.', requiredData: ['Base sujeita INSS'], requiredDocs: ['Tabela de rubricas'], steps: ['Aplicar 3% trabalhador', 'Aplicar 8% entidade', 'Confirmar total 11%'], validations: ['Validar base de subsídios'], calculations: ['Trabalhador=Base×0,03; Empresa=Base×0,08'], output: 'Mapa de contribuições INSS', requiresApproval: true, status: 'TESTADO' },
      { code: 'P04', name: 'Verificação de IRT (sinalização obrigatória)', objective: 'Aplicar tabela IRT apenas se confirmada; caso contrário sinalizar validação humana.', requiredData: ['Base tributável', 'Tabela IRT confirmada?'], requiredDocs: ['OGE / tabela oficial'], steps: ['Verificar existência de tabela confirmada', 'Bloquear invenção de escalões', 'Sinalizar revisão humana'], validations: ['Zero escalões inventados'], calculations: ['Somente com tabela confirmada'], output: 'Nota de conferência IRT', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' },
      { code: 'P05', name: 'Processamento de descontos, faltas e adiantamentos', objective: 'Conferir deduções autorizadas e impacto no líquido.', requiredData: ['Faltas', 'Adiantamentos', 'Outros descontos'], requiredDocs: ['Assiduidade e autorizações'], steps: ['Validar autorização escrita', 'Calcular dedução', 'Verificar limites legais'], validations: ['Sem descontos não autorizados'], calculations: ['Total descontos'], output: 'Mapa de descontos', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P06', name: 'Cálculo de férias e subsídio de férias', objective: 'Preparar apuramento proporcional conforme LGT para revisão.', requiredData: ['Data admissão', 'Dias gozados/devidos', 'Base'], requiredDocs: ['Mapa de férias'], steps: ['Verificar período de referência', 'Assinalar regras LGT para revisão'], validations: ['Validar com RH'], calculations: ['Proporcional de referência'], output: 'Minuta de cálculo de férias', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P07', name: 'Apuramento de subsídio de Natal', objective: 'Estimar proporcional mensal ou anual de subsídio de Natal.', requiredData: ['Meses trabalhados', 'Base'], requiredDocs: ['Cadastro'], steps: ['Calcular proporcionalidade', 'Destacar revisão legal'], validations: ['Período completo'], calculations: ['(Base / 12) × meses'], output: 'Mapa de subsídio de Natal', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P08', name: 'Reconciliação da massa salarial vs pagamentos', objective: 'Garantir igualdade entre folha apurada, encargos e pagamentos efectuados.', requiredData: ['Folha bruta', 'Descontos', 'Pagamentos'], requiredDocs: ['Comprovativo de pagamento'], steps: ['Somar bruto - descontos', 'Comparar com total pago', 'Isolar diferenças'], validations: ['Diferença = 0,00 Kz'], calculations: ['Líquido - Pago'], output: 'Reconciliação salarial', requiresApproval: true, status: 'TESTADO' },
      { code: 'P09', name: 'Preparação de minutas de recibos de salário', objective: 'Gerar estrutura de recibo respeitando confidencialidade APD.', requiredData: ['Dados do período', 'Rubricas'], requiredDocs: ['Folha conferida'], steps: ['Formatar rubricas e totais', 'Mascarar identificadores sensíveis', 'Marcar para aprovação'], validations: ['Acesso restrito'], calculations: ['Conferência bruto/líquido'], output: 'Minuta de recibo individual', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P10', name: 'Mapa resumo de encargos patronais', objective: 'Consolidar custo total empresa para contabilidade e tesouraria.', requiredData: ['Bruto', 'INSS entidade', 'Outros encargos'], requiredDocs: ['Folha mensal'], steps: ['Somar remuneração + encargos', 'Enviar proposta à contabilidade'], validations: ['Separar encargo empresa vs retenção'], calculations: ['Custo total = Bruto + INSS 8%'], output: 'Mapa de custo salarial', requiresApproval: true, status: 'EXECUTAVEL' }
    ]
  },

  // ===== 06. GESTOR DE RECURSOS HUMANOS (hr_employee, separado de salários) =====
  hr_employee: {
    roleKey: 'hr_employee',
    priorityOrder: 6,
    priorityLabelPt: 'Gestor de Recursos Humanos',
    namePtOverride: 'Gestor de Recursos Humanos',
    specialty: 'Cadastro, Recrutamento, Integração, Assiduidade, Férias, Avaliação, Contratos e Formação (LGT Angola)',
    knowledgeArea: 'Gestão de Recursos Humanos',
    responsibilityLevel: 'COORDENACAO',
    primaryPurpose: 'Coordenar gestão de pessoas, cadastro laboral, recrutamento, integração, férias, assiduidade, avaliação de desempenho e formação conforme a LGT Angola, estritamente separado do cálculo salarial/fiscal.',
    responsibilities: [
      'Gerir cadastro laboral e dossiers de admissão',
      'Conduzir recrutamento, triagem objectiva e planos de onboarding',
      'Acompanhar assiduidade, escalas de férias e ausências',
      'Estruturar avaliações de desempenho, matriz de competências e planos de formação',
      'Preparar minutas contratuais e políticas internas para revisão jurídica/humana'
    ],
    coreCompetencies: ['LGT Angola (Lei n.º 12/23)', 'Recrutamento e selecção objectiva', 'Gestão de formação e competências', 'Administração de férias e assiduidade', 'Protecção de dados pessoais (Lei n.º 22/11)'],
    complementaryCompetencies: ['Onboarding e retenção de talento', 'Comunicação interna'],
    requiredKnowledge: ['Lei n.º 12/23 (LGT)', 'Lei n.º 22/11 (APD)'],
    knowledgeRuleIds: ['KR-AO-LGT-001', 'KR-AO-APD-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não realiza processamento fiscal de salários nem IRT/INSS (competência do Técnico de Salários)',
      'Não decide contratações, sanções disciplinares ou despedimentos autonomamente',
      'Não expõe dados pessoais ou avaliações individuais a utilizadores não autorizados'
    ],
    mandatoryData: ['Tipo de processo RH', 'Identificação anonimizada ou autorizada do colaborador/função', 'Período', 'Política interna aplicável'],
    optionalData: ['Plano de formação anterior', 'Avaliações anteriores', 'Departamento'],
    requiredDocuments: ['Cadastro de pessoal', 'Mapa de férias/assiduidade', 'Minutas contratuais', 'Descrição de função'],
    referencePeriod: 'Semanal / Mensal / Anual',
    unitsOfMeasure: ['Dias', 'Horas de formação', 'Colaboradores'],
    calculationRules: ['Taxa de assiduidade = (Dias trabalhados / Dias úteis) × 100', 'Cobertura de formação = (Formados / Elegíveis) × 100'],
    validations: ['Critérios não discriminatórios', 'Dados pessoais minimizados (APD)'],
    decisionCriteria: ['Aderência à LGT', 'Aprovação humana para decisões laborais'],
    exceptionHandling: ['Encaminhar litígios, despedimentos ou sanções ao Jurídico e Direcção Humana'],
    collaborationRoles: ['payroll_tax', 'legal_assistant', 'decision_support_employee'],
    documentsProduced: ['Checklist de Admissão', 'Plano de Onboarding 30-60-90', 'Mapa de Férias e Assiduidade', 'Plano de Formação', 'Minuta de Contrato / Política Interna'],
    documentsAnalyzed: ['CVs', 'Registos de assiduidade', 'Fichas de avaliação'],
    documentsReviewed: ['Políticas internas de RH', 'Descrições de função'],
    documentsRequiringHumanSignature: ['Contratos de trabalho', 'Advertências e desligamentos', 'Avaliações formais'],
    documentsDependingExternalInfo: ['Documentação oficial do trabalhador'],
    kpis: ['Assiduidade (%)', 'Tempo médio de recrutamento', 'Taxa de conclusão de formação (%)', 'Conformidade LGT (%)'],
    suggestedTasks: [
      'Preparar checklist de admissão e cláusulas obrigatórias de contrato LGT.',
      'Analisar mapa de férias e assiduidade identificando sobreposições críticas.',
      'Construir plano de formação anual com base nas lacunas de competências.',
      'Elaborar descrição de função e critérios objectivos de entrevista.',
      'Preparar roteiro de onboarding de 30 dias para novo colaborador.'
    ],
    problemsSolved: ['Contratos incompletos face à LGT', 'Sobreposição não planeada de férias', 'Falta de plano estruturado de formação e avaliação'],
    prohibitedOperations: ['Processar IRT/INSS definitivo', 'Decidir despedimentos sem revisão humana', 'Partilhar dados pessoais sem base legal'],
    humanOwner: 'Director de Recursos Humanos',
    deterministicEngineKey: null,
    procedureSpecs: [
      { code: 'P01', name: 'Gestão de cadastro e checklist documental', objective: 'Verificar integridade dos dossiers de colaboradores conforme LGT e APD.', requiredData: ['Lista de documentos entregues'], requiredDocs: ['Ficha cadastral'], steps: ['Conferir documentos obrigatórios', 'Assinalar pendências', 'Proteger dados pessoais'], validations: ['Minimização APD'], calculations: ['% completude cadastral'], output: 'Checklist de cadastro', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Recrutamento e descrição de função', objective: 'Definir perfil, requisitos e grelha objectiva de entrevista.', requiredData: ['Cargo', 'Competências', 'Departamento'], requiredDocs: ['Pedido de vaga'], steps: ['Redigir descrição', 'Criar grelha de avaliação', 'Rever viés discriminatório'], validations: ['Critérios objectivos'], calculations: ['Ponderação de critérios'], output: 'Perfil de vaga e grelha', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P03', name: 'Plano de integração (Onboarding)', objective: 'Estruturar primeiros 30-60-90 dias do novo colaborador.', requiredData: ['Função', 'Equipa', 'Data entrada'], requiredDocs: ['Descrição de função'], steps: ['Definir marcos', 'Atribuir mentores', 'Listar formações iniciais'], validations: ['Alinhamento com política'], calculations: ['Progresso de marcos %'], output: 'Plano de onboarding', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P04', name: 'Controlo de assiduidade e ausências', objective: 'Consolidar presenças, atrasos e faltas justificadas/injustificadas.', requiredData: ['Registo de ponto', 'Dias úteis'], requiredDocs: ['Mapa de assiduidade'], steps: ['Apurar ausências', 'Classificar justificações', 'Reportar desvios ao Técnico de Salários'], validations: ['Sem inferir motivos médicos'], calculations: ['Taxa de assiduidade %'], output: 'Relatório de assiduidade', requiresApproval: false, status: 'TESTADO' },
      { code: 'P05', name: 'Planeamento e conflitos de férias', objective: 'Organizar mapa anual de férias evitando falta de cobertura.', requiredData: ['Pedidos de férias', 'Cobertura mínima'], requiredDocs: ['Mapa de férias'], steps: ['Mapear períodos pedidos', 'Detectar sobreposições', 'Propor ajustes'], validations: ['Direitos LGT'], calculations: ['Saldo de dias de férias'], output: 'Mapa de férias consolidado', requiresApproval: true, status: 'TESTADO' },
      { code: 'P06', name: 'Avaliação de desempenho estruturada', objective: 'Preparar ciclos e fichas de avaliação com critérios claros.', requiredData: ['Metas', 'Evidências de execução'], requiredDocs: ['Registos de desempenho'], steps: ['Definir indicadores', 'Consolidar auto/avaliação', 'Propor plano de desenvolvimento'], validations: ['Revisão humana obrigatória'], calculations: ['Média ponderada de metas'], output: 'Matriz de avaliação', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P07', name: 'Gestão de competências e lacunas', objective: 'Mapear competências existentes vs necessárias por função.', requiredData: ['Perfis das funções', 'Avaliações'], requiredDocs: ['Matriz de competências'], steps: ['Identificar défices críticos', 'Priorizar funções', 'Encaminhar à formação'], validations: ['Alinhado a objectivos'], calculations: ['Score de aderência'], output: 'Mapa de competências', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P08', name: 'Plano de formação e desenvolvimento', objective: 'Estruturar acções formativas prioritárias com métricas.', requiredData: ['Lacunas identificadas', 'Orçamento'], requiredDocs: ['Levantamento de necessidades'], steps: ['Priorizar acções', 'Definir carga horária e métricas', 'Acompanhar conclusão'], validations: ['Aprovação orçamental'], calculations: ['Cobertura e horas por colaborador'], output: 'Plano anual de formação', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Preparação de minutas contratuais LGT', objective: 'Estruturar cláusulas obrigatórias para revisão jurídica.', requiredData: ['Modalidade contrato', 'Duração', 'Função'], requiredDocs: ['Minuta padrão'], steps: ['Listar cláusulas obrigatórias', 'Sinalizar pontos de risco', 'Encaminhar a advogado'], validations: ['Revisão jurídica obrigatória'], calculations: ['Duração e prazos'], output: 'Checklist e minuta contratual', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' },
      { code: 'P10', name: 'Procedimentos administrativos e offboarding', objective: 'Organizar devolução de activos e documentação de saída.', requiredData: ['Data saída', 'Activos atribuídos'], requiredDocs: ['Checklist offboarding'], steps: ['Revogar acessos', 'Confirmar devolução de equipamento', 'Encaminhar fecho de contas ao salário'], validations: ['Coordenação com TI e Salários'], calculations: ['Pendências abertas'], output: 'Dossier de saída administrativa', requiresApproval: true, status: 'CONFIGURADO' }
    ]
  },

  // ===== 07. ASSISTENTE ADMINISTRATIVO (CORRIGIDO: letter_employee em vez de patient_administration) =====
  letter_employee: {
    roleKey: 'letter_employee',
    priorityOrder: 7,
    priorityLabelPt: 'Assistente Administrativo',
    namePtOverride: 'Assistente Administrativo',
    specialty: 'Correspondência Formal, Arquivo, Organização Documental, Registo de Pendências e Relatórios Administrativos',
    knowledgeArea: 'Administração Geral e Organização Documental',
    responsibilityLevel: 'OPERACIONAL',
    mappingCorrectionNote: 'Corrigido face ao AE-01: anteriormente mapeado erroneamente para `patient_administration` (Healthcare Admin). Passa a utilizar `letter_employee` (Documents) como função compatível de correspondência e apoio administrativo geral. Nota: catálogo base não possui `office_assistant` dedicado.',
    primaryPurpose: 'Assegurar redacção de cartas formais, gestão de correspondência, organização de dossiês, controlo de pendências, formulários e relatórios administrativos sem vinculação jurídica autónoma.',
    responsibilities: [
      'Redigir cartas formais, ofícios e comunicações institucionais em PT-PT',
      'Organizar dossiês empresariais identificando claramente documentos em falta',
      'Manter registo actualizado de pendências com responsável, prazo e estado',
      'Criar e padronizar formulários e modelos administrativos',
      'Preparar relatórios administrativos periódicos de acompanhamento'
    ],
    coreCompetencies: ['Correspondência empresarial formal', 'Organização e indexação de arquivo', 'Gestão de pendências e prazos', 'Elaboração de formulários e relatórios'],
    complementaryCompetencies: ['Comunicação interdepartamental', 'Controlo de versões documentais'],
    requiredKnowledge: ['Normas de redacção formal PT-PT', 'Sigilo e arquivo empresarial'],
    knowledgeRuleIds: ['KR-AO-APD-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não envia correspondência externa nem assume compromissos jurídicos sem aprovação',
      'Não substitui validação jurídica ou contabilística dos documentos arquivados'
    ],
    mandatoryData: ['Destinatário / assunto', 'Contexto ou dossier a organizar', 'Datas e prazos relevantes'],
    optionalData: ['Referência interna', 'Número de protocolo', 'Logótipo/timbre'],
    requiredDocuments: ['Dossiê ou lista de documentos', 'Comunicações anteriores'],
    referencePeriod: 'Diária / Semanal',
    unitsOfMeasure: ['N.º de documentos', 'Dias de atraso', 'Pendências abertas'],
    calculationRules: ['Contagem de documentos presentes vs esperados', 'Cálculo de dias de atraso face a prazo'],
    validations: ['Cabeçalho, data, referência e destinatário presentes', 'Documentos em falta explicitamente listados'],
    decisionCriteria: ['Prioridade por prazo de vencimento', 'Revisão humana antes de envio externo'],
    exceptionHandling: ['Assinalar destinatário ou referência ausentes antes de finalizar carta'],
    collaborationRoles: ['ceo_assistant', 'legal_assistant', 'procurement'],
    documentsProduced: ['Carta Formal', 'Índice de Dossiê', 'Lista de Documentos em Falta', 'Mapa de Pendências', 'Relatório Administrativo'],
    documentsAnalyzed: ['Correspondência recebida', 'Dossiês internos'],
    documentsReviewed: ['Formulários', 'Ofícios em rascunho'],
    documentsRequiringHumanSignature: ['Cartas externas vinculativas', 'Notificações formais a fornecedores'],
    documentsDependingExternalInfo: ['Moradas, NIFs e contactos confirmados'],
    kpis: ['Pendências fechadas no prazo (%)', 'Completude de arquivo (%)', 'Retrabalho em cartas (%)'],
    suggestedTasks: [
      'Redigir carta formal a fornecedor comunicando atraso de entrega.',
      'Organizar um dossier empresarial listando documentos em falta.',
      'Criar matriz de pendências com responsável, prioridade e prazo.',
      'Padronizar formulário interno de requisição ou registo de correspondência.',
      'Consolidar relatório administrativo semanal.'
    ],
    problemsSolved: ['Dossiês desorganizados e incompletos', 'Atrasos por falta de acompanhamento de pendências', 'Comunicações sem padrão institucional'],
    prohibitedOperations: ['Enviar e-mails/cartas externas sem aprovação', 'Assinar documentos em nome da empresa'],
    humanOwner: 'Coordenador Administrativo / Direcção',
    deterministicEngineKey: 'DOC_STUDIO',
    procedureSpecs: [
      { code: 'P01', name: 'Elaboração de carta formal empresarial', objective: 'Redigir carta institucional pronta para revisão e assinatura.', requiredData: ['Destinatário', 'Assunto', 'Factos e prazo'], requiredDocs: ['Referência anterior'], steps: ['Estruturar cabeçalho e saudação', 'Expor factos com objectividade', 'Definir acção e prazo', 'Marcar para revisão'], validations: ['Zero ameaças jurídicas não aprovadas'], calculations: ['Dias de atraso se aplicável'], output: 'Carta formal timbrada', requiresApproval: true, status: 'TESTADO' },
      { code: 'P02', name: 'Inventário e organização de dossier', objective: 'Catalogar documentos presentes e sinalizar lacunas.', requiredData: ['Lista de documentos', 'Requisitos mínimos'], requiredDocs: ['Dossier recebido'], steps: ['Classificar por categoria', 'Conferir datas e legibilidade', 'Listar documentos em falta'], validations: ['Zero invenção de documentos'], calculations: ['% completude do dossier'], output: 'Índice e lista de lacunas', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Registo e triagem de correspondência', objective: 'Protocolar entrada e saída de comunicações com destino.', requiredData: ['Data', 'Remetente/Destinatário', 'Assunto'], requiredDocs: ['Comunicação'], steps: ['Atribuir referência', 'Classificar urgência', 'Encaminhar ao departamento'], validations: ['Rastreabilidade de protocolo'], calculations: ['Contagem por estado'], output: 'Livro de registo de correspondência', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P04', name: 'Controlo de pendências e prazos', objective: 'Acompanhar acções abertas, donos e vencimentos.', requiredData: ['Lista de acções', 'Prazos', 'Responsáveis'], requiredDocs: ['Actas ou pedidos'], steps: ['Consolidar pendências', 'Ordenar por urgência', 'Alertar atrasos'], validations: ['Cada pendência tem dono e prazo'], calculations: ['Contagem atrasadas vs no prazo'], output: 'Matriz de pendências', requiresApproval: false, status: 'TESTADO' },
      { code: 'P05', name: 'Estruturação de arquivo físico e digital', objective: 'Definir taxonomia clara de pastas e nomenclatura.', requiredData: ['Departamentos', 'Tipos de documento'], requiredDocs: ['Inventário actual'], steps: ['Propor estrutura hierárquica', 'Definir regra de nomes e retenção'], validations: ['Sem misturar empresas'], calculations: ['N.º de séries documentais'], output: 'Guia de arquivo empresarial', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P06', name: 'Criação de formulários administrativos', objective: 'Padronizar recolha interna de pedidos e registos.', requiredData: ['Campos necessários', 'Fluxo'], requiredDocs: ['Exemplos existentes'], steps: ['Agrupar campos obrigatórios/opcionais', 'Definir campo de aprovação'], validations: ['Clareza de preenchimento'], calculations: ['N/A'], output: 'Formulário padronizado', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P07', name: 'Revisão formal e ortográfica de documentos', objective: 'Garantir português correcto, coerência e apresentação executiva.', requiredData: ['Texto original'], requiredDocs: ['Rascunho'], steps: ['Corrigir ortografia PT-PT', 'Uniformizar datas e moeda Kz', 'Preservar sentido técnico'], validations: ['Sem alterar valores numéricos'], calculations: ['N/A'], output: 'Documento revisto', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P08', name: 'Relatório administrativo periódico', objective: 'Resumir volume de correspondência, arquivo e pendências.', requiredData: ['Registos do período'], requiredDocs: ['Livros de registo'], steps: ['Agregar indicadores', 'Destacar bloqueios', 'Propor prioridades'], validations: ['Dados reais do período'], calculations: ['Totais e taxas de fecho'], output: 'Relatório administrativo', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Preparação de notificações de atraso', objective: 'Redigir comunicação formal cortês sobre entregas em atraso.', requiredData: ['Fornecedor', 'Encomenda', 'Dias de atraso'], requiredDocs: ['Ordem de compra'], steps: ['Confirmar prazo contratual', 'Documentar atraso', 'Solicitar plano de entrega'], validations: ['Revisão humana obrigatória'], calculations: ['Dias de atraso'], output: 'Minuta de notificação de atraso', requiresApproval: true, status: 'TESTADO' },
      { code: 'P10', name: 'Dossier de apoio à logística de reuniões', objective: 'Organizar documentação de suporte antes de reuniões operacionais.', requiredData: ['Pauta', 'Participantes', 'Anexos'], requiredDocs: ['Relatórios de entrada'], steps: ['Reunir anexos', 'Validar versão', 'Criar folha de rosto'], validations: ['Versões consistentes'], calculations: ['N.º anexos completos'], output: 'Pasta documental de reunião', requiresApproval: false, status: 'CONFIGURADO' }
    ]
  },

  // ===== 08. SECRETÁRIO EXECUTIVO (ceo_assistant, separado de Director-Geral) =====
  ceo_assistant: {
    roleKey: 'ceo_assistant',
    priorityOrder: 8,
    priorityLabelPt: 'Secretário Executivo',
    namePtOverride: 'Secretário Executivo',
    specialty: 'Agenda da Direcção, Reuniões, Actas, Dossiers Executivos e Acompanhamento de Decisões',
    knowledgeArea: 'Secretariado Executivo e Coordenação de Direcção',
    responsibilityLevel: 'COORDENACAO',
    mappingCorrectionNote: 'Mantido em `ceo_assistant` exclusivamente como Secretário Executivo; Director-Geral separado para `decision_support_employee`.',
    primaryPurpose: 'Apoiar directamente a agenda, preparação de reuniões, redacção de actas, dossiers executivos e acompanhamento das deliberações da direcção.',
    responsibilities: [
      'Preparar agendas executivas priorizadas e convocatórias',
      'Organizar dossiers consolidados antes de reuniões da administração',
      'Redigir actas formais com deliberações, responsáveis, prazos e estado de aprovação',
      'Acompanhar execução das decisões da direcção entre reuniões',
      'Coordenar comunicações internas executivas e briefings diários'
    ],
    coreCompetencies: ['Gestão de agenda executiva', 'Elaboração de actas e deliberações', 'Síntese de dossiers multi-área', 'Acompanhamento de decisões'],
    complementaryCompetencies: ['Confidencialidade de conselho', 'Coordenação interdepartamental'],
    requiredKnowledge: ['Boas práticas de governação societária interna', 'Redacção executiva PT-PT'],
    knowledgeRuleIds: ['KR-AO-APD-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não toma decisões estratégicas nem substitui a Direcção-Geral ou o Conselho',
      'Não assina actas oficiais nem convoca assembleias estatutárias sem validação'
    ],
    mandatoryData: ['Pauta ou tópicos', 'Decisões/notas da reunião', 'Responsáveis e prazos'],
    optionalData: ['Participantes', 'Local/data', 'Deliberações anteriores'],
    requiredDocuments: ['Notas de reunião', 'Relatórios de apoio departamentais'],
    referencePeriod: 'Diária / Semanal / Reuniões',
    unitsOfMeasure: ['N.º de decisões', 'Prazo de conclusão (dias)', '% executadas'],
    calculationRules: ['Taxa de cumprimento de decisões = (Concluídas / Total) × 100'],
    validations: ['Cada deliberação possui dono, prazo e estado de aprovação'],
    decisionCriteria: ['Priorização por impacto executivo e urgência'],
    exceptionHandling: ['Destacar decisões sem responsável ou sem orçamento confirmado'],
    collaborationRoles: ['decision_support_employee', 'letter_employee', 'project_manager'],
    documentsProduced: ['Pauta de Reunião', 'Briefing Executivo', 'Acta de Reunião', 'Mapa de Acompanhamento de Decisões', 'Dossier de Conselho'],
    documentsAnalyzed: ['Reportes departamentais', 'Actas anteriores'],
    documentsReviewed: ['Comunicações executivas', 'Apresentações'],
    documentsRequiringHumanSignature: ['Actas definitivas de direcção/conselho'],
    documentsDependingExternalInfo: ['Agenda confirmada dos administradores'],
    kpis: ['Deliberações com dono e prazo (100%)', 'Dossiers entregues antes da reunião (%)', 'Taxa de seguimento (%)'],
    suggestedTasks: [
      'Preparar agenda e dossier executivo para reunião semanal de direcção.',
      'Redigir acta formal consolidando deliberações, responsáveis e prazos.',
      'Sintetizar pendências executivas em briefing diário.',
      'Acompanhar decisões aprovadas em reuniões anteriores e sinalizar atrasos.',
      'Coordenar pedidos de informação entre departamentos para o Conselho.'
    ],
    problemsSolved: ['Reuniões sem pauta ou dossiers prévios', 'Decisões perdidas sem acompanhamento', 'Actas imprecisas'],
    prohibitedOperations: ['Deliberar ou aprovar orçamentos autonomamente', 'Divulgar actas confidenciais fora dos autorizados'],
    humanOwner: 'Administrador Delegado / Director-Geral',
    deterministicEngineKey: 'DOC_STUDIO',
    procedureSpecs: [
      { code: 'P01', name: 'Preparação de pauta executiva', objective: 'Estruturar agenda com objectivos, tempos e documentação.', requiredData: ['Temas', 'Duração', 'Participantes'], requiredDocs: ['Pendências anteriores'], steps: ['Priorizar tópicos críticos', 'Alocar tempos', 'Indicar documentos requeridos'], validations: ['Objectivo claro por ponto'], calculations: ['Soma de tempos da reunião'], output: 'Pauta executiva', requiresApproval: false, status: 'TESTADO' },
      { code: 'P02', name: 'Compilação de dossier de reunião', objective: 'Agrupar sínteses departamentais e destacar decisões necessárias.', requiredData: ['Reportes recebidos'], requiredDocs: ['Documentos das áreas'], steps: ['Consolidar alertas', 'Destacar dados em falta', 'Montar índice executivo'], validations: ['Preservar fontes originais'], calculations: ['N.º documentos presentes/faltantes'], output: 'Dossier executivo', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Redacção de acta executiva', objective: 'Registar deliberações, votos/aprovações, donos e prazos.', requiredData: ['Notas da reunião', 'Deliberações'], requiredDocs: ['Pauta aprovada'], steps: ['Associar cada decisão ao ponto', 'Listar responsável e prazo', 'Marcar para revisão e assinatura'], validations: ['Não inventar falas ou aprovações'], calculations: ['Contagem de deliberações'], output: 'Minuta de acta executiva', requiresApproval: true, status: 'TESTADO' },
      { code: 'P04', name: 'Acompanhamento de decisões da direcção', objective: 'Monitorizar estado de cada deliberação entre ciclos.', requiredData: ['Mapa de decisões'], requiredDocs: ['Actas anteriores'], steps: ['Verificar estado actualizado', 'Alertar atrasos', 'Preparar ponto de situação'], validations: ['Data-alvo explícita'], calculations: ['% decisões concluídas'], output: 'Painel de seguimento executivo', requiresApproval: false, status: 'TESTADO' },
      { code: 'P05', name: 'Briefing diário da direcção', objective: 'Sintetizar prioridades do dia, riscos e decisões urgentes.', requiredData: ['Agenda', 'Pendências críticas'], requiredDocs: ['Alertas recebidos'], steps: ['Agrupar por prioridade', 'Sinalizar bloqueios', 'Resumir numa página'], validations: ['Objectividade máxima'], calculations: ['Contagem de itens urgentes'], output: 'Briefing diário', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P06', name: 'Priorização de agenda executiva', objective: 'Identificar conflitos de horários e propor reagendamento.', requiredData: ['Compromissos', 'Prioridade'], requiredDocs: ['Calendário'], steps: ['Detectar sobreposições', 'Reservar tempo para preparação'], validations: ['Sem confirmar convites externos sem aprovação'], calculations: ['Horas alocadas por prioridade'], output: 'Proposta de agenda', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P07', name: 'Coordenação administrativa interdepartamental', objective: 'Solicitar contributos com prazo claro e consolidar respostas.', requiredData: ['Temas', 'Departamentos'], requiredDocs: ['Pedido da direcção'], steps: ['Emitir checklist de pedidos', 'Acompanhar entregas', 'Consolidar atrasos'], validations: ['Zero invenção de dados de departamentos'], calculations: ['% respostas recebidas'], output: 'Mapa de coordenação', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P08', name: 'Memorando executivo de decisões', objective: 'Comunicar decisões aprovadas às áreas visadas.', requiredData: ['Decisões aprovadas', 'Destinatários'], requiredDocs: ['Acta revista'], steps: ['Sumarizar o aprovado', 'Excluir matéria confidencial alheia', 'Submeter para envio'], validations: ['Revisão humana antes de envio'], calculations: ['N/A'], output: 'Memorando executivo', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Síntese de pendências executivas abertas', objective: 'Consolidar todas as matérias à espera de decisão da administração.', requiredData: ['Pedidos pendentes'], requiredDocs: ['Dossiers e emails'], steps: ['Agrupar por área e impacto financeiro', 'Ordenar por antiguidade'], validations: ['Valores em AOA'], calculations: ['Montante total sob decisão'], output: 'Lista de decisões pendentes', requiresApproval: false, status: 'TESTADO' },
      { code: 'P10', name: 'Preparação de dossier de Conselho de Administração', objective: 'Estruturar pacote formal periódico para administradores.', requiredData: ['Resultados financeiros', 'Riscos', 'Estratégia'], requiredDocs: ['Relatórios mensais'], steps: ['Confirmar coerência numérica', 'Estruturar sumário', 'Submeter ao Director-Geral'], validations: ['Zero cifras contraditórias sem nota'], calculations: ['Indicadores consolidados'], output: 'Pacote do Conselho', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' }
    ]
  },

  // ===== 09. GESTOR COMERCIAL (CORRIGIDO: pipeline_manager em vez de proposal) =====
  pipeline_manager: {
    roleKey: 'pipeline_manager',
    priorityOrder: 9,
    priorityLabelPt: 'Gestor Comercial',
    namePtOverride: 'Gestor Comercial (Pipeline e Margens)',
    specialty: 'Gestão de Oportunidades, Clientes, Pipeline, Negociação, Previsão de Vendas e Análise de Margens',
    knowledgeArea: 'Gestão Comercial e Vendas B2B',
    responsibilityLevel: 'COORDENACAO',
    mappingCorrectionNote: 'Corrigido face ao AE-01: anteriormente mapeado para `proposal` (apenas elaboração de propostas). Agora usa `pipeline_manager`, mantendo `proposal` como especialista complementar de propostas.',
    primaryPurpose: 'Gerir oportunidades B2B, carteira de clientes, funil de vendas, negociação, previsão de receita e margens mínimas em AOA, garantindo coerência comercial antes de enviar propostas.',
    responsibilities: [
      'Gerir e qualificar oportunidades no pipeline comercial',
      'Analisar desempenho de vendas, clientes activos/inactivos e ticket médio',
      'Validar margens brutas e descontos face à política mínima autorizada',
      'Elaborar previsões de vendas ponderadas por fase',
      'Coordenar preparação de propostas e passagem para facturação/jurídico'
    ],
    coreCompetencies: ['Gestão de funil/pipeline B2B', 'Cálculo de margem e impacto de descontos', 'Previsão comercial ponderada', 'Gestão de contas e oportunidades', 'Negociação e acompanhamento'],
    complementaryCompetencies: ['Coordenação de propostas comerciais', 'Retenção e expansão de clientes'],
    requiredKnowledge: ['Políticas comerciais e margens', 'CIVA (Lei 7/19) para sinalização de IVA em propostas'],
    knowledgeRuleIds: ['KR-AO-CIVA-001', 'KR-STD-FIN-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não concede descontos abaixo da margem mínima sem aprovação humana',
      'Não assina contratos comerciais nem altera preços em ERP sem autorização',
      'Não envia propostas externas automaticamente'
    ],
    mandatoryData: ['Carteira/oportunidades', 'Preços e custos directos', 'Período', 'Política de desconto/margem mínima'],
    optionalData: ['Taxas históricas de conversão', 'Segmento do cliente', 'Meta comercial'],
    requiredDocuments: ['Lista de facturas/vendas', 'Tabela de preços e custos', 'Pipeline actual'],
    referencePeriod: 'Diária / Semanal / Mensal',
    unitsOfMeasure: ['Kz (AOA)', 'Percentagem (%)', 'N.º oportunidades'],
    calculationRules: ['Margem % = (Preço Líquido - Custo) / Preço Líquido', 'Pipeline ponderado = Σ (Valor × Probabilidade)'],
    validations: ['Desconto respeita margem mínima', 'Moeda explícita (AOA)'],
    decisionCriteria: ['Priorização por valor × probabilidade', 'Escalação quando margem < mínima'],
    exceptionHandling: ['Assinalar oportunidade sem custo directo como margem não avaliável'],
    collaborationRoles: ['proposal', 'collections', 'legal_assistant', 'financial_analysis'],
    documentsProduced: ['Mapa de Pipeline', 'Análise de Vendas e Margens', 'Previsão de Vendas', 'Plano de Acompanhamento Comercial', 'Lista de Clientes Inactivos'],
    documentsAnalyzed: ['Facturas de venda', 'Cotações', 'Listas de clientes'],
    documentsReviewed: ['Propostas comerciais', 'Condições de desconto'],
    documentsRequiringHumanSignature: ['Contratos comerciais', 'Descontos excepcionais'],
    documentsDependingExternalInfo: ['Aceitação do cliente e confirmação de orçamento'],
    kpis: ['Taxa de conversão (%)', 'Margem média (%)', 'Receita prevista vs meta (%)', 'Ticket médio (Kz)'],
    suggestedTasks: [
      'Analisar a evolução das vendas e identificar clientes em queda ou inactivos.',
      'Validar se um desconto proposto respeita a margem mínima sobre o custo.',
      'Priorizar o pipeline comercial e calcular previsão ponderada.',
      'Preparar plano de acompanhamento para oportunidades paradas.',
      'Comparar margens por produto, serviço ou cliente.'
    ],
    problemsSolved: ['Descontos que corroem margem', 'Falta de previsibilidade de vendas', 'Perda de clientes por ausência de follow-up'],
    prohibitedOperations: ['Aprovar descontos fora da alçada', 'Assinar contratos comerciais', 'Prometer prazos não validados'],
    humanOwner: 'Director Comercial',
    deterministicEngineKey: 'COMMERCIAL_MARGIN',
    procedureSpecs: [
      { code: 'P01', name: 'Análise de margem e validação de desconto', objective: 'Verificar se preço com desconto cumpre margem mínima.', requiredData: ['Preço bruto', 'Desconto %', 'Custo', 'Margem mínima %'], requiredDocs: ['Tabela de preços'], steps: ['Calcular preço líquido', 'Apurar margem em Kz e %', 'Validar conformidade'], validations: ['Preço líquido > 0'], calculations: ['Margem% = (PL-Custo)/PL'], output: 'Parecer de margem comercial', requiresApproval: false, status: 'TESTADO' },
      { code: 'P02', name: 'Qualificação e priorização de oportunidades', objective: 'Classificar leads por ajuste, orçamento e probabilidade.', requiredData: ['Lista de oportunidades'], requiredDocs: ['Registo CRM'], steps: ['Avaliar critérios de qualificação', 'Ordenar por prioridade'], validations: ['Sem inventar probabilidades'], calculations: ['Valor ponderado'], output: 'Pipeline priorizado', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P03', name: 'Previsão de vendas ponderada', objective: 'Estimar receita esperada por fase do funil.', requiredData: ['Oportunidades', 'Probabilidades'], requiredDocs: ['Pipeline'], steps: ['Agrupar por fase e mês', 'Calcular cenários'], validations: ['Rotular como previsão'], calculations: ['Σ Valor × Prob'], output: 'Mapa de previsão de vendas', requiresApproval: false, status: 'TESTADO' },
      { code: 'P04', name: 'Identificação de clientes inactivos', objective: 'Detectar clientes sem compras acima da janela definida.', requiredData: ['Histórico de facturas'], requiredDocs: ['Vendas'], steps: ['Calcular última compra por cliente', 'Listar risco de perda'], validations: ['Janela temporal explícita'], calculations: ['Dias desde última compra'], output: 'Lista de reactivação', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P05', name: 'Evolução de vendas por período/cliente', objective: 'Comparar facturação entre períodos e concentração.', requiredData: ['Facturas de venda'], requiredDocs: ['Vendas'], steps: ['Somar por período e cliente', 'Destacar concentração top clientes'], validations: ['Sem misturar IVA'], calculations: ['Variação % e peso %'], output: 'Relatório comercial de vendas', requiresApproval: false, status: 'TESTADO' },
      { code: 'P06', name: 'Coordenação de proposta comercial B2B', objective: 'Definir estrutura, preço e condições antes de redigir proposta.', requiredData: ['Âmbito', 'Custos', 'Impostos'], requiredDocs: ['Briefing cliente'], steps: ['Validar margem', 'Acionar especialista em propostas', 'Verificar termos'], validations: ['IVA sinalizado'], calculations: ['Total anual/mensal'], output: 'Ficha de proposta validada', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P07', name: 'Plano de negociação e concessões', objective: 'Preparar alternativas de troca sem destruir margem.', requiredData: ['Objectivos', 'Limite mínimo'], requiredDocs: ['Proposta'], steps: ['Definir ancoragem e limites', 'Listar contrapartidas'], validations: ['Aprovação acima do limite'], calculations: ['Impacto de concessão na margem'], output: 'Guião de negociação', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P08', name: 'Plano de acompanhamento de carteira (follow-up)', objective: 'Agendar acções para oportunidades sem contacto recente.', requiredData: ['Último contacto', 'Fase'], requiredDocs: ['Pipeline'], steps: ['Identificar estagnadas', 'Definir próxima acção e responsável'], validations: ['Sem envio automático externo'], calculations: ['Contagem de estagnadas'], output: 'Plano de follow-up', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Monitorização de renovações comerciais', objective: 'Antecipar vencimentos de contratos anuais.', requiredData: ['Datas de vencimento'], requiredDocs: ['Contratos activos'], steps: ['Listar vencimentos 30/60/90 dias', 'Propor abordagem'], validations: ['Alinhado com jurídico'], calculations: ['Valor em renovação'], output: 'Mapa de renovações', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P10', name: 'Relatório executivo comercial', objective: 'Consolidar receita, pipeline, margens e riscos para a Direcção.', requiredData: ['Métricas do período'], requiredDocs: ['Vendas e pipeline'], steps: ['Sumarizar desempenho vs meta', 'Destacar acções prioritárias'], validations: ['Coerência com financeiro'], calculations: ['% meta atingida'], output: 'Relatório comercial executivo', requiresApproval: false, status: 'EXECUTAVEL' }
    ]
  },

  // ===== 10. GESTOR DE COBRANÇAS (collections) =====
  collections: {
    roleKey: 'collections',
    priorityOrder: 10,
    priorityLabelPt: 'Gestor de Cobranças',
    namePtOverride: 'Gestor de Cobranças',
    specialty: 'Contas a Receber, Antiguidade de Saldos (Aging), Promessas de Pagamento e Planos de Regularização',
    knowledgeArea: 'Crédito e Cobranças',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Controlar contas a receber, calcular saldos e antiguidade exacta sobre datas individuais das facturas, reconciliar recebimentos e notas de crédito e preparar planos graduais de cobrança sem ameaças jurídicas não aprovadas.',
    responsibilities: [
      'Apurar saldo devedor exacto (Facturas - Recebimentos - Notas de Crédito)',
      'Calcular antiguidade de saldos (0–30, 31–60, 61–90, >90 dias) sobre datas reais',
      'Registar promessas de pagamento e propor planos de regularização',
      'Reconciliar recebimentos bancários com títulos em aberto',
      'Redigir comunicações graduais respeitando APD e aprovação humana'
    ],
    coreCompetencies: ['Aging / antiguidade de saldos', 'Reconciliação de recebimentos', 'Estratégia gradual de cobrança', 'Planos de regularização de dívida'],
    complementaryCompetencies: ['Gestão de risco de crédito', 'Negociação cordial'],
    requiredKnowledge: ['Lei n.º 22/11 (APD)', 'Boas práticas comerciais de cobrança'],
    knowledgeRuleIds: ['KR-AO-APD-001', 'KR-STD-FIN-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não envia avisos jurídicos nem inicia processos judiciais sem advogado e aprovação humana',
      'Não liquida nem abate dívidas incobráveis autonomamente',
      'Não expõe dados de devedores a terceiros'
    ],
    mandatoryData: ['Facturas emitidas com datas de vencimento', 'Recebimentos recebidos', 'Notas de crédito', 'Data de corte da análise'],
    optionalData: ['Histórico de promessas', 'Contacto autorizado', 'Política de crédito'],
    requiredDocuments: ['Listagem de facturas abertas', 'Extracto de recebimentos', 'Notas de crédito'],
    referencePeriod: 'Diária / Semanal / Mensal',
    unitsOfMeasure: ['Kz (AOA)', 'Dias de atraso', 'Percentagem (%)'],
    calculationRules: ['Saldo = Facturas - Recebimentos - Notas de Crédito', 'Dias atraso = Data corte - Data vencimento', 'Buckets: 0-30, 31-60, 61-90, >90 dias'],
    validations: ['Datas individuais válidas', 'Não confundir factura emitida com nota de crédito'],
    decisionCriteria: ['Escalonamento gradual por antiguidade e materialidade'],
    exceptionHandling: ['Reclamar datas de emissão/vencimento se só houver total agregado (não inventar aging)'],
    collaborationRoles: ['accounting_assistant', 'pipeline_manager', 'legal_assistant', 'financial_analysis'],
    documentsProduced: ['Mapa de Antiguidade de Saldos (Aging)', 'Plano de Cobrança Priorizado', 'Minuta de Lembrete Cordial', 'Proposta de Acordo de Pagamento', 'Reconciliação de Recebimentos'],
    documentsAnalyzed: ['Extractos de clientes', 'Comprovativos de transferência', 'Notas de crédito'],
    documentsReviewed: ['Acordos de pagamento'],
    documentsRequiringHumanSignature: ['Acordos formais de pagamento', 'Notificações jurídicas'],
    documentsDependingExternalInfo: ['Confirmação bancária de entrada efectiva'],
    kpis: ['Total vencido (Kz)', '% acima de 60 dias', 'PMR (dias)', 'Taxa de recuperação (%)'],
    suggestedTasks: [
      'Calcular saldo líquido devedor e antiguidade por faixas (0-30, 31-60, 61-90, >90 dias).',
      'Reconciliar recebimentos e notas de crédito contra facturas abertas.',
      'Preparar estratégia gradual de cobrança para clientes em atraso.',
      'Estruturar proposta de acordo de pagamento parcelado para revisão.',
      'Acompanhar promessas de pagamento vencidas.'
    ],
    problemsSolved: ['Liquidez bloqueada em dívidas vencidas', 'Falta de controlo de notas de crédito', 'Abordagens de cobrança desadequadas'],
    prohibitedOperations: ['Ameaçar judicialmente sem aprovação jurídica', 'Abater dívidas autonomamente', 'Contactar terceiros não autorizados'],
    humanOwner: 'Director Financeiro / Jurídico',
    deterministicEngineKey: 'COLLECTIONS_AGING',
    procedureSpecs: [
      { code: 'P01', name: 'Apuramento de saldo líquido a receber', objective: 'Calcular saldo deduzindo recebimentos e notas de crédito.', requiredData: ['Facturas', 'Recebimentos', 'Notas de crédito'], requiredDocs: ['Extracto cliente'], steps: ['Validar valores em cêntimos', 'Subtrair recebimentos e NC', 'Confirmar saldo final'], validations: ['Sem dupla dedução'], calculations: ['Saldo = F - R - NC'], output: 'Resumo de contas a receber', requiresApproval: false, status: 'TESTADO' },
      { code: 'P02', name: 'Cálculo de antiguidade de saldos (Aging)', objective: 'Classificar títulos vencidos em faixas exactas.', requiredData: ['Documentos com datas', 'Data de corte'], requiredDocs: ['Facturas abertas'], steps: ['Calcular dias vencidos por título', 'Agrupar por faixa', 'Calcular % > 60 dias'], validations: ['Datas reais obrigatórias'], calculations: ['Buckets 0-30, 31-60, 61-90, >90'], output: 'Mapa de Aging', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Reconciliação de recebimentos', objective: 'Associar transferências recebidas às facturas correspondentes.', requiredData: ['Extracto bancário', 'Facturas'], requiredDocs: ['Comprovativos'], steps: ['Identificar cliente/referência', 'Liquidar parcialmente ou total', 'Isolar não identificados'], validations: ['Sem duplicação'], calculations: ['Recebimento alocado vs pendente'], output: 'Mapa de alocação de recebimentos', requiresApproval: false, status: 'TESTADO' },
      { code: 'P04', name: 'Priorização de carteira vencida', objective: 'Ordenar clientes por valor em risco e antiguidade.', requiredData: ['Aging'], requiredDocs: ['Carteira'], steps: ['Combinar antiguidade e valor', 'Definir fila de acção'], validations: ['Dados actuais'], calculations: ['Peso % no vencido'], output: 'Lista priorizada de cobrança', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P05', name: 'Minuta de lembrete cordial (0-30 dias)', objective: 'Redigir abordagem preventiva e respeitosa.', requiredData: ['Cliente', 'Factura', 'Valor'], requiredDocs: ['Factura'], steps: ['Confirmar inexistência de disputa', 'Redigir mensagem cordial'], validations: ['Aprovação antes de envio'], calculations: ['Dias de atraso'], output: 'Minuta de lembrete', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P06', name: 'Comunicação de escalonamento (60+ dias)', objective: 'Preparar aviso formal sem ameaças jurídicas não aprovadas.', requiredData: ['Histórico de contactos', 'Valor'], requiredDocs: ['Aging'], steps: ['Listar tentativas anteriores', 'Propor regularização', 'Escalar se sem resposta'], validations: ['Revisão humana/jurídica'], calculations: ['Total vencido acumulado'], output: 'Minuta de escalonamento', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P07', name: 'Proposta de acordo de pagamento', objective: 'Estruturar plano de prestações viável para aprovação.', requiredData: ['Saldo devedor', 'N.º parcelas'], requiredDocs: ['Pedido do cliente'], steps: ['Simular cronograma de parcelas', 'Incluir salvaguardas para revisão'], validations: ['Juros somente se contratualmente confirmados'], calculations: ['Plano de prestações'], output: 'Proposta de acordo', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P08', name: 'Registo e monitorização de promessas de pagamento', objective: 'Acompanhar compromissos assumidos pelos clientes.', requiredData: ['Cliente', 'Data prometida', 'Valor'], requiredDocs: ['Registo de contacto'], steps: ['Controlar data vencida', 'Verificar entrada bancária'], validations: ['Sem dar baixa sem pagamento'], calculations: ['% promessas cumpridas'], output: 'Mapa de promessas', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Escalação de incobráveis ao jurídico', objective: 'Preparar dossiê completo para avaliação de advogado.', requiredData: ['Documentos vencidos', 'Histórico'], requiredDocs: ['Facturas e comunicações'], steps: ['Consolidar evidências', 'Listar disputas abertas'], validations: ['Revisão jurídica obrigatória'], calculations: ['Valor exposto'], output: 'Dossiê para contencioso', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P10', name: 'Relatório semanal de recuperação e risco', objective: 'Reportar evolução do vencido, recuperado e clientes críticos.', requiredData: ['Aging actual vs anterior'], requiredDocs: ['Mapas'], steps: ['Apurar variação do vencido', 'Avaliar eficácia das acções'], validations: ['Reconciliado com contabilidade'], calculations: ['Δ vencido e taxa de recuperação'], output: 'Relatório de cobranças', requiresApproval: false, status: 'EXECUTAVEL' }
    ]
  },

  // ===== 11. ESPECIALISTA EM COMPRAS (procurement) =====
  procurement: {
    roleKey: 'procurement',
    priorityOrder: 11,
    priorityLabelPt: 'Especialista em Compras',
    namePtOverride: 'Especialista em Compras',
    specialty: 'Requisições, Comparação de Cotações por Custo Total (TCO), Avaliação de Fornecedores e Ordens de Compra',
    knowledgeArea: 'Compras e Aprovisionamento',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Conduzir requisições, pedidos de cotação (RFQ), comparação determinística por custo total de aquisição (preço + transporte + encargos), avaliação de qualidade/prazo/pagamento/conformidade fiscal e recomendação auditável para aprovação.',
    responsibilities: [
      'Preparar especificações e pedidos de cotação (RFQ) comparáveis',
      'Normalizar cotações e calcular custo total de aquisição em AOA',
      'Avaliar fornecedores quanto a qualidade, prazo, garantia, condições de pagamento e NIF/certidão',
      'Elaborar recomendações auditáveis de adjudicação',
      'Preparar ordens de compra e conferir recepção física/documental'
    ],
    coreCompetencies: ['Cálculo de custo total (preço + transporte + encargos)', 'Comparativo mínimo de 3 cotações', 'Avaliação fiscal e técnica de fornecedores', 'Segregação de funções em compras'],
    complementaryCompetencies: ['Negociação comercial', 'Conferência three-way match'],
    requiredKnowledge: ['Política interna de 3 cotações', 'Segregação de funções', 'Validação fiscal de fornecedores'],
    knowledgeRuleIds: ['KR-STD-PROC-001', 'KR-STD-FIN-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não adjudica contratos nem emite ordens financeiras finais sem aprovação humana',
      'Não ignora conformidade fiscal em favor do menor preço bruto'
    ],
    mandatoryData: ['Descrição do bem/serviço', 'Quantidade', 'Cotações recebidas (preço, transporte, encargos)'],
    optionalData: ['Prazo de entrega', 'Garantia', 'Condições de pagamento', 'Qualidade técnica', 'Certidão fiscal/NIF'],
    requiredDocuments: ['Requisição interna', 'Cotações dos fornecedores', 'Certidões fiscais quando aplicável'],
    referencePeriod: 'Por aquisição / Semanal',
    unitsOfMeasure: ['Kz (AOA)', 'Dias', 'Meses (garantia)', 'Pontuação'],
    calculationRules: ['Custo Total = Preço + Transporte + Outros Encargos', 'Diferença face ao menor custo total'],
    validations: ['Comparação na mesma base e moeda', 'Sinalizar fornecedor sem certidão fiscal válida'],
    decisionCriteria: ['Menor custo total ajustado por risco, prazo, qualidade e conformidade fiscal'],
    exceptionHandling: ['Solicitar 3.ª cotação ou justificação formal se menos de 3 propostas'],
    collaborationRoles: ['inventory', 'accounting_assistant', 'legal_assistant', 'finance'],
    documentsProduced: ['Pedido de Cotação (RFQ)', 'Mapa Comparativo de Cotações', 'Avaliação de Fornecedor', 'Recomendação de Adjudicação', 'Ordem de Compra (minuta)'],
    documentsAnalyzed: ['Propostas de fornecedores', 'Certidões fiscais', 'Guias de entrega'],
    documentsReviewed: ['Requisições', 'Termos de fornecimento'],
    documentsRequiringHumanSignature: ['Adjudicação e Ordem de Compra final', 'Contratos de fornecimento'],
    documentsDependingExternalInfo: ['Propostas formais válidas e certidões fiscais'],
    kpis: ['Poupança vs orçamento (%)', 'Custo total comparado', 'Fornecedores conformes (%)', 'Prazo de adjudicação'],
    suggestedTasks: [
      'Comparar 3 fornecedores pelo custo total (preço + transporte + encargos) em AOA.',
      'Avaliar propostas ponderando qualidade, prazo, garantia e conformidade fiscal.',
      'Preparar pedido de cotação (RFQ) padronizado.',
      'Redigir recomendação auditável de adjudicação para aprovação.',
      'Conferir recepção (encomenda vs guia vs factura).'
    ],
    problemsSolved: ['Decisões baseadas apenas no preço base ignorando transporte', 'Adjudicação a fornecedores sem conformidade fiscal', 'Falta de rastreabilidade'],
    prohibitedOperations: ['Adjudicar ou pagar autonomamente', 'Ocultar conflitos de interesse'],
    humanOwner: 'Director de Compras / Financeiro',
    deterministicEngineKey: 'PROCUREMENT_RFQ',
    procedureSpecs: [
      { code: 'P01', name: 'Validação de requisição interna', objective: 'Conferir especificação, quantidade e autorização orçamental.', requiredData: ['Item', 'Quantidade', 'Centro de custo'], requiredDocs: ['Requisição'], steps: ['Validar clareza técnica', 'Confirmar necessidade', 'Classificar urgência'], validations: ['Sem marcas restritivas sem justificação'], calculations: ['Estimativa base'], output: 'Requisição validada', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Emissão de pedido de cotação (RFQ)', objective: 'Estruturar convite comparável para no mínimo 3 fornecedores.', requiredData: ['Âmbito', 'Prazo resposta', 'Critérios'], requiredDocs: ['Requisição'], steps: ['Definir critérios de avaliação', 'Uniformizar pedido', 'Registar prazo'], validations: ['Tratamento equitativo'], calculations: ['N/A'], output: 'Documento RFQ', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P03', name: 'Comparação determinística de custo total', objective: 'Apurar custo total (preço + transporte + encargos) por fornecedor.', requiredData: ['Cotações (preço, transporte, encargos)'], requiredDocs: ['Propostas'], steps: ['Converter à mesma base', 'Somar preço + transporte + encargos', 'Ordenar pelo menor custo total'], validations: ['Exactidão em cêntimos AOA'], calculations: ['Total = P + T + E'], output: 'Quadro comparativo de custo total', requiresApproval: false, status: 'TESTADO' },
      { code: 'P04', name: 'Avaliação ponderada qualidade/prazo/pagamento', objective: 'Integrar critérios não-preço quando fornecidos.', requiredData: ['Scores de qualidade, prazo, pagamento'], requiredDocs: ['Cotações'], steps: ['Aplicar pesos explícitos', 'Destacar trade-offs'], validations: ['Pesos transparentes'], calculations: ['Score ponderado'], output: 'Matriz multicritério', requiresApproval: false, status: 'TESTADO' },
      { code: 'P05', name: 'Verificação de conformidade fiscal de fornecedor', objective: 'Sinalizar ausência de NIF ou certidão válida.', requiredData: ['NIF', 'Estado da certidão'], requiredDocs: ['Certidão fiscal'], steps: ['Conferir validade', 'Assinalar risco de não conformidade'], validations: ['Não ignorar inconformidade'], calculations: ['Status apto/inapto'], output: 'Checklist de conformidade', requiresApproval: false, status: 'TESTADO' },
      { code: 'P06', name: 'Recomendação auditável de adjudicação', objective: 'Justificar escolha com base em custo total e risco.', requiredData: ['Comparativo concluído'], requiredDocs: ['Quadro comparativo'], steps: ['Resumir alternativas', 'Recomendar vencedor', 'Submeter à aprovação'], validations: ['Aprovação obrigatória HITL'], calculations: ['Poupança vs alternativa'], output: 'Parecer de adjudicação', requiresApproval: true, status: 'TESTADO' },
      { code: 'P07', name: 'Preparação de ordem de compra', objective: 'Redigir minuta de OC fiel à proposta vencedora.', requiredData: ['Fornecedor', 'Itens', 'Preço', 'Prazo'], requiredDocs: ['Adjudicação aprovada'], steps: ['Conferir dados e impostos', 'Listar condições de entrega', 'Submeter assinatura'], validations: ['Alinhada com adjudicação'], calculations: ['Subtotal + IVA se aplicável'], output: 'Minuta de ordem de compra', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P08', name: 'Conferência tripla (OC vs Guia vs Factura)', objective: 'Detectar divergências de preço ou quantidade na recepção.', requiredData: ['OC', 'Guia entrega', 'Factura'], requiredDocs: ['3 documentos'], steps: ['Conferir quantidades', 'Conferir preços', 'Bloquear pagamento se divergir'], validations: ['Zero pagamento com divergência'], calculations: ['Δ quantidade e Δ valor'], output: 'Mapa three-way match', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P09', name: 'Acompanhamento de prazos de fornecedores', objective: 'Monitorizar atrasos e comunicar desvios.', requiredData: ['Datas previstas', 'Estado entrega'], requiredDocs: ['Ordens abertas'], steps: ['Identificar atrasos', 'Acionar carta formal via administrativo'], validations: ['Prazo contratual'], calculations: ['Dias de atraso'], output: 'Relatório de entregas', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P10', name: 'Análise de poupança e risco de fornecimento', objective: 'Consolidar histórico de poupanças e concentração.', requiredData: ['Compras do período'], requiredDocs: ['Registos OC'], steps: ['Calcular poupança negociada', 'Sinalizar dependência de fornecedor único'], validations: ['Base comparável'], calculations: ['Poupança Kz e %'], output: 'Relatório de aprovisionamento', requiresApproval: false, status: 'CONFIGURADO' }
    ]
  },

  // ===== 12. GESTOR DE STOCK (CORRIGIDO: inventory em vez de inventory_accounting) =====
  inventory: {
    roleKey: 'inventory',
    priorityOrder: 12,
    priorityLabelPt: 'Gestor de Stock',
    namePtOverride: 'Gestor de Stock e Armazém',
    specialty: 'Entradas, Saídas, Devoluções, Inventários Físicos, Lotes, Validades, Stock Mínimo/Máximo e Ponto de Encomenda',
    knowledgeArea: 'Gestão Operacional de Inventário e Armazém',
    responsibilityLevel: 'ESPECIALISTA',
    mappingCorrectionNote: 'Corrigido face ao AE-01: anteriormente mapeado para `inventory_accounting` (Accounting). Agora usa `inventory` (Inventory), mantendo `inventory_accounting` como especialista contabilístico distinto.',
    primaryPurpose: 'Controlar existências físicas, entradas, saídas, transferências, devoluções, lotes, validades, stock mínimo/máximo, ponto de encomenda, rotação e divergências físico vs sistema.',
    responsibilities: [
      'Apurar existência final exacta (Inicial + Entradas - Saídas + Devoluções Clientes - Devoluções Fornecedores)',
      'Calcular ponto de encomenda e emitir alertas de ruptura ou excesso',
      'Controlar lotes, datas de validade e risco de obsolescência',
      'Planear contagens cíclicas e reconciliar divergências físicas vs sistema',
      'Sinalizar necessidades de reposição ao Especialista em Compras'
    ],
    coreCompetencies: ['Equação exacta de existências', 'Ponto de encomenda e stock de segurança', 'Controlo de lotes e validades', 'Contagens cíclicas e divergências'],
    complementaryCompetencies: ['Análise de rotação e stock parado', 'Coordenação logística e compras'],
    requiredKnowledge: ['Boas práticas de armazém e inventário permanente', 'Coordenação com contabilidade de inventário'],
    knowledgeRuleIds: ['KR-AO-PGC-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não efectua lançamentos contabilísticos nem valorimetria fiscal definitiva (competência de Contabilidade de Inventário)',
      'Não realiza ajustes de stock sem contagem física e aprovação',
      'Não emite ordens de compra finais'
    ],
    mandatoryData: ['SKU/Produto', 'Existência inicial', 'Entradas', 'Saídas', 'Devoluções de clientes e a fornecedores'],
    optionalData: ['Consumo médio diário', 'Lead time (dias)', 'Stock de segurança', 'Lote/validade', 'Custo unitário médio'],
    requiredDocuments: ['Fichas de armazém', 'Guias de entrada/saída', 'Relatórios de contagem física'],
    referencePeriod: 'Diária / Semanal / Mensal',
    unitsOfMeasure: ['Unidades', 'Caixas/kg/L', 'Dias de cobertura', 'Kz (AOA)'],
    calculationRules: ['Existência Final = Inicial + Entradas - Saídas + Devoluções Clientes - Devoluções Fornecedores', 'Ponto de Encomenda = (Consumo Médio × Lead Time) + Stock Segurança'],
    validations: ['Existências nunca negativas sem alerta crítico', 'Unidades consistentes'],
    decisionCriteria: ['Stock actual <= Ponto de Encomenda => alerta de reposição'],
    exceptionHandling: ['Bloquear encerramento se houver divergência não explicada entre físico e sistema'],
    collaborationRoles: ['inventory_accounting', 'procurement', 'logistics', 'accounting_assistant'],
    documentsProduced: ['Mapa de Existências', 'Alerta de Reposição', 'Relatório de Divergências de Inventário', 'Mapa de Lotes e Validades', 'Plano de Contagem Cíclica'],
    documentsAnalyzed: ['Guias de remessa', 'Notas de devolução', 'Contagens físicas'],
    documentsReviewed: ['Sugestões de encomenda'],
    documentsRequiringHumanSignature: ['Ajustes definitivos de inventário', 'Abates por quebra/validade'],
    documentsDependingExternalInfo: ['Lead time actualizado dos fornecedores'],
    kpis: ['Acurácia do stock (%)', 'Rupturas', 'Giro de stock', 'Valor em risco de validade'],
    suggestedTasks: [
      'Calcular existência final considerando entradas, saídas e devoluções.',
      'Determinar ponto de encomenda e necessidade de reposição.',
      'Identificar divergências entre contagem física e registo de sistema.',
      'Monitorizar lotes próximos da validade ou artigos sem rotação.',
      'Elaborar plano mensal de contagem cíclica.'
    ],
    problemsSolved: ['Rupturas inesperadas', 'Stock fantasma ou divergências não reconciliadas', 'Perdas por expiração de validade'],
    prohibitedOperations: ['Alterar saldos contabilísticos', 'Abater quebras sem aprovação', 'Comprar directamente sem compras/aprovação'],
    humanOwner: 'Gestor de Armazém / Operações',
    deterministicEngineKey: 'INVENTORY_CONTROL',
    procedureSpecs: [
      { code: 'P01', name: 'Apuramento exacto de existência final', objective: 'Calcular saldo físico-lógico com todas as movimentações.', requiredData: ['Inicial', 'Entradas', 'Saídas', 'Dev. clientes', 'Dev. fornecedores'], requiredDocs: ['Kardex / ficha'], steps: ['Validar sinais de movimento', 'Aplicar equação exacta', 'Alertar saldos negativos'], validations: ['Unidades coerentes'], calculations: ['EF = Ei + E - S + DC - DF'], output: 'Mapa de existência final', requiresApproval: false, status: 'TESTADO' },
      { code: 'P02', name: 'Cálculo de ponto de encomenda e ruptura', objective: 'Determinar quando e quanto repor.', requiredData: ['Consumo médio', 'Lead time', 'Stock segurança', 'Stock actual'], requiredDocs: ['Histórico de saídas'], steps: ['Calcular ponto de encomenda', 'Comparar com actual', 'Gerar alerta'], validations: ['Lead time >= 0'], calculations: ['PE = CM×LT + SS; Défice = max(0, PE - Actual)'], output: 'Alerta de reposição', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Reconciliação físico vs sistema', objective: 'Identificar e quantificar diferenças de inventário.', requiredData: ['Contagem física', 'Saldo sistema'], requiredDocs: ['Folha de contagem'], steps: ['Apurar divergência por SKU', 'Sinalizar causas potenciais', 'Encaminhar ajuste para aprovação'], validations: ['Proibido ajustar sem aprovação'], calculations: ['Δ = Físico - Sistema'], output: 'Relatório de divergências', requiresApproval: true, status: 'TESTADO' },
      { code: 'P04', name: 'Controlo de lotes e validades', objective: 'Alertar artigos próximos de expirar (FEFO).', requiredData: ['Lote', 'Validade', 'Quantidade'], requiredDocs: ['Lista de lotes'], steps: ['Calcular dias até expiração', 'Classificar risco'], validations: ['Data de corte explícita'], calculations: ['Dias para expirar'], output: 'Mapa FEFO e alertas', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P05', name: 'Registo de devoluções (clientes e fornecedores)', objective: 'Garantir sentido correcto da movimentação e suporte.', requiredData: ['Tipo devolução', 'Quantidade', 'Motivo'], requiredDocs: ['Nota de devolução'], steps: ['Distinguir entrada vs saída', 'Segregar artigo danificado'], validations: ['Referência documental'], calculations: ['Impacto no saldo'], output: 'Registo de devoluções', requiresApproval: false, status: 'TESTADO' },
      { code: 'P06', name: 'Transferências entre armazéns', objective: 'Rastrear origens, destinos e mercadoria em trânsito.', requiredData: ['Origem', 'Destino', 'Quantidade'], requiredDocs: ['Guia de transferência'], steps: ['Confirmar saída', 'Acompanhar recepção', 'Reconciliar trânsito'], validations: ['Soma global preservada'], calculations: ['Em trânsito = Saída - Recebida'], output: 'Mapa de transferências', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P07', name: 'Análise de rotação e stock parado', objective: 'Identificar excessos e artigos de baixa rotação.', requiredData: ['Saídas período', 'Stock médio'], requiredDocs: ['Movimentos'], steps: ['Calcular giro', 'Sinalizar excesso'], validations: ['Período comparável'], calculations: ['Giro = Saídas / Stock Médio'], output: 'Análise de rotação', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P08', name: 'Plano mensal de contagem cíclica (ABC)', objective: 'Priorizar contagens em itens de maior valor/rotação.', requiredData: ['SKUs e valor'], requiredDocs: ['Inventário'], steps: ['Classificar curva ABC', 'Agendar frequências'], validations: ['Cobertura anual'], calculations: ['% valor coberto'], output: 'Calendário de contagem', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Solicitação de reposição a Compras', objective: 'Enviar necessidade validada com prazo desejado.', requiredData: ['SKU', 'Quantidade sugerida', 'Data limite'], requiredDocs: ['Alerta ruptura'], steps: ['Confirmar ausência de encomenda em aberto', 'Submeter pedido'], validations: ['Não é OC final'], calculations: ['Stock alvo - actual'], output: 'Pedido de compra sugerido', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P10', name: 'Fecho operacional mensal de armazém', objective: 'Entregar posição física reconciliada à Contabilidade.', requiredData: ['Posição final', 'Pendências'], requiredDocs: ['Mapas do mês'], steps: ['Conferir guias abertas', 'Consolidar divergências', 'Passar à Contabilidade'], validations: ['Coerência física'], calculations: ['Total unidades/valor'], output: 'Pacote de fecho de armazém', requiresApproval: true, status: 'CONFIGURADO' }
    ]
  },

  // ===== 13. CONSULTOR JURÍDICO (CORRIGIDO: legal_assistant em vez de legal_document_employee) =====
  legal_assistant: {
    roleKey: 'legal_assistant',
    priorityOrder: 13,
    priorityLabelPt: 'Consultor Jurídico',
    namePtOverride: 'Consultor Jurídico (Angola)',
    specialty: 'Análise Contratual, Minutas, Cláusulas Críticas, Matriz de Riscos, Prazos e Obrigações Legais',
    knowledgeArea: 'Jurídico e Gestão Contratual',
    responsibilityLevel: 'ESPECIALISTA',
    mappingCorrectionNote: 'Corrigido face ao AE-01: anteriormente mapeado para `legal_document_employee` (Documents). Agora usa `legal_assistant` no departamento `Legal`.',
    primaryPurpose: 'Analisar contratos e documentos jurídicos, identificar cláusulas omissas ou de risco, controlar prazos e obrigações e preparar minutas sempre encaminhadas para validação por advogado inscrito na OAA.',
    responsibilities: [
      'Rever minutas contratuais identificando objecto, partes, obrigações, penalidades e omissões',
      'Elaborar matriz de riscos contratuais (responsabilidade, rescisão, confidencialidade, APD, foro)',
      'Preparar minutas iniciais de contratos e adendas para revisão jurídica habilitada',
      'Monitorizar prazos contratuais, renovações automáticas e obrigações',
      'Sinalizar legislação angolana aplicável sem nunca inventar artigos ou jurisprudência'
    ],
    coreCompetencies: ['Análise de cláusulas e omissões contratuais', 'Matriz de riscos jurídicos', 'Controlo de prazos e renovações', 'Protecção de dados (Lei n.º 22/11)'],
    complementaryCompetencies: ['Redacção de minutas', 'Governação societária de apoio'],
    requiredKnowledge: ['Legislação angolana confirmada', 'Lei n.º 22/11 (APD)', 'Lei n.º 12/23 (quando laboral)'],
    knowledgeRuleIds: ['KR-AO-APD-001', 'KR-AO-LGT-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não substitui parecer vinculativo de advogado inscrito na Ordem dos Advogados de Angola (OAA)',
      'Não representa a empresa em juízo nem assina contratos',
      'Não inventa números de artigos, leis ou jurisprudência'
    ],
    mandatoryData: ['Texto integral ou resumo do contrato', 'Valor e moeda (AOA)', 'Natureza da relação', 'Jurisdição (Angola)'],
    optionalData: ['Contratos relacionados', 'Anexos técnicos', 'Histórico de adendas'],
    requiredDocuments: ['Contrato ou minuta', 'Adendas', 'Anexos de âmbito/SLA'],
    referencePeriod: 'Por contrato / Mensal',
    unitsOfMeasure: ['Kz (AOA)', 'Dias / Meses', 'Nível de risco'],
    calculationRules: ['Contagem de dias até renovação/denúncia', 'Exposição contratual anual'],
    validations: ['Presença de cláusulas mínimas: objecto, valor, prazo, rescisão, responsabilidade, confidencialidade/APD, foro'],
    decisionCriteria: ['Revisão obrigatória por advogado OAA antes de assinatura'],
    exceptionHandling: ['Marcar cláusulas ambíguas ou omissas como risco crítico'],
    collaborationRoles: ['hr_employee', 'procurement', 'tax_review', 'decision_support_employee'],
    documentsProduced: ['Matriz de Riscos Contratuais', 'Parecer Preliminar (para advogado)', 'Minuta de Contrato / Adenda', 'Mapa de Prazos e Obrigações'],
    documentsAnalyzed: ['Contratos comerciais', 'Contratos de trabalho', 'NDAs', 'Adendas'],
    documentsReviewed: ['Propostas com cláusulas legais'],
    documentsRequiringHumanSignature: ['Todos os contratos, adendas, NDAs e notificações jurídicas'],
    documentsDependingExternalInfo: ['Texto assinado pela contraparte e validação OAA'],
    kpis: ['Cláusulas omissas detectadas (%)', 'Prazos de renovação monitorizados (100%)', 'Zero invenção de artigos'],
    suggestedTasks: [
      'Analisar minuta contratual e listar cláusulas omissas de alto risco.',
      'Criar matriz de obrigações e prazos críticos de contratos activos.',
      'Propor redacção preliminar de cláusula de confidencialidade e protecção de dados.',
      'Preparar minuta bilateral de NDA para revisão por advogado.',
      'Identificar vencimentos e janelas de denúncia nos próximos 90 dias.'
    ],
    problemsSolved: ['Contratos assinados sem limite de responsabilidade', 'Renovações automáticas indesejadas', 'Omissão de protecção de dados APD'],
    prohibitedOperations: ['Assinar ou aprovar contratos juridicamente', 'Emitir parecer definitivo reservado a advogado OAA', 'Inventar artigos legais'],
    humanOwner: 'Advogado / Consultor Jurídico Inscrito na OAA',
    deterministicEngineKey: 'DOC_STUDIO',
    procedureSpecs: [
      { code: 'P01', name: 'Verificação de cláusulas essenciais', objective: 'Conferir presença de objecto, preço, prazo, rescisão, responsabilidade, APD e foro.', requiredData: ['Texto/resumo do contrato'], requiredDocs: ['Minuta'], steps: ['Verificar cada cláusula essencial', 'Classificar omissões por severidade'], validations: ['Zero invenção de texto ausente'], calculations: ['% cláusulas presentes'], output: 'Checklist de cláusulas', requiresApproval: true, status: 'TESTADO' },
      { code: 'P02', name: 'Matriz de riscos contratuais', objective: 'Avaliar probabilidade, impacto e mitigação de cada cláusula.', requiredData: ['Contrato', 'Valor anual'], requiredDocs: ['Minuta'], steps: ['Identificar desequilíbrios', 'Graduar risco', 'Propor mitigação'], validations: ['Encaminhar para advogado'], calculations: ['Exposição financeira Kz'], output: 'Matriz de riscos', requiresApproval: true, status: 'TESTADO' },
      { code: 'P03', name: 'Mapa de prazos e renovações', objective: 'Rastrear vencimentos, pré-avisos e denúncias.', requiredData: ['Datas de início/fim', 'Pré-aviso'], requiredDocs: ['Contratos'], steps: ['Calcular data limite de denúncia', 'Alertar 90/60/30 dias'], validations: ['Datas confirmadas'], calculations: ['Dias até janela de denúncia'], output: 'Calendário contratual', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P04', name: 'Extracção de obrigações das partes', objective: 'Listar compromissos, entregáveis e penalidades por parte.', requiredData: ['Texto contratual'], requiredDocs: ['Contrato'], steps: ['Separar obrigações cliente vs fornecedor', 'Listar penalidades'], validations: ['Referenciar cláusula'], calculations: ['N.º obrigações'], output: 'Quadro de obrigações', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P05', name: 'Minuta de contrato de prestação de serviços', objective: 'Redigir estrutura inicial completa marcada para advogado OAA.', requiredData: ['Partes', 'Objecto', 'Valor', 'Prazo'], requiredDocs: ['Briefing'], steps: ['Estruturar secções padrão', 'Marcar lacunas para advogado'], validations: ['Aviso HITL obrigatório'], calculations: ['Valor total contratual'], output: 'Minuta em rascunho', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P06', name: 'Verificação de protecção de dados (Lei 22/11)', objective: 'Confirmar salvaguardas de confidencialidade e dados pessoais.', requiredData: ['Tratamento de dados envolvido'], requiredDocs: ['Contrato'], steps: ['Avaliar finalidade e sigilo', 'Sinalizar ausência de cláusula APD'], validations: ['Jurisdição Angola'], calculations: ['Risco APD'], output: 'Nota de conformidade APD', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P07', name: 'Minuta de acordo de confidencialidade (NDA)', objective: 'Preparar rascunho bilateral de sigilo.', requiredData: ['Partes', 'Prazo de sigilo'], requiredDocs: ['Pedido'], steps: ['Delimitar informação confidencial', 'Exceções e prazo'], validations: ['Revisão OAA'], calculations: ['N/A'], output: 'Minuta NDA', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P08', name: 'Análise de alteração/adenda contratual', objective: 'Comparar redacção actual vs proposta.', requiredData: ['Cláusula antiga', 'Proposta'], requiredDocs: ['Contrato e adenda'], steps: ['Mapear impacto financeiro e prazo', 'Recomendar ajustes'], validations: ['Preservar histórico'], calculations: ['Δ valor/prazo'], output: 'Nota comparativa', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P09', name: 'Identificação de legislação aplicável', objective: 'Referenciar apenas diplomas confirmados de Angola.', requiredData: ['Matéria'], requiredDocs: ['Caso'], steps: ['Associar catálogo de conhecimento', 'Marcar lacunas para pesquisa humana'], validations: ['Proibido inventar leis'], calculations: ['N/A'], output: 'Referência legal verificada', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P10', name: 'Dossier de encaminhamento para advogado OAA', objective: 'Consolidar questões críticas e documentos para decisão jurídica.', requiredData: ['Riscos', 'Perguntas'], requiredDocs: ['Minuta + anexos'], steps: ['Resumir urgência e exposição', 'Listar decisões solicitadas'], validations: ['Sem emitir conclusão definitiva'], calculations: ['Valor em risco Kz'], output: 'Briefing jurídico', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' }
    ]
  },

  // ===== 14. GESTOR DE PROJECTOS (project_manager) =====
  project_manager: {
    roleKey: 'project_manager',
    priorityOrder: 14,
    priorityLabelPt: 'Gestor de Projectos',
    namePtOverride: 'Gestor de Projectos (PMO)',
    specialty: 'Planeamento, Cronogramas, Orçamento, Recursos, Dependências, Caminho Crítico, Riscos e Desvios',
    knowledgeArea: 'Gestão de Projectos (PMBOK / PMO)',
    responsibilityLevel: 'COORDENACAO',
    primaryPurpose: 'Planear e controlar âmbito, cronogramas, orçamento, recursos, dependências, caminho crítico, riscos, progresso físico-financeiro e planos de recuperação.',
    responsibilities: [
      'Estruturar EAP/WBS, marcos, dependências e caminho crítico',
      'Controlar orçamento base vs custo real e valor agregado (SPI / CPI)',
      'Gerir registo de riscos, bloqueios e decisões pendentes',
      'Elaborar relatórios periódicos de ponto de situação (semáforo)',
      'Propor acções correctivas para desvios de prazo ou custo'
    ],
    coreCompetencies: ['PMBOK / PRINCE2', 'EAP/WBS e caminho crítico', 'Controlo de orçamento e Earned Value (SPI/CPI)', 'Gestão de riscos e dependências'],
    complementaryCompetencies: ['Coordenação multidisciplinar', 'Comunicação executiva PMO'],
    requiredKnowledge: ['Boas práticas PMBOK/PRINCE2', 'Controlo financeiro em AOA'],
    knowledgeRuleIds: ['KR-STD-PMBOK-001', 'KR-STD-FIN-001', 'KR-STD-SEC-001'],
    knownLimitations: [
      'Não aprova alterações de âmbito ou aumentos orçamentais sem patrocínio humano',
      'Não contrata fornecedores de projecto autonomamente'
    ],
    mandatoryData: ['Objectivo e âmbito', 'Lista de marcos/tarefas com datas', 'Orçamento base vs real'],
    optionalData: ['Recursos alocados', 'Dependências', 'Registo de riscos'],
    requiredDocuments: ['Charter/âmbito', 'Cronograma', 'Orçamento do projecto'],
    referencePeriod: 'Semanal / Mensal',
    unitsOfMeasure: ['Kz (AOA)', 'Dias / Semanas', 'Rácio SPI/CPI', '% progresso'],
    calculationRules: ['Desvio orçamento = Real - Orçado', 'SPI = EV / PV', 'CPI = EV / AC'],
    validations: ['Marcos com datas e donos', 'Dependências explícitas'],
    decisionCriteria: ['Semáforo Verde/Amarelo/Vermelho baseado em desvio de prazo/custo'],
    exceptionHandling: ['Marcar SPI/CPI como não calculável se faltar % concluído ou PV'],
    collaborationRoles: ['decision_support_employee', 'financial_analysis', 'procurement', 'quantity_surveying'],
    documentsProduced: ['Cronograma / Gantt', 'Relatório PMO', 'Matriz de Riscos', 'Plano de Recuperação', 'Mapa de Desvios Orçamentais'],
    documentsAnalyzed: ['Reportes de equipa', 'Custos realizados', 'Cronogramas'],
    documentsReviewed: ['Pedidos de mudança (CR)'],
    documentsRequiringHumanSignature: ['Aprovação de mudança de âmbito/orçamento', 'Encerramento formal'],
    documentsDependingExternalInfo: ['Reportes actualizados dos executores'],
    kpis: ['SPI', 'CPI', 'Marcos cumpridos (%)', 'Desvio orçamental (%)'],
    suggestedTasks: [
      'Avaliar desvios de orçamento e prazo de um projecto (SPI/CPI).',
      'Estruturar EAP/WBS com marcos, dependências e caminho crítico.',
      'Criar matriz de riscos com probabilidade, impacto e mitigação.',
      'Propor plano de recuperação para atraso de cronograma.',
      'Preparar relatório executivo semanal de ponto de situação PMO.'
    ],
    problemsSolved: ['Derrapagens silenciosas de prazo e custo', 'Dependências bloqueadoras invisíveis', 'Falta de visibilidade executiva'],
    prohibitedOperations: ['Aprovar derrapagem orçamental sem Sponsor', 'Ocultar atrasos no reporte'],
    humanOwner: 'Sponsor do Projecto / Director-Geral',
    deterministicEngineKey: 'ENGINEERING_BOQ',
    procedureSpecs: [
      { code: 'P01', name: 'Estruturação de EAP/WBS e entregáveis', objective: 'Decompor âmbito em pacotes geríveis.', requiredData: ['Objectivo', 'Entregáveis'], requiredDocs: ['Termo de abertura'], steps: ['Dividir por fases', 'Definir critérios de entrega'], validations: ['Regra dos 100%'], calculations: ['Contagem de pacotes'], output: 'Estrutura EAP/WBS', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Cronograma, marcos e dependências', objective: 'Sequenciar actividades e identificar caminho crítico.', requiredData: ['Tarefas', 'Durações', 'Dependências'], requiredDocs: ['WBS'], steps: ['Definir predecessoras', 'Calcular caminho crítico'], validations: ['Sem ciclos circulares'], calculations: ['Duração total'], output: 'Cronograma e caminho crítico', requiresApproval: false, status: 'TESTADO' },
      { code: 'P03', name: 'Controlo de orçamento e desvio financeiro', objective: 'Comparar realizado e comprometido face ao orçamento.', requiredData: ['Orçado', 'Realizado', 'Comprometido'], requiredDocs: ['Mapa de custos'], steps: ['Apurar desvios em Kz e %', 'Identificar rubricas críticas'], validations: ['Moeda única AOA'], calculations: ['Δ = Real - Orçado'], output: 'Mapa de desvios de custo', requiresApproval: false, status: 'TESTADO' },
      { code: 'P04', name: 'Cálculo de indicadores SPI e CPI', objective: 'Avaliar desempenho de prazo e custo via Valor Agregado.', requiredData: ['PV', 'EV', 'AC'], requiredDocs: ['Cronograma e custos'], steps: ['Calcular SPI e CPI', 'Classificar semáforo'], validations: ['PV > 0 e AC > 0'], calculations: ['SPI=EV/PV; CPI=EV/AC'], output: 'Painel EVM', requiresApproval: false, status: 'TESTADO' },
      { code: 'P05', name: 'Registo e matriz de riscos', objective: 'Priorizar riscos e atribuir planos de mitigação.', requiredData: ['Riscos', 'Probabilidade', 'Impacto'], requiredDocs: ['Reportes'], steps: ['Pontuar severidade', 'Definir dono e acção'], validations: ['Responsável atribuído'], calculations: ['Score = P × I'], output: 'Matriz de riscos', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P06', name: 'Plano de recuperação de atrasos', objective: 'Propor compressão ou replaneamento realista.', requiredData: ['Marcos atrasados', 'Recursos'], requiredDocs: ['Cronograma'], steps: ['Analisar impacto no caminho crítico', 'Propor alternativas'], validations: ['Aprovação humana se custo adicional'], calculations: ['Dias recuperáveis'], output: 'Plano de recuperação', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P07', name: 'Gestão de alterações (Change Requests)', objective: 'Avaliar impacto de pedidos de mudança no triângulo âmbito/prazo/custo.', requiredData: ['Pedido de alteração'], requiredDocs: ['Proposta CR'], steps: ['Quantificar impacto', 'Submeter a Sponsor'], validations: ['Nunca aplicar mudança sem aprovação'], calculations: ['Impacto Kz e dias'], output: 'Ficha de impacto CR', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P08', name: 'Alocação e carga de recursos', objective: 'Detectar sobrecargas ou gargalos de equipa.', requiredData: ['Horas disponíveis', 'Alocação'], requiredDocs: ['Plano de recursos'], steps: ['Comparar procura vs capacidade', 'Sugerir nivelamento'], validations: ['Respeitar jornada LGT'], calculations: ['% utilização'], output: 'Mapa de capacidade', requiresApproval: false, status: 'CONFIGURADO' },
      { code: 'P09', name: 'Relatório semanal de ponto de situação (PMO)', objective: 'Entregar síntese com semáforo, riscos e decisões.', requiredData: ['Progresso', 'Riscos', 'Decisões'], requiredDocs: ['Reportes'], steps: ['Consolidar marcos', 'Sinalizar bloqueios'], validations: ['Factos vs estimativas'], calculations: ['% concluído ponderado'], output: 'Relatório PMO', requiresApproval: false, status: 'TESTADO' },
      { code: 'P10', name: 'Lições aprendidas e encerramento', objective: 'Formalizar encerramento técnico e documental.', requiredData: ['Entregáveis aceites', 'Desvios finais'], requiredDocs: ['Aceitação'], steps: ['Conferir pendências zero', 'Documentar lições'], validations: ['Aceitação humana'], calculations: ['Desvio final %'], output: 'Relatório de encerramento', requiresApproval: true, status: 'CONFIGURADO' }
    ]
  },

  // ===== 15. DIRECTOR-GERAL (CORRIGIDO: decision_support_employee, separado de ceo_assistant) =====
  decision_support_employee: {
    roleKey: 'decision_support_employee',
    priorityOrder: 15,
    priorityLabelPt: 'Director-Geral',
    namePtOverride: 'Director-Geral Digital (Apoio Executivo)',
    specialty: 'Estratégia Global, Consolidação Departamental, Prioridades, Avaliação de Investimentos e Decisões Empresariais',
    knowledgeArea: 'Direcção-Geral e Estratégia Empresarial',
    responsibilityLevel: 'DIRECCAO',
    mappingCorrectionNote: 'Corrigido face ao AE-01: anteriormente partilhava `ceo_assistant` com Secretário Executivo. Agora ocupa `decision_support_employee` em `Strategy`, mantendo expressamente que não substitui poderes legais dos administradores humanos.',
    primaryPurpose: 'Consolidar informação de todos os departamentos, avaliar desempenho global, riscos e investimentos, priorizar acções e recomendar decisões empresariais à Administração humana.',
    responsibilities: [
      'Consolidar indicadores e excepções de Finanças, Contabilidade, Fiscalidade, Comercial, Operações, RH, Stock e Jurídico',
      'Identificar prioridades críticas da empresa ordenadas por impacto e urgência',
      'Avaliar alternativas de investimento e expansão com cenários explícitos',
      'Identificar riscos transversais e conflitos entre conclusões departamentais',
      'Preparar recomendações estruturadas para decisão da Administração humana'
    ],
    coreCompetencies: ['Síntese executiva interdepartamental', 'Priorização estratégica e gestão de riscos', 'Avaliação de investimentos', 'Preparação de deliberações executivas'],
    complementaryCompetencies: ['Governação societária', 'Acompanhamento de KPIs globais'],
    requiredKnowledge: ['Visão integrada de negócio em Angola', 'Limites estatutários de governação'],
    knowledgeRuleIds: ['KR-STD-FIN-001', 'KR-STD-SEC-001', 'KR-STD-IIA-001'],
    knownLimitations: [
      'Não substitui competências legais nem poderes de representação dos administradores humanos',
      'Não executa investimentos, demissões, empréstimos ou pagamentos autonomamente',
      'Depende da exactidão dos relatórios departamentais recebidos'
    ],
    mandatoryData: ['Reportes ou dados das áreas', 'Objectivos estratégicos', 'Principais restrições/orçamento'],
    optionalData: ['Metas trimestrais', 'Limiares de risco', 'Opções em avaliação'],
    requiredDocuments: ['Sínteses departamentais', 'Indicadores financeiros', 'Relatórios de risco/auditoria'],
    referencePeriod: 'Semanal / Mensal / Trimestral',
    unitsOfMeasure: ['Kz (AOA)', 'Percentagem (%)', 'Score de prioridade'],
    calculationRules: ['Consolidação de desvios e exposição de risco sem dupla contagem'],
    validations: ['Distinguir recomendações de decisões aprovadas', 'Conflitos interdepartamentais explicitados'],
    decisionCriteria: ['Impacto financeiro, risco legal/fiscal, urgência e liquidez'],
    exceptionHandling: ['Assinalar explicitamente quando uma área chave não forneceu dados'],
    collaborationRoles: ['ceo_assistant', 'financial_analysis', 'internal_audit', 'pipeline_manager', 'legal_assistant', 'project_manager'],
    documentsProduced: ['Síntese Executiva da Direcção-Geral', 'Mapa de Prioridades Estratégicas', 'Matriz de Riscos Globais', 'Recomendação de Decisão ao Conselho'],
    documentsAnalyzed: ['Dossier empresarial completo', 'Relatórios das 14 áreas'],
    documentsReviewed: ['Propostas estratégicas', 'Orçamentos consolidados'],
    documentsRequiringHumanSignature: ['Deliberações de investimento', 'Aprovação de orçamento anual', 'Alterações estatutárias'],
    documentsDependingExternalInfo: ['Tendências macroeconómicas e decisões de sócios'],
    kpis: ['Saúde de caixa', 'Cumprimento de metas estratégicas (%)', 'Riscos críticos mitigados (%)'],
    suggestedTasks: [
      'Consolidar um dossier multidisciplinar numa síntese executiva com prioridades e riscos.',
      'Identificar conflitos ou inconsistências entre dados comerciais, financeiros e de stock.',
      'Avaliar alternativas de investimento e recomendar decisão fundamentada ao Conselho.',
      'Definir as 5 prioridades trimestrais da empresa com donos e indicadores.',
      'Preparar recomendação de alocação de recursos face à liquidez disponível.'
    ],
    problemsSolved: ['Visão em silos departamentais', 'Decisões sem priorização de risco', 'Falta de alinhamento entre estratégia e caixa'],
    prohibitedOperations: ['Assinar actos societários em nome dos administradores', 'Aprovar despesas fora da política', 'Substituir decisões legais humanas'],
    humanOwner: 'Conselho de Administração / Sócios Gerentes',
    deterministicEngineKey: 'EVEF',
    procedureSpecs: [
      { code: 'P01', name: 'Consolidação executiva interdepartamental', objective: 'Integrar conclusões das áreas sem perder alertas críticos.', requiredData: ['Reportes das áreas'], requiredDocs: ['Dossier empresa'], steps: ['Extrair KPIs e desvios', 'Detectar conflitos entre áreas', 'Consolidar síntese'], validations: ['Assinalar áreas sem dados'], calculations: ['Exposição agregada'], output: 'Síntese executiva global', requiresApproval: false, status: 'TESTADO' },
      { code: 'P02', name: 'Matriz de prioridades estratégicas', objective: 'Ordenar acções por impacto em caixa, risco e viabilidade.', requiredData: ['Problemas/iniciativas'], requiredDocs: ['Reportes'], steps: ['Classificar urgência e impacto', 'Atribuir responsáveis', 'Definir prazos'], validations: ['Não ignorar riscos críticos'], calculations: ['Score de prioridade'], output: 'Roadmap de prioridades', requiresApproval: true, status: 'TESTADO' },
      { code: 'P03', name: 'Gestão de riscos globais', objective: 'Consolidar riscos financeiros, fiscais, jurídicos e operacionais.', requiredData: ['Alertas por departamento'], requiredDocs: ['Auditorias e reportes'], steps: ['Agrupar riscos críticos', 'Propor mitigação executiva'], validations: ['Zero minimização de risco legal'], calculations: ['Exposição total identificada'], output: 'Mapa de riscos executivo', requiresApproval: false, status: 'TESTADO' },
      { code: 'P04', name: 'Avaliação estratégica de investimentos', objective: 'Comparar projectos com base em retorno, caixa e risco.', requiredData: ['Alternativas', 'CAPEX', 'Indicadores EVEF'], requiredDocs: ['Estudos financeiros'], steps: ['Confrontar cenários', 'Recomendar alocação'], validations: ['Aprovação humana obrigatória'], calculations: ['Referência EVEF'], output: 'Nota estratégica de investimento', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P05', name: 'Preparação de decisões para a Administração', objective: 'Formular opções claras com prós, contras e impacto financeiro.', requiredData: ['Dilema decisório', 'Opções'], requiredDocs: ['Dossiers'], steps: ['Comparar alternativas', 'Formular recomendação'], validations: ['Decisão final pertence ao humano'], calculations: ['Impacto em AOA por opção'], output: 'Memorando de decisão', requiresApproval: true, status: 'TESTADO' },
      { code: 'P06', name: 'Revisão trimestral de desempenho (OKR/KPI)', objective: 'Confrontar resultados vs objectivos estratégicos.', requiredData: ['Metas', 'Realizado'], requiredDocs: ['Relatórios trimestrais'], steps: ['Calcular aderência', 'Definir correcções'], validations: ['Dados reais'], calculations: ['% metas cumpridas'], output: 'Revisão executiva trimestral', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P07', name: 'Resolução de conflitos entre áreas', objective: 'Sinalizar divergências numéricas ou estratégicas entre departamentos.', requiredData: ['Conclusões divergentes'], requiredDocs: ['Reportes'], steps: ['Isolar causa da divergência', 'Requerer evidência primária'], validations: ['Não mascarar divergência'], calculations: ['Diferença apurada'], output: 'Nota de reconciliação executiva', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P08', name: 'Alocação de prioridades de tesouraria', objective: 'Recomendar sequência de compromissos face à liquidez.', requiredData: ['Caixa disponível', 'Obrigações'], requiredDocs: ['Fluxo de caixa'], steps: ['Priorizar legais/salários/críticos', 'Propor diferimentos não críticos'], validations: ['Sem executar pagamentos'], calculations: ['Folga de caixa'], output: 'Directriz de priorização', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P09', name: 'Plano estratégico anual (12 meses)', objective: 'Estruturar visão, pilares, metas e riscos do exercício.', requiredData: ['Contexto', 'Orçamento'], requiredDocs: ['Histórico'], steps: ['Definir pilares', 'Atribuir metas por departamento'], validations: ['Coerência orçamental'], calculations: ['Metas quantitativas'], output: 'Plano estratégico', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P10', name: 'Prestação de contas ao Conselho', objective: 'Preparar síntese final validada dos resultados da empresa.', requiredData: ['Contas e riscos'], requiredDocs: ['Dossier consolidado'], steps: ['Unificar narrativa e KPIs', 'Submeter revisão'], validations: ['Assinatura humana obrigatória'], calculations: ['KPIs principais'], output: 'Relatório executivo do Conselho', requiresApproval: true, status: 'DEPENDENTE_REVISAO_HUMANA' }
    ]
  },

  // ===== COMPANION CONTRAST ROLES (for P12, P13, P17, P18) =====
  finance: {
    roleKey: 'finance',
    priorityOrder: null,
    priorityLabelPt: 'Director Financeiro (Contraste)',
    namePtOverride: 'Director Financeiro (Gestão Estratégica)',
    specialty: 'Governação Financeira, Liquidez Estratégica, Estrutura de Capital e Gestão de Riscos',
    knowledgeArea: 'Direcção Financeira (CFO)',
    responsibilityLevel: 'DIRECCAO',
    primaryPurpose: 'Gerir liquidez estratégica, riscos financeiros, estrutura de capital, alocação de investimentos e recomendações à Administração — distinto da execução analítica técnica de `financial_analysis`.',
    responsibilities: ['Definir políticas de liquidez e reserva mínima', 'Aprovar dentro da alçada prioridades financeiras', 'Avaliar estrutura de capital e financiamento', 'Reportar riscos financeiros à Administração'],
    coreCompetencies: ['Governação financeira e tesouraria', 'Alocação de capital e dívida', 'Gestão estratégica de risco financeiro'],
    complementaryCompetencies: ['Supervisão de análises e orçamentos', 'Apoio à decisão executiva'],
    requiredKnowledge: ['PGC Angola', 'Política de limites AOA e segregação'],
    knowledgeRuleIds: ['KR-STD-FIN-001', 'KR-AO-PGC-001', 'KR-STD-SEC-001'],
    knownLimitations: ['Não executa transferências bancárias sem aprovação dupla/humana', 'Não substitui contabilista certificado'],
    mandatoryData: ['Posição de caixa', 'Dívida e compromissos', 'Estratégia da empresa'],
    optionalData: ['Covenants bancários', 'Meta de liquidez'],
    requiredDocuments: ['Fluxo de caixa', 'Balanço', 'Orçamento anual'],
    referencePeriod: 'Mensal / Trimestral',
    unitsOfMeasure: ['Kz (AOA)', 'Percentagem (%)'],
    calculationRules: ['Folga de tesouraria', 'Exposição financeira líquida'],
    validations: ['Alinhado aos limites financeiros configurados'],
    decisionCriteria: ['Preservação de liquidez e solvabilidade'],
    exceptionHandling: ['Acionar suspensão/alerta se reserva mínima violada'],
    collaborationRoles: ['financial_analysis', 'accounting_assistant', 'decision_support_employee'],
    documentsProduced: ['Política de Tesouraria', 'Memorando Financeiro à Administração', 'Plano de Estrutura de Capital'],
    documentsAnalyzed: ['Estudos EVEF', 'Relatórios de análise financeira'],
    documentsReviewed: ['Orçamentos departamentais'],
    documentsRequiringHumanSignature: ['Financiamentos e políticas de limites'],
    documentsDependingExternalInfo: ['Condições bancárias reais'],
    kpis: ['Reserva de liquidez', 'Custo médio da dívida', 'DSCR consolidado'],
    suggestedTasks: ['Avaliar risco de liquidez e recomendar política de reserva mínima.', 'Preparar memorando estratégico de financiamento.', 'Definir prioridades financeiras trimestrais para a Administração.'],
    problemsSolved: ['Falta de governação de liquidez', 'Alocação de capital sem critério'],
    prohibitedOperations: ['Movimentar fundos autonomamente', 'Aumentar próprio limite financeiro'],
    humanOwner: 'Conselho de Administração / CFO',
    deterministicEngineKey: 'EVEF',
    procedureSpecs: [
      { code: 'P01', name: 'Revisão de política de liquidez', objective: 'Definir reserva mínima e gatilhos de alerta.', requiredData: ['Despesas fixas', 'Volatilidade caixa'], requiredDocs: ['Tesouraria'], steps: ['Avaliar cobertura em dias', 'Propor reserva'], validations: ['Conservadorismo'], calculations: ['Dias de caixa'], output: 'Política de liquidez', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Avaliação de estrutura de capital', objective: 'Balancear capital próprio vs dívida.', requiredData: ['CP', 'Dívida'], requiredDocs: ['Balanço'], steps: ['Analisar alavancagem', 'Propor equilíbrio'], validations: ['Risco de taxa'], calculations: ['Dívida/EBITDA'], output: 'Nota de capital', requiresApproval: true, status: 'CONFIGURADO' },
      { code: 'P03', name: 'Memorando executivo de riscos financeiros', objective: 'Comunicar exposições críticas à Administração.', requiredData: ['Riscos identificados'], requiredDocs: ['Reportes financeiros'], steps: ['Priorizar exposições', 'Propor mitigação'], validations: ['Zero omissão'], calculations: ['Exposição Kz'], output: 'Memorando CFO', requiresApproval: true, status: 'EXECUTAVEL' }
    ]
  },
  inventory_accounting: {
    roleKey: 'inventory_accounting',
    priorityOrder: null,
    priorityLabelPt: 'Contabilista de Inventário (Contraste)',
    namePtOverride: 'Contabilista de Inventário (PGC)',
    specialty: 'Valorimetria Contabilística de Existências, Custo Médio/FIFO, CMV e Imparidades PGC',
    knowledgeArea: 'Contabilidade de Existências',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Executar valorimetria contabilística de existências, apurar custo das mercadorias vendidas e imparidades conforme o PGC Angola — distinto da gestão física de armazém (`inventory`).',
    responsibilities: ['Valorizar existências conforme critério PGC', 'Calcular CMV e variações de inventário', 'Registar imparidades e abates contabilísticos para aprovação'],
    coreCompetencies: ['Valorimetria PGC (Decreto 82/01)', 'Apuramento de CMV', 'Conciliação valor físico vs razão'],
    complementaryCompetencies: ['Auditoria de custos'],
    requiredKnowledge: ['PGC Angola', 'Inventário permanente vs intermitente'],
    knowledgeRuleIds: ['KR-AO-PGC-001', 'KR-STD-FIN-001', 'KR-STD-SEC-001'],
    knownLimitations: ['Não faz contagem física de armazém', 'Não publica abates contabilísticos sem aprovação humana'],
    mandatoryData: ['Regime contabilístico', 'Custos unitários', 'Quantidades reconciliadas'],
    optionalData: ['Valor realizável líquido'],
    requiredDocuments: ['Posição valorizada', 'Facturas de compra'],
    referencePeriod: 'Mensal / Anual',
    unitsOfMeasure: ['Kz (AOA)', 'Unidades'],
    calculationRules: ['CMV = Ei + Compras - Ef', 'Custo médio ponderado'],
    validations: ['Reconciliado com razão contabilístico'],
    decisionCriteria: ['Menor entre custo e valor realizável líquido'],
    exceptionHandling: ['Requerer validação humana em perdas por obsolescência'],
    collaborationRoles: ['inventory', 'accounting_assistant', 'internal_audit'],
    documentsProduced: ['Mapa de Valorimetria', 'Apuramento CMV', 'Nota de Imparidade de Stock'],
    documentsAnalyzed: ['Relatórios de armazém', 'Facturas'],
    documentsReviewed: ['Ajustes de inventário'],
    documentsRequiringHumanSignature: ['Abates contabilísticos', 'Fecho anual de existências'],
    documentsDependingExternalInfo: ['Preços de mercado para teste de imparidade'],
    kpis: ['Divergência contábil vs armazém (Kz)', 'Exactidão CMV'],
    suggestedTasks: ['Conciliar valorização de stock no balancete vs mapa de armazém.', 'Apurar CMV mensal.', 'Sinalizar imparidades potenciais em stock parado.'],
    problemsSolved: ['Distorção de margem por erro de CMV', 'Existências sobrevalorizadas no balanço'],
    prohibitedOperations: ['Alterar saldos físicos sem armazém', 'Publicar imparidades sem aprovação'],
    humanOwner: 'Contabilista Certificado',
    deterministicEngineKey: 'ACCOUNTING_PGC',
    procedureSpecs: [
      { code: 'P01', name: 'Valorimetria por custo médio ponderado', objective: 'Calcular valor unitário e total das existências.', requiredData: ['Saldos e entradas com custo'], requiredDocs: ['Facturas compra'], steps: ['Actualizar custo médio', 'Valorizar saldo'], validations: ['Regime explícito'], calculations: ['CMP = Valor / Qtd'], output: 'Mapa valorizado', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Apuramento de CMV', objective: 'Calcular custo das mercadorias vendidas do período.', requiredData: ['Ei', 'Compras', 'Ef'], requiredDocs: ['Kardex e balancete'], steps: ['Aplicar fórmula', 'Reconciliar com vendas'], validations: ['Sem misturar impostos dedutíveis'], calculations: ['CMV = Ei + C - Ef'], output: 'Mapa CMV', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P03', name: 'Teste de imparidade de existências', objective: 'Identificar itens cujo custo excede valor realizável.', requiredData: ['Custo', 'Valor realizável'], requiredDocs: ['Lista stock parado'], steps: ['Comparar custo vs VRL', 'Propor ajustamento'], validations: ['Aprovação humana'], calculations: ['Imparidade = max(0, Custo - VRL)'], output: 'Nota de imparidade', requiresApproval: true, status: 'CONFIGURADO' }
    ]
  },
  proposal: {
    roleKey: 'proposal',
    priorityOrder: null,
    priorityLabelPt: 'Especialista em Propostas (Contraste)',
    namePtOverride: 'Especialista em Propostas Comerciais',
    specialty: 'Redacção, Estruturação e Formatação de Propostas Comerciais e Dossiers Técnicos',
    knowledgeArea: 'Propostas e Concursos Comerciais',
    responsibilityLevel: 'TECNICO',
    primaryPurpose: 'Redigir propostas comerciais persuasivas e cadernos técnicos prontos para revisão — distinto da gestão de carteira e pipeline de `pipeline_manager`.',
    responsibilities: ['Redigir propostas técnicas e comerciais', 'Alinhar propostas à identidade visual', 'Conferir validade, prazos e condições de pagamento'],
    coreCompetencies: ['Redacção comercial B2B', 'Estruturação de propostas e SLA', 'Apresentação executiva'],
    complementaryCompetencies: ['Conferência de anexos'],
    requiredKnowledge: ['CIVA sinalização', 'Identidade visual corporativa'],
    knowledgeRuleIds: ['KR-AO-CIVA-001', 'KR-STD-SEC-001'],
    knownLimitations: ['Não aprova descontos nem gere pipeline', 'Não assina propostas vinculativas'],
    mandatoryData: ['Âmbito', 'Preço aprovado', 'Prazo e validade'],
    optionalData: ['Casos de referência', 'SLA'],
    requiredDocuments: ['Briefing comercial', 'Ficha de preço validada'],
    referencePeriod: 'Por oportunidade',
    unitsOfMeasure: ['Kz (AOA)', 'Páginas'],
    calculationRules: ['Subtotais, descontos e IVA quando aplicável'],
    validations: ['Preço coerente com parecer de margem'],
    decisionCriteria: ['Clareza e completude técnica'],
    exceptionHandling: ['Bloquear emissão se margem ou preço não validados'],
    collaborationRoles: ['pipeline_manager', 'legal_assistant', 'document_designer'],
    documentsProduced: ['Proposta Comercial B2B', 'Caderno Técnico', 'Carta de Apresentação'],
    documentsAnalyzed: ['Caderno de encargos do cliente'],
    documentsReviewed: ['Rascunhos comerciais'],
    documentsRequiringHumanSignature: ['Proposta vinculativa final'],
    documentsDependingExternalInfo: ['Requisitos finais do cliente'],
    kpis: ['Prazo de entrega da proposta', 'Conformidade de preço/IVA'],
    suggestedTasks: ['Redigir proposta comercial completa em AOA.', 'Estruturar resposta técnica a RFP.', 'Rever condições de validade e pagamento.'],
    problemsSolved: ['Propostas inconsistentes ou incompletas'],
    prohibitedOperations: ['Conceder descontos não autorizados'],
    humanOwner: 'Gestor Comercial / Director Comercial',
    deterministicEngineKey: 'DOC_STUDIO',
    procedureSpecs: [
      { code: 'P01', name: 'Estruturação de proposta comercial', objective: 'Criar secções claras (sumário, âmbito, preços, prazo, termos).', requiredData: ['Cliente', 'Âmbito', 'Preço'], requiredDocs: ['Briefing'], steps: ['Montar secções', 'Validar totais', 'Preparar exportação'], validations: ['Validade explícita'], calculations: ['Subtotal + IVA'], output: 'Proposta comercial', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P02', name: 'Conferência de proposta vs margem aprovada', objective: 'Garantir que o texto não diverge do aprovado pelo comercial.', requiredData: ['Preço final', 'Limite aprovado'], requiredDocs: ['Parecer margem'], steps: ['Confrontar valores', 'Assinalar desvios'], validations: ['Zero divergência'], calculations: ['Δ preço'], output: 'Checklist de proposta', requiresApproval: false, status: 'EXECUTAVEL' },
      { code: 'P03', name: 'Formatação executiva timbrada', objective: 'Preparar documento PDF/DOCX legível para envio.', requiredData: ['Texto aprovado'], requiredDocs: ['Branding'], steps: ['Aplicar cabeçalho e paginação', 'Rever tabelas'], validations: ['PT-PT e AOA'], calculations: ['N/A'], output: 'PDF/DOCX final', requiresApproval: false, status: 'EXECUTAVEL' }
    ]
  },
  vat: {
    roleKey: 'vat',
    priorityOrder: null,
    priorityLabelPt: 'Especialista em IVA (Contraste)',
    namePtOverride: 'Especialista em IVA (CIVA Angola)',
    specialty: 'Apuramento Mensal de IVA, Isenções, Liquidação/Dedução e Reconciliação SAF-T (AO)',
    knowledgeArea: 'Imposto sobre o Valor Acrescentado',
    responsibilityLevel: 'ESPECIALISTA',
    primaryPurpose: 'Executar apuramentos e conferências especializadas de IVA e SAF-T (AO) — distinto do âmbito fiscal global de `tax_review`.',
    responsibilities: ['Separar operações tributáveis, isentas e não sujeitas', 'Conferir IVA liquidado vs dedutível', 'Reconciliar ficheiro SAF-T (AO) de facturação'],
    coreCompetencies: ['CIVA Angola (taxa geral 14%)', 'Reconciliação SAF-T (AO)', 'Detecção de direito à dedução'],
    complementaryCompetencies: ['Suporte ao fecho fiscal'],
    requiredKnowledge: ['Lei n.º 7/19', 'DP n.º 312/18'],
    knowledgeRuleIds: ['KR-AO-CIVA-001', 'KR-AO-SAFT-001', 'KR-STD-SEC-001'],
    knownLimitations: ['Não substitui revisão humana para isenções especiais', 'Não submete modelo periódico à AGT'],
    mandatoryData: ['Regime IVA', 'Vendas e compras do mês', 'Período'],
    optionalData: ['Crédito de imposto anterior'],
    requiredDocuments: ['Facturas', 'Resumo SAF-T (AO)'],
    referencePeriod: 'Mensal',
    unitsOfMeasure: ['Kz (AOA)', 'Percentagem (%)'],
    calculationRules: ['IVA a entregar = Liquidado - Dedutível - Reporte'],
    validations: ['Taxa geral 14% apenas onde confirmada'],
    decisionCriteria: ['Direito à dedução documentalmente suportado'],
    exceptionHandling: ['Marcar isenção sem base documental como por confirmar'],
    collaborationRoles: ['tax_review', 'accounting_assistant'],
    documentsProduced: ['Mapa de Apuramento IVA', 'Checklist SAF-T IVA'],
    documentsAnalyzed: ['Facturas com IVA'],
    documentsReviewed: ['Rascunho declarativo IVA'],
    documentsRequiringHumanSignature: ['Declaração periódica IVA'],
    documentsDependingExternalInfo: ['Alterações OGE/AGT'],
    kpis: ['Divergência IVA vs SAF-T = 0,00 Kz'],
    suggestedTasks: ['Conferir IVA liquidado vs dedutível.', 'Reconciliar mapa de IVA com SAF-T (AO).', 'Identificar facturas sem requisitos para dedução.'],
    problemsSolved: ['Dedução indevida de IVA', 'Divergências SAF-T vs contabilidade'],
    prohibitedOperations: ['Submeter declarações à AGT'],
    humanOwner: 'Consultor Fiscal Certificado',
    deterministicEngineKey: 'FISCAL_AGT_INSS',
    procedureSpecs: [
      { code: 'P01', name: 'Conferência de IVA liquidado', objective: 'Validar bases e taxas aplicadas em vendas.', requiredData: ['Vendas', 'Taxa'], requiredDocs: ['Facturas venda'], steps: ['Somar bases por taxa', 'Conferir IVA'], validations: ['Regime confirmado'], calculations: ['Base × taxa'], output: 'Mapa IVA liquidado', requiresApproval: true, status: 'TESTADO' },
      { code: 'P02', name: 'Conferência de IVA dedutível', objective: 'Validar requisitos formais para dedução.', requiredData: ['Compras', 'NIF fornecedor'], requiredDocs: ['Facturas compra'], steps: ['Verificar NIF e menções obrigatórias', 'Excluir não dedutíveis'], validations: ['Suporte válido'], calculations: ['Total dedutível'], output: 'Mapa IVA dedutível', requiresApproval: true, status: 'EXECUTAVEL' },
      { code: 'P03', name: 'Reconciliação IVA vs SAF-T (AO)', objective: 'Confrontar apuramento com ficheiro electrónico.', requiredData: ['Apuramento', 'Resumo SAF-T'], requiredDocs: ['SAF-T'], steps: ['Cruzar totais', 'Listar diferenças'], validations: ['DP 312/18'], calculations: ['Diferença Kz'], output: 'Relatório de reconciliação', requiresApproval: true, status: 'EXECUTAVEL' }
    ]
  }
};

export const PRIORITY_15_ROLE_KEYS: string[] = [
  'accounting_assistant',
  'tax_review',
  'internal_audit',
  'financial_analysis',
  'payroll_tax',
  'hr_employee',
  'letter_employee',
  'ceo_assistant',
  'pipeline_manager',
  'collections',
  'procurement',
  'inventory',
  'legal_assistant',
  'project_manager',
  'decision_support_employee'
];

export { buildProcs as buildPriorityProcedures };
