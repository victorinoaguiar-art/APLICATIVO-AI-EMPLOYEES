export type DeviceCapability = 'VOICE_RECORDING' | 'CAMERA_CAPTURE';

export type PermissionState =
  | 'GRANTED'
  | 'DENIED'
  | 'BLOCKED_PERMANENTLY'
  | 'UNDETERMINED'
  | 'UNAVAILABLE';

export type CapabilityFallbackMode =
  | 'NONE'
  | 'TEXT_INPUT_MANUAL'
  | 'UPLOAD_DOCUMENTO_MANUAL'
  | 'BLOCK_CRITICAL_ACTION';

export interface DeviceExecutionContext {
  hardwarePresent: boolean;
  permissionState: PermissionState;
  isPhysicalDevice: boolean;
  isOnline: boolean;
  authenticated: boolean;
  biometricLocked: boolean;
  emergencySuspended: boolean;
  actionCritical?: boolean;
}

export interface CapabilityGuardDecision {
  capability: DeviceCapability;
  allowed: boolean;
  code: string;
  executionMode: 'PHYSICAL_DEVICE_READY' | 'SIMULATED_LOCAL_ONLY' | 'BLOCKED';
  fallbackMode: CapabilityFallbackMode;
  privilegeEscalationAttempted: false;
  criticalActionBlocked: boolean;
  requiresOsSettingsRedirect: boolean;
  crashed: false;
  warningPt: string | null;
  physicalVerificationStatus: 'NAO_EXECUTADO_SEM_HARDWARE_FISICO' | 'HARDWARE_DETECTADO_AGUARDA_ENSAIO';
}

export interface VoiceCaptureInput {
  mimeType: string;
  durationSeconds: number;
  sizeBytes: number;
  sampleRateHz: number;
}

export interface CameraCaptureInput {
  mimeType: string;
  widthPx: number;
  heightPx: number;
  sizeBytes: number;
}

export interface MediaValidationResult {
  allowed: boolean;
  code: string;
  warningPt: string | null;
}

export interface AoaSanitizationResult {
  ok: boolean;
  code: string;
  sanitizedText: string;
  normalizedDisplayPt: string | null;
  centimos: bigint | null;
  warningPt: string | null;
}

export interface KeyboardLayoutInput {
  screenHeightPx: number;
  keyboardHeightPx: number;
  focusedFieldBottomPx: number;
  submitButtonBottomPx: number;
  safeMarginPx?: number;
}

export interface KeyboardLayoutResult {
  overlapDetected: boolean;
  overlapPrevented: boolean;
  recommendedScrollOffsetPx: number;
  usableViewportHeightPx: number;
  warningPt: string | null;
}

export interface SubmissionAttemptInput {
  idempotencyKey: string;
  actionType: string;
  rawAmount?: string;
  isOnline?: boolean;
  maxCentimos?: bigint;
}

export interface SubmissionAttemptResult {
  allowed: boolean;
  code: string;
  duplicatePrevented: boolean;
  overlapPrevented: boolean;
  centimos: bigint | null;
  warningPt: string | null;
}

export interface PhysicalDeviceVerificationReport {
  requirementId: 'C04-MOB-PHYS';
  physicalHardwareStatus: 'NAO_EXECUTADO' | 'DISPOSITIVO_LIGADO_AGUARDA_ENSAIO';
  localContractValidationStatus: 'VALIDADO_LOCALMENTE';
  adbAvailable: boolean;
  connectedDevicesCount: number;
  connectedDevices: string[];
  notePt: string;
}

export const ALLOWED_VOICE_MIME_TYPES: readonly string[] = [
  'audio/mp4',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/wav'
];
export const MAX_VOICE_DURATION_SECONDS = 300;
export const MAX_VOICE_BYTES = 10 * 1024 * 1024;
export const MIN_VOICE_SAMPLE_RATE_HZ = 8000;
export const MAX_VOICE_SAMPLE_RATE_HZ = 48000;

