import { randomUUID } from 'node:crypto';
import { ApprovalGateway } from '@ai-employee/approvals';
import { ModelGateway, LLMGroundingSource, ModelProvider } from '@ai-employee/runtime';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { DatabaseDriver } from '@ai-employee/shared';
import { buildEmployeeExecutionContext, TaskAttachmentInput } from './employeeContextBuilder.js';
import { ParsedDocumentResult } from './documentParserService.js';
import { DeliveryChannel, DeliveryTarget, deliverTaskResult } from './taskDeliveryService.js';

export type ComplexDocumentTemplateKey =
  | 'RELATORIO_GESTAO'
  | 'ESTUDO_VIABILIDADE'
  | 'CONTRATO_COMERCIAL'
  | 'CADERNO_ENCARGOS'
  | 'POLITICA_CORPORATIVA'
  | 'MEMORIA_DESCRITIVA'
  | 'AUTO_MEDICAO'
  | 'PLANO_HSE'
  | 'PARECER_FISCALIZACAO'
  | 'PERSONALIZADO';

export interface ComplexDocumentTemplate {
  key: ComplexDocumentTemplateKey;
  label: string;
  description: string;
  defaultFormat: 'PDF' | 'DOCX' | 'XLSX' | 'TEXT';
  recommendedDepartments: string[];
  sections: string[];
}

export const COMPLEX_DOCUMENT_TEMPLATES: ComplexDocumentTemplate[] = [
  {
    key: 'RELATORIO_GESTAO',
    label: 'Relatório Executivo de Gestão',
    description: 'Análise periódica de desempenho, KPIs financeiros, riscos operacionais e plano de acção para a Direcção.',
    defaultFormat: 'PDF',
    recommendedDepartments: ['Strategy', 'Finance', 'Operations', 'Accounting'],
    sections: [
      'Sumário Executivo e Mensagem da Direcção',
      'Desempenho Operacional e Indicadores (KPIs)',
      'Análise Financeira, Tesouraria e Orçamento',
      'Matriz de Riscos e Conformidade Regulatória',
      'Plano de Acção, Responsáveis e Próximo Trimestre'
    ]
  },
  {
    key: 'ESTUDO_VIABILIDADE',
    label: 'Estudo de Viabilidade Económico-Financeira',
    description: 'Avaliação estruturada de oportunidade de investimento, mercado, operação, projecções financeiras e recomendação.',
    defaultFormat: 'PDF',
    recommendedDepartments: ['Strategy', 'Finance', 'Sales', 'Operations'],
    sections: [
      'Enquadramento Estratégico e Objectivos do Projecto',
      'Análise de Mercado, Procura e Concorrência',
      'Modelo Operacional, Recursos e Cronograma de Implementação',
      'Análise Económico-Financeira, Investimento e Retorno',
      'Riscos Críticos, Mitigação e Recomendação Final'
    ]
  },
  {
    key: 'CONTRATO_COMERCIAL',
    label: 'Minuta de Contrato Comercial',
    description: 'Minuta contratual completa com cláusulas essenciais, preço, SLA, confidencialidade e resolução de litígios (sujeita a validação jurídica).',
    defaultFormat: 'DOCX',
    recommendedDepartments: ['Legal', 'Sales', 'Procurement'],
    sections: [
      'Identificação das Partes, Objecto e Âmbito dos Serviços',
      'Obrigações das Partes e Níveis de Serviço (SLA)',
      'Preço, Facturação, Impostos e Condições de Pagamento',
      'Confidencialidade, Protecção de Dados e Propriedade Intelectual',
      'Vigência, Penalidades, Rescisão e Foro Competente'
    ]
  },
  {
    key: 'CADERNO_ENCARGOS',
    label: 'Caderno de Encargos Técnico',
    description: 'Especificação formal para concurso ou aquisição de bens e serviços, critérios de avaliação e obrigações do fornecedor.',
    defaultFormat: 'DOCX',
    recommendedDepartments: ['Procurement', 'Operations', 'IT', 'Construction'],
    sections: [
      'Objecto do Concurso e Contexto Institucional',
      'Especificações Técnicas e Âmbito de Fornecimento',
      'Prazos, Entregáveis e Critérios de Aceitação',
      'Critérios de Avaliação e Qualificação de Propostas',
      'Condições Contratuais, Garantias e Penalidades'
    ]
  },
  {
    key: 'POLITICA_CORPORATIVA',
    label: 'Política Corporativa e SOP',
    description: 'Norma interna auditável com âmbito, papéis, controlos, excepções e revisão periódica.',
    defaultFormat: 'DOCX',
    recommendedDepartments: ['HR', 'Audit', 'Tax & Compliance', 'IT', 'Documents'],
    sections: [
      'Objectivo, Âmbito de Aplicação e Definições',
      'Princípios Orientadores e Enquadramento Legal',
      'Papéis, Responsabilidades e Segregação de Funções',
      'Procedimentos Operacionais e Controlos Obrigatórios',
      'Monitorização, Excepções, Sanções e Revisão Periódica'
    ]
  },
  {
    key: 'MEMORIA_DESCRITIVA',
    label: 'Memória Descritiva e Justificativa',
    description: 'Documento técnico de Arquitectura e Engenharia com programa funcional, soluções construtivas, normas e termo de responsabilidade (HITL).',
    defaultFormat: 'DOCX',
    recommendedDepartments: ['Construction', 'Real Estate', 'Projects', 'Facilities Management'],
    sections: [
      'Enquadramento do Projecto, Localização e Condicionantes',
      'Programa Funcional, Solução Arquitectónica e Construtiva',
      'Especificações Técnicas de Materiais, Infra-estruturas e Sistemas',
      'Conformidade Regulatória, Normas Técnicas e Acessibilidade',
      'Estimativa Orçamental, Prazo e Termo de Responsabilidade (HITL)'
    ]
  },
  {
    key: 'AUTO_MEDICAO',
    label: 'Auto de Medição e Controlo de Obra',
    description: 'Consolidação mensal de empreitada com trabalhos medidos, desvios, retenções, IVA 14% e validação para facturação (HITL).',
    defaultFormat: 'XLSX',
    recommendedDepartments: ['Construction', 'Projects', 'Finance', 'Procurement'],
    sections: [
      'Identificação da Empreitada, Contrato e Período de Medição',
      'Mapa de Trabalhos Medidos no Período vs Acumulado',
      'Desvios Físico-Financeiros, Trabalhos a Mais e a Menos',
      'Retenções de Garantia, Adiantamentos, IVA (14%) e Valor Líquido',
      'Conformidade em Obra, Pendências e Assinaturas de Aprovação (HITL)'
    ]
  },
  {
    key: 'PLANO_HSE',
    label: 'Plano de Segurança, Saúde e Ambiente (HSE)',
    description: 'Plano preventivo de estaleiro/operação industrial com matriz de riscos, EPI/EPC, plano de emergência e monitorização HSE.',
    defaultFormat: 'PDF',
    recommendedDepartments: ['Construction', 'Oil & Gas', 'Mining', 'Energy & Utilities', 'Manufacturing', 'Security & Safety'],
    sections: [
      'Política HSE, Âmbito e Enquadramento Legal Aplicável',
      'Identificação de Perigos e Matriz de Avaliação de Riscos',
      'Medidas Preventivas, EPI, EPC e Permissões de Trabalho',
      'Plano de Emergência, Evacuação e Gestão Ambiental',
      'Monitorização, Auditorias, Registo de Incidentes e Formação'
    ]
  },
  {
    key: 'PARECER_FISCALIZACAO',
    label: 'Parecer Técnico de Fiscalização de Obra',
    description: 'Relatório independente de vistoria com qualidade construtiva, Curva S, não-conformidades e recomendações para decisão HITL.',
    defaultFormat: 'PDF',
    recommendedDepartments: ['Construction', 'Projects', 'Audit', 'Facilities Management'],
    sections: [
      'Objecto da Vistoria, Equipa Técnica e Documentação Analisada',
      'Conformidade Construtiva e Qualidade de Materiais/Ensaios',
      'Controlo de Prazo (Curva S), Quantidades e Desvios de Custo',
      'Lista de Não-Conformidades, Evidências e Acções Correctivas',
      'Conclusão Técnica e Recomendações para Aprovação (HITL)'
    ]
  },
  {
    key: 'PERSONALIZADO',
    label: 'Documento Complexo Personalizado',
    description: 'Estrutura flexível multi-capítulo adaptada automaticamente ao tema e aos anexos da instrução.',
    defaultFormat: 'PDF',
    recommendedDepartments: [],
    sections: [
      'Contextualização e Objectivo',
      'Diagnóstico e Análise Detalhada',
      'Proposta de Solução e Estrutura Recomendada',
      'Plano de Implementação e Conclusões'
    ]
  }
];

