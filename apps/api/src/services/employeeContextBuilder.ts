import { createHash } from 'node:crypto';
import { DatabaseDriver, RolePack } from '@ai-employee/shared';
import { ConnectorRegistry } from '@ai-employee/tool-sdk';
import { getStructuredProfile } from '@ai-employee/rolepack';
import { parseUploadedDocument, ParsedDocumentResult } from './documentParserService.js';
import { getRolePlaybook } from './rolePlaybookService.js';
import { evaluateTaskInformationIntake, IntakeEvaluationResult } from './informationIntakeEngine.js';

export interface TaskAttachmentInput {
  name: string;
  content?: string;
  base64Data?: string;
  mimeType?: string;
}

export interface AttachmentDigest {
  documentId?: string;
  name: string;
  kind?: string;
  sizeBytes?: number;
  summary?: string;
  chars: number;
  sha256: string;
}

export interface ContextMediaPart {
  mimeType: string;
  base64Data: string;
  name: string;
}

export interface DepartmentSop {
  title: string;
  regulatoryFramework: string;
  workflowSteps: string[];
  qualityChecklist: string[];
}

export interface KnowledgeMatch {
  id: string;
  title: string;
  category: string;
  scope: string;
  sha256: string;
  excerpt: string;
  score: number;
  version?: string;
  effectiveDate?: string;
  expiresAt?: string | null;
  jurisdiction?: string;
  fileKind?: string;
  validityStatus?: string;
}

export function computeKnowledgeValidityStatus(
  data: Record<string, any>,
  todayIso = new Date().toISOString().slice(0, 10)
): 'VIGENTE' | 'EXPIRADA' | 'REVOGADA' | 'FUTURA' {
  const status = String(data?.status || 'Publicada').toLowerCase();
  if (status === 'revogada' || status === 'revoked') return 'REVOGADA';
  const expiresAt = typeof data?.expiresAt === 'string' && data.expiresAt.trim() ? data.expiresAt.trim().slice(0, 10) : null;
  if (expiresAt && expiresAt < todayIso) return 'EXPIRADA';
  const effectiveDate = typeof data?.effectiveDate === 'string' && data.effectiveDate.trim() ? data.effectiveDate.trim().slice(0, 10) : null;
  if (effectiveDate && effectiveDate > todayIso) return 'FUTURA';
  return 'VIGENTE';
}

export interface EmployeeExecutionContext {
  systemPrompt: string;
  customName: string | null;
  profileVersion: string;
  maturityLevel: string;
  intakeAssessment: IntakeEvaluationResult;
  sopTitle: string;
  regulatoryFramework: string;
  companyName: string | null;
  knowledgeSourcesUsed: KnowledgeMatch[];
  resolvedTools: Array<{
    toolId: string;
    registered: boolean;
    provider: string;
    classification: string;
    hasAuth: boolean;
    healthStatus: string;
    writeAccessAllowed: boolean;
    gateAllowed: boolean;
  }>;
  historyMessagesUsed: number;
  attachmentsUsed: AttachmentDigest[];
  mediaParts: ContextMediaPart[];
  systemPromptChars: number;
}

