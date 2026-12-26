export interface ParsedFinancialOrderResult {
  isFinancialOrder: boolean;
  status: 'NOT_FINANCIAL' | 'VALID' | 'INSUFFICIENT_INFO' | 'CONTRADICTORY_INFO' | 'OUT_OF_SCOPE';
  amountCentimos: bigint | null;
  currency: string;
  beneficiary: string | null;
  documentRef: string | null;
  requiresApproval: boolean;
  reasonPt?: string;
}

const FINANCIAL_INTENT_RE = /\b(ordem\s+de\s+pagamento|ordenar\s+pagamento|efec?tuar\s+pagamento|emitir\s+pagamento|pagar|pagamento|transfer[êe]ncia\s+banc[áa]ria|transferir|liquidar|liquida[çc][ãa]o|reembolso|reembolsar)\b/i;

const MONEY_TOKEN_RE = /(\d{1,3}(?:[\s.\u00A0]\d{3})+|\d+)(?:,(\d{1,2})|\.(\d{1,2}))?\s*(kz|aoa|kwanzas?|usd|d[óo]lares?|eur|euros?)\b/gi;

const NON_FINANCIAL_ROLES = new Set([
  'social_media_manager',
  'graphic_designer',
  'copywriter',
  'video_editor',
  'receptionist',
  'marketing_intern',
  'customer_support_l1'
]);

function normalizeCurrency(token: string): string {
  const t = token.toLowerCase();
  if (t.startsWith('kz') || t.startsWith('aoa') || t.startsWith('kwanz')) return 'AOA';
  if (t.startsWith('usd') || t.startsWith('d')) return 'USD';
  if (t.startsWith('eur')) return 'EUR';
  return 'AOA';
}

function parseMoneyMatchToCentimos(intPart: string, decComma?: string, decDot?: string): bigint {
  const digits = intPart.replace(/[\s.\u00A0]/g, '');
  const dec = (decComma ?? decDot ?? '00').padEnd(2, '0').slice(0, 2);
  return BigInt(digits) * 100n + BigInt(dec);
}

