import { MOBILE_SCREENS_18, type MobileScreenId } from '../screens/index';

export interface MobileRouterState {
  currentScreen: MobileScreenId;
  history: MobileScreenId[];
  authenticated: boolean;
  biometricLocked: boolean;
  isOnline: boolean;
  emergencySuspended: boolean;
  blockedReason: string | null;
}

export function createInitialRouterState(): MobileRouterState {
  return {
    currentScreen: 'login',
    history: ['login'],
    authenticated: false,
    biometricLocked: false,
    isOnline: true,
    emergencySuspended: false,
    blockedReason: null
  };
}

export function navigateMobileScreen(state: MobileRouterState, target: MobileScreenId): MobileRouterState {
  const def = MOBILE_SCREENS_18.find(s => s.id === target);
  if (!def) {
    return { ...state, blockedReason: `UNKNOWN_SCREEN: ${target}` };
  }
  if (def.requiresAuth && !state.authenticated) {
    return { ...state, currentScreen: 'login', blockedReason: 'AUTH_REQUIRED: Inicie sessão primeiro.' };
  }
  if (def.requiresAuth && state.biometricLocked && target !== 'settings_security') {
    return { ...state, blockedReason: 'BIOMETRIC_LOCKED: Desbloqueie com biometria local.' };
  }
  if (!state.isOnline && !def.offlineAllowed) {
    return {
      ...state,
      blockedReason: `OFFLINE_CRITICAL_BLOCKED: '${def.title}' exige ligação segura online.`
    };
  }
  return {
    ...state,
    currentScreen: target,
    history: [...state.history, target],
    blockedReason: null
  };
}

export function goBackMobileScreen(state: MobileRouterState): MobileRouterState {
  if (state.history.length <= 1) return state;
  const nextHistory = state.history.slice(0, -1);
  return {
    ...state,
    currentScreen: nextHistory[nextHistory.length - 1],
    history: nextHistory,
    blockedReason: null
  };
}