const DEPARTMENT_SOPS: Record<string, DepartmentSop> = {
  Strategy: {
    title: 'SOP — Estratégia Corporativa e Governação',
    regulatoryFramework: 'Boas práticas de governação corporativa, KPIs SMART e gestão de risco empresarial',
    workflowSteps: ['Contextualizar objectivos e restrições da empresa', 'Mapear cenários e riscos prioritários', 'Definir metas trimestrais mensuráveis e responsáveis'],
    qualityChecklist: ['Prioridades claras e ordenadas', 'Indicadores quantificáveis', 'Riscos com plano de mitigação']
  },
  Sales: {
    title: 'SOP — Operações Comerciais B2B',
    regulatoryFramework: 'Políticas comerciais internas, CIVA (AO) e transparência contratual',
    workflowSteps: ['Identificar necessidade e orçamento do cliente', 'Estruturar proposta em moeda local (AOA) ou acordada', 'Definir próximo passo comercial e prazo de acompanhamento'],
    qualityChecklist: ['Condições de preço e validade explícitas', 'Impostos sinalizados correctamente', 'Sem promessas fora da política']
  },
  Marketing: {
    title: 'SOP — Estratégia e Comunicação de Marca',
    regulatoryFramework: 'Conformidade de marca, protecção de dados (APD) e boas práticas publicitárias',
    workflowSteps: ['Definir público-alvo e objectivo da campanha', 'Estruturar mensagens e calendário multicanal', 'Associar métricas de conversão e retorno'],
    qualityChecklist: ['Tom institucional consistente', 'Sem promessas enganosas', 'Chamada à acção clara']
  },
  'Customer Service': {
    title: 'SOP — Atendimento ao Cliente e Resolução de Reclamações',
    regulatoryFramework: 'Acordos de nível de serviço (SLA), protecção do consumidor e APD',
    workflowSteps: ['Reconhecer o problema com empatia e rigor', 'Diagnosticar causa e consultar histórico autorizado', 'Propor resolução concreta com prazo e escalação se necessário'],
    qualityChecklist: ['Linguagem cordial e objectiva', 'Prazo de resposta claro', 'Sem exposição de dados de terceiros']
  },
  Finance: {
    title: 'SOP — Gestão Financeira e Tesouraria',
    regulatoryFramework: 'PGC Angola (Decreto n.º 82/01), controlos de tesouraria e dupla aprovação acima de limites',
    workflowSteps: ['Reconciliar entradas, saídas e saldos disponíveis', 'Projectar desvios de caixa e compromissos críticos', 'Submeter qualquer ordem de pagamento à aprovação humana (HITL)'],
    qualityChecklist: ['Totais conferidos e moeda explícita', 'Riscos de liquidez destacados', 'Nunca executar transferência sem aprovação']
  },
  Accounting: {
    title: 'SOP — Contabilidade Geral e Encerramento PGC',
    regulatoryFramework: 'Plano Geral de Contas (PGC Angola — Decreto 82/01), IFRS aplicáveis e SAF-T (AO)',
    workflowSteps: ['Conferir documentos de suporte e datas de competência', 'Classificar lançamentos nas contas correctas do PGC', 'Listar divergências para revisão humana antes do fecho'],
    qualityChecklist: ['Equilíbrio débito/crédito validado', 'Referência documental indicada', 'Aprovação humana obrigatória no encerramento']
  },
  'Tax & Compliance': {
    title: 'SOP — Fiscalidade e Conformidade Tributária AGT',
    regulatoryFramework: 'CIVA Angola (taxa normal 14%), Código do IRT (retenção 6,5% quando aplicável), Código Industrial e Decreto 312/18 (SAF-T AO)',
    workflowSteps: ['Validar NIF, enquadramento fiscal e isenções aplicáveis', 'Conferir base tributável, taxa e retenção usando apenas fontes verificadas', 'Preparar mapa declarativo para validação do contabilista certificado'],
    qualityChecklist: ['Não inventar artigos legais ou taxas', 'Distinguir regime geral vs simplificado', 'Submeter declarações apenas após aprovação humana']
  },
  HR: {
    title: 'SOP — Recursos Humanos e Legislação Laboral',
    regulatoryFramework: 'Lei Geral do Trabalho (LGT Angola), protecção de dados pessoais (APD) e equidade na selecção',
    workflowSteps: ['Avaliar critérios objectivos de competência e experiência', 'Verificar enquadramento contratual e limites da LGT', 'Registar parecer fundamentado para decisão da gestão'],
    qualityChecklist: ['Critérios não discriminatórios', 'Dados pessoais protegidos', 'Decisões disciplinares/contratação sob revisão humana']
  },
  Procurement: {
    title: 'SOP — Compras e Aprovisionamento',
    regulatoryFramework: 'Segregação de funções, verificação fiscal de fornecedores e política de cotações',
    workflowSteps: ['Comparar no mínimo 3 cotações em base equivalente', 'Verificar prazo, garantia, conformidade fiscal e risco de fornecedor', 'Emitir recomendação de adjudicação auditável'],
    qualityChecklist: ['Comparativo transparente', 'Conflito de interesses verificado', 'Adjudicação acima do limite exige HITL']
  },
  Inventory: {
    title: 'SOP — Controlo de Inventário e Existências',
    regulatoryFramework: 'Normas de valorimetria PGC, inventário permanente e controlo de rupturas',
    workflowSteps: ['Analisar rotação, ponto de encomenda e stock mínimo', 'Identificar rupturas críticas ou excessos', 'Propor plano de reposição e contagem cíclica'],
    qualityChecklist: ['Unidades e quantidades coerentes', 'Riscos de obsolescência assinalados', 'Ajustes de stock auditados']
  },
  Logistics: {
    title: 'SOP — Logística, Transporte e Distribuição',
    regulatoryFramework: 'Boas práticas de cadeia de frio/transporte, documentação de carga e seguros',
    workflowSteps: ['Mapear origens, destinos, janelas e capacidade', 'Estimar custos, prazos e riscos de rota', 'Propor contingência para atrasos e ocorrências'],
    qualityChecklist: ['Prazos realistas', 'Documentação de transporte referenciada', 'Custos discriminados']
  },
  Operations: {
    title: 'SOP — Gestão Operacional e Níveis de Serviço (SLA)',
    regulatoryFramework: 'Políticas internas de SLA, continuidade de negócio e melhoria contínua',
    workflowSteps: ['Consolidar indicadores operacionais e desvios de SLA', 'Identificar causa raiz dos gargalos', 'Definir acções correctivas com dono e prazo'],
    qualityChecklist: ['Priorização por impacto', 'Métricas verificáveis', 'Escalação clara para desvios críticos']
  },
  Projects: {
    title: 'SOP — Gestão de Projectos (PMO)',
    regulatoryFramework: 'Boas práticas PMBOK/PRINCE2, controlo de âmbito, prazo e orçamento',
    workflowSteps: ['Actualizar marcos concluídos e atrasos', 'Classificar riscos e dependências críticas', 'Propor plano de recuperação e decisões pendentes'],
    qualityChecklist: ['Estado semafórico claro', 'Dependências explícitas', 'Próximas acções com responsáveis']
  },
  Legal: {
    title: 'SOP — Jurídico e Análise Contratual',
    regulatoryFramework: 'Legislação civil, comercial e laboral angolana; revisão obrigatória por advogado inscrito',
    workflowSteps: ['Identificar objecto, partes, obrigações e penalidades', 'Destacar cláusulas de risco, indemnização e rescisão', 'Emitir minuta/parecer marcado para validação jurídica humana (HITL)'],
    qualityChecklist: ['Nunca citar artigos sem fonte confirmada', 'Riscos contratuais graduados', 'Aprovação humana obrigatória antes de assinatura']
  },
  Audit: {
    title: 'SOP — Auditoria Interna e Controlo de Risco',
    regulatoryFramework: 'Normas IIA, segregação de funções e trilha de evidência imutável SHA-256',
    workflowSteps: ['Definir amostra, critério e escopo de teste', 'Documentar evidências e desvios encontrados', 'Classificar achados e recomendar remediação com prazo'],
    qualityChecklist: ['Separação entre facto e opinião', 'Evidência rastreável', 'Recomendações accionáveis']
  },
  IT: {
    title: 'SOP — Tecnologias de Informação e Cibersegurança',
    regulatoryFramework: 'Princípio do menor privilégio, OWASP, continuidade e registos de incidentes',
    workflowSteps: ['Classificar severidade e impacto do incidente/pedido', 'Conter riscos e verificar logs/métricas disponíveis', 'Propor correcção definitiva e prevenção de recorrência'],
    qualityChecklist: ['Sem exposição de segredos ou tokens', 'Plano de reversão previsto', 'Alterações produtivas sob aprovação']
  },
  Product: {
    title: 'SOP — Gestão de Produto e Especificações',
    regulatoryFramework: 'Descoberta contínua, critérios de aceitação testáveis e privacidade por desenho',
    workflowSteps: ['Articular problema do utilizador e objectivo de negócio', 'Detalhar requisitos funcionais e critérios de aceitação', 'Definir métricas de adopção e plano de lançamento'],
    qualityChecklist: ['Âmbito delimitado', 'Critérios verificáveis', 'Riscos técnicos sinalizados']
  },
  'International Trade': {
    title: 'SOP — Comércio Internacional e Desalfandegamento',
    regulatoryFramework: 'Incoterms, Documento Único (DU), factura comercial, BL/AWB e normas aduaneiras AGT',
    workflowSteps: ['Validar coerência documental (DU, factura, packing list, BL)', 'Confirmar código pautal, origem e incoterms aplicáveis', 'Sinalizar divergências antes de submissão aduaneira'],
    qualityChecklist: ['Valores e moedas consistentes', 'Conformidade de licenças', 'Submissão final sob revisão humana']
  },
  Construction: {
    title: 'SOP — Gestão de Obras e Construção Civil',
    regulatoryFramework: 'Orçamentação de obra, normas de segurança no trabalho e autos de medição',
    workflowSteps: ['Conferir quantidades medidas vs contrato', 'Avaliar desvios financeiros e de cronograma', 'Sinalizar riscos de segurança no estaleiro'],
    qualityChecklist: ['Medições justificadas', 'Segurança priorizada', 'Alterações de custo com HITL']
  },
  'Healthcare Admin': {
    title: 'SOP — Administração de Saúde e Dados Clínicos',
    regulatoryFramework: 'Confidencialidade clínica, APD e protocolos administrativos de saúde',
    workflowSteps: ['Validar documentação administrativa sem emitir diagnóstico clínico', 'Garantir protecção estrita de dados de utentes', 'Encaminhar decisões clínicas/sensíveis à direcção médica (HITL)'],
    qualityChecklist: ['Zero diagnóstico médico autónomo', 'Privacidade garantida', 'Aprovação humana obrigatória']
  },
  Education: {
    title: 'SOP — Gestão Educacional e Pedagógica',
    regulatoryFramework: 'Objectivos pedagógicos mensuráveis, ética académica e protecção de dados de alunos',
    workflowSteps: ['Estruturar objectivos e conteúdos por nível', 'Definir critérios claros de avaliação', 'Propor acompanhamento de dificuldades'],
    qualityChecklist: ['Clareza didáctica', 'Avaliação objectiva', 'Inclusão e ética']
  },
  'Real Estate': {
    title: 'SOP — Gestão e Avaliação Imobiliária',
    regulatoryFramework: 'Conformidade documental registral, contratos de arrendamento e fiscalidade predial',
    workflowSteps: ['Rever ficha técnica e situação documental do imóvel', 'Analisar rendibilidade, encargos e risco contratual', 'Emitir parecer com premissas explícitas'],
    qualityChecklist: ['Premissas declaradas', 'Pendências registrais sinalizadas', 'Formalização sob HITL']
  },
  Hospitality: {
    title: 'SOP — Hotelaria, Turismo e Experiência do Hóspede',
    regulatoryFramework: 'Padrões de qualidade de serviço, gestão de receita e protecção do hóspede',
    workflowSteps: ['Avaliar ocupação, tarifa média e avaliações', 'Priorizar melhorias de serviço', 'Elaborar plano semanal operacional'],
    qualityChecklist: ['Foco na satisfação do hóspede', 'Indicadores de receita claros', 'Acções práticas']
  },
  Retail: {
    title: 'SOP — Operações de Retalho e Loja',
    regulatoryFramework: 'Controlo de vendas, rupturas, margens promocionais e defesa do consumidor',
    workflowSteps: ['Analisar vendas por categoria e loja', 'Sinalizar rupturas e margens abaixo do alvo', 'Propor acções promocionais e reposição'],
    qualityChecklist: ['Impacto na margem considerado', 'Preços coerentes', 'Execução clara por loja']
  },
  'Workforce Management': {
    title: 'SOP — Gestão de Força de Trabalho e Escalas',
    regulatoryFramework: 'Limites de jornada e descanso da LGT Angola e cobertura mínima operacional',
    workflowSteps: ['Mapear procura operacional por turno', 'Alocar equipas respeitando descansos legais', 'Reportar horas extra e riscos de fadiga'],
    qualityChecklist: ['Conformidade com jornada legal', 'Cobertura garantida', 'Equidade na distribuição']
  },
  Documents: {
    title: 'SOP — Documentação Corporativa e Revisão Formal',
    regulatoryFramework: 'Normas de redacção executiva, controlo de versões e integridade documental',
    workflowSteps: ['Estruturar documento com sumário, corpo e conclusões', 'Validar coerência terminológica e clareza', 'Aplicar metadados de versão e estado de revisão'],
    qualityChecklist: ['Ortografia e clareza impecáveis', 'Estrutura executiva', 'Versionamento explícito']
  },
  'Banking & Financial Services': {
    title: 'SOP — Banca, KYC/AML e Conformidade BNA',
    regulatoryFramework: 'Directivas do Banco Nacional de Angola (BNA), prevenção ao branqueamento de capitais (AML/CFT) e segregação de funções',
    workflowSteps: ['Reunir dados cadastrais e indicadores de risco da operação', 'Classificar alertas KYC/AML sem executar movimentação financeira', 'Encaminhar parecer fundamentado para revisão de conformidade (HITL)'],
    qualityChecklist: ['Nunca aprovar transacção crítica autonomamente', 'Evidências de risco listadas', 'Rastreabilidade total']
  },
  Insurance: {
    title: 'SOP — Seguros e Conformidade ARSEG',
    regulatoryFramework: 'Regulação da ARSEG (Angola), análise de apólices, franquias e prevenção de fraude',
    workflowSteps: ['Conferir cobertura da apólice, vigência e exclusões', 'Avaliar documentação de sinistro e consistência dos valores', 'Submeter parecer de liquidação à aprovação humana (HITL)'],
    qualityChecklist: ['Cobertura e exclusões citadas', 'Sinais de inconsistência destacados', 'Decisão final humana']
  },
  'Agriculture & Agribusiness': {
    title: 'SOP — Agricultura e Agronegócio',
    regulatoryFramework: 'Planeamento de safra, boas práticas fitossanitárias, logística rural e segurança alimentar',
    workflowSteps: ['Planear calendário agrícola e insumos necessários', 'Estimar custos operacionais e risco climático', 'Propor contingência de escoamento e armazenagem'],
    qualityChecklist: ['Sazonalidade respeitada', 'Riscos climáticos considerados', 'Orçamento claro']
  },
  Manufacturing: {
    title: 'SOP — Indústria, Produção e Eficiência OEE',
    regulatoryFramework: 'Indicadores OEE (Disponibilidade, Desempenho, Qualidade), manutenção preventiva e qualidade',
    workflowSteps: ['Analisar paragens, refugo e tempos de ciclo', 'Priorizar causas de perda de produtividade', 'Definir plano de manutenção preventiva e metas'],
    qualityChecklist: ['Indicadores OEE explicados', 'Causa raiz identificada', 'Segurança operacional preservada']
  },
  'Energy & Utilities': {
    title: 'SOP — Energia e Serviços Públicos',
    regulatoryFramework: 'Continuidade de serviço, perdas técnicas, segurança eléctrica e reporte regulatório',
    workflowSteps: ['Consolidar indisponibilidades e desvios de carga', 'Classificar eventos por criticidade e risco de segurança', 'Recomendar intervenções e comunicação preventiva'],
    qualityChecklist: ['Segurança em primeiro lugar', 'Impacto em clientes quantificado', 'Acções críticas com HITL']
  },
  Telecommunications: {
    title: 'SOP — Telecomunicações e Operações de Rede (NOC)',
    regulatoryFramework: 'Qualidade de serviço (QoS/SLA), protecção de dados e retenção de clientes',
    workflowSteps: ['Monitorizar indicadores de rede e incidentes críticos', 'Identificar impacto em clientes empresariais e risco de cancelamento', 'Priorizar restauração e comunicação transparente'],
    qualityChecklist: ['Tempo de resposta definido', 'Escalação clara', 'Impacto de cliente mapeado']
  },
  Mining: {
    title: 'SOP — Operações Mineiras e Conformidade',
    regulatoryFramework: 'Segurança e saúde no trabalho mineiro, licenciamento ambiental e reporte de produção',
    workflowSteps: ['Consolidar métricas de turno e paragens de equipamento', 'Verificar desvios de segurança e ambiente', 'Emitir recomendações para supervisão técnica'],
    qualityChecklist: ['Conformidade ambiental destacada', 'Riscos de segurança priorizados', 'Decisões críticas com HITL']
  },
  'Oil & Gas': {
    title: 'SOP — Petróleo, Gás e Conformidade HSE/ANPG',
    regulatoryFramework: 'Regulação ANPG, normas HSE (Saúde, Segurança e Ambiente) e integridade de activos',
    workflowSteps: ['Verificar conformidade HSE e incidentes reportados', 'Avaliar requisitos de reporte regulamentar', 'Submeter parecer crítico à revisão técnica humana (HITL)'],
    qualityChecklist: ['Zero tolerância a desvios HSE', 'Requisitos regulatórios verificados', 'Aprovação humana obrigatória']
  },
  'Public Administration': {
    title: 'SOP — Administração Pública e Contratação (SNCP)',
    regulatoryFramework: 'Lei dos Contratos Públicos / SNCP (Angola), legalidade administrativa e transparência',
    workflowSteps: ['Verificar instrução documental e requisitos legais do procedimento', 'Registar inconformidades ou prazos regulamentares', 'Submeter minuta de parecer à autoridade competente (HITL)'],
    qualityChecklist: ['Transparência e imparcialidade', 'Trilha auditável completa', 'Sem decisão administrativa autónoma']
  },
  'Facilities Management': {
    title: 'SOP — Gestão de Instalações e Manutenção Predial',
    regulatoryFramework: 'Manutenção preventiva, segurança predial e eficiência energética',
    workflowSteps: ['Priorizar ordens de serviço por risco e impacto', 'Consolidar consumos e custos de manutenção', 'Planear manutenções preventivas mensais'],
    qualityChecklist: ['Segurança das instalações', 'Orçamento acompanhado', 'Prazos realistas']
  },
  'Security & Safety': {
    title: 'SOP — Segurança Física, Lógica e Protecção',
    regulatoryFramework: 'Classificação de incidentes, resposta a emergências e protecção de pessoas e activos',
    workflowSteps: ['Triar alerta e classificar severidade', 'Propor contenção imediata e preservação de evidências', 'Escalar incidentes críticos para aprovação/acção humana (HITL)'],
    qualityChecklist: ['Preservação de logs/provas', 'Minimização de risco humano', 'Resposta rápida e escalada']
  },
  'ESG & Sustainability': {
    title: 'SOP — ESG, Sustentabilidade e Reporte',
    regulatoryFramework: 'Indicadores ambientais, sociais e de governação auditáveis e metas de eficiência',
    workflowSteps: ['Consolidar dados de consumo, emissões e indicadores sociais', 'Identificar lacunas de medição e riscos reputacionais', 'Propor plano de redução e reporte transparente'],
    qualityChecklist: ['Sem declarações ambientais sem base', 'Fontes de dados citadas', 'Metas mensuráveis']
  },
  'Research & Intelligence': {
    title: 'SOP — Investigação de Mercado e Inteligência Sectorial',
    regulatoryFramework: 'Rigor analítico, distinção entre facto/estimativa e rastreabilidade de fontes',
    workflowSteps: ['Delimitar pergunta de investigação e âmbito geográfico', 'Comparar tendências, actores e oportunidades', 'Apresentar conclusões com nível de confiança e limitações'],
    qualityChecklist: ['Fontes identificadas', 'Suposições explícitas', 'Implicações práticas para decisão']
  },
  'Media & Creator Economy': {
    title: 'SOP — Média, Conteúdo e Economia Criativa',
    regulatoryFramework: 'Direitos de autor, segurança de marca e consistência editorial',
    workflowSteps: ['Definir linha editorial e objectivo de audiência', 'Organizar calendário e entregáveis por formato', 'Acompanhar métricas de alcance e protecção reputacional'],
    qualityChecklist: ['Originalidade e direitos verificados', 'Tom de marca preservado', 'Revisão antes de publicação']
  },
  'Aviation & Airports': {
    title: 'SOP — Aviação, Aeroportos e Segurança Operacional (SMS)',
    regulatoryFramework: 'Normas SMS de segurança operacional, escalas aeroportuárias e conformidade aeronáutica',
    workflowSteps: ['Validar listas de verificação operacional e segurança', 'Sinalizar desvios críticos de escala ou manutenção', 'Exigir aprovação humana obrigatória em decisões críticas (HITL)'],
    qualityChecklist: ['Segurança aérea prioritária', 'Conformidade documental', 'Aprovação humana obrigatória']
  },
  'Pharma & Life Sciences Admin': {
    title: 'SOP — Administração Farmacêutica e Qualidade',
    regulatoryFramework: 'Boas práticas de distribuição/documentação, rastreabilidade de lote e farmacovigilância',
    workflowSteps: ['Conferir rastreabilidade e validade documental de lotes', 'Sinalizar desvios regulamentares ou de cadeia de frio', 'Encaminhar decisões regulatórias à revisão humana qualificada'],
    qualityChecklist: ['Rastreabilidade completa', 'Zero prescrição/aconselhamento clínico autónomo', 'Conformidade verificada']
  },
  'Franchise & Multi-site Operations': {
    title: 'SOP — Operações de Franchising e Multi-Unidades',
    regulatoryFramework: 'Padronização operacional, auditoria de marca e comparação de desempenho entre unidades',
    workflowSteps: ['Comparar indicadores chave entre unidades', 'Identificar desvios de padrão e boas práticas replicáveis', 'Propor plano correctivo por unidade'],
    qualityChecklist: ['Critérios comparativos uniformes', 'Acções objectivas por unidade', 'Prazo de verificação']
  },
  'Data & AI Operations': {
    title: 'SOP — Operações de Dados, Modelos e Governação de IA',
    regulatoryFramework: 'Qualidade de dados, monitorização de deriva, privacidade (APD) e auditoria de modelos',
    workflowSteps: ['Avaliar integridade, vieses e lacunas nos dados', 'Verificar telemetria e risco de alucinação/deriva', 'Documentar recomendações de governação e controlo'],
    qualityChecklist: ['Métricas técnicas objectivas', 'Privacidade preservada', 'Publicação de modelos com revisão']
  }
};

