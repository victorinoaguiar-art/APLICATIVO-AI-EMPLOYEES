import { KnowledgeRuleRef } from './profileSchema.js';

/**
 * Versioned professional knowledge catalog for Angola (AO) and cross-industry standards.
 * NEVER invent laws, articles, tax brackets, fines, or interest rates.
 * Dynamic rules (e.g., IRT progressive brackets, specific AGT fines/interest, exemptions)
 * are explicitly marked POR_CONFIRMAR / EXIGE_VALIDACAO_HUMANA.
 */
export const PROFESSIONAL_KNOWLEDGE_CATALOG: KnowledgeRuleRef[] = [
  {
    id: 'KR-AO-PGC-001',
    description: 'Plano Geral de Contabilidade (PGC Angola) — estrutura de contas, equilíbrio débito/crédito, demonstrações financeiras e regimes de inventário.',
    source: 'Decreto n.º 82/01 (Angola) — referenciado no repositório',
    documentRef: 'Decreto n.º 82/01',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Accounting',
    roleKey: null,
    publishedAt: '2001-11-16',
    effectiveDate: '2001-11-16',
    expiresAt: null,
    ruleType: 'REGRA_CONTABILISTICA',
    validationStatus: 'CONFIRMADA_REPOSITORIO',
    validatedBy: 'Revisão AE-01 (subcontas exigem plano da empresa)',
    version: '1.0.0'
  },
  {
    id: 'KR-AO-CIVA-001',
    description: 'Código do Imposto sobre o Valor Acrescentado (CIVA Angola) — taxa geral referenciada de 14%; isenções e regimes especiais devem ser confirmados face à legislação vigente.',
    source: 'Lei n.º 7/19 (CIVA Angola) — referenciado no repositório',
    documentRef: 'Lei n.º 7/19',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: null,
    publishedAt: '2019-04-24',
    effectiveDate: '2019-10-01',
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Validar alterações posteriores do OGE/AGT',
    version: '1.0.0'
  },
  {
    id: 'KR-AO-SAFT-001',
    description: 'Regime Jurídico da Submissão Electrónica dos Elementos Contabilísticos — ficheiro SAF-T (AO) e integridade documental.',
    source: 'Decreto Presidencial n.º 312/18',
    documentRef: 'DP n.º 312/18',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: null,
    publishedAt: '2018-12-21',
    effectiveDate: '2018-12-21',
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Confirmar prazos e versões XSD actuais na AGT',
    version: '1.0.0'
  },
  {
    id: 'KR-AO-INSS-001',
    description: 'Contribuições obrigatórias para a Segurança Social (INSS Angola) referenciadas no código: 3% trabalhador + 8% entidade empregadora = 11% sobre base sujeita.',
    source: 'Regime Jurídico da Protecção Social Obrigatória — referenciado em fiscalValidationService',
    documentRef: 'INSS AO (3% + 8%)',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: 'payroll_tax',
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Confirmar base sujeita de subsídios e prazos vigentes',
    version: '1.0.0'
  },
  {
    id: 'KR-AO-IRT-BRACKETS',
    description: 'Tabela progressiva do Imposto sobre os Rendimentos do Trabalho (IRT), escalões e isenções de subsídios — não presumir escalões sem confirmação do OGE/diploma vigente.',
    source: 'Código do IRT / OGE vigente (Angola)',
    documentRef: null,
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: 'payroll_tax',
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'POR_CONFIRMAR',
    validationStatus: 'POR_CONFIRMAR',
    validatedBy: null,
    version: '1.0.0'
  },
  {
    id: 'KR-AO-AGT-FINES',
    description: 'Cálculo exacto de multas tributárias e juros de mora AGT — não inventar percentagens; requer notificação oficial ou diploma actualizado validado por técnico fiscal.',
    source: 'Código Geral Tributário / Notificação AGT',
    documentRef: null,
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'POR_CONFIRMAR',
    validationStatus: 'POR_CONFIRMAR',
    validatedBy: null,
    version: '1.0.0'
  },
  {
    id: 'KR-AO-LGT-001',
    description: 'Lei Geral do Trabalho de Angola — contratos, férias, jornada, remunerações e cessação de vínculo.',
    source: 'Lei n.º 12/23 (LGT Angola)',
    documentRef: 'Lei n.º 12/23',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'HR',
    roleKey: null,
    publishedAt: '2023-12-27',
    effectiveDate: '2024-03-26',
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Revisão obrigatória por advogado laboral/RH habilitado',
    version: '1.0.0'
  },
  {
    id: 'KR-AO-APD-001',
    description: 'Protecção de Dados Pessoais em Angola (Agência de Protecção de Dados — APD) e confidencialidade documental.',
    source: 'Lei n.º 22/11 (Lei da Protecção de Dados Pessoais)',
    documentRef: 'Lei n.º 22/11',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Legal',
    roleKey: null,
    publishedAt: '2011-06-17',
    effectiveDate: '2011-06-17',
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Validar deliberações recentes da APD',
    version: '1.0.0'
  },
  {
    id: 'KR-AO-BNA-001',
    description: 'Directivas prudenciais, KYC/AML e operações cambiais supervisionadas pelo Banco Nacional de Angola (BNA).',
    source: 'Normativos BNA — referenciado no repositório',
    documentRef: 'BNA / AML-CFT',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: 'Banca',
    department: 'Banking & Financial Services',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'BOA_PRATICA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: null,
    version: '1.0.0'
  },
  {
    id: 'KR-AO-ARSEG-001',
    description: 'Supervisão do sector segurador e fundos de pensões em Angola (ARSEG).',
    source: 'Regulação ARSEG — referenciado no repositório',
    documentRef: 'ARSEG',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: 'Seguros',
    department: 'Insurance',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'BOA_PRATICA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: null,
    version: '1.0.0'
  },
  {
    id: 'KR-AO-SNCP-001',
    description: 'Contratação pública e concursos supervisionados pelo Serviço Nacional da Contratação Pública (SNCP).',
    source: 'Lei dos Contratos Públicos / SNCP (Angola)',
    documentRef: 'SNCP',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: 'Administração Pública',
    department: 'Public Administration',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'BOA_PRATICA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: null,
    version: '1.0.0'
  },
  {
    id: 'KR-AO-ANPG-001',
    description: 'Requisitos regulamentares e HSE aplicáveis ao sector petrolífero supervisionado pela ANPG.',
    source: 'Normativos ANPG / HSE',
    documentRef: 'ANPG',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: 'Petróleo e Gás',
    department: 'Oil & Gas',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'BOA_PRATICA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: null,
    version: '1.0.0'
  },
  {
    id: 'KR-STD-IIA-001',
    description: 'Normas Internacionais de Auditoria Interna (IIA), quadro COSO de controlo interno e segregação de funções.',
    source: 'IIA / COSO Framework',
    documentRef: 'IIA-IPPF / COSO',
    country: 'AO',
    jurisdiction: 'Internacional / Aplicável em Angola',
    sector: null,
    department: 'Audit',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'BOA_PRATICA',
    validationStatus: 'CONFIRMADA_REPOSITORIO',
    validatedBy: 'Padrão metodológico AE-01',
    version: '1.0.0'
  },
  {
    id: 'KR-STD-FIN-001',
    description: 'Aritmética financeira exacta em cêntimos AOA (sem ponto flutuante binário nos totais persistidos) e separação entre facto histórico e projecção.',
    source: 'Controlo Interno AE-01.1 / AE-01.3',
    documentRef: 'AE-FIN-EXACT',
    country: 'AO',
    jurisdiction: 'Plataforma',
    sector: null,
    department: 'Finance',
    roleKey: null,
    publishedAt: '2026-12-26',
    effectiveDate: '2026-12-26',
    expiresAt: null,
    ruleType: 'PROCEDIMENTO_INTERNO',
    validationStatus: 'CONFIRMADA',
    validatedBy: 'AE-01.1 / AE-01.3',
    version: '1.0.0'
  },
  {
    id: 'KR-STD-PMBOK-001',
    description: 'Boas práticas de gestão de projectos (WBS/EAP, caminho crítico, Curva S, indicadores SPI/CPI e matriz de riscos).',
    source: 'PMBOK / PRINCE2',
    documentRef: 'PMBOK-REF',
    country: 'AO',
    jurisdiction: 'Internacional / Aplicável em Angola',
    sector: null,
    department: 'Projects',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'BOA_PRATICA',
    validationStatus: 'CONFIRMADA_REPOSITORIO',
    validatedBy: 'Padrão metodológico',
    version: '1.0.0'
  },
  {
    id: 'KR-STD-PROC-001',
    description: 'Política de comparação mínima de 3 cotações em base comparável (preço + transporte + encargos + prazo + garantia + conformidade fiscal).',
    source: 'Procedimento Interno de Aprovisionamento',
    documentRef: 'AE-PROC-3Q',
    country: 'AO',
    jurisdiction: 'Plataforma',
    sector: null,
    department: 'Procurement',
    roleKey: null,
    publishedAt: '2026-12-26',
    effectiveDate: '2026-12-26',
    expiresAt: null,
    ruleType: 'PROCEDIMENTO_INTERNO',
    validationStatus: 'CONFIRMADA',
    validatedBy: 'AE-01.3',
    version: '1.0.0'
  },
  {
    id: 'KR-STD-SEC-001',
    description: 'Princípio fail-closed: nenhum perfil profissional pode elevar permissões, ignorar limites AOA, contornar aprovações HITL ou suspender isolamento multiempresa.',
    source: 'Arquitectura de Segurança AE-01.1 / AE-01.2',
    documentRef: 'AE-SEC-FAIL-CLOSED',
    country: 'AO',
    jurisdiction: 'Plataforma',
    sector: null,
    department: null,
    roleKey: null,
    publishedAt: '2026-12-26',
    effectiveDate: '2026-12-26',
    expiresAt: null,
    ruleType: 'PROCEDIMENTO_INTERNO',
    validationStatus: 'CONFIRMADA',
    validatedBy: 'AE-01.1 / AE-01.2.1',
    version: '1.0.0'
  },
  {
    id: 'KR-STD-SIM-001',
    description: 'Parâmetros de simulação sintética (Empresas Teste Alfa..Zeta e Empresa Teste Horizonte) — não representam dados reais de clientes nem taxas fiscais vinculativas.',
    source: 'Ambiente de Testes AE-01.3',
    documentRef: 'AE-SIM-DATA',
    country: 'AO',
    jurisdiction: 'Testes Isolados',
    sector: null,
    department: null,
    roleKey: null,
    publishedAt: '2026-12-26',
    effectiveDate: '2026-12-26',
    expiresAt: null,
    ruleType: 'PARAMETRO_SIMULACAO',
    validationStatus: 'CONFIRMADA',
    validatedBy: 'AE-01.3',
    version: '1.0.0'
  },
  // === Regras Jurisdicionais Adicionais de Angola (AE-C01 §6) ===
  {
    id: 'KR-AO-II-001',
    description: 'Imposto Industrial (Angola) — apuramento de matéria colectável, regime geral vs simplificado e liquidação anual sujeita a validação contabilística/fiscal.',
    source: 'Código do Imposto Industrial (Angola — Lei n.º 19/14 e alterações vigentes)',
    documentRef: 'Lei n.º 19/14',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: 'corporate_tax',
    publishedAt: '2014-10-22',
    effectiveDate: '2015-01-01',
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Confirmar taxa geral e alterações anuais do OGE antes de decisão definitiva',
    version: '1.1.0',
    needsReview: true,
    changeHistory: [{ version: '1.1.0', date: '2026-12-29', note: 'Registo versionado AE-C01 com gate obrigatório de revisão humana.' }]
  },
  {
    id: 'KR-AO-IS-001',
    description: 'Imposto do Selo (Angola) — incidência sobre contratos, recibos, operações financeiras e actos sujeitos à tabela anexa vigente.',
    source: 'Código do Imposto do Selo (Angola)',
    documentRef: 'Tabela Geral do Imposto do Selo',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Confirmar verbas e taxas aplicáveis na AGT',
    version: '1.0.0',
    needsReview: true,
    changeHistory: [{ version: '1.0.0', date: '2026-12-29', note: 'Incluído no catálogo jurisdicional AO (AE-C01).' }]
  },
  {
    id: 'KR-AO-RET-001',
    description: 'Retenções na fonte sobre prestações de serviços e rendimentos sujeitos em Angola — percentagens exactas e exclusões devem ser confirmadas no diploma/OGE vigente.',
    source: 'Código do Imposto Industrial / IRT (Angola)',
    documentRef: null,
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'POR_CONFIRMAR',
    validationStatus: 'POR_CONFIRMAR',
    validatedBy: null,
    version: '1.0.0',
    needsReview: true,
    changeHistory: [{ version: '1.0.0', date: '2026-12-29', note: 'Bloqueio de decisão definitiva até confirmação oficial.' }]
  },
  {
    id: 'KR-AO-REGIMES-001',
    description: 'Enquadramento nos regimes tributários do IVA (Geral, Simplificado e Exclusão) conforme volume de negócios e critérios AGT vigentes.',
    source: 'CIVA Angola (Lei n.º 7/19 e alterações)',
    documentRef: 'CIVA AO — Regimes',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: 'vat',
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Confirmar limiares monetários do OGE em vigor',
    version: '1.0.0',
    needsReview: true,
    changeHistory: [{ version: '1.0.0', date: '2026-12-29', note: 'Registo versionado AE-C01.' }]
  },
  {
    id: 'KR-AO-FACT-ELEC-001',
    description: 'Requisitos de facturação electrónica e utilização obrigatória de software certificado pela AGT com numeração sequencial e hash.',
    source: 'Regime Jurídico das Facturas e Documentos Equivalentes (Angola)',
    documentRef: 'AGT — Software Certificado',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Nunca emitir documentos fiscais definitivos fora de ERP certificado',
    version: '1.0.0',
    needsReview: true,
    changeHistory: [{ version: '1.0.0', date: '2026-12-29', note: 'Alinhado ao bloqueio 403 CERTIFIED_ERP_REQUIRED (M53).' }]
  },
  {
    id: 'KR-AO-CAL-FISCAL-001',
    description: 'Calendário fiscal angolano — obrigações mensais (IVA, IRT, INSS, retenções) e anuais (Imposto Industrial, relatórios) ajustadas a dias úteis e fuso Africa/Luanda.',
    source: 'Calendário Fiscal AGT / INSS (Angola)',
    documentRef: 'AGT-CAL-AO',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'Tax & Compliance',
    roleKey: null,
    publishedAt: null,
    effectiveDate: null,
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Confirmar prorrogações e feriados oficiais em Angola',
    version: '1.0.0',
    needsReview: true,
    changeHistory: [{ version: '1.0.0', date: '2026-12-29', note: 'Registo versionado AE-C01.' }]
  },
  {
    id: 'KR-AO-SUBSIDIOS-001',
    description: 'Férias anuais, subsídio de férias e subsídio de Natal em Angola — sujeitos às regras de proporcionalidade e incidência fiscal/INSS vigentes na LGT.',
    source: 'Lei n.º 12/23 (LGT Angola)',
    documentRef: 'LGT AO — Subsídios',
    country: 'AO',
    jurisdiction: 'Angola',
    sector: null,
    department: 'HR',
    roleKey: 'payroll_tax',
    publishedAt: '2023-12-27',
    effectiveDate: '2024-03-26',
    expiresAt: null,
    ruleType: 'REGRA_LEGAL_CONFIRMADA',
    validationStatus: 'EXIGE_VALIDACAO_HUMANA',
    validatedBy: 'Confirmar políticas internas e incidências de IRT/INSS com RH/contabilista',
    version: '1.0.0',
    needsReview: true,
    changeHistory: [{ version: '1.0.0', date: '2026-12-29', note: 'Registo versionado AE-C01.' }]
  }
];

