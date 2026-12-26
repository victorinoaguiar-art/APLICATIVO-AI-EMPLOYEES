# Relatório de Build, Gates Locais e GitHub Actions

## Motivo pelo qual PRs em rascunho empilhados não têm trigger automático
- O ficheiro `.github/workflows/ci.yml` escuta `push` e `pull_request` apenas nas branches `[ master, main ]`.
- Como o PR #8 e o PR #9 (AE-01.2) apontam para branches empilhadas não-`master`, a execução remota é disparada via `workflow_dispatch` (`gh workflow run ci.yml --ref feat/ae-01-2-postgresql-isolation-backup-recovery`).

## Build Limpo do Frontend Fora do OneDrive
- Log sanitizado: `docs/ai-employees/AE-01.2/resultados/clean_build_web.log`
- Estado: **APROVADO (CLEAN_BUILD_EXIT=0)**

## Gates Oficiais Locais
| Gate | Código de Saída |
|---|---:|
| `build:packages` | 0 |
| `typecheck` | 0 |
| `lint` | 0 |
| `npm test` | 0 |
| `validate:manifests` | 0 |
| `verify:hashes` | 0 |
| `verify:security` | 0 |
| `verify:payments` | 0 |
| `verify:auth` | 0 |
| `build-matrix-60` | 0 |
| `validate-matrix-60` | 0 |
| `ae01-characterization` | 0 |
| `validate-100-tests-matrix` | 0 |