export interface ComplexDocumentSectionStat {
  index: number;
  title: string;
  chars: number;
  provider: ModelProvider;
  modelUsed: string;
  latencyMs: number;
  tokensTotal: number;
  isFallback: boolean;
}

export interface ComplexDocumentProgressState {
  progressId: string;
  tenantId?: string;
  taskId: string;
  roleKey: string;
  templateKey: string;
  templateLabel: string;
  asyncMode?: boolean;
  depthMode?: 'STANDARD' | 'LONG_FORM';
  status: 'INITIALIZING' | 'GENERATING' | 'CONSOLIDATING' | 'COMPLETED' | 'PENDING_HUMAN_APPROVAL' | 'FAILED';
  currentChapter: number;
  totalChapters: number;
  currentTitle: string;
  percent: number;
  chapters: Array<{
    index: number;
    title: string;
    status: 'PENDING' | 'IN_PROGRESS' | 'DONE';
    chars?: number;
    latencyMs?: number;
    provider?: string;
    isFallback?: boolean;
  }>;
  result?: Record<string, any>;
  error?: string;
  startedAt: string;
  updatedAt: string;
}

const PROGRESS_TTL_MS = 45 * 60 * 1000;
const progressStore = new Map<string, ComplexDocumentProgressState>();

function pruneStaleProgress(): void {
  const cutoff = Date.now() - PROGRESS_TTL_MS;
  for (const [key, state] of progressStore.entries()) {
    const ts = Date.parse(state.updatedAt || state.startedAt || '') || 0;
    if (ts < cutoff) {
      progressStore.delete(key);
    }
  }
}

export function getComplexDocumentProgress(progressId: string): ComplexDocumentProgressState | null {
  pruneStaleProgress();
  return progressStore.get(progressId) || null;
}