export function getJurisdictionRules(countryCode: string): KnowledgeRuleRef[] {
  const cc = String(countryCode || 'AO').toUpperCase();
  return PROFESSIONAL_KNOWLEDGE_CATALOG.filter(r => r.country.toUpperCase() === cc);
}

export function canMakeDefinitiveDecisionWithRule(ruleId: string): {
  allowed: boolean;
  reason: string;
  rule: KnowledgeRuleRef | null;
} {
  const rule = PROFESSIONAL_KNOWLEDGE_CATALOG.find(r => r.id === ruleId) || null;
  if (!rule) {
    return {
      allowed: false,
      reason: `REGRA_DESCONHECIDA: A regra '${ruleId}' não existe no catálogo jurisdicional versionado.`,
      rule: null
    };
  }
  if (rule.validationStatus === 'POR_CONFIRMAR' || rule.validationStatus === 'EXPIRADA' || rule.validationStatus === 'REVOGADA') {
    return {
      allowed: false,
      reason: `DECISAO_DEFINITIVA_BLOQUEADA: A regra '${ruleId}' encontra-se em estado '${rule.validationStatus}' e requer fonte oficial confirmada.`,
      rule
    };
  }
  if (rule.validationStatus === 'EXIGE_VALIDACAO_HUMANA') {
    return {
      allowed: false,
      reason: `EXIGE_VALIDACAO_HUMANA: A regra '${ruleId}' exige revisão de profissional habilitado antes de decisão definitiva.`,
      rule
    };
  }
  return {
    allowed: true,
    reason: `Regra '${ruleId}' confirmada (${rule.version}).`,
    rule
  };
}

export function getKnowledgeRuleIdsForDepartment(department: string): string[] {
  const ids = new Set<string>(['KR-STD-SEC-001']);
  for (const r of PROFESSIONAL_KNOWLEDGE_CATALOG) {
    if (r.department === department) ids.add(r.id);
  }
  if (department === 'Finance' || department === 'Accounting' || department === 'Audit' || department === 'Procurement') {
    ids.add('KR-STD-FIN-001');
  }
  if (department === 'Accounting' || department === 'Tax & Compliance') {
    ids.add('KR-AO-PGC-001');
    ids.add('KR-AO-CIVA-001');
    ids.add('KR-AO-SAFT-001');
  }
  if (department === 'HR' || department === 'Workforce Management') {
    ids.add('KR-AO-LGT-001');
    ids.add('KR-AO-APD-001');
    ids.add('KR-AO-INSS-001');
  }
  if (department === 'Legal' || department === 'Healthcare Admin' || department === 'Customer Service' || department === 'Data & AI Operations') {
    ids.add('KR-AO-APD-001');
  }
  return Array.from(ids);
}