export const ALLOWED_CAMERA_MIME_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf'
];
export const MIN_CAMERA_DIMENSION_PX = 320;
export const MAX_CAMERA_DIMENSION_PX = 8192;
export const MAX_CAMERA_BYTES = 15 * 1024 * 1024;

export const DEFAULT_MAX_AOA_CENTIMOS = 999_999_999_999_99n;

const DEFAULT_FALLBACK_BY_CAPABILITY: Record<DeviceCapability, CapabilityFallbackMode> = {
  VOICE_RECORDING: 'TEXT_INPUT_MANUAL',
  CAMERA_CAPTURE: 'UPLOAD_DOCUMENTO_MANUAL'
};

const CAPABILITY_LABEL_PT: Record<DeviceCapability, string> = {
  VOICE_RECORDING: 'microfone (voz)',
  CAMERA_CAPTURE: 'câmara'
};

function physicalStatus(isPhysicalDevice: boolean): CapabilityGuardDecision['physicalVerificationStatus'] {
  return isPhysicalDevice
    ? 'HARDWARE_DETECTADO_AGUARDA_ENSAIO'
    : 'NAO_EXECUTADO_SEM_HARDWARE_FISICO';
}

export function buildPermissionDeniedFallback(
  capability: DeviceCapability,
  permissionState: Exclude<PermissionState, 'GRANTED'>,
  actionCritical = false,
  isPhysicalDevice = false
): CapabilityGuardDecision {
  const label = CAPABILITY_LABEL_PT[capability];
  const baseFallback = DEFAULT_FALLBACK_BY_CAPABILITY[capability];
  const fallbackMode: CapabilityFallbackMode = actionCritical ? 'BLOCK_CRITICAL_ACTION' : baseFallback;
  const requiresOsSettingsRedirect = permissionState === 'BLOCKED_PERMANENTLY';

  let code = 'PERMISSION_DENIED_SAFE_FALLBACK';
  let warningPt = '';

  if (permissionState === 'BLOCKED_PERMANENTLY') {
    code = 'PERMISSION_BLOCKED_PERMANENTLY_SAFE_FALLBACK';
    warningPt = actionCritical
      ? `Permissão de ${label} bloqueada permanentemente nas definições do dispositivo. Acção crítica bloqueada sem escalação de privilégio.`
      : `Permissão de ${label} bloqueada permanentemente. Active-a manualmente nas definições do dispositivo ou utilize o modo alternativo seguro.`;
  } else if (permissionState === 'UNAVAILABLE') {
    code = 'DEVICE_CAPABILITY_UNAVAILABLE';
    warningPt = actionCritical
      ? `Capacidade de ${label} indisponível neste equipamento. Acção crítica bloqueada em segurança.`
      : `Capacidade de ${label} indisponível neste equipamento. Utilize o modo alternativo seguro.`;
  } else if (permissionState === 'UNDETERMINED') {
    code = 'PERMISSION_NOT_YET_GRANTED';
    warningPt = actionCritical
      ? `Permissão de ${label} ainda não concedida. Acção crítica bloqueada até autorização explícita do utilizador.`
      : `Permissão de ${label} ainda não concedida. Pode concedê-la ou utilizar o modo alternativo seguro.`;
  } else {
    code = 'PERMISSION_DENIED_SAFE_FALLBACK';
    warningPt = actionCritical
      ? `Permissão de ${label} recusada pelo utilizador. Acção crítica bloqueada; não é permitida escalação de privilégio.`
      : `Permissão de ${label} recusada pelo utilizador. Utilize o modo alternativo seguro (${capability === 'VOICE_RECORDING' ? 'entrada de texto manual' : 'carregamento manual de documento'}).`;
  }

  return {
    capability,
    allowed: false,
    code,
    executionMode: 'BLOCKED',
    fallbackMode,
    privilegeEscalationAttempted: false,
    criticalActionBlocked: Boolean(actionCritical),
    requiresOsSettingsRedirect,
    crashed: false,
    warningPt,
    physicalVerificationStatus: physicalStatus(isPhysicalDevice)
  };
}

