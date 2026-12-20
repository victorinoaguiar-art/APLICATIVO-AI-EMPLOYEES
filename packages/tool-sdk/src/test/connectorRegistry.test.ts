import { test, describe } from 'node:test';
import assert from 'node:assert';
import { ConnectorRegistry } from '../connectors/ConnectorRegistry.js';

describe('AETF-500 Connector Reality Gate (Prompt Mestre Secção 14)', () => {
  const registry = ConnectorRegistry.getInstance();

  test('Taxonomy completeness & registered connectors check', () => {
    const all = registry.getAllConnectors();
    assert.strictEqual(all.length >= 4, true);

    const gmailMock = registry.getConnector('T.COMM.GMAIL.MOCK');
    assert.strictEqual(gmailMock?.classification, 'GENERIC_MOCK');

    const primavera = registry.getConnector('T.ERP.PRIMAVERA.V10');
    assert.strictEqual(primavera?.classification, 'CONTROLLED_SIMULATION');
    assert.strictEqual(primavera?.healthStatus, 'BLOCKED');
  });

  test('PRODUCTION + MOCK CONNECTOR = BLOCKED enforcement', () => {
    const evalResult = registry.evaluateExecutionGate('T.COMM.GMAIL.MOCK', 'production');
    assert.strictEqual(evalResult.allowed, false);
    assert.strictEqual(evalResult.errorCode, 'MOCK_CONNECTOR_BLOCKED_IN_PRODUCTION');
  });

  test('MOCK connector allowed in test / sandbox environment', () => {
    const evalResult = registry.evaluateExecutionGate('T.COMM.GMAIL.MOCK', 'test');
    assert.strictEqual(evalResult.allowed, true);
  });

  test('PRIMAVERA_WRITE and PRIMAVERA_IMPORT = BLOCKED', () => {
    const writeResult = registry.evaluateExecutionGate('T.ERP.PRIMAVERA.V10', 'sandbox', true);
    assert.strictEqual(writeResult.allowed, false);
    assert.strictEqual(writeResult.errorCode, 'PRIMAVERA_WRITE_BLOCKED');
  });

  test('Multi-ERP Registry includes SAP, Odoo, PHC, Sage, Dynamics 365, and Generic REST', async () => {
    const expectedIds = [
      'T.ERP.SAP.ODATA',
      'T.ERP.ODOO',
      'T.ERP.PHC',
      'T.ERP.SAGE',
      'T.ERP.DYNAMICS365',
      'T.ERP.GENERIC.REST'
    ];
    for (const id of expectedIds) {
      const desc = registry.getConnector(id);
      assert.ok(desc, `Expected ERP connector ${id} to be registered`);
    }

    const { RealMultiErpConnector } = await import('../connectors/realConnectors.js');
    const multiErp = new RealMultiErpConnector();

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const sapRes = await multiErp.execute('query_erp', { erpProvider: 'SAP', endpoint: '/invoices' }, {
        tenantId: 't1',
        userId: 'u1',
        environment: 'production'
      } as any);
      assert.strictEqual(sapRes.success, false);
      assert.ok(sapRes.error?.includes('ERP_SAP_CONNECTOR_UNAVAILABLE'));

      const primWrite = await multiErp.execute('sync_record', { erpProvider: 'PRIMAVERA', endpoint: '/invoices' }, {
        tenantId: 't1',
        userId: 'u1',
        environment: 'production'
      } as any);
      assert.strictEqual(primWrite.success, false);
      assert.ok(primWrite.error?.includes('PRIMAVERA_WRITE_BLOCKED'));
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  test('All 7 canonical RolePack tool IDs are registered and resolve cleanly', () => {
    const canonicalToolIds = [
      'T.DOCS.GENERATOR',
      'T.COMM.GMAIL',
      'T.ERP.MULTI',
      'T.COMM.WHATSAPP.CLOUD',
      'T.DEV.GITHUB',
      'T.COMM.SLACK',
      'T.CRM.HUBSPOT'
    ];
    const resolved = registry.resolveRoleTools(canonicalToolIds, 'development');
    assert.strictEqual(resolved.length, 7);
    for (const item of resolved) {
      assert.strictEqual(item.registered, true, `Expected tool ${item.toolId} to be registered`);
    }
    const docsGen = resolved.find(r => r.toolId === 'T.DOCS.GENERATOR');
    assert.strictEqual(docsGen?.hasAuth, true);
    assert.strictEqual(docsGen?.classification, 'REAL_PRODUCTION_CONNECTOR');
  });

  test('Official Gov API connectors (AGT/INSS) enforce read-only HITL and fail-closed in production', async () => {
    const agt = registry.getConnector('T.GOV.AGT.OFFICIAL_API');
    const inss = registry.getConnector('T.GOV.INSS.OFFICIAL_API');
    assert.ok(agt, 'Expected T.GOV.AGT.OFFICIAL_API to be registered');
    assert.ok(inss, 'Expected T.GOV.INSS.OFFICIAL_API to be registered');
    assert.strictEqual(agt?.writeAccessAllowed, false);
    assert.strictEqual(inss?.writeAccessAllowed, false);

    const writeGateAgt = registry.evaluateExecutionGate('T.GOV.AGT.OFFICIAL_API', 'production', true);
    assert.strictEqual(writeGateAgt.allowed, false);
    assert.strictEqual(writeGateAgt.errorCode, 'GOV_PORTAL_WRITE_REQUIRES_HUMAN_SUBMISSION');

    const { RealOfficialGovApiConnector } = await import('../connectors/realConnectors.js');
    const gov = new RealOfficialGovApiConnector();
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const readRes = await gov.execute('query_official_api', { agency: 'AGT', endpoint: '/status' }, {
        tenantId: 't1',
        userId: 'u1',
        environment: 'production'
      } as any);
      assert.strictEqual(readRes.success, false);
      assert.ok(readRes.error?.includes('GOV_AGT_OFFICIAL_API_UNAVAILABLE'));

      const writeRes = await gov.execute('submit_declaration', { agency: 'INSS' }, {
        tenantId: 't1',
        userId: 'u1',
        environment: 'production'
      } as any);
      assert.strictEqual(writeRes.success, false);
      assert.ok(writeRes.error?.includes('GOV_WRITE_BLOCKED'));
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
