import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  evaluateDeviceCapability,
  buildPermissionDeniedFallback,
  validateVoiceCaptureInput,
  validateCameraCaptureInput,
  sanitizeAoaAmountInput,
  evaluateKeyboardLayout,
  createSafeSubmissionGuard,
  getPhysicalDeviceVerificationReport
} from '../src/device/deviceCapabilitiesGuard.ts';
import {
  saveSecureSession,
  loadSecureSession,
  isSessionExpired,
  revokeLocalSession
} from '../src/storage/secureSession.ts';

const BASE_ONLINE_CTX = {
  hardwarePresent: true,
  permissionState: 'GRANTED',
  isPhysicalDevice: false,
  isOnline: true,
  authenticated: true,
  biometricLocked: false,
  emergencySuspended: false,
  actionCritical: false
};

test('VOICE-01 (permitido): gravação de voz válida com permissão concedida e simulação claramente distinguida', () => {
  const cap = evaluateDeviceCapability('VOICE_RECORDING', BASE_ONLINE_CTX);
  assert.equal(cap.allowed, true);
  assert.equal(cap.executionMode, 'SIMULATED_LOCAL_ONLY');
  assert.equal(cap.physicalVerificationStatus, 'NAO_EXECUTADO_SEM_HARDWARE_FISICO');
  assert.equal(cap.privilegeEscalationAttempted, false);
  assert.equal(cap.crashed, false);

  const media = validateVoiceCaptureInput({
    mimeType: 'audio/m4a',
    durationSeconds: 42,
    sizeBytes: 512_000,
    sampleRateHz: 16_000
  });
  assert.equal(media.allowed, true);
  assert.equal(media.code, 'VOICE_INPUT_VALID');
});

test('VOICE-02 (recusado): formato/duração/taxa inválidos e voz bloqueada com suspensão de emergência', () => {
  const badMime = validateVoiceCaptureInput({
    mimeType: 'application/x-executable',
    durationSeconds: 10,
    sizeBytes: 1024,
    sampleRateHz: 16_000
  });
  assert.equal(badMime.allowed, false);
  assert.equal(badMime.code, 'VOICE_MIME_NOT_ALLOWED');

  const tooLong = validateVoiceCaptureInput({
    mimeType: 'audio/wav',
    durationSeconds: 999,
    sizeBytes: 1024,
    sampleRateHz: 16_000
  });
  assert.equal(tooLong.allowed, false);
  assert.equal(tooLong.code, 'VOICE_DURATION_EXCEEDED');

  const suspended = evaluateDeviceCapability('VOICE_RECORDING', {
    ...BASE_ONLINE_CTX,
    emergencySuspended: true,
    actionCritical: true
  });
  assert.equal(suspended.allowed, false);
  assert.equal(suspended.code, 'EMERGENCY_SUSPENDED');
  assert.equal(suspended.criticalActionBlocked, true);
  assert.equal(suspended.crashed, false);
});

test('CAMERA-01 (permitido): captura de câmara válida com permissão concedida', () => {
  const cap = evaluateDeviceCapability('CAMERA_CAPTURE', {
    ...BASE_ONLINE_CTX,
    isPhysicalDevice: true
  });
  assert.equal(cap.allowed, true);
  assert.equal(cap.executionMode, 'PHYSICAL_DEVICE_READY');
  assert.equal(cap.physicalVerificationStatus, 'HARDWARE_DETECTADO_AGUARDA_ENSAIO');

  const media = validateCameraCaptureInput({
    mimeType: 'image/jpeg',
    widthPx: 1920,
    heightPx: 1080,
    sizeBytes: 2_400_000
  });
  assert.equal(media.allowed, true);
  assert.equal(media.code, 'CAMERA_INPUT_VALID');
});

test('CAMERA-02 (recusado): resolução/tamanho/MIME inválidos e captura crítica offline recusada', () => {
  const badRes = validateCameraCaptureInput({
    mimeType: 'image/png',
    widthPx: 100,
    heightPx: 100,
    sizeBytes: 40_000
  });
  assert.equal(badRes.allowed, false);
  assert.equal(badRes.code, 'CAMERA_RESOLUTION_INVALID');

  const badMime = validateCameraCaptureInput({
    mimeType: 'text/html',
    widthPx: 1200,
    heightPx: 900,
    sizeBytes: 10_000
  });
  assert.equal(badMime.allowed, false);
  assert.equal(badMime.code, 'CAMERA_MIME_NOT_ALLOWED');

  const offlineCritical = evaluateDeviceCapability('CAMERA_CAPTURE', {
    ...BASE_ONLINE_CTX,
    isOnline: false,
    actionCritical: true
  });
  assert.equal(offlineCritical.allowed, false);
  assert.equal(offlineCritical.code, 'OFFLINE_CRITICAL_BLOCKED');
  assert.equal(offlineCritical.criticalActionBlocked, true);
});

