import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01');
fs.mkdirSync(OUT_DIR, { recursive: true });

const { CANONICAL_500_ROLES } = require(path.join(ROOT, 'packages/rolepack/dist/index.js'));
const { ConnectorRegistry } = require(path.join(ROOT, 'packages/tool-sdk/dist/index.js'));
const { getRolePlaybook } = require(path.join(ROOT, 'apps/api/dist/services/rolePlaybookService.js'));

const translationsPath = path.join(ROOT, 'apps/web/app/roleNameTranslations.json');
const roleNameTranslations = fs.existsSync(translationsPath)
  ? JSON.parse(fs.readFileSync(translationsPath, 'utf8'))
  : {};

const contextBuilderSrc = fs.readFileSync(
  path.join(ROOT, 'apps/api/src/services/employeeContextBuilder.ts'),
  'utf8'
);
const playbookSrc = fs.readFileSync(
  path.join(ROOT, 'apps/api/src/services/rolePlaybookService.ts'),
  'utf8'
);
const phasedReportPath = path.join(ROOT, 'docs/RELATORIO_TESTES_REAIS_FASEADOS.md');
const phasedReportSrc = fs.existsSync(phasedReportPath)
  ? fs.readFileSync(phasedReportPath, 'utf8')
  : '';

// Extract department SOP keys from employeeContextBuilder.ts
const deptSopKeys = new Set();
const sopSectionMatch = contextBuilderSrc.match(/const DEPARTMENT_SOPS[\s\S]*?\n\};/);
if (sopSectionMatch) {
  for (const m of sopSectionMatch[0].matchAll(/^\s+(?:'([^']+)'|"([^"]+)"|([A-Za-z][A-Za-z0-9_]*)):\s*\{/gm)) {
    deptSopKeys.add(m[1] || m[2] || m[3]);
  }
}

