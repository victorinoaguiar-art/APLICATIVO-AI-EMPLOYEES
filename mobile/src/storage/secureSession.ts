export interface MobileSession {
  token: string;
  tenantId: string;
  userId: string;
  expiresAtIso: string;
}

export interface SecureStorageAdapter {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface LocalRevocationReceipt {
  revoked: true;
  reason: string;
  revokedAtIso: string;
}

const SESSION_KEY = 'ai_employees_mobile_session_v1';

export function isSessionExpired(session: MobileSession | null | undefined, nowMs: number = Date.now()): boolean {
  if (!session || !session.token || !session.expiresAtIso) return true;
  const expMs = Date.parse(session.expiresAtIso);
  if (!Number.isFinite(expMs)) return true;
  return expMs <= nowMs;
}

export async function saveSecureSession(adapter: SecureStorageAdapter, session: MobileSession): Promise<void> {
  await adapter.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export async function loadSecureSession(adapter: SecureStorageAdapter): Promise<MobileSession | null> {
  const raw = await adapter.getItemAsync(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MobileSession;
  } catch {
    return null;
  }
}

export async function clearSecureSession(adapter: SecureStorageAdapter): Promise<void> {
  await adapter.deleteItemAsync(SESSION_KEY);
}

export async function revokeLocalSession(
  adapter: SecureStorageAdapter,
  reason: string
): Promise<LocalRevocationReceipt> {
  await clearSecureSession(adapter);
  return {
    revoked: true,
    reason: reason || 'SESSION_REVOKED',
    revokedAtIso: new Date().toISOString()
  };
}
