import { randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: Este serviço requer PostgreSQL.');
  return pool;
}

// === §17 — 20 Pacotes Sectoriais Consolidados (sem duplicar os 500 funcionários) ===
export interface ConsolidatedSectorPackage {
  sectorKey: string;
  name: string;
  recommendedRoles: string[];
  coreProcedures: string[];
  keyDocuments: string[];
  kpis: string[];
  integrations: string[];
  regulatedObligations: string;
  risks: string[];
  approvalsRequired: string[];
  initialTraining: string[];
}

export const TWENTY_SECTOR_PACKAGES: ConsolidatedSectorPackage[] = [
  { sectorKey: 'gabinete_contabilidade', name: 'Gabinetes de contabilidade', recommendedRoles: ['bank_reconciliation', 'closing', 'vat', 'payroll_tax', 'accounting_review', 'management_reporting'], coreProcedures: ['Fecho mensal PGC', 'Reconciliação bancária'], keyDocuments: ['Balancete', 'Extractos', 'Facturas'], kpis: ['Prazo fecho', 'Divergências reconciliação'], integrations: ['primavera_v10', 'marvine_fiscal'], regulatedObligations: 'Supervisão de contabilista inscrito na OCPCA.', risks: ['Classificação incorrecta IVA'], approvalsRequired: ['Submissão AGT', 'Fecho definitivo'], initialTraining: ['PGCA Angola', 'IVA 14%'] },
  { sectorKey: 'consultoria_fiscal', name: 'Consultoria fiscal', recommendedRoles: ['vat', 'tax_compliance', 'corporate_tax', 'tax_dispute'], coreProcedures: ['Revisão fiscal preventiva', 'Validação SAF-T AO'], keyDocuments: ['SAF-T XML', 'Declarações AGT'], kpis: ['Contingências detectadas'], integrations: ['marvine_fiscal', 'primavera_v10'], regulatedObligations: 'Parecer final exige consultor fiscal habilitado.', risks: ['Multas fiscais'], approvalsRequired: ['Submissões fiscais'], initialTraining: ['Código Geral Tributário'] },
  { sectorKey: 'comercio_geral', name: 'Comércio geral', recommendedRoles: ['ceo_assistant', 'quotation', 'accounts_receivable', 'cash_flow', 'inventory_planner'], coreProcedures: ['Gestão de cotações', 'Cobrança activa'], keyDocuments: ['Facturas proforma', 'Recibos'], kpis: ['DSO', 'Margem bruta'], integrations: ['kwanzacontrol_erp', 'angola_banking_payments'], regulatedObligations: 'Facturação certificada AGT.', risks: ['Ruptura de tesouraria'], approvalsRequired: ['Descontos acima do limite'], initialTraining: ['Política comercial'] },
  { sectorKey: 'supermercados', name: 'Supermercados', recommendedRoles: ['inventory_planner', 'procurement_negotiation', 'shrinkage_analyst', 'cash_flow'], coreProcedures: ['Controlo de quebras', 'Reposição automática'], keyDocuments: ['Mapas stock', 'Guias remessa'], kpis: ['Quebra %', 'Rotatividade'], integrations: ['kwanzacontrol_erp', 'primavera_v10'], regulatedObligations: 'Controlo validade/higiene alimentar.', risks: ['Validades expiradas'], approvalsRequired: ['Encomendas alto valor'], initialTraining: ['Gestão perecíveis'] },
  { sectorKey: 'distribuicao_grossista', name: 'Distribuição grossista', recommendedRoles: ['logistics_coordinator', 'accounts_receivable', 'credit_risk', 'sales_ops'], coreProcedures: ['Roteamento de entregas', 'Limite de crédito'], keyDocuments: ['Guias transporte', 'Notas débito'], kpis: ['Inadimplência', 'OTIF'], integrations: ['kwanzacontrol_erp', 'angola_banking_payments'], regulatedObligations: 'Guias de circulação.', risks: ['Crédito malparado'], approvalsRequired: ['Aumento limite crédito'], initialTraining: ['Política cobranças'] },
  { sectorKey: 'construcao_civil', name: 'Construção civil', recommendedRoles: ['quantity_surveying', 'construction_cost', 'site_inspection', 'safety_inspection', 'contractor_monitoring'], coreProcedures: ['Medições BOQ', 'Fiscalização HSE'], keyDocuments: ['Mapa quantidades', 'Auto medição'], kpis: ['Desvio orçamental', 'Avanço físico'], integrations: ['m365_graph', 'primavera_v10'], regulatedObligations: 'Normas segurança em obra.', risks: ['Derrapagem custos'], approvalsRequired: ['Autos de medição', 'Adendas'], initialTraining: ['Orçamentação CPU'] },
  { sectorKey: 'transportes', name: 'Transportes', recommendedRoles: ['fleet_manager', 'route_optimizer', 'maintenance_scheduler', 'fuel_controller'], coreProcedures: ['Controlo combustível', 'Manutenção preventiva'], keyDocuments: ['Manifestos carga', 'Fichas viatura'], kpis: ['Custo/km', 'Disponibilidade frota'], integrations: ['kwanzacontrol_erp'], regulatedObligations: 'Inspecção técnica e seguros.', risks: ['Desvio combustível'], approvalsRequired: ['Reparações extraordinárias'], initialTraining: ['SOP frota'] },
  { sectorKey: 'agricultura', name: 'Agricultura', recommendedRoles: ['agronomy_planner', 'cost_accountant', 'procurement_negotiation', 'logistics_coordinator'], coreProcedures: ['Planeamento de campanhas', 'Custeio agrícola'], keyDocuments: ['Planos safra', 'Guias insumos'], kpis: ['Rendimento/ha', 'Custo por tonelada'], integrations: ['google_workspace', 'kwanzacontrol_erp'], regulatedObligations: 'Normas fitossanitárias.', risks: ['Perda pós-colheita'], approvalsRequired: ['Compra insumos'], initialTraining: ['Custeio safras'] },
  { sectorKey: 'hotelaria', name: 'Hotelaria', recommendedRoles: ['revenue_manager', 'guest_relations', 'housekeeping_coordinator', 'procurement_negotiation'], coreProcedures: ['Gestão ocupação', 'Reconciliação diária caixa'], keyDocuments: ['Mapa ocupação', 'Relatório night audit'], kpis: ['RevPAR', 'Taxa ocupação'], integrations: ['google_workspace', 'angola_banking_payments'], regulatedObligations: 'Registo hóspedes.', risks: ['Overbooking'], approvalsRequired: ['Reembolsos'], initialTraining: ['Atendimento premium'] },
  { sectorKey: 'restauracao', name: 'Restauração', recommendedRoles: ['menu_costing', 'inventory_planner', 'cash_flow', 'hr_employee'], coreProcedures: ['Ficha técnica prato', 'Controlo desperdício'], keyDocuments: ['Inventário diário', 'Fecho caixa'], kpis: ['Food cost %', 'Ticket médio'], integrations: ['kwanzacontrol_erp'], regulatedObligations: 'Higiene alimentar.', risks: ['Desperdício cozinha'], approvalsRequired: ['Compras urgentes'], initialTraining: ['Segurança alimentar'] },
  { sectorKey: 'farmacias', name: 'Farmácias', recommendedRoles: ['inventory_planner', 'regulatory_compliance', 'procurement_negotiation', 'cash_flow'], coreProcedures: ['Controlo lotes/validades', 'Encomendas controladas'], keyDocuments: ['Mapa lotes', 'Registo entradas'], kpis: ['Ruptura essenciais', 'Expirados'], integrations: ['pharmaprime', 'kwanzacontrol_erp'], regulatedObligations: 'Supervisão farmacêutica obrigatória (ARMED).', risks: ['Dispensa inválida'], approvalsRequired: ['Produtos sujeitos a receita'], initialTraining: ['Compliance farmacêutico'] },
  { sectorKey: 'clinicas', name: 'Clínicas', recommendedRoles: ['patient_scheduling', 'billing_claims', 'medical_records_admin', 'hr_employee'], coreProcedures: ['Agendamento triado', 'Facturação seguradoras'], keyDocuments: ['Guias seguro', 'Mapas facturação'], kpis: ['No-show %', 'Glosas'], integrations: ['google_workspace', 'angola_banking_payments'], regulatedObligations: 'Protecção estrita dados de saúde (Lei n.º 22/11); sem diagnóstico autónomo.', risks: ['Exposição clínica'], approvalsRequired: ['Partilha externa dados'], initialTraining: ['Privacidade clínica'] },
  { sectorKey: 'instituicoes_ensino', name: 'Instituições de ensino', recommendedRoles: ['admissions_coordinator', 'tuition_collections', 'academic_secretary', 'hr_employee'], coreProcedures: ['Gestão matrículas', 'Cobrança propinas'], keyDocuments: ['Propinas', 'Pautas'], kpis: ['Retenção alunos', 'Propinas vencidas'], integrations: ['m365_graph', 'angola_banking_payments'], regulatedObligations: 'Normas MED e privacidade de menores.', risks: ['Erro pautas'], approvalsRequired: ['Emissão certificados'], initialTraining: ['Regulamento interno'] },
  { sectorKey: 'saloes_beleza', name: 'Salões de beleza', recommendedRoles: ['booking_assistant', 'customer_retention', 'inventory_planner', 'cash_flow'], coreProcedures: ['Agenda inteligente', 'Comissões profissionais'], keyDocuments: ['Mapa comissões', 'Caixa diário'], kpis: ['Ocupação cadeiras', 'Retorno clientes'], integrations: ['bella360', 'socialflow'], regulatedObligations: 'Higiene e segurança.', risks: ['Faltas sem aviso'], approvalsRequired: ['Descontos VIP'], initialTraining: ['Pós-venda'] },
  { sectorKey: 'prestacao_servicos', name: 'Prestação de serviços', recommendedRoles: ['ceo_assistant', 'proposal_writer', 'project_coordinator', 'accounts_receivable'], coreProcedures: ['Elaboração propostas', 'Controlo horas/SLA'], keyDocuments: ['Propostas', 'Contratos SLA'], kpis: ['Taxa conversão', 'Margem projecto'], integrations: ['google_workspace', 'm365_graph'], regulatedObligations: 'Retenção na fonte aplicável.', risks: ['Scope creep'], approvalsRequired: ['Assinatura contratos'], initialTraining: ['Gestão SLA'] },
  { sectorKey: 'escritorios_juridicos', name: 'Escritórios jurídicos', recommendedRoles: ['contract_review', 'legal_research', 'compliance_officer', 'billing_claims'], coreProcedures: ['Revisão contratual', 'Prazos processuais'], keyDocuments: ['Minutas', 'Matriz riscos'], kpis: ['Prazos cumpridos'], integrations: ['m365_graph', 'google_workspace'], regulatedObligations: 'Validação obrigatória por advogado inscrito na OAA.', risks: ['Perda prazo judicial'], approvalsRequired: ['Envio pareceres externos'], initialTraining: ['Legislação Angola'] },
  { sectorKey: 'empresas_industriais', name: 'Empresas industriais', recommendedRoles: ['production_planner', 'quality_assurance', 'maintenance_scheduler', 'cost_accountant'], coreProcedures: ['Ordens produção', 'Custeio industrial'], keyDocuments: ['OP', 'Relatório qualidade'], kpis: ['OEE', 'Refugo %'], integrations: ['primavera_v10', 'kwanzacontrol_erp'], regulatedObligations: 'Normas ambientais e HSE.', risks: ['Paragem não planeada'], approvalsRequired: ['Ajuste inventário'], initialTraining: ['Controlo qualidade'] },
  { sectorKey: 'gestao_imobiliaria', name: 'Gestão imobiliária', recommendedRoles: ['lease_admin', 'rent_collections', 'maintenance_scheduler', 'contract_review'], coreProcedures: ['Cobrança rendas', 'Renovação contratos'], keyDocuments: ['Contratos arrendamento', 'Recibos renda'], kpis: ['Taxa vacância', 'Inadimplência'], integrations: ['m365_graph', 'angola_banking_payments'], regulatedObligations: 'Imposto Predial.', risks: ['Atraso rendas'], approvalsRequired: ['Rescisões contratuais'], initialTraining: ['Gestão patrimonial'] },
  { sectorKey: 'empresas_tecnologicas', name: 'Empresas tecnológicas', recommendedRoles: ['product_manager', 'devops_analyst', 'customer_success', 'security_analyst'], coreProcedures: ['Triagem incidentes', 'Gestão releases'], keyDocuments: ['Runbooks', 'PRDs'], kpis: ['Uptime', 'Churn'], integrations: ['google_workspace', 'socialflow'], regulatedObligations: 'Segurança e protecção de dados.', risks: ['Downtime'], approvalsRequired: ['Deploy produção'], initialTraining: ['Governança DevOps'] },
  { sectorKey: 'organizacoes_sem_fins_lucrativos', name: 'Organizações sem fins lucrativos', recommendedRoles: ['grant_accountant', 'compliance_officer', 'donor_relations', 'management_reporting'], coreProcedures: ['Prestação contas doadores', 'Controlo orçamental por projecto'], keyDocuments: ['Relatório aplicação fundos'], kpis: ['Execução orçamental %'], integrations: ['google_workspace', 'marvine_fiscal'], regulatedObligations: 'Transparência exigida por doadores e reguladores.', risks: ['Desvio rubrica'], approvalsRequired: ['Realocação fundos'], initialTraining: ['Auditoria projectos'] }
];

