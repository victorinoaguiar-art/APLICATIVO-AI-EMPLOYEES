import { Router } from 'express';
import { ConnectorRegistry } from '@ai-employee/tool-sdk';
import { AuditStream } from '@ai-employee/runtime';
import { DatabaseDriver } from '@ai-employee/shared';
import { metricsRegistry } from '../middleware/structuredLogger.js';
import { getAuthenticatedTenantId } from '../middleware/rbacGuard.js';

export function createConnectorRouter(): Router {
  const router = Router();

  router.get('/api/v1/connectors/erp', (_req, res) => {
    const erpConnectors = ConnectorRegistry.getInstance()
      .getAllConnectors()
      .filter(c => c.connectorId.startsWith('T.ERP.'));
    res.json({
      count: erpConnectors.length,
      connectors: erpConnectors
    });
  });

  router.get('/api/v1/audit/events', async (req, res) => {
    const { organizationId, taskId, eventType } = req.query;
    const callerTenant = getAuthenticatedTenantId(req);
    const streamEvents = AuditStream.query({
      organizationId: (organizationId as string) || callerTenant,
      taskId: taskId as string,
      eventType: eventType as any
    });
    const persisted = await DatabaseDriver.getInstance().findWhere('audit_events', d => {
      if (callerTenant && d.tenantId && d.tenantId !== callerTenant) return false;
      if (taskId && d.taskId !== taskId) return false;
      if (eventType && d.eventType !== eventType) return false;
      return true;
    });
    const combined = [...persisted.map(r => r.data), ...streamEvents];
    res.json({ count: combined.length, events: combined });
  });

  router.get('/api/v1/metrics', (req, res) => {
    const accept = String(req.headers.accept || '');
    if (accept.includes('text/plain')) {
      res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      return res.send(metricsRegistry.toPrometheusText());
    }
    res.json(metricsRegistry.getSnapshot());
  });

  return router;
}