export function evaluateDeviceCapability(
  capability: DeviceCapability,
  ctx: DeviceExecutionContext
): CapabilityGuardDecision {
  const label = CAPABILITY_LABEL_PT[capability];
  const pStatus = physicalStatus(ctx.isPhysicalDevice);

  if (!ctx.authenticated) {
    return {
      capability,
      allowed: false,
      code: 'AUTH_REQUIRED',
      executionMode: 'BLOCKED',
      fallbackMode: 'BLOCK_CRITICAL_ACTION',
      privilegeEscalationAttempted: false,
      criticalActionBlocked: true,
      requiresOsSettingsRedirect: false,
      crashed: false,
      warningPt: `Inicie sessão autenticada antes de aceder à capacidade de ${label}.`,
      physicalVerificationStatus: pStatus
    };
  }

  if (ctx.emergencySuspended) {
    return {
      capability,
      allowed: false,
      code: 'EMERGENCY_SUSPENDED',
      executionMode: 'BLOCKED',
      fallbackMode: 'BLOCK_CRITICAL_ACTION',
      privilegeEscalationAttempted: false,
      criticalActionBlocked: true,
      requiresOsSettingsRedirect: false,
      crashed: false,
      warningPt: `Operação de ${label} bloqueada porque existe uma suspensão de emergência activa.`,
      physicalVerificationStatus: pStatus
    };
  }

  if (ctx.biometricLocked) {
    return {
      capability,
      allowed: false,
      code: 'BIOMETRIC_LOCKED',
      executionMode: 'BLOCKED',
      fallbackMode: 'BLOCK_CRITICAL_ACTION',
      privilegeEscalationAttempted: false,
      criticalActionBlocked: true,
      requiresOsSettingsRedirect: false,
      crashed: false,
      warningPt: `Desbloqueie a sessão com biometria local antes de utilizar o ${label}.`,
      physicalVerificationStatus: pStatus
    };
  }

  if (!ctx.hardwarePresent) {
    return buildPermissionDeniedFallback(capability, 'UNAVAILABLE', Boolean(ctx.actionCritical), ctx.isPhysicalDevice);
  }

  if (ctx.permissionState !== 'GRANTED') {
    return buildPermissionDeniedFallback(capability, ctx.permissionState, Boolean(ctx.actionCritical), ctx.isPhysicalDevice);
  }

  if (ctx.actionCritical && !ctx.isOnline) {
    return {
      capability,
      allowed: false,
      code: 'OFFLINE_CRITICAL_BLOCKED',
      executionMode: 'BLOCKED',
      fallbackMode: 'BLOCK_CRITICAL_ACTION',
      privilegeEscalationAttempted: false,
      criticalActionBlocked: true,
      requiresOsSettingsRedirect: false,
      crashed: false,
      warningPt: `Acção crítica com ${label} bloqueada em modo offline. Estabeleça ligação segura online.`,
      physicalVerificationStatus: pStatus
    };
  }

  return {
    capability,
    allowed: true,
    code: ctx.isPhysicalDevice ? 'CAPABILITY_ALLOWED_PHYSICAL' : 'CAPABILITY_ALLOWED_SIMULATION_ONLY',
    executionMode: ctx.isPhysicalDevice ? 'PHYSICAL_DEVICE_READY' : 'SIMULATED_LOCAL_ONLY',
    fallbackMode: 'NONE',
    privilegeEscalationAttempted: false,
    criticalActionBlocked: false,
    requiresOsSettingsRedirect: false,
    crashed: false,
    warningPt: ctx.isPhysicalDevice
      ? null
      : 'Validação efectuada em simulação local (sem dispositivo físico ligado).',
    physicalVerificationStatus: pStatus
  };
}

