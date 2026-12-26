# Relatório de Build e GitHub Actions CI

- **Build local fora do OneDrive (`C:\Temp\ae01-1-1-clean-build`):** **`PASS`** (`CLEAN_BUILD_EXIT=0` e `REBUILD_EXIT=0`)
  - `npm ci` (463 pacotes) → **PASS**
  - `npm run typecheck` → **PASS**
  - `npm run build:packages` → **PASS**
  - `npm run build --workspace=@ai-employee/api` → **PASS**
  - `npm run build --workspace=@ai-employee/web` (**Next.js 15.5.31**) → **PASS** (`Compiled successfully`, static pages `4/4`)
  - `npm run lint` (`eslint . --max-warnings=0`) → **PASS**
  - Log completo: `relatorios/build_frontend_fora_onedrive.log`
- **GitHub Actions CI remota (`ci.yml`):** Será accionada via `gh workflow run ci.yml --ref fix/ae-01-1-operational-security-and-approvals` após o push final; o número da execução e URL exacta serão registados na descrição do **PR #8**.
