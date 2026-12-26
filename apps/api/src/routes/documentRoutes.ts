import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { Router } from 'express';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import { getSecurityControlServices } from './securityControlRoutes.js';

function resolveSafeDocPath(storageRoot: string, storageRef: string): string | null {
  const root = path.resolve(storageRoot);
  const candidate = path.isAbsolute(storageRef)
    ? path.resolve(storageRef)
    : path.resolve(root, storageRef);
  if (candidate !== root && !candidate.startsWith(root + path.sep)) {
    return null;
  }
  return candidate;
}

export function createDocumentRouter(): Router {
  const router = Router();

  const getStorageRoot = () =>
    process.env.DOCUMENT_STORAGE_DIR || path.resolve(process.cwd(), 'data', 'documents');

  // List relational documents scoped strictly to authenticated tenant (enforced by PG RLS + WHERE tenant_id)
  router.get('/api/v1/documents', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT: tenant_id obrigatório.' });
    }
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) {
      return res.status(503).json({ error: 'POSTGRES_UNAVAILABLE: Listagem documental requer PostgreSQL.' });
    }

    const formatFilter = typeof req.query.format === 'string' && req.query.format.trim()
      ? req.query.format.trim().toUpperCase()
      : null;
    const limit = Math.max(1, Math.min(200, Number(req.query.limit || 100)));

    const docsRes = formatFilter
      ? await pool.query(
          `SELECT id, tenant_id, task_id, conversation_id, role_key, uploaded_by, filename, format, mime_type,
                  size_bytes, current_version, storage_ref, sha256, status, metadata_json, created_at, updated_at
           FROM documents
           WHERE tenant_id = $1 AND format = $2
           ORDER BY created_at DESC
           LIMIT $3`,
          [tenantId, formatFilter, limit]
        )
      : await pool.query(
          `SELECT id, tenant_id, task_id, conversation_id, role_key, uploaded_by, filename, format, mime_type,
                  size_bytes, current_version, storage_ref, sha256, status, metadata_json, created_at, updated_at
           FROM documents
           WHERE tenant_id = $1
           ORDER BY created_at DESC
           LIMIT $2`,
          [tenantId, limit]
        );

    const versRes = await pool.query(
      `SELECT id, document_id, version_number, size_bytes, sha256, created_at
       FROM document_versions
       WHERE tenant_id = $1
       ORDER BY version_number ASC`,
      [tenantId]
    ).catch(() => ({ rows: [] }));

    const versionsByDoc = new Map<string, Array<Record<string, any>>>();
    for (const v of versRes.rows) {
      const k = String(v.document_id);
      const arr = versionsByDoc.get(k) || [];
      arr.push(v);
      versionsByDoc.set(k, arr);
    }

    return res.json({
      tenantId,
      count: docsRes.rows.length,
      documents: docsRes.rows.map(d => ({
        ...d,
        size_bytes: Number(d.size_bytes),
        versions: versionsByDoc.get(String(d.id)) || []
      }))
    });
  });

  // Authorized binary download (supports ?version=N for historical versions)
  router.get('/api/v1/documents/:id/download', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    }
    const { available, pool } = getSecurityControlServices();
    if (!available || !pool) {
      return res.status(503).json({ error: 'POSTGRES_UNAVAILABLE' });
    }

    const docRes = await pool.query(
      `SELECT id, tenant_id, filename, format, mime_type, size_bytes, current_version, storage_ref, sha256
       FROM documents
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [req.params.id, tenantId]
    );
    if (!docRes.rows.length) {
      return res.status(404).json({ error: 'DOCUMENT_NOT_FOUND' });
    }

    const doc = docRes.rows[0];
    let targetStorageRef = String(doc.storage_ref);
    let expectedSha = String(doc.sha256);
    let versionNum = Number(doc.current_version || 1);

    if (req.query.version !== undefined && req.query.version !== '') {
      const reqVer = Number(req.query.version);
      if (Number.isFinite(reqVer) && reqVer >= 1) {
        const verRes = await pool.query(
          `SELECT storage_ref, sha256, version_number FROM document_versions
           WHERE tenant_id = $1 AND document_id = $2 AND version_number = $3 LIMIT 1`,
          [tenantId, doc.id, reqVer]
        );
        if (!verRes.rows.length) {
          return res.status(404).json({ error: 'DOCUMENT_VERSION_NOT_FOUND' });
        }
        targetStorageRef = String(verRes.rows[0].storage_ref);
        expectedSha = String(verRes.rows[0].sha256);
        versionNum = Number(verRes.rows[0].version_number);
      }
    }

    const safePath = resolveSafeDocPath(getStorageRoot(), targetStorageRef);
    if (!safePath) {
      return res.status(403).json({ error: 'INVALID_STORAGE_PATH' });
    }
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ error: 'DOCUMENT_FILE_MISSING' });
    }

    const buf = fs.readFileSync(safePath);
    const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
    if (expectedSha && actualSha !== expectedSha) {
      return res.status(500).json({ error: 'DOCUMENT_INTEGRITY_MISMATCH', expectedSha, actualSha });
    }

    const safeFilename = String(doc.filename || `documento_${doc.id}`).replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', String(doc.mime_type || 'application/octet-stream'));
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('X-Document-Sha256', actualSha);
    res.setHeader('X-Document-Version', String(versionNum));
    res.setHeader('X-Document-Tenant', tenantId);
    res.setHeader('Content-Length', String(buf.length));
    return res.send(buf);
  });

  return router;
}
