import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { RolePackRegistry } from '@ai-employee/rolepack';

export interface SectorPackDefinition {
  id: string;
  name: string;
  shortName: string;
  sector: string;
  description: string;
  idealFor: string;
  estimatedMonthlyHoursSaved: number;
  recommendedTier: 'ESSENCIAL' | 'CRESCIMENTO' | 'EMPRESARIAL';
  accentColor: string;
  badge: string;
  roleKeys: string[];
  suggestedRoutines: Array<{
    title: string;
    roleKey: string;
    cadence: 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY';
    hourUtc: number;
    minuteUtc: number;
    dayOfWeek?: number;
    dayOfMonth?: number;
    instruction: string;
  }>;
}

export interface AngolaKnowledgeSeedDoc {
  sourceRef: string;
  title: string;
  category: string;
  scope: string;
  version: string;
  effectiveDate: string;
  jurisdiction: string;
  content: string;
}

export const SECTOR_PACKS: SectorPackDefinition[] = [
  {
    id: 'pack_contabilidade_fiscal',
    name: 'Escritório Contábil & Fiscal — Angola/CPLP',
    shortName: 'Contabilidade & Fiscal',
    sector: 'Contabilidade, Fiscalidade e Auditoria',
    description: 'Equipa pronta para reconciliação bancária, fecho mensal, IVA (14%), IRT/INSS (3%+8%), revisão contabilística e relatórios de gestão timbrados.',
    idealFor: 'Escritórios de contabilidade, consultoras fiscais e departamentos financeiros de PMEs.',
    estimatedMonthlyHoursSaved: 185,
    recommendedTier: 'CRESCIMENTO',
    accentColor: '#0ea5e9',
    badge: 'Mais Vendido',
    roleKeys: [
      'bank_reconciliation',
      'closing',
      'vat',
      'payroll_tax',
      'accounting_review',
      'management_reporting'
    ],
    suggestedRoutines: [
      {
        title: 'Resumo Semanal de Tesouraria & Reconciliação',
        roleKey: 'bank_reconciliation',
        cadence: 'WEEKLY',
        hourUtc: 8,
        minuteUtc: 0,
        dayOfWeek: 1,
        instruction: 'Apresentar checklist semanal de reconciliação bancária (BAI, BFA, BIC, Atlântico), pendências a regularizar e indicadores de controlo.'
      },
      {
        title: 'Preparação Mensal AGT (IVA & SAF-T AO)',
        roleKey: 'vat',
        cadence: 'MONTHLY',
        hourUtc: 9,
        minuteUtc: 0,
        dayOfMonth: 10,
        instruction: 'Elaborar revisão pré-declaração de IVA (14%), validação do ficheiro SAF-T (AO) e lista de divergências fiscais antes da submissão.'
      }
    ]
  },
  {
    id: 'pack_construcao_engenharia',
    name: 'Construção Civil, Arquitectura & Engenharia',
    shortName: 'Construção & Engenharia',
    sector: 'Engenharia, Obras e Fiscalização',
    description: 'Equipa técnica para Mapas de Quantidades (BOQ), controlo de custos, fiscalização de obra, segurança HSE, acompanhamento de empreiteiros e negociação de compras.',
    idealFor: 'Construtoras, gabinetes de arquitectura, empresas de fiscalização e promotores imobiliários.',
    estimatedMonthlyHoursSaved: 210,
    recommendedTier: 'EMPRESARIAL',
    accentColor: '#f59e0b',
    badge: 'Alto Ticket',
    roleKeys: [
      'quantity_surveying',
      'construction_cost',
      'site_inspection',
      'safety_inspection',
      'contractor_monitoring',
      'procurement_negotiation'
    ],
    suggestedRoutines: [
      {
        title: 'Relatório Semanal de Avanço Físico-Financeiro de Obra',
        roleKey: 'construction_cost',
        cadence: 'WEEKLY',
        hourUtc: 7,
        minuteUtc: 30,
        dayOfWeek: 5,
        instruction: 'Consolidar estado de medições, desvios orçamentais medido vs. contratado, alertas críticos de prazo e recomendações de correcção.'
      }
    ]
  },
  {
    id: 'pack_pme_comercial',
    name: 'PME Comercial & Gestão Executiva',
    shortName: 'PME & Gestão',
    sector: 'Direcção Geral, Vendas e Operações',
    description: 'A equipa base essencial para qualquer PME: Assistente Executivo da Direcção, Cotações, Cobranças, Retenção de Clientes, RH e Fluxo de Caixa.',
    idealFor: 'Empresas comerciais, serviços B2B e direcções gerais que querem resultados no primeiro dia.',
    estimatedMonthlyHoursSaved: 155,
    recommendedTier: 'ESSENCIAL',
    accentColor: '#6366f1',
    badge: 'Início Rápido',
    roleKeys: [
      'ceo_assistant',
      'quotation',
      'accounts_receivable',
      'customer_retention',
      'hr_employee',
      'cash_flow'
    ],
    suggestedRoutines: [
      {
        title: 'Briefing Executivo Semanal (CEO)',
        roleKey: 'ceo_assistant',
        cadence: 'WEEKLY',
        hourUtc: 8,
        minuteUtc: 0,
        dayOfWeek: 1,
        instruction: 'Gerar resumo executivo semanal com prioridades estratégicas, riscos operacionais, cobranças pendentes e decisões recomendadas.'
      }
    ]
  },
  {
    id: 'pack_juridico_compliance',
    name: 'Jurídico, Contratos & Compliance',
    shortName: 'Jurídico & Compliance',
    sector: 'Direito Empresarial e Auditoria Interna',
    description: 'Apoio especializado para revisão e redacção contratual, matriz de risco legal, compliance regulatório e auditoria interna com gates HITL.',
    idealFor: 'Sociedades de advogados, direcções jurídicas e equipas de compliance corporativo.',
    estimatedMonthlyHoursSaved: 170,
    recommendedTier: 'CRESCIMENTO',
    accentColor: '#8b5cf6',
    badge: 'HITL Seguro',
    roleKeys: [
      'legal_assistant',
      'contract_review',
      'contract_drafting',
      'legal_risk',
      'compliance',
      'internal_audit'
    ],
    suggestedRoutines: [
      {
        title: 'Revisão Mensal de Riscos & Obrigações Contratuais',
        roleKey: 'legal_risk',
        cadence: 'MONTHLY',
        hourUtc: 9,
        minuteUtc: 30,
        dayOfMonth: 1,
        instruction: 'Mapear renovações contratuais críticas dos próximos 60 dias, cláusulas sensíveis e recomendações de mitigação.'
      }
    ]
  },
  {
    id: 'pack_saude_clinica',
    name: 'Clínica, Saúde & Atendimento',
    shortName: 'Saúde & Clínica',
    sector: 'Saúde Privada e Gestão Hospitalar',
    description: 'Automatização administrativa para marcações, admissão de pacientes, documentação clínica assistida, controlo de stock médico e conformidade.',
    idealFor: 'Clínicas privadas, centros de diagnóstico, consultórios e laboratórios.',
    estimatedMonthlyHoursSaved: 145,
    recommendedTier: 'ESSENCIAL',
    accentColor: '#10b981',
    badge: 'Atendimento 24/7',
    roleKeys: [
      'appointment',
      'patient_administration',
      'medical_documentation_assistant',
      'clinic_inventory',
      'healthcare_compliance'
    ],
    suggestedRoutines: []
  },
  {
    id: 'pack_logistica_comercio',
    name: 'Importação, Logística & Retalho',
    shortName: 'Logística & Retalho',
    sector: 'Comércio Internacional, Armazéns e Lojas',
    description: 'Equipa para importação, documentação aduaneira, custo posto em armazém (landed cost), logística, gestão de stock e desempenho de lojas.',
    idealFor: 'Importadoras, distribuidoras, transitários e cadeias de retalho.',
    estimatedMonthlyHoursSaved: 190,
    recommendedTier: 'CRESCIMENTO',
    accentColor: '#ec4899',
    badge: 'Operações',
    roleKeys: [
      'import',
      'customs_documentation',
      'logistics',
      'warehouse',
      'store_performance',
      'landed_cost'
    ],
    suggestedRoutines: []
  }
];

