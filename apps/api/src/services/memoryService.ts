import { randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';

export type MemoryScopeType =
  | 'ORGANIZATION'
  | 'COMPANY'
  | 'CLIENT'
  | 'USER'
  | 'DEPARTMENT'
  | 'HIRED_EMPLOYEE'
  | 'PROJECT'
  | 'CONVERSATION'
  | 'TASK';

export type MemoryCategory =
  | 'CONVERSATION_MEMORY'
  | 'TASK_MEMORY'
  | 'USER_PREFERENCES'
  | 'COMPANY_PROCEDURES'
  | 'AUTHORIZED_KNOWLEDGE'
  | 'PAST_DECISIONS'
  | 'APPROVED_CORRECTIONS'
  | 'DOCUMENT_TEMPLATES'
  | 'WORK_HISTORY'
  | 'BUSINESS_RULES';

export interface MemoryEntryInput {
  tenantId: string;
  scopeType: MemoryScopeType;
  scopeId: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags?: string[];
  sourceRef?: string | null;
  evidenceRefs?: string[];
  permissions?: string[];
  retentionPolicy?: string;
  effectiveFrom?: string | null;
  expiresAt?: string | null;
  actorId: string;
}

export interface MemoryEntryRow {
  id: string;
  tenant_id: string;
  scope_type: MemoryScopeType;
  scope_id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags_json: string[];
  source_ref: string | null;
  evidence_refs_json: string[];
  permissions_json: string[];
  version: number;
  status: string;
  retention_policy: string;
  effective_from: string;
  expires_at: string | null;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: A memória permanente requer PostgreSQL.');
  return pool;
}

function tokenize(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 3);
}

/**
 * Local lexical relevance scorer (BM25-inspired) used natively and as
 * deterministic fallback when semantic embeddings provider is unauthorized/unavailable.
 */
function computeLexicalScore(queryTokens: string[], entry: { title: string; content: string; tags_json?: string[] }): number {
  if (!queryTokens.length) return 0;
  const hayTitle = new Set(tokenize(entry.title));
  const hayContent = tokenize(entry.content);
  const hayContentSet = new Set(hayContent);
  const hayTags = new Set(tokenize((entry.tags_json || []).join(' ')));
  let hits = 0;
  let score = 0;
  for (const tok of queryTokens) {
    let tf = 0;
    if (hayTitle.has(tok)) { score += 3.0; tf += 1; }
    if (hayTags.has(tok)) { score += 2.2; tf += 1; }
    if (hayContentSet.has(tok)) {
      const count = hayContent.filter(w => w === tok).length;
      score += 1.0 + Math.min(2.0, Math.log1p(count) * 0.6);
      tf += 1;
    }
    if (tf > 0) hits++;
  }
  const coverage = hits / queryTokens.length;
  return Number(Math.min(1, (score / (queryTokens.length * 4.5)) * 0.6 + coverage * 0.4).toFixed(4));
}

export async function createMemoryEntry(input: MemoryEntryInput): Promise<MemoryEntryRow> {
  if (!input.tenantId) throw new Error('INSUFFICIENT_CONTEXT: tenant_id obrigatório.');
  if (!input.title?.trim() || !input.content?.trim()) {
    throw new Error('VALIDATION_ERROR: Título e conteúdo são obrigatórios.');
  }
  const pool = getPool();
  const id = `mem_${randomUUID().slice(0, 12)}`;
  const effectiveFrom = input.effectiveFrom || new Date().toISOString();
  const res = await pool.query(
    `INSERT INTO memory_entries_rel
      (id, tenant_id, scope_type, scope_id, category, title, content, tags_json, source_ref, evidence_refs_json, permissions_json, version, status, retention_policy, effective_from, expires_at, created_by, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb,$11::jsonb,1,'ACTIVE',$12,$13,$14,$15,$15)
     RETURNING *`,
    [
      id, input.tenantId, input.scopeType, input.scopeId || input.tenantId, input.category,
      input.title.trim(), input.content.trim(), JSON.stringify(input.tags || []),
      input.sourceRef || null, JSON.stringify(input.evidenceRefs || []),
      JSON.stringify(input.permissions || ['TENANT_READ']),
      input.retentionPolicy || 'STANDARD_365D', effectiveFrom, input.expiresAt || null, input.actorId
    ]
  );
  await pool.query(
    `INSERT INTO memory_entry_history_rel (id, tenant_id, memory_id, version, action, previous_content, new_content, reason, actor_id)
     VALUES ($1,$2,$3,1,'CREATED',NULL,$4,$5,$6)`,
    [`mhis_${randomUUID().slice(0, 12)}`, input.tenantId, id, input.content.trim(), 'Criação inicial', input.actorId]
  );
  return res.rows[0] as MemoryEntryRow;
}

