import { safeUUID } from '../../utils/crypto.js';
import type { PgPoolLike } from '../dbDriver.js';

export interface EntityReconciliationRow {
  entity: string;
  sourceTable: string;
  targetTable: string;
  sourceCount: number;
  targetCount: number;
  migratedCount: number;
  updatedCount: number;
  skippedCount: number;
  duplicateCount: number;
  inconsistentCount: number;
  orphanCount: number;
  divergence: number;
}

export interface MigrationReconciliationReport {
  id: string;
  migrationVersion: string;
  executedAt: string;
  executedBy: string;
  status: 'RECONCILED' | 'DIVERGENCE_DETECTED' | 'FAILED';
  totalDivergence: number;
  entities: EntityReconciliationRow[];
  financialSummary: {
    totalLimitCentimos: string;
    totalUsedCentimos: string;
    totalReservedCentimos: string;
    totalAvailableCentimos: string;
    equationBalanced: boolean;
  };
}

function extractTenantId(data: Record<string, any>): string | null {
  const val = data?.tenantId ?? data?.tenant_id;
  if (typeof val === 'string' && val.trim()) return val.trim();
  return null;
}

function toIsoOrNow(val: unknown): string {
  if (typeof val === 'string' && !Number.isNaN(Date.parse(val))) return new Date(val).toISOString();
  if (val instanceof Date) return val.toISOString();
  return new Date().toISOString();
}

function mapFormat(raw: unknown): string {
  const s = String(raw || '').toUpperCase();
  if (s.includes('PDF')) return 'PDF';
  if (s.includes('DOCX') || s.includes('WORD')) return 'DOCX';
  if (s.includes('XLSX') || s.includes('EXCEL') || s.includes('SHEET')) return 'XLSX';
  if (s.includes('TXT') || s.includes('PLAIN')) return 'TXT';
  if (s.includes('CSV')) return 'CSV';
  if (s.includes('JSON')) return 'JSON';
  if (s.includes('XML')) return 'XML';
  return 'OTHER';
}