// === M60 — Criar a Minha Empresa Digital ===
export async function createDigitalCompanyBlueprint(params: {
  tenantId: string;
  companyName: string;
  country?: string;
  sectorKey: string;
  activity: string;
  sizeTier: string;
  employeesCount: number;
  annualTurnoverCentimos: number;
  selectedTier: 'ESSENCIAL' | 'PROFISSIONAL' | 'EMPRESARIAL';
  intake?: Record<string, unknown>;
  customRoles?: string[];
  actor: string;
}) {
  const pkg = TWENTY_SECTOR_PACKAGES.find(p => p.sectorKey === params.sectorKey) || TWENTY_SECTOR_PACKAGES[0];
  const baseRoles = pkg.recommendedRoles;
  const tiersComparison = {
    ESSENCIAL: {
      roles: baseRoles.slice(0, 3),
      autonomyDefault: 'L1',
      estimatedMonthlyCentimos: 7500000,
      implementationWeeks: 1
    },
    PROFISSIONAL: {
      roles: baseRoles,
      autonomyDefault: 'L1',
      estimatedMonthlyCentimos: 18500000,
      implementationWeeks: 2
    },
    EMPRESARIAL: {
      roles: [...new Set([...baseRoles, 'ceo_assistant', 'internal_audit', 'security_analyst', 'management_reporting'])],
      autonomyDefault: 'L2',
      estimatedMonthlyCentimos: 42000000,
      implementationWeeks: 4
    }
  };
  const chosenRoles = params.customRoles && params.customRoles.length > 0
    ? params.customRoles
    : tiersComparison[params.selectedTier].roles;

  const pool = getPool();
  const id = `dcb_${randomUUID().slice(0, 12)}`;
  const ins = await pool.query(
    `INSERT INTO digital_company_blueprints_rel
      (id, tenant_id, company_name, country, sector_key, activity, size_tier, employees_count, annual_turnover_centimos,
       selected_tier, intake_json, tiers_comparison_json, selected_roles_json, auto_purchased_paid_services, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,FALSE,'DRAFT',$14) RETURNING *`,
    [
      id, params.tenantId, params.companyName, params.country || 'Angola', pkg.sectorKey,
      params.activity, params.sizeTier, params.employeesCount, String(Math.round(params.annualTurnoverCentimos || 0)),
      params.selectedTier, JSON.stringify({ ...(params.intake || {}), recommendedIntegrations: pkg.integrations, initialTraining: pkg.initialTraining }),
      JSON.stringify(tiersComparison), JSON.stringify(chosenRoles), params.actor
    ]
  );
  return { blueprint: ins.rows[0], sectorPackage: pkg, tiersComparison };
}

