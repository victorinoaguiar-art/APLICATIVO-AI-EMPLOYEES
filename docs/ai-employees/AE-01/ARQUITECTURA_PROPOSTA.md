# Arquitectura Proposta (Evolução Modular — AE-02 a AE-12)

## Justificação Arquitectural: Monólito Modular + Worker Durável (Sem Microsserviços Prematuros)

Com base na auditoria, **não se recomenda migrar para microsserviços**. A equipa e o estágio operacional beneficiam dramaticamente de manter um **monólito modular TypeScript** (Next.js + Express + **Worker separado** a ler fila PostgreSQL `SKIP LOCKED`) com fronteiras de domínio claras, migração gradual de `platform_records` para tabelas relacionais normalizadas com **PostgreSQL Row-Level Security (RLS)** e **object storage S3-compatível**.

Benefícios imediatos: menor custo de infraestrutura na Hetzner, transacções ACID nativas, depuração simples, rollback atómico e escalabilidade horizontal segura até **1 000+ empresas** antes de exigir separação física de serviços.

## Avaliação dos 20 Domínios Lógicos

| # | Domínio | Reutilizar | Corrigir | Novo | Persistência | APIs / Interfaces | Ordem |
|---|---|---|---|---|---|---|---|
| 01 | Gestão de empresas | `companyRoutes`, `sectorPackService` | Onboarding fiscal | Wizard 4 passos | `companies` (FKs/RLS) | `/api/v1/companies/*` | AE-10 |
| 02 | Gestão de utilizadores | `authRoutes` (`scryptSync`) | Refresh token/MFA | Sessões revogáveis | `users`, `sessions` | `/api/v1/auth/*` | AE-08 |
| 03 | Catálogo de funcionários | `rolepack` (500 únicos) | `AP.NONE` padrão | `custom_rolepacks` | `custom_roles` | `/api/v1/catalog/*` | AE-02/10 |
| 04 | Gestão de competências | `rolePlaybookService`, `evaluation-sdk` | 19→500 overrides | Rubrica 0–100 DB | `evaluations` | `/api/v1/evaluations/*` | AE-02/11 |
| 05 | Memória e conhecimento | `documentParserService`, `knowledge_sources` | Busca lexical | `MemoryService` + pgvector | `memories`, `doc_chunks` | `/api/v1/memory/*` | AE-02 |
| 06 | Orquestração multiagente | `Orchestrator.ts` | Sem delegação | `DelegationEngine`, DAG | `workflows`, `subtasks` | `/api/v1/workflows/*` | AE-03 |
| 07 | Gestão de tarefas | `TaskStateMachine`, `employeeRoutes` | Progresso em RAM | `parentTaskId`, checkpoints | `tasks` (normalizada) | `/api/v1/tasks/*` | AE-05 |
| 08 | Execução de ferramentas | `tool-sdk`, `ConnectorRegistry` | Env global | `CredentialVault` AES-256 | `tenant_credentials` | `/api/v1/connectors/*` | AE-04/09 |
| 09 | Gestão documental | `documentExportService`, `chartBuilder` | Falta PPTX | Export PPTX + S3 | `documents` + S3 | `/api/v1/documents/*` | AE-05 |
| 10 | Comunicação | `taskDeliveryService`, WhatsApp webhook | Inbound e-mail/TTS | Thread inbox | `messages`, `threads` | `/api/v1/webhooks/*` | AE-04/10 |
| 11 | Integrações | Adapters Gmail/ExpressPay/Stripe | Mocks/stubs | M365, Google, Primavera, ERP | `integrations` | `/api/v1/integrations/*` | AE-09 |
| 12 | Segurança e permissões | `TenantIsolationGuard`, `PromptSanitizer` | **Fail-open `PolicyEngine`** | L0–L5 + limites AOA + kill-switch | `policies`, `limits` | `/api/v1/policies/*` | **AE-08 (1.º)** |
| 13 | Aprovações | `ApprovalGateway` (SHA-256) | **RAM Map** | Persistência + two-person rule | `approvals` (normalizada) | `/api/v1/approvals/*` | **AE-08 (1.º)** |
| 14 | Auditoria | `structuredLogger`, `audit_events` | Sem hash-chain | Append-only + prevHash | `audit_log` | `/api/v1/audit/*` | **AE-08 (1.º)** |
| 15 | Custos e consumo | `ModelGateway`, `growthRoutes` ROI | Custo blended + câmbio 920 fixo | Ledger input/output/modelo | `cost_ledger`, `fx_rates` | `/api/v1/analytics/roi` | AE-07 |
| 16 | Gestão comercial | `marketplace-billing`, `whitelabel` | Sem checkout live | Checkout ExpressPay/Stripe | `subscriptions`, `invoices` | `/api/v1/billing/*` | AE-09/10 |
| 17 | Avaliação de desempenho | `task_feedback` | Sem scorecard | Scorecard individual & planos | `scorecards` | `/api/v1/analytics/employees` | AE-07 |
| 18 | Inteligência empresarial | `feasibilityStudyService`, `fiscalValidation` | Daily briefing estático | Tesouraria 90d + anomalias | `briefings`, `anomalies` | `/api/v1/bi/*` | AE-06 |
| 19 | Monitorização | `/api/v1/health`, JSON logs | Sem alertas | Métricas Prometheus/uptime | Time-series externo | `/metrics` (interno) | AE-12 |
| 20 | Recuperação e continuidade | `backup-postgres.sh`, `IdempotencyManager` | `QueueManager` RAM | Worker separado + restore drill | `job_queue`, off-site S3 | Worker CLI | AE-05/12 |

## 8 Diagramas Mermaid Obrigatórios

