# Auditoria do Chat e Experiência do Utilizador (UI/UX)

- **Commit auditado no código:** `34caf51a15774912ecca302105c2ceb23dc4ac23` (inclui PR #4, PR #5 e PR #6)
- **Commit actualmente em execução em produção:** `2970adc` *(PR #6 `34caf51` aguarda Redeploy manual no Coolify)*

## Revisão dos PRs #4, #5 e #6
- **PR #4 (`fd40c3f`):** Kit Hetzner/Coolify/Caddy e suporte `SAME_ORIGIN`.
- **PR #5 (`2970adc`):** Resolução dinâmica `getApiBaseUrl()` (`app.*` → `api.*`), remoção do `<main>` duplicado em `DocumentPreviewModal.tsx` (confirmado `main.length === 1` em produção), altura responsiva em `ChatboxWorkspace.tsx` e reset de scroll em `page.tsx`.
- **PR #6 (`34caf51`):** Correcção dos acessos `?.configured`/`?.provider`/`?.risk?.level` em `ChatboxWorkspace.tsx` (eliminando o `TypeError` intermitente observado no 1.º clique em *Conversas*) e largura mínima `200px` no `<textarea>` com *Painel Contexto* recolhido por omissão.

## Matriz de Resoluções

| Resolução | scrollWidth / clientWidth | Overflow Horizontal | Estado / Observação |
|---|---|---|---|
| `360 × 800` | >= ~543–604px / 360px | **SIM (overflow)** | Sidebar fixa 276px deixa apenas 84px para <main>; cabeçalho e KPIs severamente recortados à direita. |
| `390 × 844` | >= ~543–604px / 390px | **SIM (overflow)** | Sidebar fixa 276px deixa apenas 114,4px para <main>; overflow severo e corte à direita. |
| `768 × 1024` | <= 762px / 768px | Não | Sem overflow horizontal. Sidebar 276px (36%); cabeçalho quebra em 2 linhas; 4 KPIs empilhados legíveis. |
| `1366 × 768` | <= 1360px / 1366px | Não | Sem overflow. <main> 1090,4px; 4 KPIs em grelha de 4 colunas; excelente legibilidade. |
| `1920 × 1080` | <= 1914px / 1920px | Não | Sem overflow. Cabeçalho numa única linha (58,4px); layout amplo e nítido. |

## Evidências Reais Verificadas em Produção (`1280×800`, `2970adc`)
- Carregamento inicial: **API LIGADA**, 0 erros console, 0 pedidos `localhost:4000`.
- Registo, Pack Angola (5/5), Demo 60s, ROI (`Custos`), Gemini live (`Conversas`), PDF real paginado (`iframe`), Rotinas e Equipa: **todos confirmados**.
- Pontos UX residuais: toolbar do modal fullscreen ligeiramente recortada sob o cabeçalho sticky a `1280×800`; sobreposição menor de *Responsável:*/*Departamento:* na pré-visualização estreita; `daily_briefing` ainda mostra dados de exemplo; ausência de PWA/optimização móvel dedicada.