export async function listMemoryEntries(params: {
  tenantId: string;
  scopeType?: string;
  scopeId?: string;
  category?: string;
  status?: string;
  limit?: number;
}): Promise<MemoryEntryRow[]> {
  if (!params.tenantId) throw new Error('INSUFFICIENT_CONTEXT: tenant_id obrigatório.');
  const pool = getPool();
  const where: string[] = ['tenant_id = $1'];
  const values: unknown[] = [params.tenantId];
  if (params.scopeType) { values.push(params.scopeType.toUpperCase()); where.push(`scope_type = $${values.length}`); }
  if (params.scopeId) { values.push(params.scopeId); where.push(`scope_id = $${values.length}`); }
  if (params.category) { values.push(params.category.toUpperCase()); where.push(`category = $${values.length}`); }
  if (params.status) { values.push(params.status.toUpperCase()); where.push(`status = $${values.length}`); }
  else { where.push(`status <> 'DELETED'`); }
  const limit = Math.max(1, Math.min(200, Number(params.limit || 50)));
  values.push(limit);
  const res = await pool.query(
    `SELECT * FROM memory_entries_rel WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT $${values.length}`,
    values
  );
  return res.rows as MemoryEntryRow[];
}

export async function retrieveRelevantMemories(params: {
  tenantId: string;
  query: string;
  roleKey?: string;
  department?: string;
  clientId?: string;
  projectId?: string;
  conversationId?: string;
  taskId?: string;
  maxItems?: number;
  logUsage?: boolean;
}): Promise<{
  retrievalMode: 'LEXICAL_LOCAL' | 'HYBRID_FALLBACK_LEXICAL';
  semanticProviderConfigured: boolean;
  items: Array<MemoryEntryRow & { relevanceScore: number }>;
}> {
  if (!params.tenantId) throw new Error('INSUFFICIENT_CONTEXT: tenant_id obrigatório.');
  const pool = getPool();
  const semanticAuthorized = process.env.ALLOW_PAID_EMBEDDINGS === 'true' && Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
  const res = await pool.query(
    `SELECT * FROM memory_entries_rel
     WHERE tenant_id = $1
       AND status = 'ACTIVE'
       AND effective_from <= NOW()
       AND (expires_at IS NULL OR expires_at > NOW())
     ORDER BY updated_at DESC LIMIT 250`,
    [params.tenantId]
  );
  const qTokens = Array.from(new Set(tokenize(params.query)));
  const candidates = (res.rows as MemoryEntryRow[]).filter(m => {
    if (m.scope_type === 'COMPANY' || m.scope_type === 'ORGANIZATION') return true;
    if (m.scope_type === 'HIRED_EMPLOYEE') return !params.roleKey || m.scope_id === params.roleKey || m.scope_id === 'ALL';
    if (m.scope_type === 'DEPARTMENT') return !params.department || m.scope_id.toLowerCase() === params.department.toLowerCase();
    if (m.scope_type === 'CLIENT') return Boolean(params.clientId && m.scope_id === params.clientId);
    if (m.scope_type === 'PROJECT') return Boolean(params.projectId && m.scope_id === params.projectId);
    if (m.scope_type === 'CONVERSATION') return Boolean(params.conversationId && m.scope_id === params.conversationId);
    if (m.scope_type === 'TASK') return Boolean(params.taskId && m.scope_id === params.taskId);
    return true;
  });

  const scored = candidates
    .map(m => ({ ...m, relevanceScore: qTokens.length ? computeLexicalScore(qTokens, m) : 0.25 }))
    .filter(m => !qTokens.length || m.relevanceScore >= 0.08)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, Math.max(1, Math.min(20, params.maxItems || 6)));

  const retrievalMode: 'LEXICAL_LOCAL' | 'HYBRID_FALLBACK_LEXICAL' = semanticAuthorized
    ? 'HYBRID_FALLBACK_LEXICAL'
    : 'LEXICAL_LOCAL';

  if (params.logUsage && scored.length > 0 && params.roleKey) {
    for (const item of scored) {
      await pool.query(
        `INSERT INTO memory_usage_log_rel (id, tenant_id, memory_id, role_key, task_id, conversation_id, retrieval_mode, relevance_score)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          `muse_${randomUUID().slice(0, 12)}`, params.tenantId, item.id,
          params.roleKey, params.taskId || null, params.conversationId || null,
          retrievalMode, item.relevanceScore
        ]
      ).catch(() => {});
    }
  }

  return { retrievalMode, semanticProviderConfigured: semanticAuthorized, items: scored };
}

export async function updateMemoryEntry(params: {
  tenantId: string;
  memoryId: string;
  title?: string;
  content?: string;
  reason: string;
  action?: 'UPDATED' | 'RECTIFIED';
  actorId: string;
}): Promise<MemoryEntryRow> {
  const pool = getPool();
  const prevRes = await pool.query(`SELECT * FROM memory_entries_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.memoryId]);
  if (!prevRes.rows.length) throw new Error('MEMORY_NOT_FOUND');
  const prev = prevRes.rows[0] as MemoryEntryRow;
  const newTitle = params.title?.trim() || prev.title;
  const newContent = params.content?.trim() || prev.content;
  const nextVersion = Number(prev.version) + 1;
  const up = await pool.query(
    `UPDATE memory_entries_rel
     SET title = $1, content = $2, version = $3, updated_by = $4, updated_at = NOW()
     WHERE tenant_id = $5 AND id = $6
     RETURNING *`,
    [newTitle, newContent, nextVersion, params.actorId, params.tenantId, params.memoryId]
  );
  await pool.query(
    `INSERT INTO memory_entry_history_rel (id, tenant_id, memory_id, version, action, previous_content, new_content, reason, actor_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [`mhis_${randomUUID().slice(0, 12)}`, params.tenantId, params.memoryId, nextVersion, params.action || 'RECTIFIED', prev.content, newContent, params.reason || 'Rectificação autorizada', params.actorId]
  );
  return up.rows[0] as MemoryEntryRow;
}

export async function setMemoryStatus(params: {
  tenantId: string;
  memoryId: string;
  status: 'REVOKED' | 'DELETED' | 'ACTIVE';
  reason: string;
  actorId: string;
}): Promise<MemoryEntryRow> {
  const pool = getPool();
  const prevRes = await pool.query(`SELECT * FROM memory_entries_rel WHERE tenant_id = $1 AND id = $2`, [params.tenantId, params.memoryId]);
  if (!prevRes.rows.length) throw new Error('MEMORY_NOT_FOUND');
  const prev = prevRes.rows[0] as MemoryEntryRow;
  const nextVersion = Number(prev.version) + 1;
  const up = await pool.query(
    `UPDATE memory_entries_rel SET status = $1, version = $2, updated_by = $3, updated_at = NOW()
     WHERE tenant_id = $4 AND id = $5 RETURNING *`,
    [params.status, nextVersion, params.actorId, params.tenantId, params.memoryId]
  );
  const action = params.status === 'REVOKED' ? 'REVOKED' : (params.status === 'DELETED' ? 'DELETED' : 'RESTORED');
  await pool.query(
    `INSERT INTO memory_entry_history_rel (id, tenant_id, memory_id, version, action, previous_content, new_content, reason, actor_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [`mhis_${randomUUID().slice(0, 12)}`, params.tenantId, params.memoryId, nextVersion, action, prev.content, prev.content, params.reason || action, params.actorId]
  );
  return up.rows[0] as MemoryEntryRow;
}

export async function getMemoryHistoryAndUsage(tenantId: string, memoryId: string) {
  const pool = getPool();
  const [hist, usage] = await Promise.all([
    pool.query(`SELECT * FROM memory_entry_history_rel WHERE tenant_id = $1 AND memory_id = $2 ORDER BY version DESC`, [tenantId, memoryId]),
    pool.query(`SELECT * FROM memory_usage_log_rel WHERE tenant_id = $1 AND memory_id = $2 ORDER BY created_at DESC LIMIT 50`, [tenantId, memoryId])
  ]);
  return { history: hist.rows, usage: usage.rows };
}

export async function exportTenantMemories(tenantId: string, actorId: string) {
  const entries = await listMemoryEntries({ tenantId, limit: 200 });
  return {
    exportedAt: new Date().toISOString(),
    exportedBy: actorId,
    tenantId,
    count: entries.length,
    entries
  };
}
