# Etapas 3 e 4 — 1.ª Auditoria Independente e Correcções Obrigatórias (AE-C02)

- **Data:** 2026-12-29
- **Branch:** `feat/ae-c02-universal-integrations-contaai-mobile-voice-marketplace`
- **Commits de implementação e correcção:** `b62b446` → `795a941` → `6185ba2` → `e35531b` (`e35531b49ab37c31cdafdd493f622ea1448cc7c3`)
- **Idioma / Moeda / Fuso:** Português de Portugal (`pt-PT`) · `AOA` · `Africa/Luanda`
- **Despesa em IA externa paga:** **0,00 Kz**

---

## 1. Falhas Reais Encontradas na 1.ª Auditoria e Correcções Aplicadas

### 1.1. Erro de tipagem em `portal_contribuinte` (`795a941`)
- **Detectado em:** `npm run build:packages` (`tsc -b`).
- **Sintoma:** `TS2345` na linha 319 de `apps/api/src/services/universalIntegrationCatalog.ts`.
- **Correcção:** Substituído array filtrado que alargava para `string[]` por `['XML', 'ASSISTED_UI']` tipado estritamente como `SupportedProtocol[]`.

### 1.2. Restrições `CHECK` legadas da migração `010` bloqueavam `MT940`, `CAMT.053` e `INTERRUPTED` (`6185ba2`)
- **Detectado em:** 1.ª execução da suíte PG16 (`AEC02-BNK-01` e `AEC02-VOX-01`, `7/10`).
- **Causa raiz:** `bank_statement_imports_rel.source_format` só permitia `CSV/EXCEL/OFX/MANUAL` e `voice_sessions_rel.status` não permitia `INTERRUPTED`.
- **Correcção:** Sem alterar a migração histórica `010`, adicionados `ALTER TABLE ... DROP CONSTRAINT IF EXISTS / ADD CONSTRAINT` idempotentes na migração `011`.

### 1.3. Colunas em falta na tabela pré-existente `marketplace_reviews_rel` (`e35531b`)
- **Detectado em:** 2.ª execução da suíte PG16 (`AEC02-MKT-01`, `9/10`) com diagnóstico explícito `500 {"error":"column \"review_type\" of relation \"marketplace_reviews_rel\" does not exist"}`.
- **Causa raiz:** A migração `010` já criava `marketplace_reviews_rel` sem `review_type` e `status`, pelo que `CREATE TABLE IF NOT EXISTS` em `011` não criava essas colunas.
- **Correcção:** Adicionadas `ADD COLUMN IF NOT EXISTS review_type TEXT NOT NULL DEFAULT 'RATING'` e `ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'OPEN'` na migração `011`.
- **Revalidação:** Suíte PG16 passou **`10 / 10 PASSED`**.

### 1.4. Sincronismo de carregamento no teste E2E e inspecção visual (`run-ae-c02-browser-e2e.mjs`)
- **Detectado em:** 1.ª captura visual (`01_aec02_catalogo_universal.png` mostrava `"A actualizar..."` e `02_aec02_contaai_p0.png` mostrava `"Contas PGC: 0"` durante o seed frio inicial).
- **Correcção:** Substituídos `wait(1000)` por `waitForText(...)` determinístico até renderização real de `Conectores (12)`, `ContaAI` e `Contas PGC: 12`.
- **Revalidação visual das 4 capturas:**
  - `01_aec02_catalogo_universal.png`: `API LIGADA`, `Conectores (12)`, `Catálogo Universal (191)`, `Primavera (5)`, cartões `ContaAI (N3)`, `Marvine Suite Fiscal (N2)`, `KwanzaControl ERP (N2)`, `FinCore 360 (N2)`, `FinLar 360 (N1)`, `Finanprime (N2)`.
  - `02_aec02_contaai_p0.png`: `Contas PGC: 12 · Propostas/Lançamentos: 0 · Balancete equilibrado: Sim`.
  - `03_aec02_primavera_multiversao.png`: `Primavera V6 / V7`, `V8`, `V9`, `V10`, `Cegid Primavera Cloud`.
  - `04_aec02_voz_post_restart.png`: `Executivo PT-AO (Local / Teste)`, pós-reinício real da API (`PID 16692 → 6244`), `0` React `#418`, `0` erros de consola.

## 2. Conclusão da 1.ª Auditoria e Correcções
Todas as falhas internas encontradas foram corrigidas e revalidadas. Aprovado para a **2.ª Auditoria Final**.