export function validateVoiceCaptureInput(input: VoiceCaptureInput): MediaValidationResult {
  const mime = String(input.mimeType || '').trim().toLowerCase();
  if (!ALLOWED_VOICE_MIME_TYPES.includes(mime)) {
    return {
      allowed: false,
      code: 'VOICE_MIME_NOT_ALLOWED',
      warningPt: `Formato de áudio não suportado (${mime || 'vazio'}). Use MP4, M4A, AAC, OGG, WEBM ou WAV.`
    };
  }
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0) {
    return {
      allowed: false,
      code: 'VOICE_DURATION_INVALID',
      warningPt: 'Duração da gravação de voz inválida.'
    };
  }
  if (input.durationSeconds > MAX_VOICE_DURATION_SECONDS) {
    return {
      allowed: false,
      code: 'VOICE_DURATION_EXCEEDED',
      warningPt: `A gravação de voz excede o limite máximo de ${MAX_VOICE_DURATION_SECONDS} segundos.`
    };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_VOICE_BYTES) {
    return {
      allowed: false,
      code: 'VOICE_SIZE_OUT_OF_BOUNDS',
      warningPt: 'Tamanho do ficheiro de áudio inválido ou superior a 10 MB.'
    };
  }
  if (
    !Number.isFinite(input.sampleRateHz) ||
    input.sampleRateHz < MIN_VOICE_SAMPLE_RATE_HZ ||
    input.sampleRateHz > MAX_VOICE_SAMPLE_RATE_HZ
  ) {
    return {
      allowed: false,
      code: 'VOICE_SAMPLE_RATE_INVALID',
      warningPt: `Taxa de amostragem inválida. Deve estar entre ${MIN_VOICE_SAMPLE_RATE_HZ} Hz e ${MAX_VOICE_SAMPLE_RATE_HZ} Hz.`
    };
  }
  return { allowed: true, code: 'VOICE_INPUT_VALID', warningPt: null };
}

export function validateCameraCaptureInput(input: CameraCaptureInput): MediaValidationResult {
  const mime = String(input.mimeType || '').trim().toLowerCase();
  if (!ALLOWED_CAMERA_MIME_TYPES.includes(mime)) {
    return {
      allowed: false,
      code: 'CAMERA_MIME_NOT_ALLOWED',
      warningPt: `Formato de captura não suportado (${mime || 'vazio'}). Use JPEG, PNG, WEBP, HEIC ou PDF.`
    };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_CAMERA_BYTES) {
    return {
      allowed: false,
      code: 'CAMERA_SIZE_OUT_OF_BOUNDS',
      warningPt: 'Tamanho da captura inválido ou superior a 15 MB.'
    };
  }
  if (mime !== 'application/pdf') {
    const validW = Number.isFinite(input.widthPx) && input.widthPx >= MIN_CAMERA_DIMENSION_PX && input.widthPx <= MAX_CAMERA_DIMENSION_PX;
    const validH = Number.isFinite(input.heightPx) && input.heightPx >= MIN_CAMERA_DIMENSION_PX && input.heightPx <= MAX_CAMERA_DIMENSION_PX;
    if (!validW || !validH) {
      return {
        allowed: false,
        code: 'CAMERA_RESOLUTION_INVALID',
        warningPt: `Resolução da imagem fora dos limites seguros (${MIN_CAMERA_DIMENSION_PX}–${MAX_CAMERA_DIMENSION_PX} px).`
      };
    }
  }
  return { allowed: true, code: 'CAMERA_INPUT_VALID', warningPt: null };
}