export interface ExecuteComplexDocumentParams {
  roleKey: string;
  tenantId?: string;
  userId?: string;
  title?: string;
  instruction: string;
  templateKey?: string;
  sections?: string[];
  maxSections?: number;
  outputFormat?: string;
  approvalId?: string;
  progressId?: string;
  asyncMode?: boolean;
  depthMode?: 'STANDARD' | 'LONG_FORM';
  _preValidatedSkipHitl?: boolean;
  _fixedTaskId?: string;
  documentIds?: string[];
  attachments?: TaskAttachmentInput[];
  delivery?: {
    channels?: DeliveryChannel[];
    email?: string;
    whatsapp?: string;
    subject?: string;
    attachFormat?: 'pdf' | 'docx' | 'xlsx' | 'none';
  };
  enableWebSearch?: boolean;
}

export interface ComplexDocumentPipelineResult {
  httpStatus: number;
  body: Record<string, any>;
}

const LONG_FORM_EXPANSION_CHAPTERS = [
  'Contexto Macroeconómico e Enquadramento Sectorial',
  'Diagnóstico Operacional Detalhado',
  'Análise Competitiva e Posicionamento de Mercado',
  'Arquitectura Técnica, Processos e Sistemas',
  'Plano de Recursos Humanos e Capacitação',
  'Modelo Financeiro Plurianual (3–5 Anos)',
  'Análise de Sensibilidade e Cenários',
  'Conformidade Legal, Fiscal e Regulatória',
  'Governação, KPIs e Controlo Interno',
  'Plano de Contingência e Continuidade de Negócio',
  'Cronograma Detalhado por Marcos e Entregáveis',
  'Gestão da Qualidade e Auditoria Independente',
  'Estratégia Comercial, Preço e Comunicação',
  'Impacto Ambiental, Social e ESG',
  'Anexos Técnicos e Premissas Detalhadas',
  'Glossário e Referências Documentais'
];

const DEFAULT_FALLBACK_SECTIONS = [
  'Enquadramento e Objectivo',
  'Análise Principal',
  'Proposta e Recomendações',
  'Plano de Execução e Conclusões'
];

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function summarizeChapter(text: string, maxChars = 280): string {
  const flat = text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= maxChars) return flat;
  const sliced = flat.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 120 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
}

