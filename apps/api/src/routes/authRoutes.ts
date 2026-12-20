import { Router } from 'express';
import { tokenService } from '../auth/tokenService.js';

export function createAuthRouter(): Router {
  const router = Router();

  // Configuração pública de SSO (sem expor segredos)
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
      devTestLoginAvailable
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

  return router;
}
