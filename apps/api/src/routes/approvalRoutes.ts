import { Router } from 'express';
import type { ApprovalDecisionAction } from '@ai-employee/approvals';
import { getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';
import {
  decideOperationalApproval,
  listOperationalApprovals
} from '../services/operationalApprovalBridge.js';

export function createApprovalRouter(): Router {
  const router = Router();

  router.get('/api/v1/approvals', async (req, res) => {
    const tenantId = (req.query.orgId as string) || getAuthenticatedTenantId(req);
    try {
      const combined = await listOperationalApprovals(tenantId);
      res.json({ count: combined.length, approvals: combined });
    } catch (err: any) {
      res.status(503).json({
        error: err?.message || 'OPERATIONAL_PERSISTENCE_REQUIRED',
        code: 'OPERATIONAL_PERSISTENCE_REQUIRED'
      });
    }
  });

  router.post('/api/v1/approvals/:id/decide', async (req, res) => {
    const { decision, action, note, forwardedTo, delegationId, allowSingleOwnerSelfConfirm } = req.body || {};
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id || getAuthenticatedTenantId(req) || '';
    const roles = getAuthenticatedRoles(req).map(r => String(r).toUpperCase());
    if (!auth?.user_id || !tenantId) {
      return res.status(401).json({ error: 'INSUFFICIENT_CONTEXT' });
    }
    const canDecide = roles.some(r => ['APPROVER', 'SUPERVISOR', 'ADMIN', 'SUPER_ADMIN', 'PLATFORM_ADMIN'].includes(r));
    if (!canDecide) {
      return res.status(403).json({
        error: 'FORBIDDEN: Apenas APPROVER, SUPERVISOR ou ADMIN podem decidir aprovações.',
        code: 'INSUFFICIENT_PERMISSIONS'
      });
    }
    const chosen = String(action || decision || '').toUpperCase() as ApprovalDecisionAction;
    const allowed = [
      'APPROVED',
      'REJECTED',
      'CANCELLED',
      'REVOKED',
      'CLARIFICATION_REQUESTED',
      'RETURNED_FOR_CORRECTION',
      'FORWARDED',
      'SELF_CONFIRMED_NOT_INDEPENDENT'
    ];
    if (!chosen || !allowed.includes(chosen)) {
      return res.status(400).json({ error: 'Invalid decision' });
    }
    try {
      const updated = await decideOperationalApproval({
        approvalId: req.params.id,
        tenantId,
        // AE-C04 GAP-C04-02: Nunca confiar em req.body.decidedBy — usar sempre identidade autenticada
        actorId: auth.user_id,
        actorRole: roles[0],
        decision: chosen,
        note,
        forwardedTo,
        delegationId,
        allowSingleOwnerSelfConfirm: Boolean(allowSingleOwnerSelfConfirm)
      });
      res.json(updated);
    } catch (err: any) {
      const msg = err?.message || 'Erro ao decidir aprovação.';
      const statusCode =
        msg.includes('CROSS_TENANT') || msg.includes('SELF_APPROVAL') || msg.includes('DELEGATION_')
          ? 403
          : msg.includes('NOT_FOUND')
            ? 404
            : msg.includes('DUPLICATE') || msg.includes('CONFLICT') || msg.includes('INVALID_STATE')
              ? 409
              : 400;
      res.status(statusCode).json({ error: msg });
    }
  });

  return router;
}