export const ANGOLA_CPLP_KNOWLEDGE_PACK: AngolaKnowledgeSeedDoc[] = [
  {
    sourceRef: 'PACK_AO_IVA_SAFT_2026',
    title: 'Regime de IVA (14%) e Ficheiro SAF-T (AO) — DP 312/18',
    category: 'Fiscalidade / AGT',
    scope: 'Global (Angola)',
    version: 'v2026.1',
    effectiveDate: '2026-01-01',
    jurisdiction: 'AO',
    content: [
      'ENQUADRAMENTO OPERACIONAL — IVA E SAF-T (AO) (Referência Normativa de Trabalho):',
      '1. Taxa geral de IVA em Angola: 14% (Regime Geral). Verificar sempre excepções sectoriais vigentes (bens da cesta básica, regime simplificado e regime de exclusão).',
      '2. Ficheiro SAF-T (AO) — Decreto Presidencial n.º 312/18: estrutura XML obrigatória para comunicação electrónica de facturação e contabilidade junto da AGT.',
      '3. Controlos essenciais antes da submissão:',
      '   - Validação de NIF do emitente e do adquirente (9 a 10/14 dígitos conforme tipo de entidade).',
      '   - Sequência numérica sem saltos nas séries de facturação (FT, FR, NC, ND).',
      '   - Coerência aritmética: Base Tributável × Taxa = Imposto; Total Líquido + IVA = Total Bruto.',
      '   - Reconciliação entre vendas contabilizadas no PGC e totais do ficheiro SAF-T.',
      '4. Prazo operacional de preparação: fechar conferência até dia 10 do mês seguinte; aprovação humana obrigatória (HITL) antes de qualquer submissão externa.'
    ].join('\n')
  },
  {
    sourceRef: 'PACK_AO_IRT_INSS_2026',
    title: 'Tabela de IRT e Segurança Social (INSS 3% Trabalhador + 8% Entidade)',
    category: 'Folha Salarial / INSS',
    scope: 'Global (Angola)',
    version: 'v2026.1',
    effectiveDate: '2026-01-01',
    jurisdiction: 'AO',
    content: [
      'ENQUADRAMENTO OPERACIONAL — IRT E SEGURANÇA SOCIAL (INSS ANGOLA):',
      '1. Contribuição obrigatória para a Segurança Social (INSS):',
      '   - Quota do Trabalhador: 3% sobre a remuneração ilíquida sujeita.',
      '   - Quota da Entidade Empregadora: 8% sobre a remuneração ilíquida sujeita.',
      '   - Total a entregar: 11% até ao dia 10 do mês seguinte.',
      '2. IRT (Imposto sobre os Rendimentos do Trabalho — Grupo A):',
      '   - Base de incidência: remuneração bruta menos contribuição INSS do trabalhador (3%) e parcelas isentas previstas em lei.',
      '   - Aplicação dos escalões progressivos em vigor e parcela a abater.',
      '3. Conferência obrigatória antes de pagamento:',
      '   - Validar mapas de horas extras, subsídios sujeitos/isentos e trabalhadores admitidos/demitidos no mês.',
      '   - Emitir folha de liquidação consolidada para aprovação da Direcção/RH (HITL).'
    ].join('\n')
  },
  {
    sourceRef: 'PACK_AO_LGT_2026',
    title: 'Lei Geral do Trabalho (Angola) — Contratos, Férias e Cessação',
    category: 'Jurídico & RH',
    scope: 'Global (Angola)',
    version: 'v2026.1',
    effectiveDate: '2026-01-01',
    jurisdiction: 'AO',
    content: [
      'ENQUADRAMENTO OPERACIONAL — LEI GERAL DO TRABALHO (ANGOLA):',
      '1. Tipologia contratual: contratos por tempo indeterminado e contratos por tempo determinado (motivados conforme lei aplicável).',
      '2. Elementos obrigatórios do contrato: identificação das partes, categoria/função, local e horário de trabalho, retribuição base, subsídios e período experimental.',
      '3. Gestão de férias e assiduidade: registo formal de gozo de férias, faltas justificadas/injustificadas e compensação de trabalho suplementar.',
      '4. Cessação de contrato: requer verificação documental, pré-aviso aplicável, apuramento de créditos laborais e revisão jurídica humana antes de emissão final.'
    ].join('\n')
  },
  {
    sourceRef: 'PACK_AO_SNCP_2026',
    title: 'Contratação Pública (SNCP) e Boas Práticas de Procurement',
    category: 'Procurement & Compliance',
    scope: 'Global (Angola)',
    version: 'v2026.1',
    effectiveDate: '2026-01-01',
    jurisdiction: 'AO',
    content: [
      'BOAS PRÁTICAS DE PROCUREMENT E CONTRATAÇÃO (SNCP / CORPORATIVO):',
      '1. Segregação de funções: quem solicita a compra não deve aprovar sozinho o pagamento nem validar a recepção.',
      '2. Comparação mínima: mínimo 3 cotações válidas para compras acima do limite interno, avaliando preço total (landed cost), prazo, garantia e idoneidade fiscal.',
      '3. Dossiê de evidência: caderno de encargos, pedidos de cotação (RFQ), quadro comparativo ponderado, parecer técnico e ordem de compra aprovada.',
      '4. Monitorização de fornecedores: confirmar situação tributária regularizada (AGT/INSS), validade de licenças e SLA de entrega.'
    ].join('\n')
  },
  {
    sourceRef: 'PACK_AO_HSE_OBRAS_2026',
    title: 'Normas HSE, Medições e Fiscalização de Obras Civis',
    category: 'Engenharia & HSE',
    scope: 'Global (Angola/CPLP)',
    version: 'v2026.1',
    effectiveDate: '2026-01-01',
    jurisdiction: 'AO/CPLP',
    content: [
      'GUIA TÉCNICO DE FISCALIZAÇÃO, MEDIÇÕES E SEGURANÇA EM OBRA (HSE):',
      '1. Mapa de Quantidades (BOQ) e Auto de Medição: comparar sempre quantidade contratada vs. executada acumulada vs. executada no período, validando desvios e aditamentos.',
      '2. Preços Unitários (CPU) e BDI: separar custos directos (materiais, mão-de-obra, equipamentos) de encargos indirectos, seguros, contingências e margem.',
      '3. Cronograma Físico-Financeiro (Curva S): confrontar avanço físico real com avanço previsto para detectar atrasos críticos.',
      '4. Segurança e Saúde no Trabalho (HSE): verificação de EPIs, permissão de trabalho em altura/escavação, sinalização, registo de incidentes e aprovações técnicas obrigatórias por engenheiro responsável.'
    ].join('\n')
  }
];

