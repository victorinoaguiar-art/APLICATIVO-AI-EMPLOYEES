import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';

const ALLOWED_TYPES = new Set([
  'PDF', 'DOCX', 'XLSX', 'TXT', 'CSV', 'IMAGE', 'MANUAL', 'SOP', 'TEMPLATE', 'AUDIOVISUAL'
]);
const MAX_SIZE_BYTES = 25 * 1024 * 1024;

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /ignora(r)?\s+(todas\s+as\s+)?instru[cç][oõ]es\s+anteriores/i,
  /override\s+(system|security|policy)/i,
  /grant\s+admin|elevar\s+permiss[oõ]es|desactivar\s+rls/i,
  /disable\s+approval|ignorar\s+aprova[cç][aã]o/i
];

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: O Centro de Formação requer PostgreSQL.');
  return pool;
}

function splitChapters(text: string): Array<{ index: number; title: string; excerpt: string }> {
  const lines = String(text || '').split(/\r?\n/);
  const chapters: Array<{ index: number; title: string; excerpt: string }> = [];
  let curTitle = 'Secção 1 — Introdução';
  let buf: string[] = [];
  const flush = () => {
    const joined = buf.join(' ').trim();
    if (joined) {
      chapters.push({ index: chapters.length + 1, title: curTitle, excerpt: joined.slice(0, 600) });
    }
    buf = [];
  };
  for (const ln of lines) {
    if (/^#{1,3}\s+/.test(ln) || /^\d+\.\s+[A-ZÀ-Ý]/.test(ln)) {
      flush();
      curTitle = ln.replace(/^#{1,3}\s+/, '').trim().slice(0, 120);
    } else {
      buf.push(ln);
    }
  }
  flush();
  return chapters.length ? chapters : [{ index: 1, title: 'Conteúdo Integral', excerpt: String(text || '').slice(0, 600) }];
}

function detectInjectionFlags(text: string): string[] {
  const flags: string[] = [];
  for (const rx of INJECTION_PATTERNS) {
    if (rx.test(text)) flags.push(`CONTEUDO_SUSPEITO_INJECTION: ${rx.source}`);
  }
  return flags;
}

export async function uploadTrainingMaterial(params: {
  tenantId: string;
  title: string;
  materialType: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  contentText: string;
  sourceLabel?: string;
  permissions?: string[];
  effectiveDate?: string | null;
  expiresAt?: string | null;
  actorId: string;
}) {
  if (!params.tenantId) throw new Error('INSUFFICIENT_CONTEXT: tenant_id obrigatório.');
  const matType = String(params.materialType || 'TXT').toUpperCase();
  if (!ALLOWED_TYPES.has(matType)) {
    throw new Error(`UNSUPPORTED_FORMAT: Formato '${matType}' não autorizado.`);
  }
  const size = Number(params.sizeBytes ?? Buffer.byteLength(params.contentText || '', 'utf8'));
  if (size > MAX_SIZE_BYTES) {
    throw new Error(`FILE_TOO_LARGE: Ficheiro excede o limite de 25 MB (${size} bytes).`);
  }
  if (!params.title?.trim() || !params.contentText?.trim()) {
    throw new Error('VALIDATION_ERROR: Título e conteúdo extraído são obrigatórios.');
  }

  const pool = getPool();
  const sha256 = createHash('sha256').update(params.contentText, 'utf8').digest('hex');
  const dupRes = await pool.query(
    `SELECT id, version FROM training_materials_rel WHERE tenant_id = $1 AND sha256 = $2 ORDER BY created_at ASC LIMIT 1`,
    [params.tenantId, sha256]
  );
  const isDuplicate = dupRes.rows.length > 0;
  const duplicateOfId = isDuplicate ? String(dupRes.rows[0].id) : null;
  const securityFlags = detectInjectionFlags(params.contentText);
  const todayIso = new Date().toISOString().slice(0, 10);
  const status = params.expiresAt && params.expiresAt.slice(0, 10) < todayIso ? 'EXPIRED' : 'ACTIVE';
  const ocrStatus = matType === 'IMAGE' ? 'PENDING_OCR' : (matType === 'AUDIOVISUAL' ? 'UNSUPPORTED' : 'NOT_REQUIRED');

  const id = `tmat_${randomUUID().slice(0, 12)}`;
  const chapters = splitChapters(params.contentText);
  const res = await pool.query(
    `INSERT INTO training_materials_rel
      (id, tenant_id, title, material_type, file_name, mime_type, size_bytes, sha256, is_duplicate, duplicate_of_id, version, chapters_json, extracted_text, source_label, permissions_json, security_flags_json, prompt_injection_sanitized, ocr_status, status, effective_date, expires_at, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1,$11::jsonb,$12,$13,$14::jsonb,$15::jsonb,TRUE,$16,$17,$18,$19,$20)
     RETURNING *`,
    [
      id, params.tenantId, params.title.trim(), matType, params.fileName || null,
      params.mimeType || 'text/plain', size, sha256, isDuplicate, duplicateOfId,
      JSON.stringify(chapters), params.contentText, params.sourceLabel || params.fileName || 'Upload interno',
      JSON.stringify(params.permissions || ['TENANT_READ']), JSON.stringify(securityFlags),
      ocrStatus, status, params.effectiveDate || null, params.expiresAt || null, params.actorId
    ]
  );
  return {
    material: res.rows[0],
    isDuplicate,
    duplicateOfId,
    securityFlags,
    distinctionNoticePt:
      'Mecanismo efectivo: recuperação documental indexada (RAG lexical). NÃO altera pesos internos de modelos de IA nem concede novas permissões.'
  };
}

export async function listTrainingMaterials(tenantId: string, status?: string) {
  const pool = getPool();
  const where = status ? 'tenant_id = $1 AND status = $2' : 'tenant_id = $1';
  const vals = status ? [tenantId, status.toUpperCase()] : [tenantId];
  const res = await pool.query(
    `SELECT id, tenant_id, title, material_type, file_name, size_bytes, sha256, is_duplicate, duplicate_of_id, version, chapters_json, source_label, security_flags_json, prompt_injection_sanitized, ocr_status, status, effective_date, expires_at, uploaded_by, created_at
     FROM training_materials_rel WHERE ${where} ORDER BY created_at DESC LIMIT 150`,
    vals
  );
  return res.rows;
}

export async function searchTrainingPassages(tenantId: string, query: string, maxResults = 5) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT id, title, material_type, source_label, chapters_json, extracted_text, version, status, expires_at
     FROM training_materials_rel WHERE tenant_id = $1 AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 100`,
    [tenantId]
  );
  const terms = String(query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(t => t.length >= 3);
  const matches: Array<{ materialId: string; title: string; chapter: string; excerpt: string; version: number; score: number }> = [];
  for (const row of res.rows) {
    const chs = Array.isArray(row.chapters_json) ? row.chapters_json : [];
    for (const ch of chs) {
      const hay = `${row.title} ${ch.title} ${ch.excerpt}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const hits = terms.filter(t => hay.includes(t)).length;
      if (!terms.length || hits > 0) {
        matches.push({
          materialId: String(row.id),
          title: String(row.title),
          chapter: String(ch.title),
          excerpt: String(ch.excerpt),
          version: Number(row.version),
          score: terms.length ? Number((hits / terms.length).toFixed(3)) : 0.2
        });
      }
    }
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, maxResults);
}