function normalizeChapterBody(raw: string, sectionTitle: string): string {
  const lines = raw.trim().split('\n');
  if (lines.length > 0) {
    const first = lines[0].trim();
    const cleanedFirst = first.replace(/^#{1,3}\s*(\d+[\.\-\)]\s*)?/, '').trim().toLowerCase();
    const targetLower = sectionTitle.trim().toLowerCase();
    if (/^#{1,3}\s/.test(first) && (cleanedFirst === targetLower || cleanedFirst.includes(targetLower.slice(0, Math.min(20, targetLower.length))))) {
      lines.shift();
      while (lines.length > 0 && !lines[0].trim()) lines.shift();
    }
  }
  return lines.join('\n').trim();
}

export function resolveTemplateSections(
  templateKey?: string,
  customSections?: string[],
  maxSections?: number
): { template: ComplexDocumentTemplate; sections: string[] } {
  const normalizedKey = String(templateKey || 'RELATORIO_GESTAO').trim().toUpperCase();
  const template =
    COMPLEX_DOCUMENT_TEMPLATES.find(t => t.key === normalizedKey) || COMPLEX_DOCUMENT_TEMPLATES[0];

  const validCustom = Array.isArray(customSections)
    ? customSections
        .map(s => (typeof s === 'string' ? s.trim().slice(0, 140) : ''))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  if (validCustom.length >= 2) {
    return { template, sections: validCustom };
  }

  const base = template.sections.length > 0 ? template.sections : DEFAULT_FALLBACK_SECTIONS;
  const requestedCount = typeof maxSections === 'number' && Number.isFinite(maxSections)
    ? Math.max(3, Math.min(20, Math.round(maxSections)))
    : Math.min(base.length, 5);

  if (requestedCount === base.length) {
    return { template, sections: [...base] };
  }

  if (requestedCount > base.length) {
    const picked: string[] = base.slice(0, Math.max(1, base.length - 1));
    const existingLower = new Set(base.map(s => s.toLowerCase()));
    for (const exp of LONG_FORM_EXPANSION_CHAPTERS) {
      if (picked.length >= requestedCount - 1) break;
      if (!existingLower.has(exp.toLowerCase())) {
        picked.push(exp);
        existingLower.add(exp.toLowerCase());
      }
    }
    picked.push(base[base.length - 1]);
    return { template, sections: picked };
  }

  // Keep the first (intro) and last (conclusion/recommendation) sections plus middle sections
  const picked: string[] = [base[0]];
  const middlePool = base.slice(1, base.length - 1);
  const middleNeeded = requestedCount - 2;
  for (let i = 0; i < middleNeeded && i < middlePool.length; i++) {
    picked.push(middlePool[i]);
  }
  picked.push(base[base.length - 1]);
  return { template, sections: picked };
}

export async function executeComplexDocumentPipeline(
  params: ExecuteComplexDocumentParams
): Promise<ComplexDocumentPipelineResult> {
  const registry = RolePackRegistry.getInstance();
  const role = registry.get(params.roleKey);
  if (!role) {
    return {
      httpStatus: 404,
      body: { error: `RolePack '${params.roleKey}' not found`, code: 'ROLEPACK_NOT_FOUND' }
    };
  }

  const cleanInstruction = typeof params.instruction === 'string' ? params.instruction.trim() : '';
  if (!cleanInstruction) {
    return {
      httpStatus: 400,
      body: { error: 'instruction is required', code: 'MISSING_INSTRUCTION' }
    };
  }

  const db = DatabaseDriver.getInstance();
  const tenantId = params.tenantId;
  const taskId = params._fixedTaskId || `cdoc_${Date.now()}_${randomUUID().slice(0, 8)}`;

  // Restore preserved state when resuming after HITL approval
  let effectiveTemplateKey = params.templateKey;
  let effectiveCustomSections = params.sections;
  let effectiveMaxSections = params.maxSections;
  let effectiveOutputFormat = params.outputFormat;
  let requestedDocumentIds: string[] = Array.isArray(params.documentIds)
    ? Array.from(new Set(params.documentIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))).slice(0, 5)
    : [];

  if (params.approvalId && typeof params.approvalId === 'string') {
    const preApproval = await db.findById('approvals', params.approvalId);
    const apData = preApproval?.data;
    if (apData) {
      if (requestedDocumentIds.length === 0 && Array.isArray(apData.requestedDocumentIds)) {
        requestedDocumentIds = apData.requestedDocumentIds.filter((id: unknown): id is string => typeof id === 'string');
      }
      if (!effectiveTemplateKey && typeof apData.templateKey === 'string') {
        effectiveTemplateKey = apData.templateKey;
      }
      if ((!effectiveCustomSections || effectiveCustomSections.length < 2) && Array.isArray(apData.sections)) {
        effectiveCustomSections = apData.sections.filter((s: unknown): s is string => typeof s === 'string');
      }
      if (!effectiveOutputFormat && typeof apData.outputFormat === 'string') {
        effectiveOutputFormat = apData.outputFormat;
      }
    }
  }

  const { template, sections } = resolveTemplateSections(
    effectiveTemplateKey,
    effectiveCustomSections,
    effectiveMaxSections
  );
  const finalOutputFormat =
    typeof effectiveOutputFormat === 'string' && effectiveOutputFormat.trim()
      ? effectiveOutputFormat.trim().toUpperCase()
      : template.defaultFormat;
  const docTitle =
    typeof params.title === 'string' && params.title.trim()
      ? params.title.trim().slice(0, 160)
      : template.label;

  const cleanProgressId =
    typeof params.progressId === 'string' && params.progressId.trim()
      ? params.progressId.trim().slice(0, 80)
      : null;

  const updateProgress = (patch: Partial<ComplexDocumentProgressState>) => {
    if (!cleanProgressId) return;
    const prev = progressStore.get(cleanProgressId);
    if (!prev) return;
    progressStore.set(cleanProgressId, {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString()
    });
  };

  if (cleanProgressId) {
    pruneStaleProgress();
    const nowIso = new Date().toISOString();
    progressStore.set(cleanProgressId, {
      progressId: cleanProgressId,
      tenantId,
      taskId,
      roleKey: role.role_key,
      templateKey: template.key,
      templateLabel: template.label,
      status: 'INITIALIZING',
      currentChapter: 0,
      totalChapters: sections.length,
      currentTitle: sections[0] || '',
      percent: 5,
      chapters: sections.map((s, idx) => ({
        index: idx + 1,
        title: s,
        status: 'PENDING'
      })),
      startedAt: nowIso,
      updatedAt: nowIso
    });
  }

  // Validate and load tenant-scoped uploaded documents
  const resolvedDocuments: Array<ParsedDocumentResult & { documentId?: string }> = [];
  for (const docId of requestedDocumentIds) {
    const storedDoc = await db.findById('uploaded_documents', docId);
    if (!storedDoc) {
      return {
        httpStatus: 404,
        body: { error: `Documento '${docId}' não encontrado.`, code: 'DOCUMENT_NOT_FOUND' }
      };
    }
    if (tenantId && storedDoc.data.tenantId && storedDoc.data.tenantId !== tenantId) {
      return {
        httpStatus: 403,
        body: { error: 'CROSS_TENANT_ACCESS_FORBIDDEN' }
      };
    }
    const d = storedDoc.data;
    resolvedDocuments.push({
      documentId: String(d.documentId || storedDoc.id),
      kind: d.kind,
      name: String(d.name),
      mimeType: String(d.mimeType),
      sizeBytes: Number(d.sizeBytes || 0),
      sha256: String(d.sha256 || ''),
      extractedText: String(d.extractedText || ''),
      summary: String(d.summary || ''),
      ...(d.sheetCount !== undefined ? { sheetCount: Number(d.sheetCount) } : {}),
      ...(d.rowCount !== undefined ? { rowCount: Number(d.rowCount) } : {}),
      ...(d.numericTotals !== undefined ? { numericTotals: d.numericTotals } : {}),
      supportsInlineGemini: Boolean(d.supportsInlineGemini),
      ...(typeof d.base64Data === 'string' ? { base64Data: d.base64Data } : {})
    });
  }

  const validAttachments: TaskAttachmentInput[] = Array.isArray(params.attachments)
    ? params.attachments
        .filter(
          (a): a is TaskAttachmentInput =>
            Boolean(
              a &&
              typeof a === 'object' &&
              typeof a.name === 'string' &&
              (typeof a.content === 'string' || typeof a.base64Data === 'string')
            )
        )
        .slice(0, 5)
    : [];

  await db.insert('chat_messages', `msg_in_${taskId}`, {
    id: `msg_in_${taskId}`,
    tenantId,
    roleKey: role.role_key,
    sender: 'user',
    author: params.userId || 'operator',
    text: `[Documento Complexo · ${template.label} · ${sections.length} capítulos]\n${cleanInstruction}`,
    taskId,
    createdAt: new Date().toISOString()
  });

  // Enforce HITL policy before generating multi-section content
  if (role.approval_policy === 'AP.HUMAN_REQUIRED' && !params._preValidatedSkipHitl) {
    let approved = false;
    if (params.approvalId && typeof params.approvalId === 'string') {
      const storedApproval = await db.findById('approvals', params.approvalId);
      if (
        storedApproval &&
        storedApproval.data.tenantId === tenantId &&
        storedApproval.data.roleKey === role.role_key &&
        storedApproval.data.status === 'APPROVED'
      ) {
        approved = true;
      } else {
        const gwApproval = ApprovalGateway.getApproval(params.approvalId);
        if (gwApproval && gwApproval.organizationId === tenantId && gwApproval.status === 'APPROVED') {
          approved = true;
        }
      }
    }

    if (!approved) {
      const pendingApprovalId = `appr_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const approvalRecord = {
        id: pendingApprovalId,
        tenantId,
        organizationId: tenantId,
        taskId,
        roleKey: role.role_key,
        riskLevel: role.risk.level,
        approvalPolicy: role.approval_policy,
        title: docTitle,
        instruction: cleanInstruction,
        requestedBy: params.userId,
        requestedDelivery: params.delivery || null,
        requestedDocumentIds,
        templateKey: template.key,
        sections,
        outputFormat: finalOutputFormat,
        isComplexDocument: true,
        status: 'PENDING',
        createdAt: new Date().toISOString()
      };
      await db.insert('approvals', pendingApprovalId, approvalRecord);
      ApprovalGateway.createPendingApproval(
        {
          intentId: `intent_${taskId}`,
          organizationId: tenantId || 'default_org',
          employeeId: String(role.id),
          taskId,
          roleKey: role.role_key,
          toolKey: role.tools.required[0] || 'T.RUNTIME.LLM',
          operation: 'complex_document',
          arguments: { instruction: cleanInstruction, templateKey: template.key, sectionsCount: sections.length },
          reason: `Documento complexo (${template.label}) por cargo ${role.risk.level} requer aprovação humana`,
          confidence: 1,
          idempotencyKey: `idemp_${taskId}`,
          requestedAt: new Date().toISOString()
        },
        role.risk.level,
        `Documento Complexo: ${docTitle} (${role.risk.level})`,
        `Política ${role.approval_policy} exige revisão humana`
      );

      updateProgress({
        status: 'PENDING_HUMAN_APPROVAL',
        percent: 0
      });

      return {
        httpStatus: 202,
        body: {
          status: 'PENDING_HUMAN_APPROVAL',
          approvalId: pendingApprovalId,
          taskId,
          roleKey: role.role_key,
          riskLevel: role.risk.level,
          approvalPolicy: role.approval_policy,
          templateKey: template.key,
          sections,
          isComplexDocument: true,
          message: `Documento complexo retido (${template.label}, ${sections.length} capítulos): aprovação humana obrigatória (${role.risk.level} / ${role.approval_policy}).`
        }
      };
    }
  }

  try {
    const execCtx = await buildEmployeeExecutionContext(role, tenantId, cleanInstruction, {
      attachments: validAttachments,
      documents: resolvedDocuments,
      excludeTaskId: taskId
    });
    const effectiveDisplayName = execCtx.customName
      ? `${execCtx.customName} (${role.display_name})`
      : role.display_name;

    const sectionStats: ComplexDocumentSectionStat[] = [];
    const chapterBlocks: string[] = [];
    const priorSummaries: string[] = [];
    const groundingMap = new Map<string, LLMGroundingSource>();

    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let totalTokens = 0;
    let totalUsdCost = 0;
    let totalAoaCost = 0;
    let totalEurCost = 0;
    let totalLatencyMs = 0;
    let anyLiveProvider = false;
    let primaryProvider: ModelProvider = 'DETERMINISTIC_FALLBACK';
    let primaryModelUsed = 'deterministic-policy-runner';
    let anyWebSearchUsed = false;
    let lastWebSearchFallbackReason: string | undefined;

    for (let i = 0; i < sections.length; i++) {
      const sectionTitle = sections[i];
      const sectionNumber = i + 1;
      if (cleanProgressId) {
        const cur = progressStore.get(cleanProgressId);
        if (cur) {
          const nextChapters = cur.chapters.map((ch, idx) =>
            idx === i ? { ...ch, status: 'IN_PROGRESS' as const } : ch
          );
          updateProgress({
            status: 'GENERATING',
            currentChapter: sectionNumber,
            currentTitle: sectionTitle,
            percent: Math.min(90, Math.round((i / sections.length) * 85) + 8),
            chapters: nextChapters
          });
        }
      }
      if (i > 0) {
        await sleep(600);
      }

      const outlineText = sections.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
      const priorContext =
        priorSummaries.length > 0
          ? `\nResumo dos capítulos já redigidos (não repita o conteúdo; mantenha coerência terminológica e numérica):\n${priorSummaries.map((sm, idx) => `- Cap. ${idx + 1} (${sections[idx]}): ${sm}`).join('\n')}`
          : '';

      const isLongForm = params.depthMode === 'LONG_FORM' || sections.length >= 7;
      const chapterPrompt = [
        `Estás a redigir o **Capítulo ${sectionNumber} de ${sections.length}** de um ${isLongForm ? 'relatório corporativo longo e aprofundado (15–50 páginas)' : 'documento corporativo formal'} em Português: "${docTitle}" (modelo: ${template.label}).`,
        `Índice completo do documento:\n${outlineText}`,
        `Instrução principal da empresa:\n${cleanInstruction}`,
        priorContext,
        `\nRedige EXCLUSIVAMENTE o conteúdo detalhado do capítulo "${sectionNumber}. ${sectionTitle}".`,
        isLongForm
          ? `Regras obrigatórias (Modo Relatório Longo):\n- Divide o capítulo em exactamente 3 subsecções numeradas: "### ${sectionNumber}.1 ...", "### ${sectionNumber}.2 ..." e "### ${sectionNumber}.3 ...".\n- Desenvolve análise técnica aprofundada, critérios práticos, listas de verificação e pelo menos 1 tabela Markdown (| Item | Valor/Meta | Observação |).\n- Não incluas capa, índice geral nem outros capítulos.\n- Mantém rigor profissional, moeda explícita (AOA quando aplicável) e indica premissas/estimativas.`
          : `Regras obrigatórias de formatação:\n- Não incluas capa, índice geral nem outros capítulos.\n- Usa subtítulos (###), listas objectivas e, quando aplicável, tabelas Markdown bem alinhadas (| Coluna | Valor |).\n- Mantém rigor profissional, moeda explícita (AOA quando aplicável) e não inventes artigos legais ou números sem indicar premissa/estimativa.`
      ]
        .filter(Boolean)
        .join('\n\n');

      const chapterResp = await ModelGateway.getInstance().generate({
        taskId: `${taskId}_cap_${sectionNumber}`,
        roleKey: role.role_key,
        employeeName: effectiveDisplayName,
        systemPrompt: execCtx.systemPrompt,
        userInstruction: chapterPrompt,
        mediaParts: i === 0 ? execCtx.mediaParts : undefined,
        enableWebSearch: Boolean(params.enableWebSearch && i === 0),
        maxTokens: isLongForm ? 2600 : 1400
      });

      const bodyText = normalizeChapterBody(chapterResp.output, sectionTitle);
      chapterBlocks.push(`## ${sectionNumber}. ${sectionTitle}\n\n${bodyText}`);
      priorSummaries.push(summarizeChapter(bodyText, 280));

      sectionStats.push({
        index: sectionNumber,
        title: sectionTitle,
        chars: bodyText.length,
        provider: chapterResp.provider,
        modelUsed: chapterResp.modelUsed,
        latencyMs: chapterResp.latencyMs,
        tokensTotal: chapterResp.tokensUsed.totalTokens,
        isFallback: chapterResp.isFallback
      });

      if (cleanProgressId) {
        const cur = progressStore.get(cleanProgressId);
        if (cur) {
          const nextChapters = cur.chapters.map((ch, idx) =>
            idx === i
              ? {
                  ...ch,
                  status: 'DONE' as const,
                  chars: bodyText.length,
                  latencyMs: chapterResp.latencyMs,
                  provider: chapterResp.provider,
                  isFallback: chapterResp.isFallback
                }
              : ch
          );
          updateProgress({
            percent: Math.min(92, Math.round(((i + 1) / sections.length) * 85) + 8),
            chapters: nextChapters
          });
        }
      }

      totalPromptTokens += chapterResp.tokensUsed.promptTokens;
      totalCompletionTokens += chapterResp.tokensUsed.completionTokens;
      totalTokens += chapterResp.tokensUsed.totalTokens;
      totalUsdCost += chapterResp.costs.usdCost;
      totalAoaCost += chapterResp.costs.aoaCost;
      totalEurCost += chapterResp.costs.eurCost;
      totalLatencyMs += chapterResp.latencyMs;

      if (!chapterResp.isFallback && !anyLiveProvider) {
        anyLiveProvider = true;
        primaryProvider = chapterResp.provider;
        primaryModelUsed = chapterResp.modelUsed;
      } else if (!anyLiveProvider && i === 0) {
        primaryProvider = chapterResp.provider;
        primaryModelUsed = chapterResp.modelUsed;
      }

      if (chapterResp.webSearchUsed) anyWebSearchUsed = true;
      if (chapterResp.webSearchFallbackReason) {
        lastWebSearchFallbackReason = chapterResp.webSearchFallbackReason;
      }
      for (const src of chapterResp.groundingSources || []) {
        if (src?.uri && !groundingMap.has(src.uri)) {
          groundingMap.set(src.uri, src);
        }
      }
    }

    updateProgress({
      status: 'CONSOLIDATING',
      currentChapter: sections.length,
      currentTitle: 'A consolidar índice e documentos finais',
      percent: 95
    });

    const emittedAt = new Date().toISOString();
    const emittedDatePt = emittedAt.slice(0, 10);
    const indexBlock = sections.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
    const consolidatedOutput = [
      `# ${docTitle}`,
      '',
      `**Modelo:** ${template.label} (${template.key})`,
      `**Responsável:** ${effectiveDisplayName} · **Departamento:** ${role.department}`,
      `**Empresa:** ${execCtx.companyName || 'Empresa Activa'} · **Data:** ${emittedDatePt} · **Referência:** ${taskId}`,
      `**Capítulos:** ${sections.length} · **Estado:** ${role.approval_policy === 'AP.HUMAN_REQUIRED' ? 'Validado por Aprovação Humana (HITL)' : 'Emitido para Revisão Executiva'}`,
      '',
      '## Índice',
      '',
      indexBlock,
      '',
      '---',
      '',
      chapterBlocks.join('\n\n---\n\n')
    ].join('\n');

    const groundingSources = Array.from(groundingMap.values());
    const aggregateExecution = {
      taskId,
      provider: primaryProvider,
      modelUsed: primaryModelUsed,
      output: consolidatedOutput,
      tokensUsed: {
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        totalTokens
      },
      costs: {
        usdCost: Number(totalUsdCost.toFixed(6)),
        aoaCost: Number(totalAoaCost.toFixed(2)),
        eurCost: Number(totalEurCost.toFixed(6))
      },
      latencyMs: totalLatencyMs,
      isFallback: !anyLiveProvider,
      webSearchUsed: anyWebSearchUsed,
      ...(lastWebSearchFallbackReason && !anyWebSearchUsed
        ? { webSearchFallbackReason: lastWebSearchFallbackReason }
        : {}),
      groundingSources
    };

    const contextMetadata = {
      customName: execCtx.customName,
      sopTitle: execCtx.sopTitle,
      regulatoryFramework: execCtx.regulatoryFramework,
      companyName: execCtx.companyName,
      isComplexDocument: true,
      templateKey: template.key,
      templateLabel: template.label,
      sectionsCount: sections.length,
      sectionStats,
      webSearchUsed: anyWebSearchUsed,
      ...(lastWebSearchFallbackReason && !anyWebSearchUsed
        ? { webSearchFallbackReason: lastWebSearchFallbackReason }
        : {}),
      groundingSources,
      knowledgeSourcesUsed: execCtx.knowledgeSourcesUsed.map(k => ({
        id: k.id,
        title: k.title,
        category: k.category,
        version: k.version,
        effectiveDate: k.effectiveDate,
        jurisdiction: k.jurisdiction,
        fileKind: k.fileKind,
        sha256: k.sha256,
        score: k.score
      })),
      resolvedTools: execCtx.resolvedTools,
      historyMessagesUsed: execCtx.historyMessagesUsed,
      attachmentsUsed: execCtx.attachmentsUsed,
      systemPromptChars: execCtx.systemPromptChars
    };

    const completedTask = {
      id: taskId,
      tenantId,
      roleKey: role.role_key,
      displayName: effectiveDisplayName,
      customName: execCtx.customName,
      department: role.department,
      riskLevel: role.risk.level,
      approvalPolicy: role.approval_policy,
      approvalId: params.approvalId || null,
      title: docTitle,
      instruction: cleanInstruction,
      status: 'COMPLETED',
      isComplexDocument: true,
      templateKey: template.key,
      sectionsCount: sections.length,
      preferredOutputFormat: finalOutputFormat,
      provider: primaryProvider,
      modelUsed: primaryModelUsed,
      output: consolidatedOutput,
      contextMetadata,
      executedBy: params.userId,
      completedAt: emittedAt
    };

    await db.insert('tasks', taskId, completedTask);

    const requestedChannels = new Set<DeliveryChannel>(['IN_APP']);
    if (params.delivery && typeof params.delivery === 'object') {
      if (Array.isArray(params.delivery.channels)) {
        for (const ch of params.delivery.channels) {
          if (ch === 'IN_APP' || ch === 'EMAIL' || ch === 'WHATSAPP') {
            requestedChannels.add(ch);
          }
        }
      }
      if (typeof params.delivery.email === 'string' && params.delivery.email.trim()) {
        requestedChannels.add('EMAIL');
      }
      if (typeof params.delivery.whatsapp === 'string' && params.delivery.whatsapp.trim()) {
        requestedChannels.add('WHATSAPP');
      }
    }
    const effectiveDelivery: DeliveryTarget = {
      channels: Array.from(requestedChannels),
      ...(typeof params.delivery?.email === 'string' ? { email: params.delivery.email } : {}),
      ...(typeof params.delivery?.whatsapp === 'string' ? { whatsapp: params.delivery.whatsapp } : {}),
      ...(typeof params.delivery?.subject === 'string' ? { subject: params.delivery.subject } : {})
    };
    const deliveries = await deliverTaskResult(completedTask, effectiveDelivery, params.userId || 'operator');

    await db.insert('chat_messages', `msg_out_${taskId}`, {
      id: `msg_out_${taskId}`,
      tenantId,
      roleKey: role.role_key,
      sender: 'ai',
      author: effectiveDisplayName,
      text: consolidatedOutput,
      taskId,
      provider: primaryProvider,
      isComplexDocument: true,
      sectionsCount: sections.length,
      templateLabel: template.label,
      createdAt: emittedAt
    });

    await db.insert('audit_events', `audit_${taskId}`, {
      tenantId,
      taskId,
      roleKey: role.role_key,
      actor: params.userId,
      riskLevel: role.risk.level,
      approvalId: params.approvalId || null,
      templateKey: template.key,
      sectionsCount: sections.length,
      totalChars: consolidatedOutput.length,
      provider: primaryProvider,
      isFallback: !anyLiveProvider,
      eventType: 'COMPLEX_DOCUMENT_COMPLETED',
      timestamp: emittedAt
    });

    const responseBody = {
      status: 'COMPLETED',
      taskId,
      employee: {
        id: role.id,
        role_key: role.role_key,
        display_name: role.display_name,
        customName: execCtx.customName,
        department: role.department,
        risk: role.risk.level,
        approval_policy: role.approval_policy
      },
      execution: aggregateExecution,
      sections: sectionStats,
      template: {
        key: template.key,
        label: template.label
      },
      contextMetadata,
      deliveries,
      persistence: db.getStatus().driver
    };

    updateProgress({
      status: 'COMPLETED',
      currentChapter: sections.length,
      currentTitle: 'Concluído',
      percent: 100,
      result: responseBody
    });

    return {
      httpStatus: 200,
      body: responseBody
    };
  } catch (err: any) {
    updateProgress({
      status: 'FAILED',
      error: err?.message || 'Erro ao gerar documento complexo.'
    });
    return {
      httpStatus: 503,
      body: {
        status: 'EXECUTION_BLOCKED',
        taskId,
        roleKey: role.role_key,
        error: err?.message || 'Erro ao gerar documento complexo.'
      }
    };
  }
}

