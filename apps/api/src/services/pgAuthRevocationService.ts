import { createHash, randomUUID } from 'node:crypto';
import type { PgPoolLike } from '@ai-employee/shared';

export interface RegisterSessionInput {
  sessionId?: string;
  jti: string;
  userId: string;
  tenantId: string;
  roles: string[];
  permissions: string[];
  expiresAt: string | Date;
  correlationId?: string | null;
}

export interface RevokeSessionInput {
  jti: string;
  sessionId?: string | null;
  userId: string;
  tenantId?: string | null;
  rawToken?: string | null;
  reason: string;
  revokedBy: string;
  issuedAt?: string | Date | null;
  expiresAt: string | Date;
  correlationId?: string | null;
}

export interface ActiveMembershipCheck {
  userFound: boolean;
  globalStatus: string | null;
  membershipFound: boolean;
  membershipStatus: string | null;
  role: string | null;
  roles: string[];
  permissions: string[];
}

function hashTokenPrefix(rawToken?: string | null): string | null {
  if (!rawToken) return null;
  return createHash('sha256').update(rawToken).digest('hex').slice(0, 16);
}

/**
 * Registers an issued JWT session in centralized PostgreSQL `auth_sessions_pg`.
 * NEVER stores the raw signed JWT token.
 */
export async function registerAuthSessionPg(
  pool: PgPoolLike,
  input: RegisterSessionInput
): Promise<{ sessionId: string; jti: string }> {
  const sessionId = input.sessionId || `sess_${randomUUID()}`;
  const expIso = input.expiresAt instanceof Date ? input.expiresAt.toISOString() : new Date(input.expiresAt).toISOString();
  await pool.query(
    `INSERT INTO auth_sessions_pg (
       session_id, jti, user_id, tenant_id, roles_json, permissions_json, status, expires_at, correlation_id
     ) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,'ACTIVE',$7,$8)
     ON CONFLICT (jti) DO UPDATE SET
       status = 'ACTIVE',
       expires_at = EXCLUDED.expires_at,
       last_seen_at = NOW()`,
    [
      sessionId,
      input.jti,
      input.userId.toLowerCase(),
      input.tenantId,
      JSON.stringify(input.roles || []),
      JSON.stringify(input.permissions || []),
      expIso,
      input.correlationId ?? null
    ]
  );
  return { sessionId, jti: input.jti };
}

/**
 * Persists a JWT revocation in PostgreSQL `token_revocations_pg`, marks the session REVOKED,
 * records an audit trail entry, and emits `NOTIFY ae_token_revocation` for immediate visibility
 * across all API instances.
 */
export async function revokeTokenPg(
  pool: PgPoolLike,
  input: RevokeSessionInput
): Promise<{ jti: string; revokedAt: string; alreadyRevoked: boolean }> {
  const expIso = input.expiresAt instanceof Date ? input.expiresAt.toISOString() : new Date(input.expiresAt).toISOString();
  const issuedIso = input.issuedAt
    ? (input.issuedAt instanceof Date ? input.issuedAt.toISOString() : new Date(input.issuedAt).toISOString())
    : null;
  const nowIso = new Date().toISOString();

  const existing = await pool.query(`SELECT jti, revoked_at FROM token_revocations_pg WHERE jti = $1 LIMIT 1`, [input.jti]);
  const alreadyRevoked = existing.rows.length > 0;

  await pool.query(
    `INSERT INTO token_revocations_pg (
       jti, user_id, tenant_id, session_id, token_hash_prefix, reason, revoked_by, issued_at, expires_at, revoked_at, correlation_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (jti) DO NOTHING`,
    [
      input.jti,
      input.userId.toLowerCase(),
      input.tenantId ?? null,
      input.sessionId ?? null,
      hashTokenPrefix(input.rawToken),
      input.reason || 'REVOKED',
      input.revokedBy,
      issuedIso,
      expIso,
      nowIso,
      input.correlationId ?? null
    ]
  );

  await pool.query(
    `UPDATE auth_sessions_pg
     SET status = 'REVOKED', revoked_at = COALESCE(revoked_at, $2), revoked_by = COALESCE(revoked_by, $3), revoke_reason = COALESCE(revoke_reason, $4)
     WHERE jti = $1`,
    [input.jti, nowIso, input.revokedBy, input.reason || 'REVOKED']
  ).catch(() => {});

  if (input.tenantId) {
    await pool.query(
      `INSERT INTO audit_events_rel (id, tenant_id, actor_id, event_type, entity_type, entity_id, correlation_id, payload_json, created_at)
       VALUES ($1,$2,$3,'TOKEN_REVOKED','auth_session',$4,$5,$6::jsonb,$7)`,
      [
        `aud_rev_${randomUUID().slice(0, 12)}`,
        input.tenantId,
        input.revokedBy,
        input.jti,
        input.correlationId ?? null,
        JSON.stringify({ userId: input.userId.toLowerCase(), reason: input.reason, sessionId: input.sessionId ?? null }),
        nowIso
      ]
    ).catch(() => {});
  }

  // Broadcast across API instances
  const safeChannelPayload = input.jti.replace(/[^a-zA-Z0-9._:-]/g, '');
  await pool.query(`SELECT pg_notify('ae_token_revocation', $1)`, [safeChannelPayload]).catch(() => {});

  return {
    jti: input.jti,
    revokedAt: alreadyRevoked ? String(existing.rows[0].revoked_at) : nowIso,
    alreadyRevoked
  };
}