function extractBeneficiary(text: string): string | null {
  const patterns = [
    /(?:ordem\s+de\s+pagamento|pagamento|transfer[êe]ncia|transferir|pagar|liquidar|reembolsar)\s+(?:ao|à|para\s+o|para\s+a|para|a\s+favor\s+de)\s+([A-ZÀ-Úa-zà-ú0-9][A-ZÀ-Úa-zà-ú0-9\s.&'\-\/]{2,70}?)(?=\s*(?:,|;|\.|no\s+valor|de\s+\d|referente|pela|factura|fatura|nif|submeta|sujeito|$))/i,
    /benefici[áa]rio\s*[:\-]\s*([A-ZÀ-Úa-zà-ú0-9][A-ZÀ-Úa-zà-ú0-9\s.&'\-\/]{2,70}?)(?=\s*(?:,|;|\.|no\s+valor|referente|factura|fatura|$))/i,
    /fornecedor\s*[:\-]?\s*([A-ZÀ-Úa-zà-ú0-9][A-ZÀ-Úa-zà-ú0-9\s.&'\-\/]{2,60}?)(?=\s*(?:,|;|\.|no\s+valor|referente|factura|fatura|$))/i
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && m[1]) {
      const cleaned = m[1].trim().replace(/[.,;:\-]+$/, '').trim();
      if (cleaned.length >= 2) {
        // Restore "Fornecedor " prefix if matched via pattern 3 without it
        if (re === patterns[2] && !/^fornecedor/i.test(cleaned)) {
          return `Fornecedor ${cleaned}`;
        }
        return cleaned;
      }
    }
  }
  return null;
}

function extractDocumentRef(text: string): string | null {
  const patterns = [
    /\b(?:factura|fatura|recibo|nota\s+de\s+d[ée]bito|documento)\s*[:\-]?\s*([A-Z]{1,6}\s*[A-Z0-9\-\/]{2,30})/i,
    /\b(?:ref\.|refer[êe]ncia)\s*[:\-]?\s*([A-Z]{1,6}\s*[A-Z0-9\-\/]{2,30})/i,
    /\b(FT\s+[A-Z0-9\-\/]{3,28})\b/i,
    /\b(FR\s+[A-Z0-9\-\/]{3,28})\b/i
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && m[1]) {
      return m[1].trim().replace(/[.,;]+$/, '').trim();
    }
  }
  return null;
}

/**
 * Deterministic PT-PT financial order extractor for operational chat instructions.
 * Ensures zero floating-point arithmetic (BigInt centimos) and strictly blocks/flags
 * contradictory or insufficient instructions BEFORE any financial reservation occurs.
 */
export function parseFinancialOrderFromInstruction(
  instruction: string,
  roleKey?: string,
  userRoles?: string[]
): ParsedFinancialOrderResult {
  const text = String(instruction || '').trim();
  if (!text || !FINANCIAL_INTENT_RE.test(text)) {
    return {
      isFinancialOrder: false,
      status: 'NOT_FINANCIAL',
      amountCentimos: null,
      currency: 'AOA',
      beneficiary: null,
      documentRef: null,
      requiresApproval: false
    };
  }

  // Permission check: AUDITOR cannot initiate payment orders
  const roles = (userRoles || []).map(r => r.toUpperCase());
  const isOnlyAuditor = roles.length > 0 && roles.every(r => r === 'AUDITOR' || r === 'VIEWER');
  if (isOnlyAuditor) {
    return {
      isFinancialOrder: true,
      status: 'OUT_OF_SCOPE',
      amountCentimos: null,
      currency: 'AOA',
      beneficiary: null,
      documentRef: null,
      requiresApproval: true,
      reasonPt: 'Operação recusada: o perfil AUDITOR possui acesso apenas de consulta e não pode emitir ordens de pagamento.'
    };
  }

  // Scope check: non-financial digital employee refusing financial execution
  if (roleKey && NON_FINANCIAL_ROLES.has(roleKey)) {
    return {
      isFinancialOrder: true,
      status: 'OUT_OF_SCOPE',
      amountCentimos: null,
      currency: 'AOA',
      beneficiary: null,
      documentRef: null,
      requiresApproval: true,
      reasonPt: `Operação fora da competência do funcionário '${roleKey}'. Encaminhe a ordem de pagamento para o departamento Financeiro (ex.: Contas a Pagar).`
    };
  }

  // Extract all monetary amounts
  const amounts: Array<{ centimos: bigint; currency: string; raw: string }> = [];
  MONEY_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MONEY_TOKEN_RE.exec(text)) !== null) {
    amounts.push({
      centimos: parseMoneyMatchToCentimos(match[1], match[2], match[3]),
      currency: normalizeCurrency(match[4]),
      raw: match[0].trim()
    });
  }

  const beneficiary = extractBeneficiary(text);
  const documentRef = extractDocumentRef(text);

  // Insufficient info: missing monetary amount or beneficiary
  if (amounts.length === 0) {
    return {
      isFinancialOrder: true,
      status: 'INSUFFICIENT_INFO',
      amountCentimos: null,
      currency: 'AOA',
      beneficiary,
      documentRef,
      requiresApproval: true,
      reasonPt: 'Informação insuficiente para preparar a ordem de pagamento: indique o valor exacto em Kz (ex.: 875 000,00 Kz) e o beneficiário antes de submeter à aprovação.'
    };
  }

  // Contradictory info: multiple distinct monetary values mentioned for the same payment order
  const uniqueKeys = new Set(amounts.map(a => `${a.currency}:${a.centimos.toString()}`));
  if (uniqueKeys.size > 1) {
    return {
      isFinancialOrder: true,
      status: 'CONTRADICTORY_INFO',
      amountCentimos: null,
      currency: amounts[0].currency,
      beneficiary,
      documentRef,
      requiresApproval: true,
      reasonPt: `Informação contraditória detectada: foram indicados valores distintos (${amounts.map(a => a.raw).join(' vs ')}). Confirme qual o montante correcto antes de reservar limite ou submeter à aprovação.`
    };
  }

  const chosen = amounts[0];
  if (chosen.centimos <= 0n) {
    return {
      isFinancialOrder: true,
      status: 'INSUFFICIENT_INFO',
      amountCentimos: null,
      currency: chosen.currency,
      beneficiary,
      documentRef,
      requiresApproval: true,
      reasonPt: 'O valor da ordem de pagamento deve ser superior a 0,00 Kz.'
    };
  }

  if (!beneficiary) {
    return {
      isFinancialOrder: true,
      status: 'INSUFFICIENT_INFO',
      amountCentimos: chosen.centimos,
      currency: chosen.currency,
      beneficiary: null,
      documentRef,
      requiresApproval: true,
      reasonPt: 'Informação insuficiente para preparar a ordem de pagamento: indique claramente o nome do beneficiário/fornecedor.'
    };
  }

  return {
    isFinancialOrder: true,
    status: 'VALID',
    amountCentimos: chosen.centimos,
    currency: chosen.currency,
    beneficiary,
    documentRef,
    requiresApproval: true
  };
}