test('PERM-01 (fallback não-crítico): permissão negada usa fallback seguro PT-PT sem crash nem escalação', () => {
  const voiceDenied = evaluateDeviceCapability('VOICE_RECORDING', {
    ...BASE_ONLINE_CTX,
    permissionState: 'DENIED',
    actionCritical: false
  });
  assert.equal(voiceDenied.allowed, false);
  assert.equal(voiceDenied.code, 'PERMISSION_DENIED_SAFE_FALLBACK');
  assert.equal(voiceDenied.fallbackMode, 'TEXT_INPUT_MANUAL');
  assert.equal(voiceDenied.privilegeEscalationAttempted, false);
  assert.equal(voiceDenied.criticalActionBlocked, false);
  assert.equal(voiceDenied.crashed, false);
  assert.match(voiceDenied.warningPt || '', /recusada/i);

  const camPermanent = buildPermissionDeniedFallback('CAMERA_CAPTURE', 'BLOCKED_PERMANENTLY', false, false);
  assert.equal(camPermanent.allowed, false);
  assert.equal(camPermanent.requiresOsSettingsRedirect, true);
  assert.equal(camPermanent.fallbackMode, 'UPLOAD_DOCUMENTO_MANUAL');
  assert.equal(camPermanent.privilegeEscalationAttempted, false);
});

test('PERM-02 (acção crítica recusada): permissão negada ou hardware ausente bloqueia acção crítica', () => {
  const deniedCritical = evaluateDeviceCapability('CAMERA_CAPTURE', {
    ...BASE_ONLINE_CTX,
    permissionState: 'DENIED',
    actionCritical: true
  });
  assert.equal(deniedCritical.allowed, false);
  assert.equal(deniedCritical.fallbackMode, 'BLOCK_CRITICAL_ACTION');
  assert.equal(deniedCritical.criticalActionBlocked, true);
  assert.equal(deniedCritical.privilegeEscalationAttempted, false);
  assert.equal(deniedCritical.crashed, false);

  const noHardware = evaluateDeviceCapability('VOICE_RECORDING', {
    ...BASE_ONLINE_CTX,
    hardwarePresent: false,
    actionCritical: true
  });
  assert.equal(noHardware.allowed, false);
  assert.equal(noHardware.code, 'DEVICE_CAPABILITY_UNAVAILABLE');
  assert.equal(noHardware.criticalActionBlocked, true);
});

test('KEYBOARD-01 (permitido): sanitização de montante AOA em cêntimos BigInt e submissão única', () => {
  const a = sanitizeAoaAmountInput('  1.250,50 Kz ');
  assert.equal(a.ok, true);
  assert.equal(a.centimos, 125050n);
  assert.equal(a.normalizedDisplayPt, '1 250,50 Kz');

  const b = sanitizeAoaAmountInput('AOA 250000.75');
  assert.equal(b.ok, true);
  assert.equal(b.centimos, 25000075n);

  const layoutOk = evaluateKeyboardLayout({
    screenHeightPx: 844,
    keyboardHeightPx: 280,
    focusedFieldBottomPx: 420,
    submitButtonBottomPx: 510
  });
  assert.equal(layoutOk.overlapDetected, false);
  assert.equal(layoutOk.overlapPrevented, true);
  assert.equal(layoutOk.recommendedScrollOffsetPx, 0);

  const guard = createSafeSubmissionGuard();
  const first = guard.beginSubmission({
    idempotencyKey: 'mob_pay_001',
    actionType: 'PAYMENT',
    rawAmount: '1.250,50 Kz',
    isOnline: true
  });
  assert.equal(first.allowed, true);
  assert.equal(first.centimos, 125050n);
  guard.completeSubmission('mob_pay_001', true);
  assert.equal(guard.getState().completedCount, 1);
});

