# Relatório de Testes e Validações — AE-01

- **Commit verificado:** `34caf51a15774912ecca302105c2ceb23dc4ac23`
- **Data da execução:** `2026-12-26T12:22:17.263Z`
- **Nota metodológica:** Testes locais/determinísticos, smoke tests históricos e testes com IA real estão estritamente separados.

## Contagem Consolidada

| Categoria | Quantidade |
|---|---:|
| Cenários profissionais preparados (`CENARIOS_3500_FUNCIONARIOS.json`) | **3500** |
| Testes/suites locais executados no AE-01 | **11** |
| Suites aprovadas | **11** |
| Suites reprovadas | **0** |
| Suites bloqueadas / pendentes | **2** |
| Cenários executados com IA real no AE-01 | **0** *(Regra 14: orçamento não autorizado)* |
| Cenários não executados (IA real pendente AE-11) | **3500** |

## Detalhe das Execuções

| Comando | Ambiente | Resultado | Duração | Resumo |
|---|---|---|---:|---|
| `npm run typecheck` | local/win32/v22.23.0 | APROVADO | 2.48 s | > ai-employee-platform@1.0.0 typecheck | > tsc -b |
| `npm run build:packages` | local/win32/v22.23.0 | APROVADO | 2.41 s | > ai-employee-platform@1.0.0 build:packages | > tsc -b |
| `npm run lint` | local/win32/v22.23.0 | APROVADO | 19.61 s |  | > @ai-employee/web@1.0.0 lint | > eslint . --max-warnings=0 |
| `npm test` | local/win32/v22.23.0 | APROVADO | 202.09 s | # skipped 0 | # todo 0 | # duration_ms 1002.6962 |
| `npm run validate:manifests` | local/win32/v22.23.0 | APROVADO | 4.86 s |  | [VALIDATE:MANIFESTS] Ajv Schema: PASS | Domain Cardinality: PASS | [VALIDATE:MANIFESTS] Manifest receipts written suc |
| `npm run verify:hashes` | local/win32/v22.23.0 | APROVADO | 2.43 s |   - 03_Original_Test_Log.txt: MATCH (sha256: 3211e10c027ff94e616e115db0c8dd393226d8f65394f0d4672b889ad315b29f) |   - 02_ |
| `npm run verify:security` | local/win32/v22.23.0 | APROVADO | 5.49 s |   - BEHAVIORAL_PAYMENT_SECURITY: PASS (PaymentGateway correctly rejected invalid webhook signature in constant time) |   |
| `npm run verify:payments` | local/win32/v22.23.0 | APROVADO | 3.94 s | # skipped 0 | # todo 0 | # duration_ms 1415.6932 |
| `npm run verify:auth` | local/win32/v22.23.0 | APROVADO | 11.25 s | # skipped 0 | # todo 0 | # duration_ms 8865.9688 |
| `node scripts/ae01/validate-matrix-60.mjs` | local/win32/v22.23.0 | APROVADO | 0.25 s |   "BLOQUEADO": 0, |   "NAO_VERIFICADO": 0 | } |
| `node --test scripts/ae01/ae01-characterization.test.mjs` | local/win32/v22.23.0 | APROVADO | 1.57 s | # skipped 0 | # todo 0 | # duration_ms 1375.0949 |
| `npm run build:web` | local/win32 (OneDrive) | PENDENTE_CI_UBUNTU | 0 s | Validado no runner limpo Ubuntu 22.x do GitHub Actions (interferência OneDrive local) |
| `PENDING_BUDGET_AUTHORIZATION` | Google Gemini API | BLOQUEADO_ORCAMENTO | 0 s | Regra 14: não executado sem orçamento autorizado (~USD 15,75 estimados) |

## Limitações Registadas
- `npm run build:web` não é corrido localmente no Windows/OneDrive devido à interferência de sincronização em `node_modules/next`; é verificado no runner limpo **Ubuntu 22.x do GitHub Actions** no Draft PR.
- Testes de carga concorrentes e validação de backups no servidor Hetzner permanecem pendentes de ambiente de homologação/acesso SSH.
