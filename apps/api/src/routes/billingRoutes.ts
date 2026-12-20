import { Router } from 'express';
import { PaymentGatewayManager } from '@ai-employee/marketplace-billing';
import { DatabaseDriver } from '@ai-employee/shared';
import { requireRoles } from '../middleware/rbacGuard.js';

export function createBillingRouter(): Router {
  const router = Router();
  const gw = PaymentGatewayManager.getInstance();

  router.post('/api/v1/billing/checkout', async (req, res) => {
    const auth = (req as any).auth;
    const { planId, amount, currency, customerEmail, taxRegime, jurisdiction } = req.body || {};
    const tenantId = req.body?.tenantId || auth?.tenant_id;
    if (!tenantId || !amount || !currency) {
      return res.status(400).json({ error: 'Campos obrigatórios em falta: tenantId, amount, currency' });
    }
    try {
      const session = await gw.createCheckoutSession({
        tenantId,
        planId: planId || 'plan_business',
        amount: Number(amount),
        currency,
        customerEmail: customerEmail || 'finance@client.ao',
        taxRegime,
        jurisdiction
      });
      res.json(session);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/api/v1/billing/invoices', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = auth?.tenant_id;
    const db = DatabaseDriver.getInstance();
    const rows = await db.findWhere('billing_invoices', d => !tenantId || !d.tenantId || d.tenantId === tenantId);
    res.json({ count: rows.length, invoices: rows.map(r => r.data) });
  });

  router.post('/api/v1/billing/invoices', async (req, res) => {
    const auth = (req as any).auth;
    const { planId, amount, currency, jurisdiction, regime } = req.body || {};
    const tenantId = req.body?.tenantId || auth?.tenant_id;
    if (!tenantId || !amount || !currency) {
      return res.status(400).json({ error: 'Campos obrigatórios em falta: tenantId, amount, currency' });
    }
    try {
      const invoice = await gw.generateInvoice(
        tenantId,
        planId || 'plan_business',
        Number(amount),
        currency,
        jurisdiction || 'AO',
        regime || 'REGIME_GERAL'
      );
      await DatabaseDriver.getInstance().insert('billing_invoices', invoice.invoiceId, { ...invoice, tenantId });
      res.status(201).json(invoice);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/api/v1/billing/invoices/:id', async (req, res) => {
    const inMemory = gw.getInvoice(req.params.id);
    if (inMemory) {
      return res.json(inMemory);
    }
    const stored = await DatabaseDriver.getInstance().findById('billing_invoices', req.params.id);
    if (!stored) {
      return res.status(404).json({ error: `Factura '${req.params.id}' não encontrada.` });
    }
    res.json(stored.data);
  });

  router.post('/api/v1/billing/reference', async (req, res) => {
    const auth = (req as any).auth;
    const { invoiceId, entityCode, validityHours } = req.body || {};
    const tenantId = req.body?.tenantId || auth?.tenant_id;
    if (!tenantId || !invoiceId) {
      return res.status(400).json({ error: 'Campos obrigatórios: tenantId e invoiceId.' });
    }
    try {
      const result = await gw.createReferencePayment({ tenantId, invoiceId, entityCode, validityHours });
      await DatabaseDriver.getInstance().update('billing_invoices', invoiceId, { referencePayment: result });
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/api/v1/billing/bank-transfer', async (req, res) => {
    const auth = (req as any).auth;
    const { invoiceId } = req.body || {};
    const tenantId = req.body?.tenantId || auth?.tenant_id;
    if (!tenantId || !invoiceId) {
      return res.status(400).json({ error: 'Campos obrigatórios: tenantId e invoiceId.' });
    }
    try {
      const instruction = gw.createBankTransferInstruction({ tenantId, invoiceId });
      await DatabaseDriver.getInstance().update('billing_invoices', invoiceId, { bankTransferInstruction: instruction });
      res.json(instruction);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/api/v1/billing/bank-transfer/proof', async (req, res) => {
    const auth = (req as any).auth;
    const { invoiceId, bankTransactionRef, amountPaid, currency, transferDate, receiptHashSha256 } = req.body || {};
    const tenantId = req.body?.tenantId || auth?.tenant_id;
    if (!tenantId || !invoiceId || !bankTransactionRef || !receiptHashSha256) {
      return res.status(400).json({ error: 'Campos obrigatórios: invoiceId, bankTransactionRef, receiptHashSha256.' });
    }
    try {
      const proof = gw.submitBankTransferProof(invoiceId, {
        tenantId,
        bankTransactionRef,
        amountPaid: Number(amountPaid),
        currency,
        transferDate: transferDate || new Date().toISOString(),
        receiptHashSha256,
        submittedBy: auth?.user_id || 'client_user'
      });
      await DatabaseDriver.getInstance().update('billing_invoices', invoiceId, { bankTransferProof: proof, status: 'AWAITING_RECONCILIATION' });
      res.status(202).json(proof);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post(
    '/api/v1/billing/bank-transfer/reconcile',
    requireRoles('ADMIN', 'SUPER_ADMIN', 'TREASURY'),
    async (req, res) => {
      const auth = (req as any).auth;
      const { invoiceId, bankStatementRef, approved, rejectionReason } = req.body || {};
      const tenantId = req.body?.tenantId || auth?.tenant_id;
      if (!tenantId || !invoiceId || !bankStatementRef || typeof approved !== 'boolean') {
        return res.status(400).json({ error: 'Campos obrigatórios: invoiceId, bankStatementRef e approved (boolean).' });
      }
      try {
        const reconciled = gw.reconcileBankTransfer(invoiceId, {
          tenantId,
          verifiedBy: auth?.user_id || 'treasury_admin',
          bankStatementRef,
          approved,
          rejectionReason
        });
        await DatabaseDriver.getInstance().update('billing_invoices', invoiceId, {
          status: approved ? 'PAID' : 'REJECTED',
          reconciliation: reconciled
        });
        res.json(reconciled);
      } catch (err: any) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  router.post('/api/v1/billing/webhook', async (req, res) => {
    const { invoiceId, providerTransactionId, amountPaid, currency, tenantId, idempotencyKey } = req.body || {};
    const signature = (req.headers['stripe-signature'] || req.headers['x-webhook-signature'] || req.body?.webhookSignature) as string;
    const rawBody = (req as any).rawBody || req.body?.webhookPayloadRaw || JSON.stringify(req.body);

    if (!invoiceId || !idempotencyKey) {
      return res.status(400).json({ error: 'Campos obrigatórios: invoiceId e idempotencyKey.' });
    }

    try {
      const settled = gw.settleInvoice(invoiceId, {
        providerTransactionId: providerTransactionId || `txn_${Date.now()}`,
        webhookSignature: signature,
        webhookPayloadRaw: rawBody,
        amountPaid: Number(amountPaid),
        currency,
        tenantId,
        idempotencyKey
      });
      await DatabaseDriver.getInstance().update('billing_invoices', invoiceId, {
        status: 'PAID',
        settledAt: new Date().toISOString()
      });
      res.json({ success: true, invoice: settled });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  return router;
}