/**
 * Checks whether a token `jti` is revoked in centralized PostgreSQL.
 * Fail-closed: caller MUST return 503 if this function throws.
 */
export async function isTokenRevokedPg(
  pool: PgPoolLike,
  jti: string
): Promise<{ revoked: boolean; reason?: string; revokedAt?: string }> {
  const res = await pool.query(
    `SELECT jti, reason, revoked_at FROM token_revocations_pg WHERE jti = $1 LIMIT 1`,
    [jti]
  );
  if (res.rows.length > 0) {
    return {
      revoked: true,
      reason: String(res.rows[0].reason || 'REVOKED'),
      revokedAt: res.rows[0].revoked_at instanceof Date ? res.rows[0].revoked_at.toISOString() : String(res.rows[0].revoked_at)
    };
  }
  return { revoked: false };
}

/**
 * Verifies user global status and active company membership directly in PostgreSQL.
 * Eliminates dependence on local SQLite `auth_identity.db` for multi-instance API deployments.
 */
export async function verifyActiveMembershipPg(
  pool: PgPoolLike,
  userId: string,
  tenantId: string
): Promise<ActiveMembershipCheck> {
  const lowerUser = userId.toLowerCase();
  const [userRes, memRes] = await Promise.all([
    pool.query(`SELECT id, global_status, is_platform_admin FROM users_rel WHERE LOWER(id) = $1 LIMIT 1`, [lowerUser]),
    pool.query(
      `SELECT status, role, permissions_json FROM user_tenant_memberships
       WHERE LOWER(user_id) = $1 AND tenant_id = $2
       LIMIT 1`,
      [lowerUser, tenantId]
    )
  ]);

  const userRow = userRes.rows[0] || null;
  const memRow = memRes.rows[0] || null;
  const role = memRow ? String(memRow.role) : null;
  const isPlatformAdmin = Boolean(userRow?.is_platform_admin);
  const roles = memRow
    ? (isPlatformAdmin ? Array.from(new Set([role!, 'SUPER_ADMIN'])) : [role!])
    : [];
  const permissions = memRow && Array.isArray(memRow.permissions_json)
    ? memRow.permissions_json.map(String)
    : [];

  return {
    userFound: Boolean(userRow),
    globalStatus: userRow ? String(userRow.global_status) : null,
    membershipFound: Boolean(memRow),
    membershipStatus: memRow ? String(memRow.status) : null,
    role,
    roles,
    permissions
  };
}

export async function listSessionsPg(
  pool: PgPoolLike,
  params: { tenantId?: string; userId?: string; limit?: number }
): Promise<Array<Record<string, any>>> {
  const conds: string[] = [];
  const args: unknown[] = [];
  if (params.tenantId) {
    args.push(params.tenantId);
    conds.push(`tenant_id = $${args.length}`);
  }
  if (params.userId) {
    args.push(params.userId.toLowerCase());
    conds.push(`LOWER(user_id) = $${args.length}`);
  }
  args.push(Math.max(1, Math.min(200, Number(params.limit || 50))));
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const res = await pool.query(
    `SELECT session_id, jti, user_id, tenant_id, roles_json, status, issued_at, expires_at, revoked_at, revoked_by, revoke_reason, last_seen_at
     FROM auth_sessions_pg
     ${where}
     ORDER BY issued_at DESC
     LIMIT $${args.length}`,
    args
  );
  return res.rows;
}

export async function cleanupExpiredRevocationsPg(pool: PgPoolLike): Promise<number> {
  const res = await pool.query(
    `DELETE FROM token_revocations_pg WHERE expires_at < NOW() - INTERVAL '7 days'`
  );
  return Number(res.rowCount || 0);
}