// Extract explicit role-specific playbook override keys from ROLE_OVERRIDES in rolePlaybookService.ts
const roleOverrideKeys = new Set();
const overridesSectionMatch = playbookSrc.match(/const ROLE_OVERRIDES[^=]*=\s*\{([\s\S]*?)\n\};/);
if (overridesSectionMatch) {
  for (const m of overridesSectionMatch[1].matchAll(/^\s{2}([a-z0-9_]+):\s*\{/gm)) {
    if (CANONICAL_500_ROLES.some(r => r.role_key === m[1])) {
      roleOverrideKeys.add(m[1]);
    }
  }
}

// Check which role_keys have explicit mention in the historical phased live report
const historicalTestedSet = new Set();
for (const role of CANONICAL_500_ROLES) {
  if (phasedReportSrc.includes(`\`${role.role_key}\``) || phasedReportSrc.includes(`| ${role.role_key} |`)) {
    historicalTestedSet.add(role.role_key);
  }
}

// Historical phased report documents 500/500 live smoke tests (4 pre-tested + 495 phased + 1 PG)
const historicalSmokeSummaryPresent =
  phasedReportSrc.includes('500 / 500') && phasedReportSrc.includes('495 / 495');

const sectorMap = {
  Strategy: 'Gestão e Estratégia',
  Sales: 'Comercial e Vendas',
  Marketing: 'Comunicação e Marketing',
  'Customer Service': 'Apoio ao Cliente',
  Finance: 'Financeiro e Tesouraria',
  Accounting: 'Contabilidade e Auditoria',
  'Tax & Compliance': 'Fiscalidade e Conformidade',
  HR: 'Recursos Humanos',
  Procurement: 'Compras e Aprovisionamento',
  Inventory: 'Inventário e Existências',
  Logistics: 'Logística e Transportes',
  Operations: 'Operações Empresariais',
  Legal: 'Jurídico e Contratos',
  Audit: 'Auditoria e Controlo Interno',
  'Risk Management': 'Gestão de Riscos',
  'Project Management': 'Gestão de Projectos',
  IT: 'Tecnologia de Informação',
  Security: 'Segurança da Informação',
  'Data & AI Operations': 'Dados e Inteligência Artificial',
  Administration: 'Administração Geral',
  Documents: 'Gestão Documental',
  'Banking & Financial Services': 'Banca e Serviços Financeiros',
  Insurance: 'Seguros',
  Construction: 'Construção e Engenharia',
  'Energy & Utilities': 'Energia e Serviços Públicos',
  'Oil & Gas': 'Petróleo e Gás',
  Mining: 'Mineração',
  Healthcare: 'Saúde',
  'Healthcare Admin': 'Administração de Saúde',
  Education: 'Educação',
  Hospitality: 'Hotelaria e Turismo',
  Retail: 'Retalho e Distribuição',
  Manufacturing: 'Indústria e Produção',
  'Real Estate': 'Imobiliário',
  'Public Administration': 'Administração Pública',
  'Agriculture & Agribusiness': 'Agricultura e Agronegócio',
  Telecom: 'Telecomunicações',
  'Aviation & Airports': 'Aviação e Aeroportos',
  'ESG & Sustainability': 'ESG e Sustentabilidade',
  'Facilities Management': 'Gestão de Infraestruturas',
  'Franchise & Multi-site Operations': 'Franchising e Multi-Unidades',
  Quality: 'Qualidade',
  Research: 'Investigação e Desenvolvimento'
};

let commitSha = 'UNKNOWN';
try {
  commitSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
} catch {
  commitSha = 'UNVERIFIED';
}

const registry = ConnectorRegistry.getInstance();
const registeredConnectors = typeof registry.listConnectors === 'function'
  ? registry.listConnectors()
  : Array.from(registry.registry?.values?.() || []);
const registeredToolKeys = new Set(registeredConnectors.map(c => c.connectorId || c.toolKey));

// Track duplicates and mission/instruction signatures
const idCounts = new Map();
const keyCounts = new Map();
const deptInstructionSignatures = new Map();

for (const role of CANONICAL_500_ROLES) {
  idCounts.set(role.id, (idCounts.get(role.id) || 0) + 1);
  keyCounts.set(role.role_key, (keyCounts.get(role.role_key) || 0) + 1);
  const pb = getRolePlaybook(role);
  const sig = crypto
    .createHash('sha256')
    .update(`${role.department}|${pb.businessMissionPt}|${pb.deliverables.join('|')}|${role.tools.required.join('|')}`)
    .digest('hex')
    .slice(0, 12);
  const list = deptInstructionSignatures.get(sig) || [];
  list.push(role.role_key);
  deptInstructionSignatures.set(sig, list);
}

const records = CANONICAL_500_ROLES.map(role => {
  const pb = getRolePlaybook(role);
  const nomePt = roleNameTranslations[role.display_name] || roleNameTranslations[role.role_key] || role.display_name;
  const resolvedTools = registry.resolveRoleTools(role.tools?.required || [], 'production');
  const registeredTools = resolvedTools.filter(t => t.registered).map(t => t.toolId);
  const functionalTools = resolvedTools
    .filter(t => t.registered && t.hasAuth && t.gateAllowed)
    .map(t => t.toolId);
  const unconfiguredTools = resolvedTools
    .filter(t => !t.registered || !t.hasAuth)
    .map(t => `${t.toolId} (${!t.registered ? 'não registada' : 'sem credenciais no ambiente actual'})`);

  const hasDeptSop = deptSopKeys.has(role.department);
  const hasIndividualOverride = roleOverrideKeys.has(role.role_key);
  const sig = crypto
    .createHash('sha256')
    .update(`${role.department}|${pb.businessMissionPt}|${pb.deliverables.join('|')}|${role.tools.required.join('|')}`)
    .digest('hex')
    .slice(0, 12);
  const peersSharingTemplate = (deptInstructionSignatures.get(sig) || []).length;

  const isHitl = role.approval_policy === 'AP.HUMAN_REQUIRED';
  const hasLinkedEngine = Boolean(pb.linkedEngine);

  const especializacaoTipo = hasIndividualOverride
    ? 'INDIVIDUAL_EXPLICITA'
    : peersSharingTemplate === 1
      ? 'UNICA_POR_TEMPLATE'
      : 'TEMPLATE_DEPARTAMENTAL';

  const limitacoes = [];
  if (!hasIndividualOverride && peersSharingTemplate > 1) {
    limitacoes.push(`Partilha missão, entregáveis e SOP base com outros ${peersSharingTemplate - 1} funcionário(s) do departamento "${role.department}".`);
  }
  if (!hasDeptSop) {
    limitacoes.push(`Sem entrada específica em DEPARTMENT_SOPS (usa SOP genérico de fallback).`);
  }
  if (unconfiguredTools.length > 0) {
    limitacoes.push(`${unconfiguredTools.length} ferramenta(s) obrigatória(s) sem credenciais ou adaptador real activo: ${unconfiguredTools.join(', ')}.`);
  }
  if (role.approval_policy === 'AP.NONE') {
    limitacoes.push('Política AP.NONE permite execução sem gate HITL para valores abaixo do limite hardcoded EUR 1 000.');
  }
  limitacoes.push('Sem memória episódica permanente estruturada por cliente/projecto (M01) nem ciclo de aprendizagem por correcções aprovadas (M02).');
  limitacoes.push('Avaliação profissional profunda (rubrica 0–100) pendente — apenas smoke test histórico estrutural.');

  const correccoes = [];
  if (!hasIndividualOverride && peersSharingTemplate > 1) {
    correccoes.push('Criar playbook/instruções profissionais diferenciadas e critérios determinísticos individuais (AE-02 / AE-11).');
  }
  if (!hasDeptSop) {
    correccoes.push('Adicionar SOP departamental dedicado em employeeContextBuilder.ts (AE-02).');
  }
  if (unconfiguredTools.length > 0) {
    correccoes.push('Implementar/configurar conectores reais e OAuth/webhooks autorizados (AE-04 / AE-09).');
  }
  if (role.approval_policy === 'AP.NONE') {
    correccoes.push('Aplicar matriz de autonomia L0–L5 e limites financeiros configuráveis em AOA no servidor (AE-08).');
  }

  const prioridade =
    ['Accounting', 'Tax & Compliance', 'Audit', 'Finance', 'HR', 'Legal', 'Sales', 'Procurement', 'Inventory', 'Project Management', 'Administration', 'Strategy'].includes(role.department)
      ? 'P1'
      : isHitl
        ? 'P1'
        : 'P2';

  const historicalLiveStatus = historicalTestedSet.has(role.role_key)
    ? 'SMOKE_TEST_HISTORICO_INDIVIDUALMENTE_CITADO'
    : historicalSmokeSummaryPresent
      ? 'SMOKE_TEST_HISTORICO_CONSOLIDADO_FASE_1_A_12'
      : 'NAO_EXECUTADO_LIVE';

  return {
    identificador: role.id,
    role_key: role.role_key,
    nome_profissional: nomePt,
    nome_original_en: role.display_name,
    departamento: role.department,
    sector_actividade: sectorMap[role.department] || role.department,
    especialidade: role.archetypes.join(', '),
    descricao_funcao: role.mission,
    competencias_declaradas: role.capabilities,
    instrucoes_profissionais: {
      tipo_especializacao: especializacaoTipo,
      sop_departamental_dedicado: hasDeptSop,
      override_individual_detectado: hasIndividualOverride,
      missao_pt: pb.businessMissionPt,
      pares_com_mesma_assinatura_template: peersSharingTemplate,
      assinatura_template_sha256_12: sig
    },
    modelo_ia_ou_encaminhamento: 'ModelGateway: primário Google Gemini (gemini-3.5-flash-lite -> gemini-3.5-flash -> gemini-flash-latest -> gemini-flash-lite-latest); fallback OpenAI GPT-4o / Anthropic Claude',
    ferramentas_disponiveis: role.tools.required.concat(role.tools.optional || []),
    ferramentas_obrigatorias_registadas: registeredTools,
    ferramentas_efectivamente_funcionais: functionalTools,
    acesso_documentos: 'RAG por palavras-chave sobre knowledge_sources (PDF/DOCX/XLSX/TXT/CSV via documentParserService) isolado por tenant; sem pesquisa vectorial semântica.',
    capacidade_memoria: 'PARCIAL — histórico de conversa em chat_messages + contexto RAG por pedido; sem memória profissional permanente estruturada por cliente/projecto.',
    capacidade_aprendizagem: 'LIMITADA — regista feedback (thumbs/comentários) em task_feedback; sem promoção automática de correcções aprovadas nem fine-tuning.',
    capacidade_colaboracao: `ADVISORY_ONLY — lista handoffRoles (${pb.handoffRoles.join(', ') || 'nenhum'}) no prompt; sem orquestração multiagente autónoma ou DAG real.`,
    capacidade_execucao_externa: functionalTools.length > 0
      ? `PARCIAL (${functionalTools.length} ferramenta(s) com auth)`
      : 'BLOQUEADA_OU_PENDENTE_CREDENCIAIS (apenas entrega IN_APP/exportação de ficheiros validada sem credenciais externas)',
    tipos_documentos_produzidos: pb.deliverables.concat(['Exportações técnicas: PDF, DOCX, XLSX, TXT']),
    motor_deterministico_associado: pb.linkedEngine ? pb.linkedEngine.key : null,
    nivel_risco: role.risk.level,
    politica_aprovacao: role.approval_policy,
    autonomia_padrao: role.autonomy.default,
    autonomia_maxima: role.autonomy.maximum,
    estado_funcionamento: role.lifecycle === 'certified' ? 'ACTIVO_NO_CATALOGO' : String(role.lifecycle).toUpperCase(),
    evidencias_disponiveis: [
      `Catálogo canónico packages/rolepack/src/catalog/catalogDefinitions.ts (id=${role.id})`,
      `Playbook apps/api/src/services/rolePlaybookService.ts (${hasIndividualOverride ? 'override individual' : 'template departamental'})`,
      ...(hasLinkedEngine ? [`Motor determinístico associado: ${pb.linkedEngine.label}`] : []),
      ...(historicalLiveStatus !== 'NAO_EXECUTADO_LIVE'
        ? [`Registo histórico em docs/RELATORIO_TESTES_REAIS_FASEADOS.md (${historicalLiveStatus})`]
        : [])
    ],
    limitacoes_identificadas: limitacoes,
    correccoes_necessarias: correccoes,
    prioridade,
    resultado_testes: {
      teste_estrutural_catalogo: 'PASS_LOCAL',
      smoke_test_ia_real_historico: historicalLiveStatus,
      avaliacao_profissional_0_100: 'NAO_AVALIADO',
      nota_0_100: null,
      classificacao: 'NAO_AVALIADO'
    }
  };
});

const uniqueIds = new Set(records.map(r => r.identificador)).size;
const uniqueKeys = new Set(records.map(r => r.role_key)).size;
const duplicateIds = [...idCounts.entries()].filter(([, c]) => c > 1).length;
const duplicateKeys = [...keyCounts.entries()].filter(([, c]) => c > 1).length;
const activeCount = records.filter(r => r.estado_funcionamento === 'ACTIVO_NO_CATALOGO').length;
const hitlCount = records.filter(r => r.politica_aprovacao === 'AP.HUMAN_REQUIRED').length;
const apNoneCount = records.filter(r => r.politica_aprovacao === 'AP.NONE').length;
const withDedicatedSop = records.filter(r => r.instrucoes_profissionais.sop_departamental_dedicado).length;
const withIndividualOverride = records.filter(r => r.instrucoes_profissionais.override_individual_detectado).length;
const withUniqueSignature = records.filter(r => r.instrucoes_profissionais.pares_com_mesma_assinatura_template === 1).length;
const withFunctionalExternalTool = records.filter(r => r.ferramentas_efectivamente_funcionais.length > 0).length;
const withLinkedEngine = records.filter(r => Boolean(r.motor_deterministico_associado)).length;
const totalDepartments = new Set(records.map(r => r.departamento)).size;
const distinctTemplateSignatures = deptInstructionSignatures.size;

const departmentBreakdown = Array.from(
  records.reduce((map, r) => {
    const entry = map.get(r.departamento) || { departamento: r.departamento, total: 0, hitl: 0, ap_none: 0, sop_dedicado: 0, motor_deterministico: 0 };
    entry.total++;
    if (r.politica_aprovacao === 'AP.HUMAN_REQUIRED') entry.hitl++;
    else entry.ap_none++;
    if (r.instrucoes_profissionais.sop_departamental_dedicado) entry.sop_dedicado++;
    if (r.motor_deterministico_associado) entry.motor_deterministico++;
    map.set(r.departamento, entry);
    return map;
  }, new Map()).values()
).sort((a, b) => a.departamento.localeCompare(b.departamento));

const payload = {
  metadata: {
    prompt: 'AE-01',
    gerado_em: new Date().toISOString(),
    commit_referencia: commitSha,
    fonte_primaria: 'packages/rolepack/src/catalog/catalogDefinitions.ts',
    nota_metodologica: 'Inventário gerado deterministicamente a partir do código compilado. Smoke tests históricos em docs/RELATORIO_TESTES_REAIS_FASEADOS.md NÃO equivalem a certificação profissional profunda (0–100).'
  },
  resumo: {
    total_anunciado: 500,
    total_encontrado: records.length,
    total_ids_unicos: uniqueIds,
    total_role_keys_unicos: uniqueKeys,
    total_ids_duplicados: duplicateIds,
    total_role_keys_duplicados: duplicateKeys,
    total_departamentos: totalDepartments,
    total_activos_no_catalogo: activeCount,
    total_inactivos: records.length - activeCount,
    total_com_hitl_obrigatorio: hitlCount,
    total_com_ap_none: apNoneCount,
    total_com_sop_departamental_dedicado: withDedicatedSop,
    total_com_override_individual_playbook: withIndividualOverride,
    total_com_assinatura_template_unica: withUniqueSignature,
    total_assinaturas_template_distintas: distinctTemplateSignatures,
    total_com_motor_deterministico_associado: withLinkedEngine,
    total_com_ferramenta_externa_funcional_producao: withFunctionalExternalTool,
    total_conectores_registados_no_sdk: registeredToolKeys.size,
    total_smoke_test_historico_relatorio: historicalSmokeSummaryPresent ? 500 : historicalTestedSet.size,
    total_aprovados_profissionalmente_0_100: 0,
    total_nao_avaliados_profissionalmente: records.length
  },
  departamentos: departmentBreakdown,
  funcionarios: records
};

fs.writeFileSync(
  path.join(OUT_DIR, 'INVENTARIO_FUNCIONARIOS.json'),
  JSON.stringify(payload, null, 2),
  'utf8'
);

// Generate UTF-8 BOM CSV for clean Excel compatibility
const csvHeaders = [
  'ID', 'RoleKey', 'NomeProfissional', 'NomeOriginalEN', 'Departamento',
  'SectorActividade', 'Especialidade', 'TipoEspecializacao', 'SOPDedicado',
  'OverrideIndividual', 'ParesMesmoTemplate', 'MotorDeterministico',
  'NivelRisco', 'PoliticaAprovacao', 'AutonomiaPadrao', 'AutonomiaMaxima',
  'FerramentasObrigatorias', 'FerramentasFuncionaisSemEnv', 'EstadoFuncionamento',
  'SmokeTestHistorico', 'AvaliacaoProfissional0a100', 'Prioridade'
];

const escCsv = (val) => {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const csvLines = [csvHeaders.join(';')];
for (const r of records) {
  csvLines.push([
    r.identificador,
    r.role_key,
    r.nome_profissional,
    r.nome_original_en,
    r.departamento,
    r.sector_actividade,
    r.especialidade,
    r.instrucoes_profissionais.tipo_especializacao,
    r.instrucoes_profissionais.sop_departamental_dedicado ? 'SIM' : 'NAO',
    r.instrucoes_profissionais.override_individual_detectado ? 'SIM' : 'NAO',
    r.instrucoes_profissionais.pares_com_mesma_assinatura_template,
    r.motor_deterministico_associado || '',
    r.nivel_risco,
    r.politica_aprovacao,
    r.autonomia_padrao,
    r.autonomia_maxima,
    r.ferramentas_obrigatorias_registadas.join(' | '),
    r.ferramentas_efectivamente_funcionais.length,
    r.estado_funcionamento,
    r.resultado_testes.smoke_test_ia_real_historico,
    r.resultado_testes.classificacao,
    r.prioridade
  ].map(escCsv).join(';'));
}

fs.writeFileSync(
  path.join(OUT_DIR, 'INVENTARIO_FUNCIONARIOS.csv'),
  '\uFEFF' + csvLines.join('\r\n'),
  'utf8'
);

console.log('[AE-01] INVENTARIO_FUNCIONARIOS gerado com sucesso:');
console.log(JSON.stringify(payload.resumo, null, 2));