export async function confirmDigitalCompanyBlueprint(params: {
  tenantId: string;
  blueprintId: string;
  actor: string;
}) {
  const pool = getPool();
  const cur = await pool.query(`SELECT * FROM digital_company_blueprints_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.blueprintId]);
  if (cur.rows.length === 0) throw Object.assign(new Error('BLUEPRINT_NOT_FOUND'), { statusCode: 404 });
  const bp = cur.rows[0];
  if (bp.status === 'CONFIRMED_CREATED') return { blueprint: bp, alreadyConfirmed: true };

  const roles = (bp.selected_roles_json || []) as string[];
  const createdEntities = {
    orgUnits: [`Direcção Geral — ${bp.company_name}`, `Sector: ${bp.sector_key}`],
    employeesCount: roles.length,
    roles,
    recurringTasksSeeded: roles.slice(0, 3).map(r => `Rotina semanal — ${r}`),
    initialPolicies: ['AP.HUMAN_REQUIRED para R4/R5', 'Limite financeiro em AOA', 'FORCE RLS activo'],
    trainingPlan: `Plano inicial (${bp.sector_key})`,
    paidServicesPurchased: false
  };
  const upd = await pool.query(
    `UPDATE digital_company_blueprints_rel SET status = 'CONFIRMED_CREATED', created_entities_json = $1::jsonb, updated_at = NOW()
     WHERE id = $2 RETURNING *`,
    [JSON.stringify(createdEntities), bp.id]
  );
  return { blueprint: upd.rows[0], createdEntities, alreadyConfirmed: false };
}

export async function listDigitalCompanyBlueprints(tenantId: string) {
  const pool = getPool();
  const res = await pool.query(`SELECT * FROM digital_company_blueprints_rel WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`, [tenantId]);
  return res.rows;
}

// === §18 / §19 — Planos, Subscrições & Indicadores Comerciais ===
export async function listCommercialPlans(tenantId: string) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT * FROM commercial_plans_rel WHERE tenant_id = '__PLATFORM__' OR tenant_id = $1 ORDER BY base_price_centimos ASC`,
    [tenantId]
  );
  return res.rows;
}

