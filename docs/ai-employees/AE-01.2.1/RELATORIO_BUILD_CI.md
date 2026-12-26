# Relatório de Build e CI (PRs Encadeados)

- Build limpo `apps/web` fora do OneDrive guardado em ficheiro sanitizado rastreado no Git: `docs/ai-employees/AE-01.2.1/resultados/clean_build_web.txt` (substitui `*.log` ignorado pelo `.gitignore`).
- `.github/workflows/ci.yml` actualizado com `branches: [ master, main, 'audit/**', 'fix/**', 'feat/**' ]` em `pull_request`.
- `T91` alinhado a chat real no navegador; `T100` alinhado a build integrado; `I25` alinhado a `clean_build_web.txt`.
