# Etapas 3 e 4 — 1.ª Auditoria Independente e Correcções Obrigatórias (AE-C03)

- **Data:** 2026-12-29
- **Branch:** `feat/ae-c03-final-validation-homologation-readiness`
- **Commits de implementação e correcção:** `c012ab8` → `4faf802` (`4faf802838d606d4a345e7956d26faad72232515`)
- **Despesa em IA externa paga:** **0,00 Kz**

---

## 1. Falha Crítica Real Detectada e Corrigida na 1.ª Auditoria

### 1.1. Inflação silenciosa de 100× em campos `*Centimos` dos limites financeiros AOA (`4faf802`)
- **Detectado em:** 1.ª execução da suíte consolidada PG16 (`AEC03-FIN-01`, `9/10`).
- **Sintoma:** `POST /api/v1/security-control/financial-limits` devolveu `201` ao gravar `unitLimitCentimos: 100000000` (`1 000 000,00 Kz`), mas a ordem seguinte de `150000000` (`1 500 000,00 Kz`) devolveu `202` (`AWAITING_APPROVAL`) em vez de `409` (`LIMIT_EXCEEDED`).
- **Causa raiz:** `securityControlRoutes.ts` passava `*Centimos` directamente para `FinancialLimitEngine.upsertPolicy()`, que invoca `parseAmountToCentimos()` — multiplicando novamente por `100` tanto valores numéricos como strings inteiras!
- **Correcção (`4faf802`):** Adicionado `parseOpt(centimosVal, kzVal)` em `apps/api/src/routes/securityControlRoutes.ts`: campos `*Centimos` são validados e convertidos directamente como inteiros `BigInt`, reservando `parseAmountToCentimos()` exclusivamente para campos em Kz (`unitLimit`, `dailyLimit`, etc.).
- **Revalidação:** `AEC03-FIN-01` **APROVADO** (`409 LIMIT_EXCEEDED` acima do limite, `403` SoD na auto-aprovação, `200` com aprovador distinto) — suíte consolidada **`10 / 10 PASSED`**.

## 2. Inspecção Visual (5 Viewports + Pós-Reinício)
- `01_desktop_1920.png`: grelha responsiva de 5 colunas com os 12 conectores, `API LIGADA`, `Catálogo Universal (191)`, `Primavera (5)`.
- `02_laptop_1366_hub.png`: cartões `ContaAI (N3)`, `Marvine Suite Fiscal (N2)`, `KwanzaControl ERP (N2)`, `FinCore 360 (N2)`, `FinLar 360 (N1)`, `Finanprime (N2)`, etc.
- `04_mobile_390.png` e `05_mobile_360.png`: quebra de linha limpa, **zero overflow horizontal**.
- `06_post_restart.png`: após logout/login e reinício real da API (`PID 26128 → 23484`), **`Pacotes sectoriais disponíveis: 20`**, `Projeções de Escala (PROJECTION — nunca misturadas com receita real)`, `0` React `#418`, `0` erros de consola.

## 3. Verificação de Fórmulas Vivas XLSX
- `MATRIZ_FINAL_60_MELHORIAS.xlsx`: `<f>SUM(B2:B4)</f>` = **True**
- `MATRIZ_FINAL_500_FUNCIONARIOS.xlsx`: `<f>SUM(B2:B7)</f>` = **True**
- `MATRIZ_FINAL_INTEGRACOES.xlsx`: `<f>SUM(B2:B7)</f>` = **True**
- `MODELO_CUSTOS_OPERACIONAIS_AOA.xlsx`: `<f>SUM(B2:B7)</f>` = **True**

## 4. Conclusão
Falha financeira crítica de escala de cêntimos corrigida na raiz e revalidada com evidência reproduzível. Aprovado para **2.ª Auditoria Final**.
