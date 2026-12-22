import { Router } from 'express';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';
import { tokenService } from '../auth/tokenService.js';
import { getAuthenticatedRoles, getAuthenticatedTenantId, requireRoles } from '../middleware/rbacGuard.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_MEMBER_ROLES = new Set(['ADMIN', 'APPROVER', 'OPERATOR', 'AUDITOR']);

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const usedSalt = salt || randomBytes(16).toString('hex');
  const derived = scryptSync(password, usedSalt, 64).toString('hex');
  return { hash: derived, salt: usedSalt };
}

function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

function permissionsForRole(role: string): string[] {
  switch (role) {
    case 'ADMIN':
      return ['READ', 'WRITE', 'APPROVE', 'ADMIN'];
    case 'APPROVER':
      return ['READ', 'WRITE', 'APPROVE'];
    case 'AUDITOR':
      return ['READ'];
    default:
      return ['READ', 'WRITE'];
  }
}

function sanitizeUser(u: Record<string, any>) {
  return {
    user_id: String(u.userId || u.email),
    email: String(u.email),
    fullName: String(u.fullName || ''),
    tenant_id: String(u.tenantId),
    roles: Array.isArray(u.roles) ? u.roles : ['OPERATOR'],
    permissions: Array.isArray(u.permissions) ? u.permissions : ['READ'],
    status: String(u.status || 'ACTIVE'),
    createdAt: u.createdAt || null,
    lastLoginAt: u.lastLoginAt || null
  };
}

function slugifyTenant(input: string): string {
  const slug = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 22);
  return `tenant_${slug || 'org'}_${randomUUID().slice(0, 6)}`;
}

