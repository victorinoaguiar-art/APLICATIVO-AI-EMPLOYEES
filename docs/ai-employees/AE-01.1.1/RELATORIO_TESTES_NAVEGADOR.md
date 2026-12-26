# Relatório de Testes Reais no Navegador (Google Chrome Headless CDP)

- **Navegador:** `C:\Program Files\Google\Chrome\Application\chrome.exe`
- **Frontend:** Next.js 15.5.31 compilado fora do OneDrive (`127.0.0.1:3091`)
- **Backend / BD:** API Express (`127.0.0.1:4095`) + PostgreSQL 16 (`55501`)
- **IA em testes:** `TEST_DETERMINISTIC_CONTROLLED` (sem IA externa paga)

| Teste | Resultado | Evidência |
|---|---|---|
| **`T37` / `I20` (F5 real)** | **PASS** | `400 000,00 Kz` recuperado após `Page.reload()`, `0` duplicações (`capturas/t37_antes_f5.png`, `capturas/t37_depois_f5.png`) |
| **`I23` (11 separadores A–K)** | **PASS (11/11)** | Todos os 11 separadores carregados sem erro + `OPERATOR` rejeitado `403` (`capturas/cc_visao_geral.png`, `cc_limites_aoa.png`, `cc_aprovacoes.png`, `cc_suspensao.png`) |
| **`T91` / `I21` (Chat funcional controlado)** | **PASS** | 2 mensagens com contexto + estado da aprovação sincronizado no chat + recuperação após F5 (`capturas/t91_chat_fluxo.png`, `t91_chat_aprovado.png`) |
| **Multiempresa UI (Alfa vs Beta)** | **PASS** | Zero vazamento de pedidos de Alfa na sessão de Beta |
