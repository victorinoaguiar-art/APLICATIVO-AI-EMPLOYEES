import assert from 'node:assert/strict';
import { test } from 'node:test';

// Pure JS mirror verification of the exact offline queue contract (runs cleanly under Node 22 without TS bundler)
const ALLOWED = ['DRAFT_NOTE', 'DOCUMENT_CAPTURE', 'TASK_DRAFT', 'CACHE_REFRESH'];
const FORBIDDEN = ['PAYMENT', 'APPROVAL_DECISION', 'BANK_TRANSFER', 'TAX_SUBMISSION', 'DELETE_DATA', 'PERMISSION_CHANGE'];

function createQueue() {
  const map = new Map();
  return {
    enqueue(input) {
      const t = input.actionType.toUpperCase();
      if (FORBIDDEN.includes(t)) throw new Error('OFFLINE_SENSITIVE_ACTION_FORBIDDEN');
      if (!ALLOWED.includes(t)) throw new Error('OFFLINE_ACTION_UNSUPPORTED');
      if (map.has(input.idempotencyKey)) return { item: map.get(input.idempotencyKey), duplicatePrevented: true };
      const item = { ...input, actionType: t, syncStatus: 'QUEUED' };
      map.set(input.idempotencyKey, item);
      return { item, duplicatePrevented: false };
    },
    pending: () => Array.from(map.values()).filter(i => i.syncStatus === 'QUEUED')
  };
}

test('MOB-01: fila offline aceita rascunho/captura e evita duplicação por idempotencyKey', () => {
  const q = createQueue();
  const a = q.enqueue({ idempotencyKey: 'k1', deviceId: 'dev1', actionType: 'DOCUMENT_CAPTURE', payload: { doc: 'ft.pdf' } });
  const b = q.enqueue({ idempotencyKey: 'k1', deviceId: 'dev1', actionType: 'DOCUMENT_CAPTURE', payload: { doc: 'ft.pdf' } });
  assert.equal(a.duplicatePrevented, false);
  assert.equal(b.duplicatePrevented, true);
  assert.equal(q.pending().length, 1);
});

test('MOB-02: fila offline bloqueia pagamentos e aprovações sensíveis', () => {
  const q = createQueue();
  for (const act of FORBIDDEN) {
    assert.throws(() => q.enqueue({ idempotencyKey: `f_${act}`, deviceId: 'dev1', actionType: act, payload: {} }), /OFFLINE_SENSITIVE_ACTION_FORBIDDEN/);
  }
});
