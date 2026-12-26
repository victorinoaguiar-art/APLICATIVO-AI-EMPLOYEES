# Diagnóstico e Correcção do `Minified React error #418 (args[]=HTML)`

- **Situação anterior (AE-01.1.1):** 0 ocorrências em `next dev`, **4 ocorrências em `next start`** (1 por load/reload).
- **Causa raiz identificada:** leituras síncronas de estado exclusivamente cliente (`apiClient.getToken()` lendo `localStorage` e `apiClient.baseUrl`) directamente durante o render JSX em:
  1. `apps/web/components/ui/SectorPacksPanel.tsx:128` (montado no Dashboard inicial — `!apiClient.getToken()` devolvia `true` no SSR e `false` no browser autenticado após F5, causando divergência estrutural HTML).
  2. `apps/web/components/screens/CommunicationScreens.tsx:434-435` e `apps/web/components/ui/ChatboxWorkspace.tsx:2957` (`apiClient.baseUrl` dinâmico no JSX).
- **Correcção aplicada (sem silenciar erros nem desactivar SSR):** substituído por estado inicial determinístico sincronizado em `useEffect`.
- **Resultado pós-correcção em `next start` (`D59`):** **0 ocorrências** em **13** carregamentos/reloads e 5 resoluções.