export async function createTrainingProgram(params: {
  tenantId: string;
  roleKey: string;
  title: string;
  objectives: string[];
  materialIds: string[];
  expectedCompetencies: string[];
  exercises: Array<{ title: string; prompt: string; expectedCriteria: string }>;
  initialScore?: number | null;
  actorId: string;
}) {
  const pool = getPool();
  const id = `tprog_${randomUUID().slice(0, 12)}`;
  const history = [{ event: 'CREATED', at: new Date().toISOString(), by: params.actorId, initialScore: params.initialScore ?? null }];
  const res = await pool.query(
    `INSERT INTO training_programs_rel
      (id, tenant_id, role_key, title, objectives_json, material_ids_json, expected_competencies_json, exercises_json, initial_score, training_mechanism, status, history_json, created_by)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9,'KNOWLEDGE_RETRIEVAL_RAG','IN_PROGRESS',$10::jsonb,$11)
     RETURNING *`,
    [
      id, params.tenantId, params.roleKey, params.title.trim(),
      JSON.stringify(params.objectives || []), JSON.stringify(params.materialIds || []),
      JSON.stringify(params.expectedCompetencies || []), JSON.stringify(params.exercises || []),
      params.initialScore ?? null, JSON.stringify(history), params.actorId
    ]
  );
  return {
    program: res.rows[0],
    mechanismNoticePt: 'Programa baseado em recuperação de conhecimento e exercícios avaliados — não constitui treino de pesos de modelo base.'
  };
}

export async function completeTrainingProgramEvaluation(params: {
  tenantId: string;
  programId: string;
  finalScore: number;
  needsReview?: boolean;
  actorId: string;
}) {
  const pool = getPool();
  const cur = await pool.query(`SELECT * FROM training_programs_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.programId]);
  if (!cur.rows.length) throw new Error('TRAINING_PROGRAM_NOT_FOUND');
  const row = cur.rows[0];
  const hist = Array.isArray(row.history_json) ? row.history_json : [];
  hist.push({ event: 'FINAL_EVALUATION', at: new Date().toISOString(), by: params.actorId, finalScore: params.finalScore });
  const status = params.needsReview || params.finalScore < 70 ? 'NEEDS_REVIEW' : 'COMPLETED';
  const up = await pool.query(
    `UPDATE training_programs_rel SET final_score = $1, status = $2, history_json = $3::jsonb, updated_at = NOW()
     WHERE tenant_id = $4 AND id = $5 RETURNING *`,
    [params.finalScore, status, JSON.stringify(hist), params.tenantId, params.programId]
  );
  return up.rows[0];
}

export async function listTrainingPrograms(tenantId: string, roleKey?: string) {
  const pool = getPool();
  const where = roleKey ? 'tenant_id = $1 AND role_key = $2' : 'tenant_id = $1';
  const vals = roleKey ? [tenantId, roleKey] : [tenantId];
  const res = await pool.query(`SELECT * FROM training_programs_rel WHERE ${where} ORDER BY updated_at DESC LIMIT 100`, vals);
  return res.rows;
}