/**
 * Starts long-form complex document generation (up to 20 chapters / 15-50 pages) in background
 * after synchronously validating RolePack, document ownership, and HITL approvals.
 */
export async function startComplexDocumentAsyncJob(
  params: ExecuteComplexDocumentParams
): Promise<ComplexDocumentPipelineResult> {
  const registry = RolePackRegistry.getInstance();
  const role = registry.get(params.roleKey);
  if (!role) {
    return {
      httpStatus: 404,
      body: { error: `RolePack '${params.roleKey}' not found`, code: 'ROLEPACK_NOT_FOUND' }
    };
  }
  const cleanInstruction = typeof params.instruction === 'string' ? params.instruction.trim() : '';
  if (!cleanInstruction) {
    return {
      httpStatus: 400,
      body: { error: 'instruction is required', code: 'MISSING_INSTRUCTION' }
    };
  }

  const db = DatabaseDriver.getInstance();
  const tenantId = params.tenantId;
  const taskId = `cdoc_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const { template, sections } = resolveTemplateSections(
    params.templateKey,
    params.sections,
    params.maxSections
  );
  const depthMode: 'STANDARD' | 'LONG_FORM' =
    params.depthMode === 'LONG_FORM' || sections.length >= 7 ? 'LONG_FORM' : 'STANDARD';

  // Validate tenant ownership of attached documentIds synchronously
  const reqDocIds = Array.isArray(params.documentIds)
    ? Array.from(new Set(params.documentIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))).slice(0, 5)
    : [];
  for (const docId of reqDocIds) {
    const storedDoc = await db.findById('uploaded_documents', docId);
    if (!storedDoc) {
      return {
        httpStatus: 404,
        body: { error: `Documento '${docId}' não encontrado.`, code: 'DOCUMENT_NOT_FOUND' }
      };
    }
    if (tenantId && storedDoc.data.tenantId && storedDoc.data.tenantId !== tenantId) {
      return {
        httpStatus: 403,
        body: { error: 'CROSS_TENANT_ACCESS_FORBIDDEN' }
      };
    }
  }

  // Enforce HITL synchronously before accepting async background job
  if (role.approval_policy === 'AP.HUMAN_REQUIRED') {
    let approved = false;
    if (params.approvalId && typeof params.approvalId === 'string') {
      const storedApproval = await db.findById('approvals', params.approvalId);
      if (
        storedApproval &&
        storedApproval.data.tenantId === tenantId &&
        storedApproval.data.roleKey === role.role_key &&
        storedApproval.data.status === 'APPROVED'
      ) {
        approved = true;
      } else {
        const gwApproval = ApprovalGateway.getApproval(params.approvalId);
        if (gwApproval && gwApproval.organizationId === tenantId && gwApproval.status === 'APPROVED') {
          approved = true;
        }
      }
    }
    if (!approved) {
      // Delegate to synchronous pipeline to persist the pending HITL approval record cleanly
      return executeComplexDocumentPipeline({ ...params, asyncMode: false });
    }
  }

  const progressId =
    typeof params.progressId === 'string' && params.progressId.trim()
      ? params.progressId.trim().slice(0, 80)
      : `cprog_${Date.now()}_${randomUUID().slice(0, 8)}`;

  pruneStaleProgress();
  const nowIso = new Date().toISOString();
  progressStore.set(progressId, {
    progressId,
    tenantId,
    taskId,
    roleKey: role.role_key,
    templateKey: template.key,
    templateLabel: template.label,
    asyncMode: true,
    depthMode,
    status: 'INITIALIZING',
    currentChapter: 0,
    totalChapters: sections.length,
    currentTitle: sections[0] || '',
    percent: 4,
    chapters: sections.map((s, idx) => ({
      index: idx + 1,
      title: s,
      status: 'PENDING'
    })),
    startedAt: nowIso,
    updatedAt: nowIso
  });

  setImmediate(() => {
    void executeComplexDocumentPipeline({
      ...params,
      progressId,
      depthMode,
      asyncMode: true,
      _preValidatedSkipHitl: true,
      _fixedTaskId: taskId
    }).catch(err => {
      const cur = progressStore.get(progressId);
      if (cur) {
        progressStore.set(progressId, {
          ...cur,
          status: 'FAILED',
          error: err?.message || 'Erro interno na geração assíncrona.',
          updatedAt: new Date().toISOString()
        });
      }
    });
  });

  return {
    httpStatus: 202,
    body: {
      status: 'ACCEPTED_ASYNC',
      progressId,
      taskId,
      roleKey: role.role_key,
      templateKey: template.key,
      templateLabel: template.label,
      totalChapters: sections.length,
      sections,
      depthMode,
      message: `Geração assíncrona iniciada (${sections.length} capítulos). Acompanhe o progresso em directo via GET /api/v1/complex-documents/progress/${progressId}.`
    }
  };
}