export function createPublicAuthRouter(): Router {
  const router = Router();

  // Configuração pública de SSO e autenticação por email/senha
  router.get('/api/v1/auth/sso/config', (_req, res) => {
    const googleClientId = process.env.GOOGLE_OAUTH_CLIENT_ID || null;
    const oidcAuthorizeUrl = process.env.OIDC_AUTHORIZE_URL || null;
    const oidcUserinfoUrl = process.env.OIDC_USERINFO_URL || null;
    const devTestLoginAvailable =
      process.env.NODE_ENV !== 'production' &&
      (process.env.ALLOW_TEST_TOKEN_ISSUER === 'true' || process.env.NODE_ENV === 'test');
    res.json({
      google: {
        configured: Boolean(googleClientId),
        clientId: googleClientId
      },
      oidc: {
        configured: Boolean(oidcAuthorizeUrl && oidcUserinfoUrl),
        authorizeUrl: oidcAuthorizeUrl
      },
      passwordAuthEnabled: true,
      devTestLoginAvailable
    });
  });

  // Registo de nova empresa + primeiro administrador
  router.post('/api/v1/auth/register', async (req, res) => {
    const { email, password, fullName, companyName } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(fullName || '').trim();
    const cleanCompany = String(companyName || '').trim();

    if (!EMAIL_RE.test(cleanEmail)) {
      return res.status(400).json({ error: 'Email inválido.', code: 'INVALID_EMAIL' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'A palavra-passe deve ter pelo menos 8 caracteres.', code: 'WEAK_PASSWORD' });
    }
    if (!cleanName || !cleanCompany) {
      return res.status(400).json({ error: 'Nome completo e nome da empresa são obrigatórios.', code: 'MISSING_FIELDS' });
    }

    const db = DatabaseDriver.getInstance();
    const existing = await db.findById('users', cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'Já existe uma conta registada com este email.', code: 'EMAIL_ALREADY_EXISTS' });
    }

    const tenantId = slugifyTenant(cleanCompany);
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const roles = ['ADMIN'];
    const permissions = permissionsForRole('ADMIN');

    const userRecord = {
      userId: cleanEmail,
      email: cleanEmail,
      fullName: cleanName,
      tenantId,
      roles,
      permissions,
      status: 'ACTIVE',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      lastLoginAt: now
    };
    await db.insert('users', cleanEmail, userRecord);

    const companyId = `comp_${tenantId}`;
    await db.insert('companies', companyId, {
      companyId,
      tenantId,
      lifecycleState: 'ACTIVE',
      identification: {
        legalName: cleanCompany,
        tradeName: cleanCompany,
        legalForm: 'Lda'
      },
      createdAt: now
    });

    tokenService.upsertAccount({
      user_id: cleanEmail,
      tenant_id: tenantId,
      roles,
      permissions,
      status: 'ACTIVE'
    });

    const token = tokenService.signToken({
      tenant_id: tenantId,
      user_id: cleanEmail,
      roles,
      permissions
    });

    return res.status(201).json({
      token,
      token_type: 'Bearer',
      expires_in: 3600,
      user: sanitizeUser(userRecord),
      company: { companyId, tenantId, name: cleanCompany }
    });
  });

  // Login real com email & palavra-passe
  router.post('/api/v1/auth/login', async (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail) || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email e palavra-passe são obrigatórios.', code: 'MISSING_CREDENTIALS' });
    }

    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('users', cleanEmail);
    if (!stored || !stored.data.passwordHash || !stored.data.passwordSalt) {
      return res.status(401).json({ error: 'Credenciais inválidas.', code: 'INVALID_CREDENTIALS' });
    }

    const u = stored.data;
    if (String(u.status || 'ACTIVE') !== 'ACTIVE') {
      return res.status(403).json({ error: 'Esta conta está suspensa ou desactivada.', code: 'ACCOUNT_DISABLED' });
    }

    const ok = verifyPassword(password, String(u.passwordHash), String(u.passwordSalt));
    if (!ok) {
      return res.status(401).json({ error: 'Credenciais inválidas.', code: 'INVALID_CREDENTIALS' });
    }

    const now = new Date().toISOString();
    await db.update('users', cleanEmail, { lastLoginAt: now });

    const roles = Array.isArray(u.roles) ? u.roles : ['OPERATOR'];
    const permissions = Array.isArray(u.permissions) ? u.permissions : permissionsForRole(roles[0] || 'OPERATOR');

    tokenService.upsertAccount({
      user_id: cleanEmail,
      tenant_id: String(u.tenantId),
      roles,
      permissions,
      status: 'ACTIVE'
    });

    const token = tokenService.signToken({
      tenant_id: String(u.tenantId),
      user_id: cleanEmail,
      roles,
      permissions
    });

    return res.json({
      token,
      token_type: 'Bearer',
      expires_in: 3600,
      user: sanitizeUser({ ...u, lastLoginAt: now })
    });
  });

  // Pedido de recuperação de palavra-passe (30 min)
  router.post('/api/v1/auth/password/reset-request', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      return res.status(400).json({ error: 'Email inválido.' });
    }

    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('users', cleanEmail);
    if (!stored) {
      // Não revelar se o email existe em produção
      return res.json({ ok: true, message: 'Se a conta existir, enviámos instruções de recuperação.' });
    }

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();

    await db.update('users', cleanEmail, {
      resetTokenHash: tokenHash,
      resetTokenExpiresAt: expiresAt
    });

    return res.json({
      ok: true,
      message: 'Pedido de recuperação registado com validade de 30 minutos.',
      ...(process.env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {})
    });
  });

  // Conclusão de recuperação de palavra-passe
  router.post('/api/v1/auth/password/reset', async (req, res) => {
    const { email, resetToken, newPassword } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail) || typeof resetToken !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'Dados inválidos. A nova palavra-passe deve ter pelo menos 8 caracteres.' });
    }

    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('users', cleanEmail);
    if (!stored || !stored.data.resetTokenHash || !stored.data.resetTokenExpiresAt) {
      return res.status(400).json({ error: 'Token de recuperação inválido ou expirado.' });
    }

    if (String(stored.data.resetTokenExpiresAt) < new Date().toISOString()) {
      return res.status(400).json({ error: 'Token de recuperação expirado.' });
    }

    const providedHash = createHash('sha256').update(resetToken).digest('hex');
    const a = Buffer.from(providedHash, 'utf8');
    const b = Buffer.from(String(stored.data.resetTokenHash), 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return res.status(400).json({ error: 'Token de recuperação inválido.' });
    }

    const { hash, salt } = hashPassword(newPassword);
    await db.update('users', cleanEmail, {
      passwordHash: hash,
      passwordSalt: salt,
      resetTokenHash: null,
      resetTokenExpiresAt: null
    });

    return res.json({ ok: true, message: 'Palavra-passe actualizada com sucesso.' });
  });

  // Aceitar convite de equipa RBAC
  router.post('/api/v1/auth/accept-invite', async (req, res) => {
    const { inviteCode, password, fullName } = req.body || {};
    const cleanCode = String(inviteCode || '').trim();
    const cleanName = String(fullName || '').trim();

    if (!cleanCode || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Código de convite e palavra-passe (mín. 8 caracteres) são obrigatórios.' });
    }

    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere('user_invites', d => d.inviteCode === cleanCode && d.status === 'PENDING');
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Convite inválido ou já utilizado.' });
    }

    const invite = rows[0].data;
    if (invite.expiresAt && String(invite.expiresAt) < new Date().toISOString()) {
      return res.status(400).json({ error: 'Este convite expirou. Solicite um novo ao Administrador.' });
    }

    const cleanEmail = String(invite.email).toLowerCase();
    const existing = await db.findById('users', cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'Este email já possui uma conta registada.' });
    }

    const role = ALLOWED_MEMBER_ROLES.has(String(invite.role)) ? String(invite.role) : 'OPERATOR';
    const roles = [role];
    const permissions = permissionsForRole(role);
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();

    const userRecord = {
      userId: cleanEmail,
      email: cleanEmail,
      fullName: cleanName || cleanEmail.split('@')[0],
      tenantId: String(invite.tenantId),
      roles,
      permissions,
      status: 'ACTIVE',
      passwordHash: hash,
      passwordSalt: salt,
      invitedBy: invite.invitedBy || null,
      createdAt: now,
      lastLoginAt: now
    };
    await db.insert('users', cleanEmail, userRecord);
    await db.update('user_invites', rows[0].id, { status: 'ACCEPTED', acceptedAt: now });

    tokenService.upsertAccount({
      user_id: cleanEmail,
      tenant_id: String(invite.tenantId),
      roles,
      permissions,
      status: 'ACTIVE'
    });

    const token = tokenService.signToken({
      tenant_id: String(invite.tenantId),
      user_id: cleanEmail,
      roles,
      permissions
    });

    return res.status(201).json({
      token,
      token_type: 'Bearer',
      expires_in: 3600,
      user: sanitizeUser(userRecord)
    });
  });

  // Troca de token IdP / OIDC externo por sessão JWT da plataforma
  router.post('/api/v1/auth/sso/exchange', async (req, res) => {
    const { idToken, provider } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({ error: 'idToken is required for SSO exchange', code: 'MISSING_ID_TOKEN' });
    }

    try {
      let externalSubject: string | null = null;
      let externalEmail: string | null = null;

      if (provider === 'oidc' && process.env.OIDC_USERINFO_URL) {
        const resp = await fetch(process.env.OIDC_USERINFO_URL, {
          headers: { Authorization: `Bearer ${idToken}` }
        });
        if (resp.ok) {
          const claims: any = await resp.json();
          externalSubject = claims.sub || null;
          externalEmail = claims.email || null;
        }
      } else {
        const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
        if (resp.ok) {
          const claims: any = await resp.json();
          if (claims.email_verified === 'true' || claims.email_verified === true) {
            externalSubject = claims.sub || null;
            externalEmail = claims.email || null;
          }
        }
      }

      const candidateUserId = externalEmail || externalSubject;
      if (!candidateUserId) {
        return res.status(401).json({
          error: 'UNAUTHORIZED: External IdP token verification failed or email not verified.',
          code: 'IDP_VERIFICATION_FAILED'
        });
      }

      const account = tokenService.getAccount(candidateUserId);
      if (!account || account.status !== 'ACTIVE') {
        return res.status(403).json({
          error: `FORBIDDEN: User '${candidateUserId}' is not provisioned or active in persistent identity store.`,
          code: 'ACCOUNT_NOT_PROVISIONED'
        });
      }

      const token = tokenService.signToken({
        tenant_id: account.tenant_id,
        user_id: account.user_id,
        roles: account.roles,
        permissions: account.permissions
      });

      return res.json({
        token,
        token_type: 'Bearer',
        expires_in: 3600,
        user: {
          user_id: account.user_id,
          tenant_id: account.tenant_id,
          roles: account.roles,
          permissions: account.permissions
        }
      });
    } catch (err: any) {
      return res.status(502).json({
        error: `IDP_EXCHANGE_ERROR: ${err.message}`,
        code: 'IDP_UNAVAILABLE'
      });
    }
  });

  return router;
}

