import { randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';

export type OrgNodeType =
  | 'ADMINISTRATION'
  | 'GENERAL_DIRECTION'
  | 'DEPARTMENT'
  | 'DIVISION'
  | 'TEAM'
  | 'HUMAN_WORKER'
  | 'DIGITAL_EMPLOYEE';

export interface OrgNodeRow {
  id: string;
  tenant_id: string;
  parent_node_id: string | null;
  node_type: OrgNodeType;
  name: string;
  title: string | null;
  role_key: string | null;
  user_id: string | null;
  department: string | null;
  responsible_node_id: string | null;
  substitute_node_id: string | null;
  relation_type: 'HIERARCHICAL' | 'FUNCTIONAL' | 'ADVISORY';
  workload_current: number;
  workload_capacity: number;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  metadata_json: Record<string, unknown>;
}

function getPool() {
  const pool = DatabaseDriver.getInstance().getPgPool();
  if (!pool) throw new Error('POSTGRES_UNAVAILABLE: O organograma requer PostgreSQL.');
  return pool;
}

/** Strict cycle detection using ancestor walk on tenant-scoped org chart nodes. */
function wouldCreateCycle(nodes: OrgNodeRow[], nodeId: string, candidateParentId: string | null): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === nodeId) return true;
  const byId = new Map(nodes.map(n => [n.id, n]));
  const visited = new Set<string>([nodeId]);
  let cur: string | null = candidateParentId;
  while (cur) {
    if (visited.has(cur)) return true;
    visited.add(cur);
    cur = byId.get(cur)?.parent_node_id ?? null;
  }
  return false;
}

export async function listOrgNodes(tenantId: string, search?: string): Promise<OrgNodeRow[]> {
  const pool = getPool();
  const res = await pool.query(`SELECT * FROM org_nodes_rel WHERE tenant_id = $1 ORDER BY created_at ASC`, [tenantId]);
  let rows = res.rows as OrgNodeRow[];
  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    rows = rows.filter(n =>
      n.name.toLowerCase().includes(q) ||
      (n.title || '').toLowerCase().includes(q) ||
      (n.role_key || '').toLowerCase().includes(q) ||
      (n.department || '').toLowerCase().includes(q)
    );
  }
  return rows;
}

export async function createOrgNode(params: {
  tenantId: string;
  id?: string;
  parentNodeId?: string | null;
  nodeType: OrgNodeType;
  name: string;
  title?: string | null;
  roleKey?: string | null;
  userId?: string | null;
  department?: string | null;
  responsibleNodeId?: string | null;
  substituteNodeId?: string | null;
  relationType?: 'HIERARCHICAL' | 'FUNCTIONAL' | 'ADVISORY';
  workloadCapacity?: number;
  metadata?: Record<string, unknown>;
  actorId: string;
}): Promise<OrgNodeRow> {
  const pool = getPool();
  const id = params.id || `orgn_${randomUUID().slice(0, 10)}`;
  const existing = await listOrgNodes(params.tenantId);
  if (params.parentNodeId && !existing.some(n => n.id === params.parentNodeId)) {
    throw new Error('INVALID_PARENT_NODE: Nó superior não encontrado na empresa activa.');
  }
  if (wouldCreateCycle(existing, id, params.parentNodeId || null)) {
    throw new Error('HIERARCHY_CYCLE_DETECTED: Esta relação criaria um ciclo hierárquico inválido.');
  }
  const res = await pool.query(
    `INSERT INTO org_nodes_rel
      (id, tenant_id, parent_node_id, node_type, name, title, role_key, user_id, department, responsible_node_id, substitute_node_id, relation_type, workload_current, workload_capacity, status, metadata_json, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,$13,'ACTIVE',$14::jsonb,$15)
     RETURNING *`,
    [
      id, params.tenantId, params.parentNodeId || null, params.nodeType,
      params.name.trim(), params.title || null, params.roleKey || null,
      params.userId || null, params.department || null, params.responsibleNodeId || null,
      params.substituteNodeId || null, params.relationType || 'HIERARCHICAL',
      Math.max(1, Number(params.workloadCapacity || 10)),
      JSON.stringify(params.metadata || {}), params.actorId
    ]
  );
  return res.rows[0] as OrgNodeRow;
}

export async function updateOrgNode(params: {
  tenantId: string;
  nodeId: string;
  parentNodeId?: string | null;
  name?: string;
  title?: string | null;
  responsibleNodeId?: string | null;
  substituteNodeId?: string | null;
  workloadCurrent?: number;
  status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
}): Promise<OrgNodeRow> {
  const pool = getPool();
  const existing = await listOrgNodes(params.tenantId);
  const current = existing.find(n => n.id === params.nodeId);
  if (!current) throw new Error('ORG_NODE_NOT_FOUND');
  const nextParent = params.parentNodeId !== undefined ? params.parentNodeId : current.parent_node_id;
  if (wouldCreateCycle(existing, params.nodeId, nextParent)) {
    throw new Error('HIERARCHY_CYCLE_DETECTED: Alteração rejeitada porque criaria um ciclo hierárquico inválido.');
  }
  const res = await pool.query(
    `UPDATE org_nodes_rel
     SET parent_node_id = $1,
         name = $2,
         title = $3,
         responsible_node_id = $4,
         substitute_node_id = $5,
         workload_current = $6,
         status = $7,
         updated_at = NOW()
     WHERE tenant_id = $8 AND id = $9
     RETURNING *`,
    [
      nextParent,
      params.name?.trim() || current.name,
      params.title !== undefined ? params.title : current.title,
      params.responsibleNodeId !== undefined ? params.responsibleNodeId : current.responsible_node_id,
      params.substituteNodeId !== undefined ? params.substituteNodeId : current.substitute_node_id,
      params.workloadCurrent !== undefined ? Math.max(0, params.workloadCurrent) : current.workload_current,
      params.status || current.status,
      params.tenantId,
      params.nodeId
    ]
  );
  return res.rows[0] as OrgNodeRow;
}

export async function exportOrgChart(tenantId: string, format: 'json' | 'csv' = 'json') {
  const nodes = await listOrgNodes(tenantId);
  if (format === 'csv') {
    const header = 'id,parent_node_id,node_type,name,role_key,department,relation_type,workload_current,workload_capacity,status';
    const lines = nodes.map(n =>
      [n.id, n.parent_node_id || '', n.node_type, `"${n.name.replace(/"/g, '""')}"`, n.role_key || '', n.department || '', n.relation_type, n.workload_current, n.workload_capacity, n.status].join(',')
    );
    return { format: 'csv', content: [header, ...lines].join('\n'), count: nodes.length };
  }
  return { format: 'json', exportedAt: new Date().toISOString(), count: nodes.length, nodes };
}
