# Relatório de Interface Responsiva e Hidratação React

## 5 Resoluções Testadas em Google Chrome Real (após correcção mobile `< 768px`)

| Resolução | Overflow Horizontal | Captura |
|---|---:|---|
| **360x800** | `0 px` | `capturas/resp_cc_360x800.png` |
| **390x844** | `0 px` | `capturas/resp_cc_390x844.png` |
| **768x1024** | `0 px` | `capturas/resp_cc_768x1024.png` |
| **1366x768** | `0 px` | `capturas/resp_cc_1366x768.png` |
| **1920x1080** | `0 px` | `capturas/resp_cc_1920x1080.png` |

## Correcção Aplicada

- **Achado inicial em `360×800`:** A barra lateral fixa de `276px` permanecia aberta ao lado do conteúdo principal, comprimindo-o.
- **Correcção cirúrgica:** Media query `@media (max-width: 768px)` em `apps/web/app/globals.css` empilhando `.platform-shell` em coluna e ajustando `.platform-sidebar` para `width: 100%; max-height: 210px`. Verificado visualmente em `capturas/resp_cc_360x800.png` e `capturas/resp_cc_390x844.png`.

## Diagnóstico de `Minified React error #418`

- Em `next dev` (React não minificado): **`0` erros/avisos de hidratação** (`HYDRATION_LOGS_COUNT=0`).
- Em `next start` (build estática com Chrome CDP): **`4` ocorrências** de `Minified React error #418 (args[]=HTML)` (1 por carregamento/reload), mesmo após remover `<head>` manual em `layout.tsx` e `apiClient.baseUrl` do SSR em `page.tsx`. Registado transparentemente em `BLOQUEIOS_PENDENTES.md` para investigação adicional no **AE-01.2** (sem silenciar erros).
