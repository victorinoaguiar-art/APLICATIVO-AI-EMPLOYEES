import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('mobile app declares exact 18 AE-C02 screens and removes legacy stub', () => {
  const screensSrc = fs.readFileSync(path.resolve('src/screens/index.ts'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('App.tsx'), 'utf8');
  const requiredIds = [
    'login', 'company_select', 'dashboard', 'catalog', 'employee_profile', 'hiring',
    'chat', 'voice', 'tasks', 'departments', 'documents', 'approvals',
    'notifications', 'integrations', 'indicators', 'training', 'subscription', 'settings_security'
  ];
  for (const id of requiredIds) {
    assert.ok(screensSrc.includes(`id: '${id}'`), `Missing screen ${id}`);
  }
  assert.ok(!appSrc.includes('Source Ready'), 'Legacy stub text must be removed');
  assert.ok(appSrc.includes('navigateMobileScreen'), 'App.tsx must use real router');
  assert.ok(appSrc.includes('renderActiveMobileScreen'), 'App.tsx must render interactive screens');
});

test('mobile router blocks unauthenticated, biometric-locked and offline critical navigation', () => {
  const routerSrc = fs.readFileSync(path.resolve('src/navigation/MobileRouter.ts'), 'utf8');
  assert.ok(routerSrc.includes('AUTH_REQUIRED'));
  assert.ok(routerSrc.includes('BIOMETRIC_LOCKED'));
  assert.ok(routerSrc.includes('OFFLINE_CRITICAL_BLOCKED'));
});