export async function upsertTenantSubscription(params: {
  tenantId: string;
  planCode: string;
  status: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';
  creditsBalance?: number;
  hiredEmployeesCount?: number;
  monthlyFeeCentimos?: number;
  dataProvenance?: 'REAL_DB' | 'SIMULATION' | 'PROJECTION';
  actor: string;
}) {
  const pool = getPool();
  const id = `sub_${params.tenantId.slice(0, 16)}`;
  const histEntry = { event: params.status, planCode: params.planCode, by: params.actor, at: new Date().toISOString() };
  const res = await pool.query(
    `INSERT INTO tenant_subscriptions_rel
      (id, tenant_id, plan_code, status, credits_balance, hired_employees_count, monthly_fee_centimos, currency, data_provenance, history_json, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'AOA',$8,$9::jsonb,$10)
     ON CONFLICT (tenant_id) DO UPDATE SET
       plan_code = EXCLUDED.plan_code,
       status = EXCLUDED.status,
       credits_balance = EXCLUDED.credits_balance,
       hired_employees_count = EXCLUDED.hired_employees_count,
       monthly_fee_centimos = EXCLUDED.monthly_fee_centimos,
       data_provenance = EXCLUDED.data_provenance,
       history_json = tenant_subscriptions_rel.history_json || EXCLUDED.history_json,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING *`,
    [
      id, params.tenantId, params.planCode, params.status,
      String(params.creditsBalance ?? 200000), params.hiredEmployeesCount ?? 6,
      String(params.monthlyFeeCentimos ?? 18500000), params.dataProvenance || 'REAL_DB',
      JSON.stringify([histEntry]), params.actor
    ]
  );
  return res.rows[0];
}

