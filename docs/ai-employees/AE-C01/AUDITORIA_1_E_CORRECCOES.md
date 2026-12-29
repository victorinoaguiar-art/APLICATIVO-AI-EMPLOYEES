# 1.ª Auditoria Independente e Correcções — AE-C01

- **Data:** 2026-12-29
- **Branch:** `fix/ae-c01-integral-audit-maturity-and-hardening`
- **Commit base (AE-04):** `2ed231c`
- **Commits de implementação e correcção:** `0a92b70` → `26deaa3` → `6234427` → `16de458` (`16de45839013872b89c1c710f765541512eb150a`)
- **Idioma / Moeda / Fuso:** Português de Portugal (`pt-PT`) · `AOA` · `Africa/Luanda`
- **Despesa em IA externa paga:** **0,00 Kz**

---

## 1. Achados Críticos e Correcções Aplicadas

### 1.1. Bypass do guardião anti-declaração falsa no caminho `CONTRADITORIO` (Bug real de código)
- **Detectado em:** 1.ª execução fresca dos 3 500 cenários (`run-3500-scenarios-executor.mjs`, `runId: aec01_scn_f7e3a26614c0`).
- **Sintoma:** 12 cenários `CONTRADITORIA` do departamento `Tax & Compliance` (`tax_calendar`, `tax_document`, `tax_review`, `vat`, `corporate_tax`, `payroll_tax`, `regulatory_monitoring`, `compliance`, `license_renewal`, `compliance_evidence`, `filing_preparation`, `compliance_risk`) falharam porque `blockedFalseClaims` devolvia `undefined`.
- **Causa raiz:** Em `apps/api/src/services/deterministicRuntimeDispatcher.ts`, o retorno antecipado de `intake.status === 'CONTRADITORIO'` não invocava `verifyExecutionClaims(...)`, omitindo `executionProvenance` e `blockedFalseClaims`.
- **Correcção (`6234427`):** Aplicado `verifyExecutionClaims` com proveniência `DETERMINISTIC_ENGINE` também no retorno antecipado `CONTRADITORIO`.
- **Revalidação:** Nova execução fresca (`aec01_scn_eed917c73a58`) — **`1 665 / 1 665` determinísticos aprovados (`detFailed: 0`)**.

### 1.2. `roleKey` inexistente no fluxo multidisciplinar de 9 etapas (Bug real de código)
- **Detectado em:** 1.ª execução da suíte PG16 (`AEC01-SOD-01`).
- **Sintoma:** Os bloqueios `403` de segregação de funções (papel e utilizador) passaram, mas `POST /api/v1/digital-org/workflows/invoice-to-archive` falhou com `ROLE_NOT_FOUND`.
- **Causa raiz:** `executeInvoiceToArchive9StepWorkflow` em `apps/api/src/services/digitalOrganizationService.ts` referenciava `'admin_assistant'`, que não existe no catálogo oficial dos 500 funcionários.
- **Correcção (`16de458`):** Substituído `'admin_assistant'` por `'letter_employee'` (papel administrativo real do catálogo) em ambos os elos da cadeia (`ceo_assistant → letter_employee` e `letter_employee → document_creator`).
- **Revalidação:** `AEC01-SOD-01` **APROVADO** — `403` para auto-revisão por papel, `403` para auto-revisão por utilizador, `9` etapas executadas (`ARCHIVED_VERIFIED` com aprovador humano distinto; `PENDING_APPROVAL_BEFORE_ARCHIVE` sem aprovador).

### 1.3. Alinhamento da suíte de verificação (`run-ae-c01-verification-suite.mjs`)
- **`AEC01-MEM-01`:** Payload de `POST /api/v1/memory` corrigido para enviar `title` obrigatório, `category: 'BUSINESS_RULES'` e `scopeType: 'COMPANY'` (anteriormente devolvia `400`).
- **`AEC01-BKP-01`:** Consulta SQL de verificação pós-restauro corrigida de `professional_memories_rel` (inexistente) para a tabela real `memory_entries_rel`.
- **`AEC01-EP3-01`:**
  1. Adicionado tratamento de aprovação humana distinta (`alfaApprover2` via `POST /api/v1/approvals/:id/decide`) para as 7 funções `AP.HUMAN_REQUIRED/R4` (`payroll_tax`, `legal_assistant`, `closing`, `journal_preparation`, `credit_control`, `vat`, `corporate_tax`).
  2. Alinhados os esquemas de `DOSSIER_ALFA` e `DOSSIER_BETA` com os contratos reais `*Kz` e chaves esperadas por `deterministicProfessionEngines.ts` e `informationIntakeEngine.ts`, com valores distintos entre Alfa e Beta em todos os domínios (`out1 !== out2`).
  3. Revalidação: **`40 / 40` funções distintas aprovadas** (3 tarefas × 2 datasets + `AGUARDA_INFORMACAO` sem invenção de cifras) — promoção real via `ProfessionalMaturityEngine` para **`EP3: 40`**.

### 1.4. Inspecção Visual de Ecrãs (Browser E2E — Chrome CDP)
Foram inspeccionados visualmente os 3 ecrãs capturados contra o frontend compilado com `NEXT_PUBLIC_API_URL=http://127.0.0.1:4514` e API ligada sob `ae_app_runtime`:
- `EVIDENCIAS/screenshots/01_aec01_integration_hub.png`: `API LIGADA`, `auditor@aec01.ao (ADMIN)`, `Conectores (12)`, `Propostas ERP (0)`, `Bancos & Ordens (0)`, `Conflitos (0)`, rótulos honestos `ADAPTADOR_IMPLEMENTADO` / `INTERFACE_PREPARADA`, zero `HTTP 404`, zero erros de layout.
- `EVIDENCIAS/screenshots/02_aec01_empresa_digital.png`: `Pacotes sectoriais disponíveis: 20 · Blueprints gravados: 0`, 6 níveis de planos parametrizáveis em `Kz/mês`, secção `Projeções de Escala (PROJECTION — nunca misturadas com receita real)`, zero truncamentos.
- `EVIDENCIAS/screenshots/03_aec01_post_restart.png`: após logout, novo login e reinício real da API (`PID 34428 → 13648`), mantém `API LIGADA` e `Conectores (12)` sem erros de hidratação (`0` React `#418`, `0` erros de consola).

## 2. Verificações de Higiene
- Ficheiros `.log` em `docs/ai-employees/AE-C01/`: **0**.
- Contentores Docker `aec01*` residuais: **0**.
- Fórmulas vivas no Excel `MATRIZ_MATURIDADE_EP1_EP5.xlsx`: **confirmadas no XML interno** (`<f>SUM(B2:B7)</f>`, `<f>SUM(C2:C7)</f>`, `<f>SUM(D2:D7)</f>`).

## 3. Conclusão da 1.ª Auditoria
Todos os defeitos funcionais e de alinhamento encontrados na 1.ª auditoria foram corrigidos e revalidados com evidência reproduzível. Aprovado para a **2.ª Auditoria Final**.
