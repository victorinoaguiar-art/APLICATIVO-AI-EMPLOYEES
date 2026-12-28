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

const SESSION_KEY = 'ai_employees_mobile_session_v1';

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