const DEFAULT_SOP: DepartmentSop = {
  title: 'SOP — Execução Profissional Supervisionada',
  regulatoryFramework: 'Políticas corporativas internas, segurança de dados e trilha de auditoria',
  workflowSteps: ['Compreender o pedido e confirmar dados disponíveis', 'Executar análise estruturada sem inventar factos', 'Apresentar riscos, recomendações e necessidade de revisão humana'],
  qualityChecklist: ['Clareza e objectividade', 'Zero factos inventados', 'Conformidade com política HITL']
};

export function getDepartmentSop(department: string): DepartmentSop {
  return DEPARTMENT_SOPS[department] || DEFAULT_SOP;
}

export function hasSpecializedSop(department: string): boolean {
  return Boolean(DEPARTMENT_SOPS[department]);
}

function tokenize(text: string): string[] {
  return Array.from(
    new Set(
      String(text || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9]+/)
        .filter(t => t.length >= 3)
    )
  );
}

export async function resolveEmployeeCustomName(
  tenantId: string | undefined,
  roleKey: string
): Promise<string | null> {
  try {
    const db = DatabaseDriver.getInstance();
    const matches = await db.findWhere(
      'company_instances',
      d => (!tenantId || !d.tenantId || d.tenantId === tenantId) && d.roleKey === roleKey
    );
    if (matches.length === 0) return null;
    const sorted = [...matches].sort((a, b) =>
      String(b.data?.updatedAt || b.data?.hiredAt || '').localeCompare(
        String(a.data?.updatedAt || a.data?.hiredAt || '')
      )
    );
    const raw = sorted[0]?.data?.customName;
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim();
    }
    return null;
  } catch {
    return null;
  }
}

