# Interface — Centro de Controlo e Segurança

- **Componente principal:** `apps/web/components/ui/SecurityControlCenterPanel.tsx`
- **Integração na navegação:** `apps/web/app/page.tsx` (secção *Empresa & Administração → Centro de Controlo & Segurança*)
- **Cliente API tipado:** `apps/web/lib/apiClient.ts`

## Os 11 Separadores Implementados (A–K)

- **A. Visão geral** — Indicadores reais da API (`overview`): funcionários activos/suspensos, aprovações pendentes/expiradas, reservas, utilização e saldo disponível em `Kz`.
- **B. Aprovações pendentes** — Lista filtrável com acções de aprovar, rejeitar, solicitar esclarecimento, cancelar e executar.
- **C. Histórico de aprovações** — Estados terminais, decisões e histórico de eventos.
- **D. Níveis de autonomia** — Consulta e configuração `L0–L5` por funcionário.
- **E. Limites financeiros** — Criação, edição, suspensão e monitorização em **AOA (`Kz`)** (unitário, diário, semanal, mensal, reservado, utilizado e disponível).
- **F. Operações em execução** — Monitorização de `operation_executions`.
- **G. Operações bloqueadas** — Tentativas bloqueadas pelo `PolicyEngine` ou suspensão.
- **H. Operações em reconciliação** — Registos `RECONCILIATION_REQUIRED` aguardando confirmação.
- **I. Suspensão de emergência** — Activação/consulta de suspensões nos 8 âmbitos, solicitação e autorização de reactivação.
- **J. Histórico de auditoria** — Decisões de política (`policy_decisions_audit`) e eventos de aprovação.
- **K. Configurações de segurança** — Estado das políticas FX, garantias fail-closed e referência `RSK-03` / `AE-01.2`.

## Transparência de Dados

- **Zero indicadores fictícios:** Quando não existem registos, apresenta estado vazio informativo; quando a API/PostgreSQL está indisponível, apresenta aviso explícito de indisponibilidade sem confundir com zero.
- **Limitação registada:** A verificação local de compilação (`build:web` / `lint`) foi executada; capturas reais de browser da nova UI ficam registadas como pendência para homologação (ver `BLOQUEIOS_PENDENTES.md`).
