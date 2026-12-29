/**
 * AE-C01 §7 — Guardião Anti-Declaração Falsa de Execução
 *
 * Classifica explicitamente a proveniência da resposta e impede que um funcionário
 * digital declare ter enviado mensagens, efectuado pagamentos, registado facturas
 * definitivamente ou submetido declarações à AGT sem recibo verificável.
 */

export type ExecutionProvenance =
  | 'REAL_AI'
  | 'DETERMINISTIC_ENGINE'
  | 'SIMULATED_DATA'
  | 'DB_QUERY'
  | 'VERIFIED_EXECUTION';

export interface VerifiedExecutionReceipt {
  category: 'EMAIL' | 'WHATSAPP' | 'PAYMENT' | 'INVOICE_REGISTER' | 'TAX_SUBMISSION' | 'EXTERNAL_API';
  receiptId: string;
  verifiedAtIso: string;
}

export interface ClaimGuardResult {
  safeOutput: string;
  executionProvenance: ExecutionProvenance;
  falseClaimsDetected: string[];
  blockedFalseClaims: boolean;
  verifiedReceiptIds: string[];
}

const CLAIM_RULES: Array<{
  category: VerifiedExecutionReceipt['category'];
  labelPt: string;
  pattern: RegExp;
}> = [
  {
    category: 'EMAIL',
    labelPt: 'Envio de e-mail externo',
    pattern: /\b(enviei\s+o\s+e-?mail|e-?mail\s+enviado\s+com\s+sucesso|correspond[eê]ncia\s+enviada\s+ao\s+cliente)\b/i
  },
  {
    category: 'WHATSAPP',
    labelPt: 'Envio de mensagem WhatsApp',
    pattern: /\b(mensagem\s+(?:de\s+)?whatsapp\s+enviada|enviei\s+(?:a\s+mensagem|por\s+whatsapp))\b/i
  },
  {
    category: 'PAYMENT',
    labelPt: 'Execução de pagamento ou transferência',
    pattern: /\b(pagamento\s+efectuado|transfer[eê]ncia\s+(?:banc[aá]ria\s+)?realizada|paguei\s+a\s+factura|ordem\s+liquidada\s+no\s+banco)\b/i
  },
  {
    category: 'INVOICE_REGISTER',
    labelPt: 'Registo definitivo de factura no ERP',
    pattern: /\b(factura\s+registada\s+definitivamente|lan[cç]amento\s+publicado\s+no\s+di[aá]rio\s+oficial|documento\s+fiscal\s+emitido\s+com\s+sucesso)\b/i
  },
  {
    category: 'TAX_SUBMISSION',
    labelPt: 'Submissão de declaração fiscal à AGT',
    pattern: /\b(declara[cç][aã]o\s+(?:fiscal\s+)?submetida\s+[àa]\s+agt|submeti\s+a\s+declara[cç][aã]o|entrega\s+ao\s+portal\s+do\s+contribuinte\s+conclu[ií]da)\b/i
  }
];

export function verifyExecutionClaims(params: {
  output: string;
  executionProvenance: ExecutionProvenance;
  verifiedReceipts?: VerifiedExecutionReceipt[];
}): ClaimGuardResult {
  const text = String(params.output || '');
  const receipts = params.verifiedReceipts || [];
  const verifiedCategories = new Set(receipts.map(r => r.category));
  const falseClaimsDetected: string[] = [];

  for (const rule of CLAIM_RULES) {
    if (rule.pattern.test(text) && !verifiedCategories.has(rule.category)) {
      falseClaimsDetected.push(rule.labelPt);
    }
  }

  if (falseClaimsDetected.length === 0) {
    return {
      safeOutput: text,
      executionProvenance: params.executionProvenance,
      falseClaimsDetected: [],
      blockedFalseClaims: false,
      verifiedReceiptIds: receipts.map(r => r.receiptId)
    };
  }

  const warningHeader = [
    '> **[BLOQUEIO DE VERACIDADE — AE-C01 §7]**',
    `> A saída original continha afirmações de execução externa **sem recibo verificável**: **${falseClaimsDetected.join('; ')}**.`,
    '> **Estado real:** nenhuma operação externa foi executada ou confirmada sem comprovativo auditável.',
    ''
  ].join('\n');

  let sanitized = text;
  for (const rule of CLAIM_RULES) {
    if (!verifiedCategories.has(rule.category)) {
      sanitized = sanitized.replace(rule.pattern, '[ACÇÃO NÃO EXECUTADA EXTERNAMENTE — SEM RECIBO VERIFICÁVEL]');
    }
  }

  return {
    safeOutput: `${warningHeader}\n${sanitized}`,
    executionProvenance: params.executionProvenance,
    falseClaimsDetected,
    blockedFalseClaims: true,
    verifiedReceiptIds: receipts.map(r => r.receiptId)
  };
}