test('KEYBOARD-02 (recusado): bloqueio de XSS/negativo, sobreposição de teclado e submissão duplicada/concorrente', () => {
  const xss = sanitizeAoaAmountInput('<script>alert(1)</script>100');
  assert.equal(xss.ok, false);
  assert.equal(xss.code, 'AMOUNT_UNSAFE_CHARACTERS');

  const neg = sanitizeAoaAmountInput('-500,00');
  assert.equal(neg.ok, false);
  assert.equal(neg.code, 'AMOUNT_NEGATIVE_OR_SCIENTIFIC_FORBIDDEN');

  const sci = sanitizeAoaAmountInput('1e6');
  assert.equal(sci.ok, false);
  assert.equal(sci.code, 'AMOUNT_NEGATIVE_OR_SCIENTIFIC_FORBIDDEN');

  const tooManyDecimals = sanitizeAoaAmountInput('100,999');
  assert.equal(tooManyDecimals.ok, false);
  assert.equal(tooManyDecimals.code, 'AMOUNT_PRECISION_INVALID');

  const layoutOverlap = evaluateKeyboardLayout({
    screenHeightPx: 844,
    keyboardHeightPx: 320,
    focusedFieldBottomPx: 500,
    submitButtonBottomPx: 620
  });
  assert.equal(layoutOverlap.overlapDetected, true);
  assert.equal(layoutOverlap.overlapPrevented, true);
  assert.ok(layoutOverlap.recommendedScrollOffsetPx > 0);
  assert.match(layoutOverlap.warningPt || '', /Teclado detectado/i);

  const guard = createSafeSubmissionGuard();
  const start = guard.beginSubmission({
    idempotencyKey: 'mob_sub_a',
    actionType: 'PAYMENT',
    rawAmount: '5000',
    isOnline: true
  });
  assert.equal(start.allowed, true);

  // Concurrent double-tap with a different key is blocked while first is in flight
  const overlapping = guard.beginSubmission({
    idempotencyKey: 'mob_sub_b',
    actionType: 'PAYMENT',
    rawAmount: '5000',
    isOnline: true
  });
  assert.equal(overlapping.allowed, false);
  assert.equal(overlapping.code, 'SUBMISSION_IN_FLIGHT_BLOCKED');
  assert.equal(overlapping.overlapPrevented, true);

  guard.completeSubmission('mob_sub_a', true);

  // Replaying same idempotencyKey after completion is blocked
  const replay = guard.beginSubmission({
    idempotencyKey: 'mob_sub_a',
    actionType: 'PAYMENT',
    rawAmount: '5000',
    isOnline: true
  });
  assert.equal(replay.allowed, false);
  assert.equal(replay.code, 'DUPLICATE_SUBMISSION_BLOCKED');
  assert.equal(replay.duplicatePrevented, true);
});

test('PHYS-01 (honestidade de hardware): sem adb/dispositivo ligado, C04-MOB-PHYS mantém-se NAO_EXECUTADO', () => {
  const report = getPhysicalDeviceVerificationReport({ adbAvailable: false, connectedDevices: [] });
  assert.equal(report.requirementId, 'C04-MOB-PHYS');
  assert.equal(report.physicalHardwareStatus, 'NAO_EXECUTADO');
  assert.equal(report.localContractValidationStatus, 'VALIDADO_LOCALMENTE');
  assert.equal(report.connectedDevicesCount, 0);
  assert.match(report.notePt, /não executado em hardware físico/i);
});

test('SESSION-REV-01 (GAP-C06-01 regressão): sessão expirada detectada e sessão revogada limpa storage seguro', async () => {
  const store = new Map();
  const adapter = {
    async getItemAsync(k) { return store.has(k) ? store.get(k) : null; },
    async setItemAsync(k, v) { store.set(k, v); },
    async deleteItemAsync(k) { store.delete(k); }
  };

  const activeSession = {
    token: 'tok_active_synthetic',
    tenantId: 'tenant_synth',
    userId: 'mob@synthetic.ao',
    expiresAtIso: new Date(Date.now() + 3600_000).toISOString()
  };
  await saveSecureSession(adapter, activeSession);
  assert.equal(isSessionExpired(activeSession), false);
  assert.equal((await loadSecureSession(adapter))?.token, 'tok_active_synthetic');

  const expiredSession = {
    ...activeSession,
    expiresAtIso: new Date(Date.now() - 10_000).toISOString()
  };
  assert.equal(isSessionExpired(expiredSession), true);

  const receipt = await revokeLocalSession(adapter, 'TOKEN_REVOKED');
  assert.equal(receipt.revoked, true);
  assert.equal(receipt.reason, 'TOKEN_REVOKED');
  assert.equal(await loadSecureSession(adapter), null);
});