function sha256Hex(text: string): string {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

export async function listSectorPacksForTenant(tenantId: string) {
  const db = DatabaseDriver.getInstance();
  const registry = RolePackRegistry.getInstance();
  const instances = await db.findWhere(
    'company_instances',
    d => (!tenantId || !d.tenantId || d.tenantId === tenantId) && d.status !== 'REMOVED' && d.status !== 'INACTIVE'
  );
  const hiredRoleKeys = new Set(instances.map(i => String(i.data?.roleKey || '')).filter(Boolean));

  const packs = SECTOR_PACKS.map(pack => {
    const roles = pack.roleKeys
      .map(rk => registry.get(rk))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map(r => ({
        roleKey: r.role_key,
        displayName: r.display_name,
        department: r.department,
        riskLevel: r.risk.level,
        approvalPolicy: r.approval_policy,
        hired: hiredRoleKeys.has(r.role_key)
      }));
    const hiredCount = roles.filter(r => r.hired).length;
    return {
      ...pack,
      roles,
      totalRoles: roles.length,
      hiredCount,
      fullyActivated: roles.length > 0 && hiredCount === roles.length
    };
  });

  const knowledgeRows = await db.findWhere(
    'knowledge_sources',
    d => !tenantId || !d.tenantId || d.tenantId === tenantId
  );
  const existingRefs = new Set(knowledgeRows.map(r => String(r.data?.sourceRef || '')).filter(Boolean));
  const angolaDocsSeeded = ANGOLA_CPLP_KNOWLEDGE_PACK.filter(d => existingRefs.has(d.sourceRef)).length;

  return {
    count: packs.length,
    packs,
    angolaKnowledgePack: {
      totalDocs: ANGOLA_CPLP_KNOWLEDGE_PACK.length,
      seededDocs: angolaDocsSeeded,
      fullySeeded: angolaDocsSeeded === ANGOLA_CPLP_KNOWLEDGE_PACK.length
    }
  };
}

export async function seedAngolaKnowledgePack(tenantId: string, actor: string) {
  const db = DatabaseDriver.getInstance();
  const existingRows = await db.findWhere(
    'knowledge_sources',
    d => (!tenantId || !d.tenantId || d.tenantId === tenantId) && typeof d.sourceRef === 'string'
  );
  const existingRefs = new Set(existingRows.map(r => String(r.data?.sourceRef || '')));

  const created: Array<Record<string, any>> = [];
  const skipped: string[] = [];

  for (const doc of ANGOLA_CPLP_KNOWLEDGE_PACK) {
    if (existingRefs.has(doc.sourceRef)) {
      skipped.push(doc.sourceRef);
      continue;
    }
    const id = `kno_ao_${Date.now()}_${randomUUID().slice(0, 6)}`;
    const now = new Date().toISOString();
    const record = {
      id,
      tenantId,
      title: doc.title,
      category: doc.category,
      scope: doc.scope,
      content: doc.content,
      version: doc.version,
      effectiveDate: doc.effectiveDate,
      expiresAt: null,
      jurisdiction: doc.jurisdiction,
      sourceRef: doc.sourceRef,
      validityStatus: 'VIGENTE',
      status: 'Publicada',
      hash: sha256Hex(doc.content),
      createdBy: actor,
      createdAt: now
    };
    await db.insert('knowledge_sources', id, record);
    created.push(record);
  }

  if (created.length > 0) {
    await db.insert('audit_events', `audit_kno_ao_${Date.now()}`, {
      tenantId,
      eventType: 'ANGOLA_CPLP_KNOWLEDGE_PACK_SEEDED',
      createdCount: created.length,
      skippedCount: skipped.length,
      actor,
      timestamp: new Date().toISOString()
    });
  }

  return {
    totalInPack: ANGOLA_CPLP_KNOWLEDGE_PACK.length,
    createdCount: created.length,
    skippedCount: skipped.length,
    created
  };
}

export async function activateSectorPack(
  packId: string,
  options: { tenantId: string; companyId?: string; actor: string; seedKnowledge?: boolean }
) {
  const pack = SECTOR_PACKS.find(p => p.id === packId);
  if (!pack) {
    throw new Error(`Pacote sectorial '${packId}' não encontrado.`);
  }

  const db = DatabaseDriver.getInstance();
  const registry = RolePackRegistry.getInstance();

  let companyId = options.companyId;
  if (!companyId) {
    const companies = await db.findWhere(
      'companies',
      d => !options.tenantId || !d.tenantId || d.tenantId === options.tenantId
    );
    companyId = companies[0]?.id || `comp_${options.tenantId}`;
  }

  const existingInstances = await db.findWhere(
    'company_instances',
    d => (!options.tenantId || !d.tenantId || d.tenantId === options.tenantId) && d.status !== 'REMOVED'
  );
  const existingKeys = new Set(existingInstances.map(i => String(i.data?.roleKey || '')));

  const hired: Array<Record<string, any>> = [];
  const alreadyHired: string[] = [];

  for (const roleKey of pack.roleKeys) {
    const role = registry.get(roleKey);
    if (!role) continue;
    if (existingKeys.has(role.role_key)) {
      alreadyHired.push(role.role_key);
      continue;
    }
    const instanceId = `inst_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const record = {
      instanceId,
      companyId,
      tenantId: options.tenantId,
      catalogEmployeeId: role.id,
      roleKey: role.role_key,
      displayName: role.display_name,
      customName: null,
      department: role.department,
      departmentId: role.department,
      riskLevel: role.risk.level,
      approvalPolicy: role.approval_policy,
      supervisorId: options.actor,
      planId: `plan_${pack.recommendedTier.toLowerCase()}`,
      status: 'ACTIVE',
      activatedViaPack: pack.id,
      hiredBy: options.actor,
      hiredAt: new Date().toISOString()
    };
    await db.insert('company_instances', instanceId, record);
    hired.push(record);
  }

  let knowledgeResult = null;
  if (options.seedKnowledge !== false) {
    knowledgeResult = await seedAngolaKnowledgePack(options.tenantId, options.actor);
  }

  await db.insert('audit_events', `audit_pack_${pack.id}_${Date.now()}`, {
    tenantId: options.tenantId,
    companyId,
    packId: pack.id,
    hiredCount: hired.length,
    alreadyHiredCount: alreadyHired.length,
    actor: options.actor,
    eventType: 'SECTOR_PACK_ACTIVATED',
    timestamp: new Date().toISOString()
  });

  return {
    packId: pack.id,
    packName: pack.name,
    companyId,
    hiredCount: hired.length,
    alreadyHiredCount: alreadyHired.length,
    hired,
    alreadyHired,
    knowledgePack: knowledgeResult
  };
}

export async function seedCommercialDemoShowcase(options: { tenantId: string; actor: string }) {
  const db = DatabaseDriver.getInstance();
  const { tenantId, actor } = options;
  const now = new Date().toISOString();

  // 1. Ensure demo company exists
  const companyId = `comp_demo_${tenantId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20)}`;
  const existingComp = await db.findById('companies', companyId);
  if (!existingComp) {
    await db.insert('companies', companyId, {
      companyId,
      tenantId,
      lifecycleState: 'ACTIVE',
      identification: {
        legalName: 'Atlântico Construções & Comércio, Lda',
        tradeName: 'Atlântico Construções (Demo)',
        nif: '5410982341',
        legalForm: 'Lda'
      },
      location: {
        country: 'Angola',
        city: 'Luanda',
        address: 'Rua Rainha Ginga, n.º 128, Ingombota'
      },
      createdAt: now
    });
  }

  // 2. Ensure letterhead branding exists
  const existingBranding = await db.findById('company_branding', tenantId);
  if (!existingBranding) {
    await db.insert('company_branding', tenantId, {
      tenantId,
      companyName: 'Atlântico Construções & Comércio, Lda',
      nif: '5410982341',
      address: 'Rua Rainha Ginga, n.º 128, Ingombota',
      city: 'Luanda',
      country: 'Angola',
      phone: '+244 923 450 810',
      email: 'direccao@atlantico-demo.ao',
      website: 'www.atlantico-demo.ao',
      primaryColor: '#0f4c81',
      footerText: 'Documento executivo demonstrativo · Atlântico Construções & Comércio, Lda',
      updatedAt: now
    });
  }

  // 3. Activate PME pack + Angola/CPLP knowledge pack
  const packResult = await activateSectorPack('pack_pme_comercial', {
    tenantId,
    companyId,
    actor,
    seedKnowledge: true
  });

  // 4. Create 3 realistic completed deliverables with rich Markdown numerical tables
  const demoTasks = [
    {
      id: `demo_task_recon_${tenantId.slice(-6)}`,
      roleKey: 'bank_reconciliation',
      displayName: 'Reconciliação Bancária',
      customName: 'Ana Silva',
      department: 'Finance',
      title: 'Reconciliação Bancária Executiva — Dezembro 2026 (Demo)',
      instruction: 'Reconciliar saldos bancários das contas BAI, BFA e BIC e destacar divergências e acções correctivas.',
      output: [
        '## 1. Resumo Executivo',
        'A reconciliação bancária referente ao período de Dezembro 2026 abrangeu as 3 contas operacionais em AOA (BAI, BFA e BIC). O saldo global conciliado totaliza **48.950.000,00 AOA**, com duas pendências transitórias já identificadas e zero risco de fraude detectado.',
        '',
        '## 2. Mapa de Reconciliação por Conta Bancária',
        '| Banco / Conta | Saldo Extrato (AOA) | Saldo Contabilístico (AOA) | Diferença (AOA) |',
        '| --- | ---: | ---: | ---: |',
        '| BAI — Conta Corrente Principal | 24.500.000,00 | 24.150.000,00 | 350.000,00 |',
        '| BFA — Conta Tesouraria Obras | 16.200.000,00 | 16.200.000,00 | 0,00 |',
        '| BIC — Conta Operações & Folha | 8.250.000,00 | 8.400.000,00 | -150.000,00 |',
        '',
        '## 3. Análise de Divergências',
        '- **BAI (+350.000,00 AOA):** Transferência de cliente ainda não lançada no ERP (Ref. FT 2026/412).',
        '- **BIC (-150.000,00 AOA):** Comissões e impostos bancários trimestrais debitados no final do período.',
        '',
        '## 4. Plano de Acção Recomendado',
        '- Registar o recebimento de 350.000,00 AOA na conta 31.1 Clientes e baixar FT 2026/412.',
        '- Contabilizar encargos bancários de 150.000,00 AOA na classe 75 antes do fecho mensal.',
        '- Submeter aprovação humana (HITL) para fecho definitivo do período.'
      ].join('\n'),
      tokens: 1840,
      costUsd: 0.0046,
      latencyMs: 3920,
      executionMode: 'HYBRID_AI_AND_DETERMINISTIC',
      deterministicEngine: 'RECON_LEDGER_CHECK'
    },
    {
      id: `demo_task_boq_${tenantId.slice(-6)}`,
      roleKey: 'quantity_surveying',
      displayName: 'Orçamentação e Medições (BOQ)',
      customName: 'Eng. Carlos Mendes',
      department: 'Construction',
      title: 'Resumo Orçamental de Obra — Armazém Logístico Luanda (Demo)',
      instruction: 'Consolidar custos directos por capítulo construtivo e identificar as frentes de maior peso financeiro.',
      output: [
        '## 1. Enquadramento da Obra',
        'Estudo orçamental preliminar para execução de **Armazém Logístico de 1.200 m²** no Polo Industrial de Viana, Luanda. Os valores abaixo reflectem custos directos e indirectos estimados em AOA para suporte à direcção técnica.',
        '',
        '## 2. Mapa de Quantidades & Custos por Capítulo',
        '| Capítulo Construtivo | Orçamento Contratado (AOA) | Executado Acumulado (AOA) | Saldo (AOA) |',
        '| --- | ---: | ---: | ---: |',
        '| Fundações e Estrutura Metálica | 85.000.000,00 | 78.500.000,00 | 6.500.000,00 |',
        '| Cobertura e Vedação Industrial | 42.000.000,00 | 28.400.000,00 | 13.600.000,00 |',
        '| Pavimento Industrial em Betão | 31.500.000,00 | 12.000.000,00 | 19.500.000,00 |',
        '| Instalações Eléctricas e AVAC | 26.800.000,00 | 6.200.000,00 | 20.600.000,00 |',
        '| Acabamentos e Segurança HSE | 14.700.000,00 | 3.100.000,00 | 11.600.000,00 |',
        '',
        '## 3. Pontos de Atenção',
        '- O capítulo **Fundações e Estrutura Metálica** representa **42,5%** do orçamento global e atingiu 92,4% de execução.',
        '- Recomenda-se renegociação imediata do lote eléctrico antes da subida cambial de componentes.',
        '',
        '## 4. Próximos Passos',
        '- Emitir Auto de Medição #04 e validar com a Fiscalização.',
        '- Confirmar inspecção HSE de trabalhos em altura antes da montagem final da cobertura.'
      ].join('\n'),
      tokens: 2150,
      costUsd: 0.0054,
      latencyMs: 4410,
      executionMode: 'DETERMINISTIC_VERIFIED',
      deterministicEngine: 'ENGINEERING_BOQ'
    },
    {
      id: `demo_task_ceo_${tenantId.slice(-6)}`,
      roleKey: 'ceo_assistant',
      displayName: 'Assistente Executivo do CEO',
      customName: 'Sofia Duarte',
      department: 'Strategy',
      title: 'Briefing Executivo Semanal da Direcção (Demo)',
      instruction: 'Preparar síntese semanal de facturação, cobranças e prioridades comerciais da semana.',
      output: [
        '## 1. Síntese Executiva',
        'A semana encerrou com desempenho comercial positivo: **+18%** em propostas adjudicadas face ao mês anterior. A liquidez operacional cobre **4,2 meses** de custos fixos.',
        '',
        '## 2. Desempenho Comercial por Área',
        '| Área de Negócio | Meta Semanal (AOA) | Realizado (AOA) | Desvio (AOA) |',
        '| --- | ---: | ---: | ---: |',
        '| Obras e Empreitadas | 18.000.000,00 | 21.400.000,00 | 3.400.000,00 |',
        '| Fornecimento de Materiais | 9.500.000,00 | 8.900.000,00 | -600.000,00 |',
        '| Contratos de Manutenção | 4.500.000,00 | 5.200.000,00 | 700.000,00 |',
        '',
        '## 3. Prioridades da Próxima Semana',
        '- Concluir cobrança das 2 facturas vencidas acima de 15 dias (total: 4.100.000,00 AOA).',
        '- Rever minuta contratual do novo fornecedor de betão pronto com o Jurídico.',
        '- Aprovar mapa pré-declaração de IVA (14%) até quarta-feira.'
      ].join('\n'),
      tokens: 1620,
      costUsd: 0.0041,
      latencyMs: 3180,
      executionMode: 'AI_EXECUTIVE_SYNTHESIS',
      deterministicEngine: null
    }
  ];

  let createdTasks = 0;
  for (const t of demoTasks) {
    const existing = await db.findById('tasks', t.id);
    if (!existing) {
      await db.insert('tasks', t.id, {
        id: t.id,
        tenantId,
        roleKey: t.roleKey,
        displayName: t.displayName,
        customName: t.customName,
        department: t.department,
        title: t.title,
        instruction: t.instruction,
        output: t.output,
        status: 'COMPLETED',
        preferredOutputFormat: 'PDF',
        provider: 'GOOGLE_GEMINI',
        model: 'gemini-3.5-flash-lite',
        totalTokens: t.tokens,
        estimatedCostUsd: t.costUsd,
        latencyMs: t.latencyMs,
        isDemoShowcase: true,
        contextMetadata: {
          executionMode: t.executionMode,
          deterministicEngine: t.deterministicEngine,
          knowledgeSourcesUsed: [
            'Regime de IVA (14%) e Ficheiro SAF-T (AO) — DP 312/18',
            'Normas HSE, Medições e Fiscalização de Obras Civis'
          ],
          verificationNote: 'Dados demonstrativos pré-configurados com tabelas numéricas prontas para exportação PDF/Word/Excel e gráficos nativos.'
        },
        createdAt: now,
        completedAt: now,
        executedBy: actor
      });
      createdTasks++;
    }
  }

  return {
    companyId,
    companyName: 'Atlântico Construções & Comércio, Lda',
    packActivated: packResult.packId,
    hiredCount: packResult.hiredCount,
    knowledgeSeededCount: packResult.knowledgePack?.createdCount || 0,
    demoTasksCreated: createdTasks,
    primaryDemoTaskId: demoTasks[0].id,
    demoTaskIds: demoTasks.map(t => t.id)
  };
}
