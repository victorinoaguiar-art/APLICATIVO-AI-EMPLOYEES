# Relatório da Aplicação Móvel (M58) — AE-C02 §16

- **Substituído o stub anterior** de `mobile/App.tsx` (que apenas exibia `"18 ecrãs declarados"`) por aplicação React Native / Expo funcional com router real (`mobile/src/navigation/MobileRouter.ts`) e 18 ecrãs interactivos (`mobile/src/screens/MobileScreens.tsx`).
- **18 ecrãs:** Login, Selecção de Empresa, Dashboard, Catálogo, Perfil Profissional, Contratação, Conversação, Comunicação por Voz, Tarefas, Departamentos, Documentos, Aprovações, Notificações, Integrações, Indicadores, Formação, Subscrição, Configurações e Segurança.
- **Protecções:** guarda de autenticação, bloqueio biométrico local, bloqueio de operações críticas offline (`Aprovações`, `Contratação`, `Voz`, `Suspensão`), fila offline idempotente.
- **Pendência externa:** builds nativos Android/iOS (SDK/Xcode) e publicação nas lojas Google Play / App Store.