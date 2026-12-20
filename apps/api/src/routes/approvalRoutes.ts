import { Router } from 'express';
import { ApprovalGateway } from '@ai-employee/approvals';
import { DatabaseDriver } from '@ai-employee/shared';

export function createApprovalRouter(): Router {
  const router = Router();

  router.get('/api/v1/approvals', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = (req.query.orgId as string) || auth?.tenant_id;
    const gwPending = ApprovalGateway.listPending(tenantId);
    const dbPending = await DatabaseDriver.getInstance().findWhere(
      'approvals',
      d => d.status === 'PENDING' && (!tenantId || d.tenantId === tenantId || d.organizationId === tenantId)
    );
    const combined = [
      ...dbPending.map(r => r.data),
      ...gwPending.filter(g => !dbPending.some(d => d.data.taskId === g.taskId))
    ];
    res.json({ count: combined.length, approvals: combined });
  });

  router.post('/api/v1/approvals/:id/decide', async (req, res) => {
    const { decision, decidedBy } = req.body || {};
    const auth = (req as any).auth;
    if (!decision || !['APPROVED', 'REJECTED', 'CANCELLED'].includes(decision)) {
      return res.status(400).json({ error: 'Invalid decision' });
    }
    try {
      const db = DatabaseDriver.getInstance();
      const stored = await db.findById('approvals', req.params.id);
      if (stored) {
        if (auth?.tenant_id && stored.data.tenantId !== auth.tenant_id) {
          return res.status(403).json({ error: 'CROSS_TENANT_APPROVAL_FORBIDDEN' });
        }
        const decidedAt = new Date().toISOString();
        const actor = decidedBy ?? auth?.user_id ?? 'human_reviewer';
        const updatedDb = await db.update('approvals', req.params.id, {
          status: decision,
          decidedBy: actor,
          decidedAt
        });
        await db.insert('audit_events', `audit_appr_${req.params.id}_${Date.now()}`, {
          tenantId: stored.data.tenantId,
          taskId: stored.data.taskId,
          approvalId: req.params.id,
          roleKey: stored.data.roleKey,
          actor,
          decision,
          eventType: 'APPROVAL_DECIDED',
          timestamp: decidedAt
        });
        return res.json(updatedDb?.data);
      }

      const updated = ApprovalGateway.decideApproval(req.params.id, decision, decidedBy ?? auth?.user_id ?? 'human_reviewer');
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  return router;
}
