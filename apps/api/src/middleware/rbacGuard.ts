import type { Request, Response, NextFunction } from 'express';

export function getAuthenticatedTenantId(req: Request): string | undefined {
  return (req as any).auth?.tenant_id || (req as any).tenantId;
}

export function getAuthenticatedRoles(req: Request): string[] {
  const roles = (req as any).auth?.roles;
  return Array.isArray(roles) ? roles : [];
}

export function requireRoles(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const userRoles = getAuthenticatedRoles(req);
    const hasRole = allowedRoles.some(r => userRoles.includes(r));
    if (!hasRole) {
      return res.status(403).json({
        error: `FORBIDDEN: Required role (${allowedRoles.join(' | ')}) missing.`,
        code: 'INSUFFICIENT_PERMISSIONS',
        correlationId: (req as any).correlationId
      });
    }
    next();
  };
}

export function requireAdmin() {
  return requireRoles('ADMIN', 'SUPER_ADMIN');
}

export function enforceTenantScope(req: Request, targetTenantId: string | undefined): boolean {
  const callerTenant = getAuthenticatedTenantId(req);
  if (!callerTenant || !targetTenantId) return true;
  if (getAuthenticatedRoles(req).includes('SUPER_ADMIN')) return true;
  return callerTenant === targetTenantId;
}