export async function getCommercialMetricsAndProjections(params: {
  tenantId: string;
  avgArpuKz?: number;
  infraPerCompanyKz?: number;
  aiPerCompanyKz?: number;
  voicePerCompanyKz?: number;
  storagePerCompanyKz?: number;
  supportPerCompanyKz?: number;
  monthlyChurnPct?: number;
  cacKz?: number;
}) {
  const pool = getPool();
  const subRes = await pool.query(`SELECT * FROM tenant_subscriptions_rel WHERE tenant_id = $1`, [params.tenantId]);
  const realSubscription = subRes.rows[0] || null;
  const realMrrKz = realSubscription && realSubscription.status === 'ACTIVE' && realSubscription.data_provenance === 'REAL_DB'
    ? Number(realSubscription.monthly_fee_centimos) / 100
    : 0;

  // Editable parameters (clearly flagged as PROJECTION/SIMULATION, NEVER presented as real revenue!)
  const arpu = Number(params.avgArpuKz ?? 185000);
  const aiCost = Number(params.aiPerCompanyKz ?? 18000);
  const voiceCost = Number(params.voicePerCompanyKz ?? 4500);
  const infraCost = Number(params.infraPerCompanyKz ?? 12000);
  const storageCost = Number(params.storagePerCompanyKz ?? 3500);
  const supportCost = Number(params.supportPerCompanyKz ?? 15000);
  const churnPct = Number(params.monthlyChurnPct ?? 3.5);
  const cac = Number(params.cacKz ?? 120000);
  const totalUnitCost = aiCost + voiceCost + infraCost + storageCost + supportCost;
  const contributionMargin = arpu - totalUnitCost;
  const grossMarginPct = arpu > 0 ? Number(((contributionMargin / arpu) * 100).toFixed(2)) : null;
  const ltvKz = churnPct > 0 ? Math.round(contributionMargin / (churnPct / 100)) : null;
  const grrPct = Number((100 - churnPct).toFixed(2));
  const nrrPct = Number((100 - churnPct + 6.0).toFixed(2));

  const scales = [10, 50, 100, 250, 500, 1000, 5000];
  const projections = scales.map(companies => ({
    companies,
    dataProvenance: 'PROJECTION' as const,
    mrrKz: companies * arpu,
    arrKz: companies * arpu * 12,
    monthlyAiCostKz: companies * aiCost,
    monthlyVoiceCostKz: companies * voiceCost,
    monthlyInfraCostKz: companies * infraCost,
    monthlyStorageCostKz: companies * storageCost,
    monthlySupportCostKz: companies * supportCost,
    totalMonthlyCostKz: companies * totalUnitCost,
    monthlyContributionMarginKz: companies * contributionMargin,
    grossMarginPct
  }));

  return {
    currency: 'AOA',
    realDbSnapshot: {
      dataProvenance: 'REAL_DB',
      activePaidMrrKz: realMrrKz,
      activePaidArrKz: realMrrKz * 12,
      subscription: realSubscription,
      note: 'Receita real registada apenas a partir de subscrições ACTIVE reais em PostgreSQL (não mistura simulações).'
    },
    editableAssumptions: {
      dataProvenance: 'SIMULATION',
      avgArpuKz: arpu,
      aiPerCompanyKz: aiCost,
      voicePerCompanyKz: voiceCost,
      infraPerCompanyKz: infraCost,
      storagePerCompanyKz: storageCost,
      supportPerCompanyKz: supportCost,
      monthlyChurnPct: churnPct,
      cacKz: cac,
      ltvKz,
      grrPct,
      nrrPct,
      grossMarginPct,
      contributionMarginPerCompanyKz: contributionMargin,
      note: 'Preços e custos são parâmetros editáveis de simulação; não constituem preços comerciais finais aprovados.'
    },
    projections
  };
}
