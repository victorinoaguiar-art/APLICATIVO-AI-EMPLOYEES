import React, { useState } from 'react';
import { MOBILE_SCREENS_18, type MobileScreenId } from './src/screens/index';
import { createInitialRouterState, navigateMobileScreen, goBackMobileScreen } from './src/navigation/MobileRouter';
import { OfflineSyncQueue } from './src/offline/offlineSyncQueue';
import { renderActiveMobileScreen } from './src/screens/MobileScreens';

export default function App() {
  const [router, setRouter] = useState(() => createInitialRouterState());
  const [queue] = useState(() => new OfflineSyncQueue());
  const [queueCount, setQueueCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const navigate = (target: MobileScreenId) => {
    setRouter(prev => {
      const next = navigateMobileScreen(prev, target);
      setStatusMessage(next.blockedReason);
      return next;
    });
  };

  const handleLogin = () => {
    setRouter(prev => ({
      ...prev,
      authenticated: true,
      currentScreen: 'company_select',
      history: [...prev.history, 'company_select'],
      blockedReason: null
    }));
    setStatusMessage('Sessão iniciada (armazenamento seguro).');
  };

  const handleLogout = () => {
    setRouter(createInitialRouterState());
    setStatusMessage('Sessão encerrada com segurança.');
  };

  const handleEnqueueDraft = (label: string) => {
    try {
      queue.enqueue({
        idempotencyKey: `mob_${Date.now()}_${queueCount}`,
        deviceId: 'mobile_local_device',
        actionType: 'DRAFT_NOTE',
        payload: { label },
        createdAtIso: new Date().toISOString()
      });
      setQueueCount(queue.getPending().length);
      setStatusMessage(`Operação offline '${label}' enfileirada de forma idempotente.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Bloqueado offline.');
    }
  };

  const handleSync = () => {
    if (!router.isOnline) {
      setStatusMessage('Sem ligação: fila preservada localmente até recuperar rede.');
      return;
    }
    setStatusMessage(`${queue.getPending().length} operação(ões) pronta(s) para sincronização com /api/v1/mobile/sync.`);
  };

  const activeScreen = renderActiveMobileScreen({
    screen: router.currentScreen,
    activeCompany: 'Empresa Activa (AOA)',
    isOnline: router.isOnline,
    biometricLocked: router.biometricLocked,
    emergencySuspended: router.emergencySuspended,
    offlineQueueCount: queueCount,
    statusMessage,
    onNavigate: navigate,
    onLogin: handleLogin,
    onLogout: handleLogout,
    onToggleOffline: () => setRouter(prev => ({ ...prev, isOnline: !prev.isOnline })),
    onToggleBiometric: () => setRouter(prev => ({ ...prev, biometricLocked: !prev.biometricLocked })),
    onEnqueueDraft: handleEnqueueDraft,
    onSyncQueue: handleSync,
    onEmergencySuspend: () => {
      if (!router.isOnline) {
        setStatusMessage('Suspensão de emergência global exige ligação online para propagação ao servidor.');
        return;
      }
      setRouter(prev => ({ ...prev, emergencySuspended: true }));
      setStatusMessage('Suspensão de emergência activada.');
    }
  });

  return React.createElement(
    'main',
    { style: { padding: 16, backgroundColor: '#060b18', color: '#f8fafc', minHeight: '100vh', fontFamily: 'sans-serif' } },
    React.createElement(
      'header',
      { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 } },
      React.createElement('strong', null, 'AI Employees Platform — Mobile'),
      React.createElement('span', { style: { fontSize: 12, color: router.isOnline ? '#34d399' : '#fbbf24' } }, router.isOnline ? 'ONLINE' : 'OFFLINE CONTROLADO')
    ),
    statusMessage
      ? React.createElement('div', { style: { padding: 10, marginBottom: 12, borderRadius: 8, backgroundColor: '#1e3a8a', fontSize: 13 } }, statusMessage)
      : null,
    React.createElement(
      'nav',
      { style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 } },
      React.createElement(
        'button',
        { onClick: () => setRouter(prev => goBackMobileScreen(prev)), style: { padding: '5px 8px', borderRadius: 6 } },
        '← Voltar'
      ),
      ...MOBILE_SCREENS_18.map(s =>
        React.createElement(
          'button',
          {
            key: s.id,
            onClick: () => navigate(s.id),
            style: {
              padding: '5px 8px',
              borderRadius: 6,
              border: '1px solid rgba(148,163,184,0.3)',
              backgroundColor: router.currentScreen === s.id ? '#2563eb' : '#0f172a',
              color: '#f8fafc',
              fontSize: 11,
              cursor: 'pointer'
            }
          },
          s.title
        )
      )
    ),
    activeScreen
  );
}