export async function migratePlatformRecordsToRelational(
  pool: PgPoolLike,
  executedBy = 'system_migrator'
): Promise<MigrationReconciliationReport> {
  const entities: EntityReconciliationRow[] = [];

  // Ensure platform_records.tenant_id column is populated
  await pool.query(`
    UPDATE platform_records
      SET tenant_id = COALESCE(NULLIF(data_json->>'tenantId', ''), NULLIF(data_json->>'tenant_id', ''))
      WHERE tenant_id IS NULL
        AND (data_json ? 'tenantId' OR data_json ? 'tenant_id')
  `).catch(() => {});

  const fetchSrc = async (tableName: string) => {
    const r = await pool.query(
      `SELECT id, data_json, created_at, updated_at FROM platform_records WHERE table_name = $1 ORDER BY created_at ASC`,
      [tableName]
    );
    return r.rows.map(row => ({
      id: String(row.id),
      data: typeof row.data_json === 'string' ? JSON.parse(row.data_json) : (row.data_json || {}),
      createdAt: toIsoOrNow(row.created_at),
      updatedAt: toIsoOrNow(row.updated_at)
    }));
  };

  // Helper to ensure tenant row exists when migrating child records referencing a tenant_id
  const knownTenants = new Set<string>();
  const ensureTenant = async (tenantId: string, createdAt: string) => {
    if (knownTenants.has(tenantId)) return;
    const exists = await pool.query(`SELECT id FROM tenants WHERE id = $1`, [tenantId]);
    if (exists.rows.length === 0) {
      await pool.query(
        `INSERT INTO tenants (id, legal_name, trade_name, lifecycle_state, created_at, updated_at)
         VALUES ($1, $2, $2, 'ACTIVE', $3, $3)
         ON CONFLICT (id) DO NOTHING`,
        [tenantId, tenantId, createdAt]
      );
    }
    knownTenants.add(tenantId);
  };

  // 1. Companies -> tenants
  {
    const rows = await fetchSrc('companies');
    let migrated = 0;
    let skipped = 0;
    let inconsistent = 0;
    for (const r of rows) {
      const tenantId = extractTenantId(r.data) || r.id;
      if (!tenantId) { inconsistent++; continue; }
      const legalName = String(r.data?.identification?.legalName || r.data?.legalName || r.data?.name || tenantId);
      const tradeName = r.data?.identification?.tradeName || r.data?.tradeName || legalName;
      const companyId = r.data?.companyId || r.id;
      const res = await pool.query(
        `INSERT INTO tenants (id, company_id, legal_name, trade_name, nif, legal_form, country, city, lifecycle_state, metadata_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [
          tenantId,
          companyId,
          legalName,
          tradeName,
          r.data?.identification?.nif || null,
          r.data?.identification?.legalForm || null,
          r.data?.location?.country || 'AO',
          r.data?.location?.city || null,
          ['DRAFT', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(String(r.data?.lifecycleState || 'ACTIVE'))
            ? String(r.data?.lifecycleState || 'ACTIVE')
            : 'ACTIVE',
          JSON.stringify(r.data),
          r.createdAt,
          r.updatedAt
        ]
      );
      if ((res.rowCount ?? 0) > 0) migrated++; else skipped++;
      knownTenants.add(tenantId);
    }
    const dst = await pool.query(`SELECT COUNT(*)::int AS cnt FROM tenants`);
    const targetCount = Number(dst.rows[0]?.cnt || 0);
    entities.push({
      entity: 'Empresas (tenants)',
      sourceTable: 'platform_records[companies]',
      targetTable: 'tenants',
      sourceCount: rows.length,
      targetCount,
      migratedCount: migrated,
      updatedCount: 0,
      skippedCount: skipped,
      duplicateCount: 0,
      inconsistentCount: inconsistent,
      orphanCount: 0,
      divergence: targetCount < rows.length ? rows.length - targetCount : 0
    });
  }

  // 2. Users -> users_rel + user_tenant_memberships
  {
    const rows = await fetchSrc('users');
    let migratedUsers = 0;
    let skippedUsers = 0;
    let inconsistentUsers = 0;
    let migratedMem = 0;
    for (const r of rows) {
      const email = String(r.data?.email || r.data?.userId || r.id).trim().toLowerCase();
      if (!email) { inconsistentUsers++; continue; }
      const userId = String(r.data?.userId || email).trim().toLowerCase();
      const tenantId = extractTenantId(r.data);
      const uRes = await pool.query(
        `INSERT INTO users_rel (id, email, full_name, password_hash, password_salt, global_status, last_login_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          userId,
          email,
          String(r.data?.fullName || email.split('@')[0]),
          r.data?.passwordHash || null,
          r.data?.passwordSalt || null,
          ['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(String(r.data?.status || 'ACTIVE'))
            ? String(r.data?.status || 'ACTIVE')
            : 'ACTIVE',
          r.data?.lastLoginAt ? toIsoOrNow(r.data.lastLoginAt) : null,
          r.createdAt,
          r.updatedAt
        ]
      );
      if ((uRes.rowCount ?? 0) > 0) migratedUsers++; else skippedUsers++;

      if (tenantId) {
        await ensureTenant(tenantId, r.createdAt);
        const roleRaw = String((Array.isArray(r.data?.roles) ? r.data.roles[0] : 'OPERATOR') || 'OPERATOR').toUpperCase();
        const role = ['ADMIN', 'APPROVER', 'OPERATOR', 'AUDITOR', 'MANAGER', 'ACCOUNTANT'].includes(roleRaw)
          ? roleRaw
          : 'OPERATOR';
        const perms = Array.isArray(r.data?.permissions) ? r.data.permissions : ['READ'];
        const mRes = await pool.query(
          `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, 'ACTIVE', $6, $7)
           ON CONFLICT (user_id, tenant_id) DO NOTHING`,
          [`utm_${userId}_${tenantId}`.slice(0, 120), userId, tenantId, role, JSON.stringify(perms), r.createdAt, r.updatedAt]
        );
        if ((mRes.rowCount ?? 0) > 0) migratedMem++;
      }
    }
    const dstU = await pool.query(`SELECT COUNT(*)::int AS cnt FROM users_rel`);
    const targetUsers = Number(dstU.rows[0]?.cnt || 0);
    entities.push({
      entity: 'Utilizadores (users_rel)',
      sourceTable: 'platform_records[users]',
      targetTable: 'users_rel',
      sourceCount: rows.length,
      targetCount: targetUsers,
      migratedCount: migratedUsers,
      updatedCount: 0,
      skippedCount: skippedUsers,
      duplicateCount: 0,
      inconsistentCount: inconsistentUsers,
      orphanCount: 0,
      divergence: targetUsers < rows.length ? rows.length - targetUsers : 0
    });

    const dstM = await pool.query(`SELECT COUNT(*)::int AS cnt FROM user_tenant_memberships`);
    const targetMem = Number(dstM.rows[0]?.cnt || 0);
    const expectedMem = rows.filter(r => Boolean(extractTenantId(r.data))).length;
    entities.push({
      entity: 'Associações Multiempresa',
      sourceTable: 'platform_records[users.tenantId]',
      targetTable: 'user_tenant_memberships',
      sourceCount: expectedMem,
      targetCount: targetMem,
      migratedCount: migratedMem,
      updatedCount: 0,
      skippedCount: Math.max(0, expectedMem - migratedMem),
      duplicateCount: 0,
      inconsistentCount: 0,
      orphanCount: 0,
      divergence: targetMem < expectedMem ? expectedMem - targetMem : 0
    });
  }

  // 3. Company Instances -> hired_employees
  {
    const rows = await fetchSrc('company_instances');
    let migrated = 0;
    let skipped = 0;
    let inconsistent = 0;
    for (const r of rows) {
      const tenantId = extractTenantId(r.data) || String(r.data?.companyId || '');
      const roleKey = String(r.data?.roleKey || '');
      if (!tenantId || !roleKey) { inconsistent++; continue; }
      await ensureTenant(tenantId, r.createdAt);
      const statusRaw = String(r.data?.status || 'ACTIVE').toUpperCase();
      const status = ['ACTIVE', 'PAUSED', 'SUSPENDED', 'ARCHIVED'].includes(statusRaw) ? statusRaw : 'ACTIVE';
      const res = await pool.query(
        `INSERT INTO hired_employees (id, tenant_id, role_key, display_name, custom_name, department, risk_level, approval_policy, status, metadata_json, hired_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)
         ON CONFLICT (tenant_id, role_key) DO NOTHING`,
        [
          r.id,
          tenantId,
          roleKey,
          String(r.data?.displayName || roleKey),
          r.data?.customName || null,
          r.data?.department || null,
          r.data?.riskLevel || null,
          r.data?.approvalPolicy || null,
          status,
          JSON.stringify(r.data),
          r.createdAt,
          r.updatedAt
        ]
      );
      if ((res.rowCount ?? 0) > 0) migrated++; else skipped++;
    }
    const dst = await pool.query(`SELECT COUNT(*)::int AS cnt FROM hired_employees`);
    const targetCount = Number(dst.rows[0]?.cnt || 0);
    entities.push({
      entity: 'Funcionários Contratados',
      sourceTable: 'platform_records[company_instances]',
      targetTable: 'hired_employees',
      sourceCount: rows.length,
      targetCount,
      migratedCount: migrated,
      updatedCount: 0,
      skippedCount: skipped,
      duplicateCount: 0,
      inconsistentCount: inconsistent,
      orphanCount: 0,
      divergence: targetCount < rows.length ? rows.length - targetCount : 0
    });
  }

  // 4. Tasks -> tasks_rel
  {
    const rows = await fetchSrc('tasks');
    let migrated = 0;
    let skipped = 0;
    let inconsistent = 0;
    for (const r of rows) {
      const tenantId = extractTenantId(r.data);
      if (!tenantId) { inconsistent++; continue; }
      await ensureTenant(tenantId, r.createdAt);
      const res = await pool.query(
        `INSERT INTO tasks_rel (id, tenant_id, role_key, title, instruction, status, risk_level, approval_id, correlation_id, output_text, metadata_json, created_at, updated_at, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14)
         ON CONFLICT (id) DO NOTHING`,
        [
          r.id,
          tenantId,
          String(r.data?.roleKey || 'general_assistant'),
          String(r.data?.title || r.id),
          r.data?.instruction || null,
          String(r.data?.status || 'CONCLUIDA'),
          r.data?.riskLevel || null,
          r.data?.approvalId || null,
          r.data?.correlationId || null,
          r.data?.output || null,
          JSON.stringify(r.data),
          r.createdAt,
          r.updatedAt,
          r.data?.completedAt ? toIsoOrNow(r.data.completedAt) : null
        ]
      );
      if ((res.rowCount ?? 0) > 0) migrated++; else skipped++;
    }
    const dst = await pool.query(`SELECT COUNT(*)::int AS cnt FROM tasks_rel`);
    const targetCount = Number(dst.rows[0]?.cnt || 0);
    entities.push({
      entity: 'Tarefas (tasks_rel)',
      sourceTable: 'platform_records[tasks]',
      targetTable: 'tasks_rel',
      sourceCount: rows.length,
      targetCount,
      migratedCount: migrated,
      updatedCount: 0,
      skippedCount: skipped,
      duplicateCount: 0,
      inconsistentCount: inconsistent,
      orphanCount: 0,
      divergence: targetCount < rows.length ? rows.length - targetCount : 0
    });
  }

  // 5. Chat Messages -> conversations + chat_messages_rel
  {
    const rows = await fetchSrc('chat_messages');
    let migrated = 0;
    let skipped = 0;
    let inconsistent = 0;
    for (const r of rows) {
      const tenantId = extractTenantId(r.data);
      const roleKey = String(r.data?.roleKey || 'general_assistant');
      if (!tenantId) { inconsistent++; continue; }
      await ensureTenant(tenantId, r.createdAt);
      const convId = String(r.data?.conversationId || `conv_${tenantId}_${roleKey}`).slice(0, 120);
      await pool.query(
        `INSERT INTO conversations (id, tenant_id, role_key, title, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'ACTIVE',$5,$5)
         ON CONFLICT (id) DO NOTHING`,
        [convId, tenantId, roleKey, `Conversa ${roleKey}`, r.createdAt]
      );
      const senderRaw = String(r.data?.sender || 'ai').toLowerCase();
      const sender = ['user', 'ai', 'system', 'approval'].includes(senderRaw) ? senderRaw : 'ai';
      const res = await pool.query(
        `INSERT INTO chat_messages_rel (id, tenant_id, conversation_id, role_key, sender, author, body, task_id, provider, metadata_json, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          r.id,
          tenantId,
          convId,
          roleKey,
          sender,
          r.data?.author || null,
          String(r.data?.text || ''),
          r.data?.taskId || null,
          r.data?.provider || null,
          JSON.stringify(r.data),
          r.createdAt
        ]
      );
      if ((res.rowCount ?? 0) > 0) migrated++; else skipped++;
    }
    const dst = await pool.query(`SELECT COUNT(*)::int AS cnt FROM chat_messages_rel`);
    const targetCount = Number(dst.rows[0]?.cnt || 0);
    entities.push({
      entity: 'Mensagens de Chat',
      sourceTable: 'platform_records[chat_messages]',
      targetTable: 'chat_messages_rel',
      sourceCount: rows.length,
      targetCount,
      migratedCount: migrated,
      updatedCount: 0,
      skippedCount: skipped,
      duplicateCount: 0,
      inconsistentCount: inconsistent,
      orphanCount: 0,
      divergence: targetCount < rows.length ? rows.length - targetCount : 0
    });
  }

  // 6. Uploaded Documents -> documents + document_versions
  {
    const rows = await fetchSrc('uploaded_documents');
    let migrated = 0;
    let skipped = 0;
    let inconsistent = 0;
    for (const r of rows) {
      const tenantId = extractTenantId(r.data);
      if (!tenantId) { inconsistent++; continue; }
      await ensureTenant(tenantId, r.createdAt);
      const filename = String(r.data?.fileName || r.data?.name || `${r.id}.txt`);
      const format = mapFormat(r.data?.format || r.data?.mimeType || filename);
      const sizeBytes = Number(r.data?.sizeBytes || r.data?.size || 0);
      const sha256 = String(r.data?.sha256 || 'pending_migration_hash');
      const storageRef = String(r.data?.storageRef || r.data?.storagePath || `legacy://platform_records/${r.id}`);
      const taskId = r.data?.taskId ? String(r.data.taskId) : null;
      let validTaskId: string | null = null;
      if (taskId) {
        const tr = await pool.query(`SELECT id FROM tasks_rel WHERE tenant_id = $1 AND id = $2`, [tenantId, taskId]);
        if (tr.rows.length > 0) validTaskId = taskId;
      }
      const res = await pool.query(
        `INSERT INTO documents (id, tenant_id, task_id, role_key, uploaded_by, filename, format, mime_type, size_bytes, current_version, storage_ref, sha256, status, metadata_json, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,1,$10,$11,'ACTIVE',$12::jsonb,$13,$14)
         ON CONFLICT (id) DO NOTHING`,
        [
          r.id,
          tenantId,
          validTaskId,
          r.data?.roleKey || null,
          r.data?.uploadedBy || null,
          filename,
          format,
          r.data?.mimeType || null,
          Number.isFinite(sizeBytes) && sizeBytes >= 0 ? Math.trunc(sizeBytes) : 0,
          storageRef,
          sha256,
          JSON.stringify(r.data),
          r.createdAt,
          r.updatedAt
        ]
      );
      if ((res.rowCount ?? 0) > 0) {
        migrated++;
        await pool.query(
          `INSERT INTO document_versions (id, tenant_id, document_id, version_number, storage_ref, size_bytes, sha256, created_by, created_at)
           VALUES ($1,$2,$3,1,$4,$5,$6,$7,$8)
           ON CONFLICT (tenant_id, document_id, version_number) DO NOTHING`,
          [`dv_${r.id}_1`, tenantId, r.id, storageRef, Number.isFinite(sizeBytes) && sizeBytes >= 0 ? Math.trunc(sizeBytes) : 0, sha256, r.data?.uploadedBy || 'migration_003', r.createdAt]
        );
      } else {
        skipped++;
      }
    }
    const dst = await pool.query(`SELECT COUNT(*)::int AS cnt FROM documents`);
    const targetCount = Number(dst.rows[0]?.cnt || 0);
    entities.push({
      entity: 'Documentos',
      sourceTable: 'platform_records[uploaded_documents]',
      targetTable: 'documents',
      sourceCount: rows.length,
      targetCount,
      migratedCount: migrated,
      updatedCount: 0,
      skippedCount: skipped,
      duplicateCount: 0,
      inconsistentCount: inconsistent,
      orphanCount: 0,
      divergence: targetCount < rows.length ? rows.length - targetCount : 0
    });
  }

  // 7. Audit Events -> audit_events_rel
  {
    const rows = await fetchSrc('audit_events');
    let migrated = 0;
    let skipped = 0;
    let inconsistent = 0;
    for (const r of rows) {
      const tenantId = extractTenantId(r.data);
      if (!tenantId) { inconsistent++; continue; }
      await ensureTenant(tenantId, r.createdAt);
      const res = await pool.query(
        `INSERT INTO audit_events_rel (id, tenant_id, actor_id, event_type, entity_type, entity_id, correlation_id, payload_json, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
         ON CONFLICT (id) DO NOTHING`,
        [
          r.id,
          tenantId,
          r.data?.actorId || r.data?.userId || null,
          String(r.data?.eventType || r.data?.action || 'LEGACY_AUDIT'),
          r.data?.entityType || null,
          r.data?.entityId || null,
          r.data?.correlationId || null,
          JSON.stringify(r.data),
          r.createdAt
        ]
      );
      if ((res.rowCount ?? 0) > 0) migrated++; else skipped++;
    }
    const dst = await pool.query(`SELECT COUNT(*)::int AS cnt FROM audit_events_rel`);
    const targetCount = Number(dst.rows[0]?.cnt || 0);
    entities.push({
      entity: 'Eventos de Auditoria',
      sourceTable: 'platform_records[audit_events]',
      targetTable: 'audit_events_rel',
      sourceCount: rows.length,
      targetCount,
      migratedCount: migrated,
      updatedCount: 0,
      skippedCount: skipped,
      duplicateCount: 0,
      inconsistentCount: inconsistent,
      orphanCount: 0,
      divergence: targetCount < rows.length ? rows.length - targetCount : 0
    });
  }

  // Financial summary check
  const finLimits = await pool.query(
    `SELECT COALESCE(SUM(daily_limit_centimos), 0)::text AS lim
     FROM financial_limit_policies
     WHERE scope_type = 'TENANT' AND status = 'ACTIVE'`
  );
  const finRes = await pool.query(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'CONSUMED' THEN amount_centimos ELSE 0 END), 0)::text AS used,
       COALESCE(SUM(CASE WHEN status = 'RESERVED' THEN amount_centimos ELSE 0 END), 0)::text AS reserved
     FROM financial_limit_reservations`
  );
  const totalLimit = BigInt(String(finLimits.rows[0]?.lim || '0'));
  const totalUsed = BigInt(String(finRes.rows[0]?.used || '0'));
  const totalReserved = BigInt(String(finRes.rows[0]?.reserved || '0'));
  const totalAvailable = totalLimit >= totalUsed + totalReserved ? totalLimit - totalUsed - totalReserved : 0n;

  const totalDivergence = entities.reduce((acc, e) => acc + e.divergence + e.inconsistentCount, 0);
  const status: MigrationReconciliationReport['status'] =
    totalDivergence === 0 ? 'RECONCILED' : 'DIVERGENCE_DETECTED';

  const report: MigrationReconciliationReport = {
    id: `mrec_${safeUUID()}`,
    migrationVersion: '003_ae01_2_relational_core',
    executedAt: new Date().toISOString(),
    executedBy,
    status,
    totalDivergence,
    entities,
    financialSummary: {
      totalLimitCentimos: totalLimit.toString(),
      totalUsedCentimos: totalUsed.toString(),
      totalReservedCentimos: totalReserved.toString(),
      totalAvailableCentimos: totalAvailable.toString(),
      equationBalanced: totalLimit === totalUsed + totalReserved + totalAvailable
    }
  };

  await pool.query(
    `INSERT INTO data_migration_reconciliations (id, migration_version, status, total_divergence, report_json, executed_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [report.id, report.migrationVersion, report.status, report.totalDivergence, JSON.stringify(report), executedBy]
  ).catch(() => {});

  return report;
}
