# Arquitectura Actual (Baseada Exclusivamente no Código Verificado)

- **Commit de referência:** `34caf51a15774912ecca302105c2ceb23dc4ac23`

## Diagrama da Arquitectura Actual

```mermaid
flowchart LR
  User["Utilizador (Browser)"] -->|"HTTPS"| Web["apps/web (Next.js 15 :3001)"]
  User -->|"HTTPS app.* -> api.*"| API["apps/api (Express :4000)"]
  Web -->|"REST + Bearer JWT (getApiBaseUrl)"| API
  API --> Auth["authRoutes + tokenService (scryptSync/HMAC)"]
  API --> Ctx["employeeContextBuilder (RAG lexical + SOP)"]
  API --> Play["rolePlaybookService (44 depts / 19 overrides)"]
  API --> Cat["packages/rolepack (500 RolePacks)"]
  API --> Pol["packages/policies (PolicyEngine / TenantGuard)"]
  API --> App["packages/approvals (ApprovalGateway - Map RAM)"]
  API --> Tool["packages/tool-sdk (19 registados / 18 ext. sem auth)"]
  API --> Doc["documentExportService (PDF/DOCX/XLSX/TXT)"]
  API --> Sch["routineSchedulerService (setInterval in-process)"]
  API --> MG["ModelGateway (Gemini 30s timeout -> OpenAI -> Claude)"]
  API --> DB["DatabaseDriver (PostgreSQL 16 platform_records JSONB)"]
  MG -->|"HTTPS"| Gemini["Google Gemini API"]
  Doc -->|"Download/Inline"| User
```

## Observações Factuais Críticas
1. **Resolução de API em runtime:** `apps/web/lib/apiClient.ts` (PR #5) resolve `app.<domínio>` → `<protocol>//api.<domínio>` sem depender de variáveis de build.
2. **Estado em memória volátil:** `ApprovalGateway` (`pendingApprovals: Map`) e `QueueManager` (`mainQueue/dlq: []`) não partilham estado com PostgreSQL.
3. **Persistência JSONB única:** Todas as 28 tabelas lógicas vivem em `platform_records(table_name, id, data_json, created_at, updated_at)`.
4. **Sem Redis em produção:** `RedisQueueProvider.ts` existe no código, mas `docker-compose.prod.yml` contém apenas `postgres`, `api`, `web` e `caddy` (perfil opcional).
