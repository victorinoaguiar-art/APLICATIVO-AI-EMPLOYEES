import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.1.1');
const matPath = path.join(OUT_DIR, 'MATRIZ_CORRESPONDENCIA_100_TESTES.json');

const VALID_STATES = new Set(['APROVADO', 'REPROVADO', 'PARCIAL', 'BLOQUEADO', 'NAO_EXECUTADO']);

const data = JSON.parse(fs.readFileSync(matPath, 'utf8'));
const items = data.testes || [];
const errors = [];

if (items.length !== 100) {
  errors.push(`Esperados exactamente 100 testes originais, encontrados: ${items.length}`);
}

const seen = new Set();
for (let i = 1; i <= 100; i++) {
  const id = `T${String(i).padStart(2, '0')}`;
  if (!items.some(t => t.identificador === id)) {
    errors.push(`Identificador em falta: ${id}`);
  }
}

const counts = { APROVADO: 0, REPROVADO: 0, PARCIAL: 0, BLOQUEADO: 0, NAO_EXECUTADO: 0 };
for (const item of items) {
  if (seen.has(item.identificador)) errors.push(`Identificador duplicado: ${item.identificador}`);
  seen.add(item.identificador);
  if (!VALID_STATES.has(item.estado_final)) errors.push(`${item.identificador}: estado inválido ${item.estado_final}`);
  else counts[item.estado_final]++;
  if (!item.requisito_original || !item.evidencia) {
    errors.push(`${item.identificador}: requisito_original ou evidencia em falta`);
  }
}

const sum = Object.values(counts).reduce((a, b) => a + b, 0);
if (sum !== 100) errors.push(`Soma de estados (${sum}) != 100`);

const r = data.resumo || {};
for (const [k, v] of Object.entries(counts)) {
  if (Number(r[k] ?? -1) !== v) {
    errors.push(`Resumo divergente para ${k}: resumo=${r[k]} vs contado=${v}`);
  }
}

if (errors.length > 0) {
  console.error('[VALIDATE:100-TESTS] FAIL:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log('[VALIDATE:100-TESTS] PASS: 100/100 identificadores únicos, 0 duplicados, totais reconciliados.');
console.log(JSON.stringify(counts, null, 2));