### 1. Arquitectura Actual
```mermaid
flowchart LR
  Web["Next.js 15"] --> API["Express API + Scheduler In-Process"]
  API --> RAM["Map RAM: Approvals / Queue"]
  API --> PG["PostgreSQL 16 (JSONB unico)"]
  API --> LLM["ModelGateway (Gemini)"]
```

### 2. Arquitectura Proposta
```mermaid
flowchart TB
  Client["Web / PWA / WhatsApp"] --> Proxy["Caddy / Coolify TLS"]
  Proxy --> Web["Next.js 15 Web/PWA"]
  Proxy --> API["Express API (Stateless)"]
  API --> Sec["PolicyEngine Fail-Closed + L0-L5 + KillSwitch"]
  API --> PG[("PostgreSQL 16 + RLS + pgvector + Job Queue")]
  API --> S3[("Object Storage S3-compatível")]
  Worker["Durable Worker (SKIP LOCKED)"] --> PG
  Worker --> S3
  Worker --> Vault["CredentialVault AES-256-GCM"]
  Worker --> MG["ModelGateway (Preços por Modelo)"]
  Worker --> Ext["M365 / Google / WhatsApp / ERP / Bancos"]
```

### 3. Fluxo de Execução de uma Tarefa
```mermaid
sequenceDiagram
  participant U as Utilizador
  participant A as API
  participant S as PolicyEngine (Fail-Closed)
  participant Q as Fila PostgreSQL
  participant W as Worker
  participant M as ModelGateway
  U->>A: Pedido + anexos + idempotencyKey
  A->>S: Validar RBAC, L0-L5, kill-switch e limites AOA
  alt Exige HITL ou fora do limite
    S-->>A: PENDING_APPROVAL (persistido + SHA-256)
    A-->>U: Aguardando aprovacao humana
  else Autorizado
    A->>Q: Enfileirar job duravel (idempotente)
    W->>Q: Claim com SKIP LOCKED
    W->>M: Executar com memoria + RAG + fontes
    M-->>W: Resposta + tokens input/output reais
    W->>Q: Gravar resultado, custo AOA e audit hash-chain
    W-->>U: Notificacao + entrega PDF/DOCX/XLSX/PPTX
  end
```

### 4. Colaboração entre Funcionários (Multiagente)
```mermaid
flowchart TD
  DG["Director-Geral Digital (M10)"] -->|"Decompoe meta (maxDepth<=3)"| T1["Contabilista"]
  DG -->|"Paralelo"| T2["Consultor Fiscal"]
  T1 --> R["Revisor Independente / Auditor (M14)"]
  T2 --> R
  R -->|"Divergencia > limiar"| C["Registo de Conflito -> HITL (M15)"]
  R -->|"Sem conflito"| DG
  DG --> Out["Relatorio Consolidado Auditado"]
```

### 5. Fluxo de Aprovação (HITL Persistente)
```mermaid
stateDiagram-v2
  [*] --> Avaliado: PolicyEngine Fail-Closed
  Avaliado --> Executado: Permitido (L3/L4 + dentro limite AOA)
  Avaliado --> PendenteHITL: R4/R5 / Politica desconhecida / > Limite AOA
  PendenteHITL --> Aprovado: Humano distinto (decidedBy != requestedBy)
  PendenteHITL --> Rejeitado: Decisao humana auditada
  PendenteHITL --> Expirado: TTL excedido
  Aprovado --> ValidacaoSnapshot: Confere SHA-256 do payload
  ValidacaoSnapshot --> Executado: Hash intacto
  ValidacaoSnapshot --> Bloqueado: APPROVED_SNAPSHOT_MISMATCH
```

### 6. Fluxo de Memória e Conhecimento
```mermaid
flowchart LR
  Input["Conversa / Doc / Correccao"] --> Scope["Etiqueta: tenantId + scope (Empresa/Dept/Cliente/Projecto)"]
  Scope --> Gate{"Correccao exige aprovacao?"}
  Gate -->|"Sim"| Human["Aprovacao Humana (M02)"]
  Human --> Store[("PostgreSQL + pgvector (RLS)")]
  Gate -->|"Nao"| Store
  Store --> Recall["Recuperacao Hibrida (Lexical + Vectorial) filtrada por tenantId"]
  Recall --> Prompt["ContextBuilder (com citacao [DOC#pag])"]
```

### 7. Integrações Externas (Seguras por Tenant)
```mermaid
flowchart LR
  Worker["Durable Worker"] --> Gate["ToolGate + Limites AOA"]
  Gate --> Vault["CredentialVault AES-256-GCM (per-tenant)"]
  Vault --> G["Google Workspace (OAuth2)"]
  Vault --> M["Microsoft 365 (Graph PKCE)"]
  Vault --> W["WhatsApp Business Cloud (HMAC)"]
  Vault --> ERP["Primavera / SAF-T AO / KwanzaControl"]
  Vault --> Pay["ExpressPay / Stripe (Webhook Constant-Time)"]
```

### 8. Recuperação após Falha (Idempotência & Retry)
```mermaid
flowchart TD
  Start["Job CLAIMED (lease 60s)"] --> Exec["Executar passo N"]
  Exec -->|"Crash / Timeout"| Lease["Lease expira"]
  Lease --> Retry{"Tentativas < max?"}
  Retry -->|"Sim"| Backoff["Backoff exponencial + retoma do ultimo checkpoint"]
  Backoff --> Start
  Retry -->|"Nao"| DLQ["Dead-Letter Queue + Alerta ADMIN"]
  Exec -->|"Sucesso"| Commit["Persistir checkpoint + audit event (idempotente)"]
```