function formatCentimosPt(centimos: bigint): string {
  const whole = centimos / 100n;
  const frac = (centimos % 100n).toString().padStart(2, '0');
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${wholeStr},${frac} Kz`;
}

export function sanitizeAoaAmountInput(
  raw: string,
  options?: { maxCentimos?: bigint; allowZero?: boolean }
): AoaSanitizationResult {
  const maxCentimos = options?.maxCentimos ?? DEFAULT_MAX_AOA_CENTIMOS;
  const allowZero = Boolean(options?.allowZero);

  // Strip control characters and zero-width characters first
  const noCtrl = String(raw ?? '').replace(/[\u0000-\u001F\u007F\u200B-\u200F\uFEFF]/g, '');
  const trimmed = noCtrl.trim();

  if (!trimmed) {
    return {
      ok: false,
      code: 'AMOUNT_EMPTY',
      sanitizedText: '',
      normalizedDisplayPt: null,
      centimos: null,
      warningPt: 'Introduza um montante válido em Kwanzas (AOA).'
    };
  }

  // Reject HTML/script injection or disallowed symbols immediately
  if (/[<>;"'`$\\{}[\]()=]|javascript:|script/i.test(trimmed)) {
    return {
      ok: false,
      code: 'AMOUNT_UNSAFE_CHARACTERS',
      sanitizedText: '',
      normalizedDisplayPt: null,
      centimos: null,
      warningPt: 'Entrada de montante recusada por conter caracteres não permitidos.'
    };
  }

  // Reject negative values or scientific notation
  if (trimmed.includes('-') || /[eE]/.test(trimmed)) {
    return {
      ok: false,
      code: 'AMOUNT_NEGATIVE_OR_SCIENTIFIC_FORBIDDEN',
      sanitizedText: '',
      normalizedDisplayPt: null,
      centimos: null,
      warningPt: 'Montantes negativos ou em notação científica não são permitidos.'
    };
  }

  // Remove optional leading/trailing currency label (Kz / AOA)
  const withoutCurrency = trimmed
    .replace(/^(?:AOA|Kz)\s*/i, '')
    .replace(/\s*(?:AOA|Kz)$/i, '')
    .replace(/\s+/g, '');

  if (!/^[0-9.,]+$/.test(withoutCurrency)) {
    return {
      ok: false,
      code: 'AMOUNT_NON_NUMERIC',
      sanitizedText: '',
      normalizedDisplayPt: null,
      centimos: null,
      warningPt: 'Utilize apenas algarismos e separador decimal válido para montantes AOA.'
    };
  }

  let wholePart = '';
  let fracPart = '';
  const hasComma = withoutCurrency.includes(',');
  const hasDot = withoutCurrency.includes('.');

  if (hasComma && hasDot) {
    const lastComma = withoutCurrency.lastIndexOf(',');
    const lastDot = withoutCurrency.lastIndexOf('.');
    const decimalSep = lastComma > lastDot ? ',' : '.';
    const thousandSep = decimalSep === ',' ? '.' : ',';
    const parts = withoutCurrency.split(decimalSep);
    if (parts.length !== 2) {
      return {
        ok: false,
        code: 'AMOUNT_AMBIGUOUS_SEPARATORS',
        sanitizedText: '',
        normalizedDisplayPt: null,
        centimos: null,
        warningPt: 'Separadores de milhares/decimais inválidos no montante AOA.'
      };
    }
    const rawWhole = parts[0];
    fracPart = parts[1];
    // Validate thousand grouping consistency
    const groups = rawWhole.split(thousandSep);
    if (groups.some((g, idx) => (idx === 0 ? !/^\d{1,3}$/.test(g) : !/^\d{3}$/.test(g)))) {
      return {
        ok: false,
        code: 'AMOUNT_AMBIGUOUS_SEPARATORS',
        sanitizedText: '',
        normalizedDisplayPt: null,
        centimos: null,
        warningPt: 'Formato de milhares inválido no montante AOA.'
      };
    }
    wholePart = groups.join('');
  } else if (hasComma) {
    const parts = withoutCurrency.split(',');
    if (parts.length !== 2) {
      return {
        ok: false,
        code: 'AMOUNT_AMBIGUOUS_SEPARATORS',
        sanitizedText: '',
        normalizedDisplayPt: null,
        centimos: null,
        warningPt: 'Separador decimal inválido no montante AOA.'
      };
    }
    wholePart = parts[0];
    fracPart = parts[1];
  } else if (hasDot) {
    const parts = withoutCurrency.split('.');
    if (parts.length === 2 && parts[1].length <= 2) {
      wholePart = parts[0];
      fracPart = parts[1];
    } else if (parts.every((g, idx) => (idx === 0 ? /^\d{1,3}$/.test(g) : /^\d{3}$/.test(g)))) {
      wholePart = parts.join('');
      fracPart = '';
    } else {
      return {
        ok: false,
        code: 'AMOUNT_AMBIGUOUS_SEPARATORS',
        sanitizedText: '',
        normalizedDisplayPt: null,
        centimos: null,
        warningPt: 'Separador decimal/milhares inválido no montante AOA.'
      };
    }
  } else {
    wholePart = withoutCurrency;
  }

  if (!/^\d+$/.test(wholePart) || !/^\d{0,2}$/.test(fracPart)) {
    return {
      ok: false,
      code: 'AMOUNT_PRECISION_INVALID',
      sanitizedText: '',
      normalizedDisplayPt: null,
      centimos: null,
      warningPt: 'O montante AOA aceita no máximo 2 casas decimais (cêntimos).'
    };
  }

  const normalizedFrac = fracPart.padEnd(2, '0');
  const centimos = BigInt(wholePart) * 100n + BigInt(normalizedFrac);

  if (!allowZero && centimos === 0n) {
    return {
      ok: false,
      code: 'AMOUNT_MUST_BE_POSITIVE',
      sanitizedText: `${wholePart}.${normalizedFrac}`,
      normalizedDisplayPt: null,
      centimos: null,
      warningPt: 'O montante AOA deve ser superior a zero.'
    };
  }

  if (centimos > maxCentimos) {
    return {
      ok: false,
      code: 'AMOUNT_EXCEEDS_MAX_LIMIT',
      sanitizedText: `${wholePart}.${normalizedFrac}`,
      normalizedDisplayPt: null,
      centimos: null,
      warningPt: `O montante AOA excede o limite máximo permitido (${formatCentimosPt(maxCentimos)}).`
    };
  }

  return {
    ok: true,
    code: 'AMOUNT_AOA_VALID',
    sanitizedText: `${BigInt(wholePart).toString()}.${normalizedFrac}`,
    normalizedDisplayPt: formatCentimosPt(centimos),
    centimos,
    warningPt: null
  };
}