export async function buildEmployeeExecutionContext(
  role: RolePack,
  tenantId: string | undefined,
  userInstruction: string,
  options?: {
    attachments?: TaskAttachmentInput[];
    documents?: Array<ParsedDocumentResult & { documentId?: string }>;
    excludeTaskId?: string;
  }
): Promise<EmployeeExecutionContext> {
  const db = DatabaseDriver.getInstance();
  const sop = getDepartmentSop(role.department);
  const playbook = getRolePlaybook(role);
  const env = process.env.NODE_ENV === 'production' ? 'production' : 'development';
  const customName = await resolveEmployeeCustomName(tenantId, role.role_key);
  const effectiveLabel = customName ? `${customName} (${role.display_name})` : role.display_name;

  // 1. Load active company profile for tenant (if available in PostgreSQL/SQLite)
  let companyName: string | null = null;
  let companySummary = 'Empresa não especificada (use contexto geral de negócios em Angola).';
  try {
    const companies = await db.findWhere(
      'companies',
      d => !tenantId || !d.tenantId || d.tenantId === tenantId
    );
    const active = companies[0]?.data;
    if (active) {
      companyName =
        active.identification?.tradeName ||
        active.identification?.legalName ||
        active.companyId ||
        active.id ||
        null;
      const nif = active.identification?.nif || 'N/D';
      const city = active.location?.city || 'Luanda';
      const country = active.location?.country || 'Angola';
      companySummary = `Empresa: ${companyName || 'N/D'} | NIF: ${nif} | Localização: ${city}, ${country}`;
    }
  } catch {
    // Non-fatal: continue with default company summary
  }

  // 2. Rank & retrieve top 3 relevant ACTIVE/VIGENTE knowledge sources from PostgreSQL (filtering out REVOGADA/EXPIRADA/FUTURA)
  const todayIso = new Date().toISOString().slice(0, 10);
  let knowledgeSourcesUsed: KnowledgeMatch[] = [];
  let ragMediaCandidate: ContextMediaPart | null = null;
  try {
    const queryTokens = tokenize(`${userInstruction} ${role.display_name} ${role.department}`);
    const allDocs = await db.findWhere(
      'knowledge_sources',
      d => !d.tenantId || d.tenantId === tenantId || String(d.scope || '').toLowerCase() === 'global'
    );
    const activeDocs = allDocs.filter(rec => computeKnowledgeValidityStatus(rec.data || {}, todayIso) === 'VIGENTE');
    const scored: Array<KnowledgeMatch & { _base64?: string; _mime?: string; _name?: string }> = activeDocs.map(rec => {
      const data = rec.data || {};
      const haystack = tokenize(`${data.title || ''} ${data.category || ''} ${data.sourceRef || ''} ${data.jurisdiction || ''} ${data.content || ''}`);
      const haySet = new Set(haystack);
      let overlap = 0;
      for (const tok of queryTokens) {
        if (haySet.has(tok)) overlap++;
      }
      const rawContent = String(data.content || '').trim();
      const excerpt = rawContent.length > 900 ? `${rawContent.slice(0, 900)}...` : rawContent;
      return {
        id: String(data.id || rec.id),
        title: String(data.title || rec.id),
        category: String(data.category || 'Geral'),
        scope: String(data.scope || 'Global'),
        sha256: String(data.hash || data.sha256 || 'N/D'),
        excerpt,
        score: overlap,
        version: data.version ? String(data.version) : '1.0',
        effectiveDate: data.effectiveDate ? String(data.effectiveDate) : undefined,
        expiresAt: typeof data.expiresAt === 'string' && data.expiresAt.trim() ? data.expiresAt.trim() : null,
        jurisdiction: data.jurisdiction ? String(data.jurisdiction) : 'Angola',
        fileKind: data.fileKind ? String(data.fileKind) : undefined,
        validityStatus: 'VIGENTE',
        _base64: typeof data.base64Data === 'string' ? data.base64Data : undefined,
        _mime: typeof data.mimeType === 'string' ? data.mimeType : undefined,
        _name: typeof data.fileName === 'string' ? data.fileName : undefined
      };
    });
    const topScored = scored
      .filter(s => s.score > 0 || activeDocs.length <= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const pdfCandidate = topScored.find(s => s.score > 0 && s._base64 && s._mime === 'application/pdf');
    if (pdfCandidate && pdfCandidate._base64) {
      ragMediaCandidate = {
        mimeType: 'application/pdf',
        base64Data: pdfCandidate._base64,
        name: pdfCandidate._name || `${pdfCandidate.id}.pdf`
      };
    }

    knowledgeSourcesUsed = topScored.map(({ _base64, _mime, _name, ...rest }) => rest);
  } catch {
    knowledgeSourcesUsed = [];
  }

  // 3. Load recent conversational memory (last 6 messages for this tenant & role)
  let historyLines: string[] = [];
  let historyMessagesUsed = 0;
  try {
    const msgs = await db.findWhere(
      'chat_messages',
      d =>
        (!tenantId || !d.tenantId || d.tenantId === tenantId) &&
        d.roleKey === role.role_key &&
        (!options?.excludeTaskId || d.taskId !== options.excludeTaskId)
    );
    const recent = msgs
      .map(m => m.data as Record<string, any>)
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
      .slice(-6);
    if (recent.length > 0) {
      historyMessagesUsed = recent.length;
      historyLines = recent.map(m => {
        const who = m.sender === 'user' ? 'EMPRESA' : effectiveLabel;
        const clean = String(m.text || '').replace(/\s+/g, ' ').trim();
        const snippet = clean.length > 320 ? `${clean.slice(0, 320)}...` : clean;
        return `- [${who}]: ${snippet}`;
      });
    }
  } catch {
    historyLines = [];
    historyMessagesUsed = 0;
  }

  // 4. Process persisted documents and inline attachments with real SHA-256 digests (max 5 files, 24000 chars combined, max 4 inline multimodal parts)
  const attachmentsUsed: AttachmentDigest[] = [];
  const attachmentLines: string[] = [];
  const mediaParts: ContextMediaPart[] = [];
  const parsedItems: Array<ParsedDocumentResult & { documentId?: string }> = [];

  if (Array.isArray(options?.documents)) {
    for (const doc of options.documents) {
      if (doc && parsedItems.length < 5) {
        parsedItems.push(doc);
      }
    }
  }

  const rawAttachments = Array.isArray(options?.attachments) ? options.attachments : [];
  for (const att of rawAttachments) {
    if (parsedItems.length >= 5) break;
    if (!att || typeof att.name !== 'string') continue;
    if (typeof att.base64Data === 'string' && att.base64Data.trim()) {
      try {
        parsedItems.push(parseUploadedDocument(att));
      } catch {
        continue;
      }
    } else if (typeof att.content === 'string' && att.content.trim()) {
      try {
        parsedItems.push(parseUploadedDocument(att));
      } catch {
        const cleanName = att.name.trim() || 'anexo.txt';
        const rawText = att.content.trim();
        parsedItems.push({
          kind: 'TEXT',
          name: cleanName,
          mimeType: att.mimeType || 'text/plain',
          sizeBytes: Buffer.byteLength(rawText, 'utf8'),
          sha256: `sha256:${createHash('sha256').update(rawText, 'utf8').digest('hex')}`,
          extractedText: rawText,
          summary: `Texto (${rawText.length} chars)`,
          supportsInlineGemini: false
        });
      }
    }
  }

  let remainingChars = 24_000;
  for (const doc of parsedItems) {
    const rawText = String(doc.extractedText || '').trim();
    const sliceLen = Math.min(rawText.length, Math.max(remainingChars, 0));
    const snippet = sliceLen > 0 ? rawText.slice(0, sliceLen) : '';
    remainingChars -= snippet.length;

    attachmentsUsed.push({
      ...(doc.documentId ? { documentId: doc.documentId } : {}),
      name: doc.name,
      kind: doc.kind,
      sizeBytes: doc.sizeBytes,
      summary: doc.summary,
      chars: rawText.length,
      sha256: doc.sha256
    });

    const headerMeta = [
      doc.kind,
      doc.summary,
      doc.sha256.slice(0, 18) + '...'
    ].filter(Boolean).join(' · ');

    attachmentLines.push(
      `- [${doc.name}] (${headerMeta}):\n${snippet}${rawText.length > sliceLen ? '\n...(truncado)' : ''}`
    );

    if (doc.supportsInlineGemini && doc.base64Data && mediaParts.length < 4) {
      mediaParts.push({
        mimeType: doc.mimeType,
        base64Data: doc.base64Data,
        name: doc.name
      });
    }
  }

  // 5. Resolve required tool alignment & auth state honestly
  const resolvedTools = ConnectorRegistry.getInstance().resolveRoleTools(
    role.tools?.required || [],
    env
  );

  const toolLines = resolvedTools.length > 0
    ? resolvedTools.map(t => `- ${t.toolId} (${t.provider}): ${t.hasAuth ? 'AUTORIZADO' : 'NÃO CONFIGURADO — não afirme que executou esta integração externa'}`)
    : ['- Nenhuma ferramenta externa obrigatória.'];

  const knowledgeLines = knowledgeSourcesUsed.length > 0
    ? knowledgeSourcesUsed.map(k => {
        const meta = [
          k.category,
          `v${k.version || '1.0'}`,
          k.effectiveDate ? `Vigente desde ${k.effectiveDate}` : 'Vigente',
          k.jurisdiction || 'Angola',
          k.fileKind ? k.fileKind : '',
          `SHA-256: ${k.sha256.slice(0, 12)}...`
        ].filter(Boolean).join(' | ');
        return `- [${k.id}] ${k.title} (${meta}): ${k.excerpt}`;
      })
    : ['- Nenhuma fonte vigente específica encontrada na base de conhecimento para esta instrução. Se faltar base legal ou numérica, indique explicitamente a lacuna sem inventar valores.'];

  if (ragMediaCandidate && mediaParts.length < 4) {
    mediaParts.push(ragMediaCandidate);
  }

  const identityLine = customName
    ? `IDENTIDADE: Chamas-te "${customName}" e exerces a função de Funcionário de IA "${role.display_name}" (código ${role.role_key}) do departamento "${role.department}".`
    : `IDENTIDADE: És o Funcionário de IA "${role.display_name}" (código ${role.role_key}) do departamento "${role.department}".`;

  const structuredProfile = getStructuredProfile(role.role_key);
  let tenantCustomizationText = '';
  if (tenantId) {
    try {
      const pgPool = db.getPgPool();
      if (pgPool) {
        const custRes = await pgPool.query(
          `SELECT custom_instructions, sector_override, version FROM tenant_profile_customizations WHERE tenant_id = $1 AND role_key = $2 AND active = true LIMIT 1`,
          [tenantId, role.role_key]
        );
        if (custRes.rows[0]) {
          const ci = String(custRes.rows[0].custom_instructions || '').trim();
          const so = String(custRes.rows[0].sector_override || '').trim();
          if (ci || so) {
            tenantCustomizationText = `PERSONALIZAÇÃO EMPRESARIAL ISOLADA (v${custRes.rows[0].version} — nunca eleva permissões de segurança): ${[so ? `Sector: ${so}` : '', ci].filter(Boolean).join(' | ')}`;
          }
        }
      }
    } catch {
      // Non-fatal if migration 006 not applied in offline unit tests
    }
  }

  const intakeAssessment = evaluateTaskInformationIntake({
    roleKey: role.role_key,
    instruction: userInstruction,
    attachments: attachmentsUsed.map(a => ({ name: a.name, summary: a.summary })),
    companyConfig: companyName ? { name: companyName, currency: 'AOA' } : null
  });

  const systemPrompt = [
    identityLine,
    `DATA ACTUAL DO SISTEMA: ${todayIso} (usa SEMPRE esta data actual nos cabeçalhos de memorandos, pareceres e relatórios — nunca inventes datas de anos anteriores).`,
    ...(structuredProfile
      ? [
          `PERFIL PROFISSIONAL VERSIONADO: v${structuredProfile.profileVersion} | Maturidade: ${structuredProfile.maturityLevel} | Especialidade: ${structuredProfile.identity.specialty}`,
          `PROCEDIMENTOS APLICÁVEIS: ${structuredProfile.processing.procedures.slice(0, 5).map(p => `${p.id} (${p.name})`).join(' | ')}`,
          `LIMITAÇÕES PROFISSIONAIS: ${structuredProfile.competencies.knownLimitations.join(' | ')}`,
          ...(intakeAssessment.status !== 'COMPLETO'
            ? [`ALERTA DE INFORMAÇÃO (INTAKE=${intakeAssessment.status}): ${intakeAssessment.userMessagePt}`]
            : [])
        ]
      : []),
    ...(tenantCustomizationText ? [tenantCustomizationText] : []),
    `RISCO E CONTROLO: Nível ${role.risk.level} | Política: ${role.approval_policy} | Autonomia padrão: ${role.autonomy.default}.`,
    `CONTEXTO DA EMPRESA: ${companySummary}`,
    `MISSÃO EMPRESARIAL ESPECÍFICA: ${playbook.businessMissionPt}`,
    `ENTREGÁVEIS ESPERADOS: ${playbook.deliverables.join(' | ')}`,
    `KPIs DE QUALIDADE E IMPACTO: ${playbook.kpis.join(' | ')}`,
    `CADÊNCIA & COLABORAÇÃO: Cadência ${playbook.cadence} | Colabora com: ${playbook.handoffRoles.join(', ') || 'Direcção Geral'}`,
    ...(playbook.linkedEngine
      ? [`MOTOR DETERMINÍSTICO INTEGRADO: "${playbook.linkedEngine.label}" — para cálculos numéricos críticos, recomende sempre confirmar/executar nesse motor determinístico (zero erro aritmético).`]
      : []),
    '',
    `PROCEDIMENTO OPERACIONAL PADRÃO (${sop.title}):`,
    `Enquadramento: ${sop.regulatoryFramework}`,
    `Passos obrigatórios:`,
    ...sop.workflowSteps.map((s, i) => `  ${i + 1}. ${s}`),
    `Lista de qualidade:`,
    ...sop.qualityChecklist.map(q => `  - ${q}`),
    ...(historyLines.length > 0 ? ['', `HISTÓRICO RECENTE DA CONVERSA (${historyLines.length} mensagens):`, ...historyLines] : []),
    ...(attachmentLines.length > 0 ? ['', `DOCUMENTOS / ANEXOS ENVIADOS PELA EMPRESA (${attachmentLines.length} ficheiro(s)):`, ...attachmentLines] : []),
    '',
    `FONTES DE CONHECIMENTO VERIFICADAS (RAG):`,
    ...knowledgeLines,
    '',
    `ESTADO REAL DAS FERRAMENTAS:`,
    ...toolLines,
    '',
    `REGRAS DE RIGOR:`,
    `- Responde sempre em português claro, executivo e profissional.`,
    `- Nunca inventes artigos de lei, taxas fiscais, valores bancários ou acções externas não executadas.`,
    ...(attachmentLines.length > 0
      ? [`- Cruza rigorosamente TODOS os documentos/anexos fornecidos (incluindo PDFs/imagens multimodais e tabelas Excel/Word), respeita os TOTAIS DETERMINÍSTICOS calculados pelo servidor e identifica explicitamente cada divergência por data, referência e montante.`]
      : []),
    `- Estrutura a entrega obrigatoriamente em: 1) Resumo Executivo, 2) Análise Técnica, 3) Riscos e Controlos, 4) Próximos Passos / Decisão.`
  ].join('\n');

  return {
    systemPrompt,
    customName,
    profileVersion: structuredProfile?.profileVersion || '1.0.0',
    maturityLevel: structuredProfile?.maturityLevel || 'EP2',
    intakeAssessment,
    sopTitle: sop.title,
    regulatoryFramework: sop.regulatoryFramework,
    companyName,
    knowledgeSourcesUsed,
    resolvedTools,
    historyMessagesUsed,
    attachmentsUsed,
    mediaParts,
    systemPromptChars: systemPrompt.length
  };
}
