# Etapa 1 — Auditoria Prévia e Consolidação do Prompt AE-C03

- **Data:** 2026-12-29
- **Branch:** `feat/ae-c03-final-validation-homologation-readiness`
- **Cadeia de PRs em rascunho verificada (sem conflitos):** PR #7 (AE-01) → #8 (AE-01.1/1.1.1) → #9 (AE-01.2/1.2.1) → #10 (AE-01.3/1.3.1) → #11 (AE-02) → #12 (AE-03) → #13 (AE-04) → #14 (AE-C01) → #15 (AE-C02, HEAD `fda0346`).
- **Migrações consolidadas:** `001` a `011` (`up` e `down` presentes em `packages/shared/migrations/`).
- **Idioma / Moeda / Fuso:** Português de Portugal (`pt-PT`) · `AOA` · `Africa/Luanda`.
- **Orçamento gasto em IA externa paga:** **0,00 Kz**.

## 1. Objectivos e Critérios de Aceitação
1. Confirmar consolidação integral (`001`–`011`, `500` funcionários, `44` departamentos, `191` produtos no catálogo universal, `5` famílias Primavera).
2. Re-executar frescamente os **3 500 cenários** com todos os 10 contadores separados exigidos (§4).
3. Validar **10 empresas sintéticas isoladas** cobrindo 10 sectores (incluindo escritório de contabilidade com ContaAI + Marvine staging + Primavera multiversão + Excel AOA + reconciliação bancária `CSV/MT940/CAMT.053`).
4. Validar limites financeiros AOA, aprovação humana distinta, invalidação por alteração material, suspensão de emergência (`GLOBAL`/`TENANT`/`DEPARTMENT`/`EMPLOYEE`) e reactivação sem replay automático.
5. Executar carga local progressiva (`10 / 50 / 100 / 250 / 500` pedidos simultâneos) separando medições reais de projecções.
6. Validar persistência após **reinício real da API (PID distinto)**, **reinício real do contentor PostgreSQL (`docker restart`)**, e **backup encriptado + restauro isolado** com métricas exactas (`RPO`, `RTO`, `backupMs`, `restoreMs`, `differences`).
7. Validar **5 viewports** no navegador (`360×800`, `390×844`, `768×1024`, `1366×768`, `1920×1080`) com `0` React `#418` e `0` erros de consola.
8. Gerar os **22 entregáveis finais** em `docs/ai-employees/AE-C03/` (incluindo `RELATORIO_EXECUTIVO_FINAL.pdf` válido e `.xlsx` com fórmulas vivas), **1.ª e 2.ª auditorias**, **Auditoria Global Final (`AE-C01`–`AE-C03`)**, **Draft PR #16** e CI verde.
9. Manter **Produção = `BLOQUEADO`** enquanto existirem dependências externas críticas (IA real paga, revisão OCPCA/OAA/RH para EP4/EP5, homologação externa, credenciais oficiais, certificação móvel em lojas).