export function evaluateKeyboardLayout(input: KeyboardLayoutInput): KeyboardLayoutResult {
  const safeMarginPx = input.safeMarginPx ?? 16;
  const usableViewportHeightPx = Math.max(0, input.screenHeightPx - Math.max(0, input.keyboardHeightPx));
  const lowestInteractiveBottom = Math.max(input.focusedFieldBottomPx, input.submitButtonBottomPx);
  const requiredClearBottom = lowestInteractiveBottom + safeMarginPx;

  if (input.keyboardHeightPx > 0 && requiredClearBottom > usableViewportHeightPx) {
    const recommendedScrollOffsetPx = Math.ceil(requiredClearBottom - usableViewportHeightPx);
    return {
      overlapDetected: true,
      overlapPrevented: true,
      recommendedScrollOffsetPx,
      usableViewportHeightPx,
      warningPt: 'Teclado detectado sobre o campo ou botão de submissão; ajuste automático de deslocamento aplicado.'
    };
  }

  return {
    overlapDetected: false,
    overlapPrevented: true,
    recommendedScrollOffsetPx: 0,
    usableViewportHeightPx,
    warningPt: null
  };
}

const SENSITIVE_ONLINE_ONLY_ACTIONS = new Set([
  'PAYMENT',
  'APPROVAL_DECISION',
  'BANK_TRANSFER',
  'TAX_SUBMISSION'
]);

