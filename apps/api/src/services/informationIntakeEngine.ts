import { randomUUID } from 'node:crypto';
import { getStructuredProfile } from '@ai-employee/rolepack';

export type IntakeNecessity = 'OBRIGATORIA' | 'OPCIONAL';
export type IntakeFieldState = 'DISPONIVEL' | 'EM_FALTA' | 'CONTRADITORIA' | 'EXPIRADA' | 'POR_CONFIRMAR';

export interface ClassifiedIntakeItem {
  field: string;
  necessity: IntakeNecessity;
  state: IntakeFieldState;
  detectedValue: string | null;
  source: string | null;
  note: string;
}

export interface IntakeEvaluationResult {
  id: string;
  roleKey: string;
  procedureId: string | null;
  status: 'COMPLETO' | 'AGUARDA_INFORMACAO' | 'CONTRADITORIO' | 'PARCIAL_EM_CURSO';
  classifiedInputs: ClassifiedIntakeItem[];
  missingMandatory: string[];
  contradictoryFields: string[];
  pendingConfirmationFields: string[];
  groupedQuestionsPt: string[];
  executablePartialTasks: string[];
  canExecuteFully: boolean;
  userMessagePt: string;
  evaluatedAt: string;
}

export interface EvaluateIntakeInput {
  roleKey: string;
  procedureId?: string | null;
  instruction: string;
  structuredData?: Record<string, unknown> | null;
  attachments?: Array<{ name: string; content?: string; summary?: string }> | null;
  conversationHistory?: Array<{ role: string; content: string }> | null;
  companyConfig?: { name?: string; nif?: string; currency?: string; fiscalRegime?: string } | null;
}