export function createAuthRouter(): Router {
  const router = Router();

  // Perfil autenticado (IdP / Session Introspection)
  router.get('/api/v1/auth/me', (req, res) => {
    const auth = (req as any).auth;
    res.json({
      user_id: auth?.user_id,
      tenant_id: auth?.tenant_id,
      roles: auth?.roles || [],
      permissions: auth?.permissions || []
    });
  });

  // Listar membros e convites da empresa
  router.get('/api/v1/team/members', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const [userRows, inviteRows] = await Promise.all([
      db.findWhere('users', d => d.tenantId === callerTenant),
      db.findWhere('user_invites', d => d.tenantId === callerTenant)
    ]);

    const members = userRows.map(r => sanitizeUser(r.data));
    const invites = inviteRows
      .map(r => r.data as Record<string, any>)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    return res.json({
      tenantId: callerTenant,
      membersCount: members.length,
      invitesCount: invites.length,
      members,
      invites
    });
  });

  // Convidar membro de equipa com papel RBAC (ADMIN / APPROVER / OPERATOR / AUDITOR)
  router.post('/api/v1/team/invites', requireRoles('ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    const auth = (req as any).auth;
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const requestedRole = String(req.body?.role || 'OPERATOR').toUpperCase();
    const role = ALLOWED_MEMBER_ROLES.has(requestedRole) ? requestedRole : 'OPERATOR';

    if (!EMAIL_RE.test(cleanEmail)) {
      return res.status(400).json({ error: 'Email inválido.' });
    }

    const db = DatabaseDriver.getInstance();
    const inviteId = `inv_${Date.now()}_${randomUUID().slice(0, 6)}`;
    const inviteCode = `INV-${randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();

    const record = {
      id: inviteId,
      tenantId: callerTenant,
      email: cleanEmail,
      role,
      inviteCode,
      status: 'PENDING',
      invitedBy: auth?.user_id || 'admin',
      createdAt: now,
      expiresAt
    };

    await db.insert('user_invites', inviteId, record);
    return res.status(201).json(record);
  });

  // Actualizar papel ou estado de membro da equipa
  router.put('/api/v1/team/members/:userId/role', requireRoles('ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const isSuper = getAuthenticatedRoles(req).includes('SUPER_ADMIN');
    const targetUserId = decodeURIComponent(req.params.userId).toLowerCase();
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('users', targetUserId);
    if (!stored) return res.status(404).json({ error: 'Utilizador não encontrado.' });
    if (!isSuper && stored.data.tenantId !== callerTenant) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }

    const nextRole = req.body?.role ? String(req.body.role).toUpperCase() : String(stored.data.roles?.[0] || 'OPERATOR');
    const role = ALLOWED_MEMBER_ROLES.has(nextRole) ? nextRole : 'OPERATOR';
    const nextStatus = ['ACTIVE', 'SUSPENDED'].includes(String(req.body?.status || '').toUpperCase())
      ? String(req.body.status).toUpperCase()
      : String(stored.data.status || 'ACTIVE');

    const roles = [role];
    const permissions = permissionsForRole(role);
    await db.update('users', targetUserId, { roles, permissions, status: nextStatus });

    tokenService.upsertAccount({
      user_id: targetUserId,
      tenant_id: String(stored.data.tenantId),
      roles,
      permissions,
      status: nextStatus as 'ACTIVE' | 'SUSPENDED'
    });

    return res.json(sanitizeUser({ ...stored.data, roles, permissions, status: nextStatus }));
  });

  return router;
}