export function createSafeSubmissionGuard() {
  let inFlightKey: string | null = null;
  const completedKeys = new Set<string>();

  return {
    beginSubmission(input: SubmissionAttemptInput): SubmissionAttemptResult {
      const key = String(input.idempotencyKey || '').trim();
      if (!key) {
        return {
          allowed: false,
          code: 'IDEMPOTENCY_KEY_REQUIRED',
          duplicatePrevented: false,
          overlapPrevented: true,
          centimos: null,
          warningPt: 'Chave de idempotência obrigatória para impedir submissão duplicada.'
        };
      }

      const actionUpper = String(input.actionType || '').trim().toUpperCase();
      if (SENSITIVE_ONLINE_ONLY_ACTIONS.has(actionUpper) && input.isOnline === false) {
        return {
          allowed: false,
          code: 'OFFLINE_CRITICAL_BLOCKED',
          duplicatePrevented: false,
          overlapPrevented: false,
          centimos: null,
          warningPt: 'Acção financeira ou de aprovação exige ligação online segura.'
        };
      }

      if (completedKeys.has(key)) {
        return {
          allowed: false,
          code: 'DUPLICATE_SUBMISSION_BLOCKED',
          duplicatePrevented: true,
          overlapPrevented: false,
          centimos: null,
          warningPt: 'Submissão duplicada bloqueada pela chave de idempotência.'
        };
      }

      if (inFlightKey !== null) {
        return {
          allowed: false,
          code: 'SUBMISSION_IN_FLIGHT_BLOCKED',
          duplicatePrevented: true,
          overlapPrevented: true,
          centimos: null,
          warningPt: 'Existe uma submissão em curso. Aguarde a conclusão antes de repetir.'
        };
      }

      let centimos: bigint | null = null;
      if (input.rawAmount !== undefined) {
        const sanitized = sanitizeAoaAmountInput(input.rawAmount, { maxCentimos: input.maxCentimos });
        if (!sanitized.ok || sanitized.centimos === null) {
          return {
            allowed: false,
            code: sanitized.code,
            duplicatePrevented: false,
            overlapPrevented: false,
            centimos: null,
            warningPt: sanitized.warningPt
          };
        }
        centimos = sanitized.centimos;
      }

      inFlightKey = key;
      return {
        allowed: true,
        code: 'SUBMISSION_ALLOWED',
        duplicatePrevented: false,
        overlapPrevented: false,
        centimos,
        warningPt: null
      };
    },

    completeSubmission(idempotencyKey: string, succeeded: boolean): void {
      const key = String(idempotencyKey || '').trim();
      if (inFlightKey === key) {
        inFlightKey = null;
      }
      if (succeeded && key) {
        completedKeys.add(key);
      }
    },

    getState() {
      return {
        inFlightKey,
        completedCount: completedKeys.size
      };
    }
  };
}

export function getPhysicalDeviceVerificationReport(probe?: {
  adbAvailable: boolean;
  connectedDevices: string[];
}): PhysicalDeviceVerificationReport {
  const adbAvailable = Boolean(probe?.adbAvailable);
  const connectedDevices = Array.isArray(probe?.connectedDevices)
    ? probe.connectedDevices.filter(Boolean)
    : [];

  if (!adbAvailable || connectedDevices.length === 0) {
    return {
      requirementId: 'C04-MOB-PHYS',
      physicalHardwareStatus: 'NAO_EXECUTADO',
      localContractValidationStatus: 'VALIDADO_LOCALMENTE',
      adbAvailable,
      connectedDevicesCount: 0,
      connectedDevices: [],
      notePt:
        'Nenhum dispositivo físico Android/iOS ligado ao ambiente. Os testes locais validam apenas contratos e regras de guarda em simulação; C04-MOB-PHYS permanece não executado em hardware físico.'
    };
  }

  return {
    requirementId: 'C04-MOB-PHYS',
    physicalHardwareStatus: 'DISPOSITIVO_LIGADO_AGUARDA_ENSAIO',
    localContractValidationStatus: 'VALIDADO_LOCALMENTE',
    adbAvailable,
    connectedDevicesCount: connectedDevices.length,
    connectedDevices,
    notePt:
      'Dispositivo físico detectado via adb; executar roteiro manual de voz, câmara, permissões e teclado no hardware antes de marcar como aprovado.'
  };
}