function normalize(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const FIELD_KEYWORDS: Array<{ match: RegExp; keys: string[]; regex?: RegExp }> = [
  { match: /empresa|identificacao da empresa/i, keys: ['company', 'empresa', 'tenant'], regex: /empresa\s+[\wÀ-ÿ]+/i },
  { match: /periodo|mes|trimestre|ano|data de corte/i, keys: ['period', 'periodo', 'referencePeriod', 'cutoffDate'], regex: /\b(20\d{2}-\d{2}|20\d{2}|janeiro|fevereiro|marco|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|t[1-4])\b/i },
  { match: /plano de contas/i, keys: ['chartOfAccounts', 'planoContas'], regex: /plano de contas|pgc/i },
  { match: /saldos? iniciais?/i, keys: ['openingBalances', 'saldosIniciais'], regex: /saldo\s+inicial/i },
  { match: /movimentos|documentos|facturas|lista de documentos/i, keys: ['documents', 'movements', 'invoices', 'documentos', 'facturas'], regex: /factura|ft\s|documento|movimento|extracto/i },
  { match: /nif/i, keys: ['nif', 'taxId'], regex: /\bnif\b/i },
  { match: /regime fiscal|regime iva/i, keys: ['fiscalRegime', 'regimeFiscal'], regex: /regime\s+(geral|simplificado|exclusao|exclusão)/i },
  { match: /irt|tabela irt/i, keys: ['irtBracketsConfirmed', 'tabelaIrt'], regex: /tabela\s+irt\s+confirmada/i },
  { match: /salario base|remuneracao/i, keys: ['baseSalary', 'salarioBase', 'employees'], regex: /sal[aá]rio\s+base|\d[\d\s.,]*\s*kz/i },
  { match: /saldo.*livro|livro bancario/i, keys: ['bookBalance', 'saldoLivro'], regex: /livro\s*[:=-]?\s*[\d\s.,]+/i },
  { match: /saldo.*extracto|extracto bancario/i, keys: ['bankStatementBalance', 'saldoExtracto'], regex: /extracto\s*[:=-]?\s*[\d\s.,]+/i },
  { match: /cotac|fornecedor|preco/i, keys: ['quotes', 'cotacoes', 'suppliers'], regex: /fornecedor|cota[cç][aã]o|proposta/i },
  { match: /stock|existencia|sku/i, keys: ['openingStock', 'existenciaInicial', 'items', 'sku'], regex: /exist[eê]ncia|stock|unidades|\bsku\b/i },
  { match: /volume de negocios|receita/i, keys: ['revenue', 'receita', 'volumeNegocios'], regex: /volume de neg[oó]cios|receita|factura[cç][aã]o/i },
  { match: /custo.*variav|custo.*fixo|estrutura de custos/i, keys: ['variableCosts', 'fixedCosts', 'custosVariaveis', 'custosFixos'], regex: /custos?\s+(vari[aá]ve|fixo)/i },
  { match: /moeda|aoa|kz/i, keys: ['currency', 'moeda'], regex: /\b(aoa|kz|usd|eur)\b/i },
  { match: /contrato|minuta/i, keys: ['contractText', 'contrato'], regex: /contrato|minuta|cl[aá]usula/i },
  { match: /orcamento/i, keys: ['budget', 'orcamento'], regex: /or[cç]amento/i },
  { match: /pauta|topico|notas/i, keys: ['agenda', 'pauta', 'notes', 'decisoes'], regex: /pauta|acta|reuni[aã]o|decis[aã]o/i }
];

function detectContradictions(text: string): string[] {
  const contradictions: string[] = [];
  const lower = normalize(text);

  // Detect explicit conflicting monetary values assigned to the same label (e.g., "total 100 000 Kz ... total 150 000 Kz")
  const totalMatches = Array.from(text.matchAll(/(?:total|saldo|valor|factura)\s*(?:final|geral|da\s+factura)?\s*(?:de|:|=)?\s*([\d.\s]+,\d{2}|\d[\d\s.]*)\s*(?:kz|aoa|usd|eur)/gi));
  const uniqueTotals = new Set(totalMatches.map(m => m[1].replace(/[\s.]/g, '').replace(',', '.')));
  if (/(contradit|divergen|mas outro documento|por outro lado|inconsistente)/i.test(lower) && uniqueTotals.size >= 2) {
    contradictions.push(`Valores financeiros contraditórios detectados (${Array.from(uniqueTotals).slice(0, 3).join(' vs ')}).`);
  }

  // Detect conflicting currency declarations
  const hasAoa = /\b(aoa|kz)\b/i.test(text);
  const hasUsd = /\busd\b/i.test(text);
  const hasEur = /\beur\b/i.test(text);
  if ([hasAoa, hasUsd, hasEur].filter(Boolean).length >= 2 && !/taxa de c[aâ]mbio|cambio|c[aâ]mbio/i.test(text)) {
    contradictions.push('Múltiplas moedas mencionadas sem taxa de câmbio explícita.');
  }

  // Detect conflicting explicit "regime geral" vs "regime simplificado"
  if (/regime geral/i.test(lower) && /regime simplificado/i.test(lower)) {
    contradictions.push('Regime fiscal contraditório: mencionados simultaneamente regime geral e simplificado.');
  }

  return contradictions;
}

function detectExpiredMarker(text: string): boolean {
  return /\b(expirad[ao]|vencid[ao] em 20(1\d|2[0-4])|certid[aã]o caducada|validade expirada)\b/i.test(normalize(text));
}

export function evaluateTaskInformationIntake(input: EvaluateIntakeInput): IntakeEvaluationResult {
  const profile = getStructuredProfile(input.roleKey);
  const proc = profile?.processing.procedures.find(p => p.id === input.procedureId) || null;

  const mandatoryFields = proc ? proc.requiredData : (profile?.inputs.mandatoryData || ['Empresa', 'Período', 'Dados do pedido']);
  const optionalFields = proc ? proc.optionalData : (profile?.inputs.optionalData || []);

  const historyText = (input.conversationHistory || []).map(h => h.content).join('\n');
  const attachmentsText = (input.attachments || []).map(a => `${a.name}\n${a.summary || ''}\n${a.content || ''}`).join('\n');
  const combinedText = [input.instruction, historyText, attachmentsText].filter(Boolean).join('\n');
  const normCombined = normalize(combinedText);
  // Strip negated clauses like "sem fornecer ..." so missing items named in the prompt never count as supplied!
  const positiveCombined = normCombined.replace(/sem\s+(fornecer|indicar|incluir|anexar|enviar|apresentar)\s+[^.;\n]+/g, ' ');
  const dataObj = input.structuredData || {};

  const classifiedInputs: ClassifiedIntakeItem[] = [];
  const missingMandatory: string[] = [];
  const pendingConfirmationFields: string[] = [];

  const contradictions = detectContradictions(combinedText);
  const hasExpired = detectExpiredMarker(combinedText);

  for (const field of mandatoryFields) {
    const fNorm = normalize(field);
    let state: IntakeFieldState = 'EM_FALTA';
    let value: string | null = null;
    let source: string | null = null;
    let note = 'Dado obrigatório ainda não identificado no contexto autorizado.';

    // 1. Check companyConfig
    if (/empresa/.test(fNorm) && input.companyConfig?.name) {
      state = 'DISPONIVEL';
      value = input.companyConfig.name;
      source = 'CONFIGURACAO_EMPRESA';
      note = 'Obtido automaticamente da configuração da empresa activa.';
    } else if (/moeda/.test(fNorm) && input.companyConfig?.currency) {
      state = 'DISPONIVEL';
      value = input.companyConfig.currency;
      source = 'CONFIGURACAO_EMPRESA';
      note = 'Moeda obtida da configuração empresarial.';
    } else if (/nif/.test(fNorm) && input.companyConfig?.nif) {
      state = 'DISPONIVEL';
      value = input.companyConfig.nif;
      source = 'CONFIGURACAO_EMPRESA';
      note = 'NIF obtido da ficha empresarial.';
    } else if (/regime fiscal/.test(fNorm) && input.companyConfig?.fiscalRegime) {
      state = 'DISPONIVEL';
      value = input.companyConfig.fiscalRegime;
      source = 'CONFIGURACAO_EMPRESA';
      note = 'Regime fiscal obtido da configuração empresarial.';
    }

    // 2. Check structuredData keys
    if (state === 'EM_FALTA') {
      const rule = FIELD_KEYWORDS.find(k => k.match.test(fNorm));
      if (rule) {
        for (const k of rule.keys) {
          const val = dataObj[k];
          const isNonEmpty = val !== undefined && val !== null && val !== '' && (!Array.isArray(val) || val.length > 0);
          if (isNonEmpty) {
            state = 'DISPONIVEL';
            value = typeof val === 'object' ? '[estruturado]' : String(val);
            source = `DADOS_ESTRUTURADOS.${k}`;
            note = 'Fornecido nos dados estruturados da tarefa.';
            break;
          }
        }
        if (state === 'EM_FALTA' && rule.regex && rule.regex.test(positiveCombined)) {
          const m = positiveCombined.match(rule.regex);
          state = 'DISPONIVEL';
          value = m ? m[0].slice(0, 60) : 'presente';
          source = attachmentsText && rule.regex.test(normalize(attachmentsText)) ? 'ANEXO' : 'CONVERSA_OU_PEDIDO';
          note = 'Identificado no pedido, histórico ou anexos autorizados.';
        }
      }
    }

    // 3. Direct token overlap fallback against POSITIVE context only (never "sem fornecer X")
    if (state === 'EM_FALTA') {
      const tokens = fNorm.split(/[^a-z0-9]+/).filter(t => t.length >= 5);
      if (tokens.length > 0 && tokens.every(t => positiveCombined.includes(t))) {
        state = 'DISPONIVEL';
        value = 'referenciado';
        source = 'CONVERSA_OU_PEDIDO';
        note = 'Referência explícita encontrada no contexto.';
      }
    }

    // 4. Special rule: dynamic Angolan IRT brackets always POR_CONFIRMAR unless explicitly confirmed
    if (/irt/.test(fNorm) && dataObj.irtBracketsConfirmed !== true && !/tabela\s+irt\s+confirmada/i.test(normCombined)) {
      state = 'POR_CONFIRMAR';
      note = 'Tabela/escalões do IRT vigente exigem confirmação humana (OGE em vigor).';
    }

    // 5. Special rule: balancete completo requested only with monthly billing
    if (
      /accounting_assistant|closing/.test(input.roleKey) &&
      /balancete/.test(normCombined) &&
      /apenas.*factur|so.*factur|somente.*factur/.test(normCombined) &&
      /saldos? iniciais?|plano de contas|movimentos/.test(fNorm)
    ) {
      state = 'EM_FALTA';
      value = null;
      source = null;
      note = 'Impossível elaborar balancete completo apenas a partir da facturação mensal.';
    }

    // 6. Expired certidão / document check
    if (hasExpired && /certid|documento|suporte|valid/.test(fNorm)) {
      state = 'EXPIRADA';
      note = 'Documento ou certidão identificado como expirado — exige versão actualizada.';
    }

    if (state === 'EM_FALTA' || state === 'EXPIRADA') {
      missingMandatory.push(field);
    } else if (state === 'POR_CONFIRMAR') {
      pendingConfirmationFields.push(field);
    }

    classifiedInputs.push({ field, necessity: 'OBRIGATORIA', state, detectedValue: value, source, note });
  }

  for (const optField of optionalFields) {
    const fNorm = normalize(optField);
    const tokens = fNorm.split(/[^a-z0-9]+/).filter(t => t.length >= 5);
    const found = tokens.length > 0 && tokens.some(t => normCombined.includes(t));
    classifiedInputs.push({
      field: optField,
      necessity: 'OPCIONAL',
      state: found ? 'DISPONIVEL' : 'EM_FALTA',
      detectedValue: found ? 'referenciado' : null,
      source: found ? 'CONVERSA_OU_PEDIDO' : null,
      note: found ? 'Informação opcional disponível.' : 'Informação opcional não fornecida (não bloqueia).'
    });
  }

  for (const c of contradictions) {
    classifiedInputs.push({
      field: 'Consistência dos dados',
      necessity: 'OBRIGATORIA',
      state: 'CONTRADITORIA',
      detectedValue: c,
      source: 'VERIFICACAO_CRUZADA',
      note: c
    });
  }

  // Group missing questions cleanly without repeating already-available items
  const groupedQuestionsPt: string[] = [];
  if (missingMandatory.length > 0) {
    groupedQuestionsPt.push(
      `Para concluir sem inventar valores, por favor forneça em conjunto: ${missingMandatory.join('; ')}.`
    );
  }
  if (pendingConfirmationFields.length > 0) {
    groupedQuestionsPt.push(
      `Parâmetros que exigem confirmação humana antes do cálculo definitivo: ${pendingConfirmationFields.join('; ')}.`
    );
  }
  if (contradictions.length > 0) {
    groupedQuestionsPt.push(
      `Detectei contradições que precisam de esclarecimento: ${contradictions.join(' ')}`
    );
  }

  const availableMandatory = classifiedInputs.filter(i => i.necessity === 'OBRIGATORIA' && i.state === 'DISPONIVEL');
  const executablePartialTasks: string[] = [];
  if (availableMandatory.length > 0 && (missingMandatory.length > 0 || pendingConfirmationFields.length > 0)) {
    executablePartialTasks.push('Inventariar e estruturar os dados já recebidos sem alterar valores.');
    executablePartialTasks.push('Registar lista objectiva de lacunas e preparar estrutura do entregável.');
    if (/payroll_tax/.test(input.roleKey) && availableMandatory.some(i => /base|sal/i.test(i.field))) {
      executablePartialTasks.push('Calcular contribuições INSS referenciadas (3% trabalhador + 8% entidade) sobre a base fornecida, deixando o IRT pendente de confirmação.');
    }
  }

  let status: IntakeEvaluationResult['status'] = 'COMPLETO';
  let userMessagePt = 'Todas as informações obrigatórias estão disponíveis. A tarefa pode prosseguir.';
  if (contradictions.length > 0) {
    status = 'CONTRADITORIO';
    userMessagePt = `Foram detectadas contradições nos dados fornecidos. ${groupedQuestionsPt.join(' ')}`;
  } else if (missingMandatory.length > 0 && executablePartialTasks.length > 0) {
    status = 'PARCIAL_EM_CURSO';
    userMessagePt = `A tarefa pode avançar parcialmente com os dados já disponíveis, mas aguarda elementos obrigatórios para conclusão. ${groupedQuestionsPt.join(' ')}`;
  } else if (missingMandatory.length > 0 || pendingConfirmationFields.length > 0) {
    status = 'AGUARDA_INFORMACAO';
    userMessagePt = `Informação insuficiente para concluir com rigor. ${groupedQuestionsPt.join(' ')}`;
  }

  return {
    id: `intake_${randomUUID().slice(0, 12)}`,
    roleKey: input.roleKey,
    procedureId: proc?.id || null,
    status,
    classifiedInputs,
    missingMandatory,
    contradictoryFields: contradictions,
    pendingConfirmationFields,
    groupedQuestionsPt,
    executablePartialTasks,
    canExecuteFully: status === 'COMPLETO',
    userMessagePt,
    evaluatedAt: new Date().toISOString()
  };
}

export function resumeIntakeWithClarification(
  previous: IntakeEvaluationResult,
  originalInput: EvaluateIntakeInput,
  clarificationText: string,
  additionalData?: Record<string, unknown>
): IntakeEvaluationResult {
  const mergedHistory = [
    ...(originalInput.conversationHistory || []),
    { role: 'assistant', content: previous.userMessagePt },
    { role: 'user', content: clarificationText }
  ];
  return evaluateTaskInformationIntake({
    ...originalInput,
    instruction: `${originalInput.instruction}\n${clarificationText}`,
    structuredData: { ...(originalInput.structuredData || {}), ...(additionalData || {}) },
    conversationHistory: mergedHistory
  });
}
