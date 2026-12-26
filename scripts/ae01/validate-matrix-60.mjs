import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01');
const jsonPath = path.join(OUT_DIR, 'MATRIZ_60_MELHORIAS.json');
const mdPath = path.join(OUT_DIR, 'MATRIZ_60_MELHORIAS.md');

const VALID_STATES = new Set([
  'NAO_IMPLEMENTADO',
  'APENAS_INTERFACE',
  'SIMULADO',
  'PARCIAL',
  'IMPLEMENTADO_NAO_VALIDADO',
  'VALIDADO_LOCALMENTE',
  'VALIDADO_EM_HOMOLOGACAO',
  'VALIDADO_EM_PRODUCAO',
  'BLOQUEADO',
  'NAO_VERIFICADO'
]);

const EXPECTED_PROMPT = (num) => {
  if (num <= 8) return 'AE-02';
  if (num <= 16) return 'AE-03';
  if (num <= 20) return 'AE-04';
  if (num <= 24) return 'AE-05';
  if (num <= 32) return 'AE-06';
  if (num <= 40) return 'AE-07';
  if (num <= 48) return 'AE-08';
  if (num <= 54) return 'AE-09';
  return 'AE-10';
};

const REQUIRED_FIELDS = [
  'identificador', 'grupo', 'nome', 'descricao_funcional', 'objectivo_empresarial',
  'estado_actual', 'frontend_existente', 'backend_existente', 'persistencia_existente',
  'apis_existentes', 'integracoes_existentes', 'permissoes_aplicaveis', 'testes_existentes',
  'evidencias_verificadas', 'ficheiros_relacionados', 'dependencias', 'lacunas', 'riscos',
  'correccoes_necessarias', 'criterios_aceitacao', 'complexidade_estimada', 'prioridade',
  'prompt_responsavel', 'ultimo_commit_verificado', 'data_ultima_verificacao'
];

const errors = [];
const matrix = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const items = matrix.requisitos;

if (!Array.isArray(items) || items.length !== 60) {
  errors.push(`Esperado exactamente 60 requisitos, encontrado: ${Array.isArray(items) ? items.length : 'invalid'}`);
}

const seen = new Set();
for (let n = 1; n <= 60; n++) {
  const expectedId = `M${String(n).padStart(2, '0')}`;
  const found = items.find(i => i.identificador === expectedId);
  if (!found) {
    errors.push(`Requisito em falta: ${expectedId}`);
  }
}

let stateSum = 0;
for (const item of items) {
  if (seen.has(item.identificador)) {
    errors.push(`Identificador duplicado: ${item.identificador}`);
  }
  seen.add(item.identificador);

  if (!VALID_STATES.has(item.estado_actual)) {
    errors.push(`${item.identificador}: estado inválido "${item.estado_actual}"`);
  }

  const num = Number(String(item.identificador).slice(1));
  const expPrompt = EXPECTED_PROMPT(num);
  if (item.prompt_responsavel !== expPrompt) {
    errors.push(`${item.identificador}: prompt_responsavel "${item.prompt_responsavel}" != esperado "${expPrompt}"`);
  }

  for (const field of REQUIRED_FIELDS) {
    if (item[field] === undefined || item[field] === null || item[field] === '') {
      errors.push(`${item.identificador}: campo obrigatório em falta ou vazio "${field}"`);
    }
  }

  if (String(item.estado_actual).startsWith('VALIDADO_')) {
    if (!Array.isArray(item.evidencias_verificadas) || item.evidencias_verificadas.length === 0) {
      errors.push(`${item.identificador}: estado ${item.estado_actual} exige evidências verificadas não vazias`);
    }
  }
}

for (const count of Object.values(matrix.resumo_estados || {})) {
  stateSum += Number(count || 0);
}
if (stateSum !== 60) {
  errors.push(`Soma de resumo_estados (${stateSum}) != 60`);
}

if (!fs.existsSync(mdPath)) {
  errors.push('MATRIZ_60_MELHORIAS.md não encontrado');
} else {
  const md = fs.readFileSync(mdPath, 'utf8');
  for (let n = 1; n <= 60; n++) {
    const id = `M${String(n).padStart(2, '0')}`;
    if (!md.includes(`### ${id} —`)) {
      errors.push(`Secção Markdown em falta para ${id}`);
    }
  }
}

if (errors.length > 0) {
  console.error('[VALIDATE:MATRIX-60] FAIL:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log('[VALIDATE:MATRIX-60] PASS: 60/60 requisitos únicos, estados válidos, prompts alinhados e evidências verificadas.');
console.log(JSON.stringify(matrix.resumo_estados, null, 2));
