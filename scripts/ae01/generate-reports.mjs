import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';

const ROOT = process.cwd();
const AE01_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01');
fs.mkdirSync(AE01_DIR, { recursive: true });

const inv = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'INVENTARIO_FUNCIONARIOS.json'), 'utf8'));
const mat = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'MATRIZ_60_MELHORIAS.json'), 'utf8'));
const scn = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'CENARIOS_3500_FUNCIONARIOS.json'), 'utf8'));
const p15 = JSON.parse(fs.readFileSync(path.join(AE01_DIR, 'CASOS_15_PRIORITARIOS_ANGOLA.json'), 'utf8'));
const testResPath = path.join(AE01_DIR, 'RESULTADOS_TESTES.json');
const testRes = fs.existsSync(testResPath) ? JSON.parse(fs.readFileSync(testResPath, 'utf8')) : null;
const vpPath = path.join(AE01_DIR, 'VIEWPORT_AUDIT_NOTE.json');
const vpNote = fs.existsSync(vpPath) ? JSON.parse(fs.readFileSync(vpPath, 'utf8')) : null;

const COMMIT = inv.metadata.commit_referencia;
const SHORT = COMMIT.slice(0, 7);
const TODAY = new Date().toISOString().slice(0, 10);

function writeDoc(name, content) {
  fs.writeFileSync(path.join(AE01_DIR, name), content.trim() + '\n', 'utf8');
}

const matStatusTable = [
  '| Estado Oficial | Quantidade | % |',
  '|---|---:|---:|',
  ...Object.entries(mat.resumo_estados).map(([k, v]) => `| \`${k}\` | ${v} | ${((v / 60) * 100).toFixed(1)}% |`),
  '| **TOTAL** | **60** | **100,0%** |'
].join('\n');

// 01. RELATORIO_EXECUTIVO.md
writeDoc('01_RELATORIO_EXECUTIVO.md', `
# Relatório Executivo — Auditoria Integral AE-01

- **Projecto:** AI Employees Platform (\`victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES\`)
- **Commit de referência inicial:** \`${COMMIT}\`
- **Branch de auditoria:** \`audit/ae-01-integral-audit-60-improvements\`
- **Data:** \`${TODAY}\`
- **Idioma / Mercado principal:** Português de Portugal (PT-PT) / Angola (referência monetária: \`1 250 000,00 Kz\`)

## Síntese Executiva

A auditoria integral AE-01 confirmou que a plataforma possui uma base operacional real e funcional: monorepo TypeScript com **Next.js 15**, **Express**, **PostgreSQL 16** (implantado via Hetzner Cloud + Coolify v4.7.13), integração viva com **Google Gemini**, geração real de documentos binários (**PDF, DOCX, XLSX e TXT**), autenticação multi-utilizador com \`scryptSync\`/\`timingSafeEqual\` e validação de integridade do catálogo canónico.

Contudo, **código existente e smoke tests estruturais não equivalem a prontidão plena para produção empresarial nem certificação profissional dos 500 funcionários**. Foram identificados **4 riscos críticos (P0)** e **4 riscos elevados (P1)** que recomendam um reforço preparatório de segurança e durabilidade (AE-01.1 ou antecipação de \`M41\`, \`M42\`, \`M43\`, \`M45\` e \`M48\` do AE-08) antes de escalar autonomia ou comercialização em larga escala.

## Números Reconciliados

| Dimensão | Resultado Verificado |
|---|---|
| Funcionários no catálogo canónico | **${inv.resumo.total_encontrado}** (${inv.resumo.total_ids_unicos} IDs e ${inv.resumo.total_role_keys_unicos} \`role_key\`s únicos, **0 duplicados**, ${inv.resumo.total_departamentos} departamentos) |
| Overrides individuais em \`rolePlaybookService.ts\` | **${inv.resumo.total_com_override_individual_playbook} / 500** (restantes herdam ${inv.resumo.total_assinaturas_template_distintas} assinaturas departamentais) |
| Políticas de aprovação (\`HITL\` vs \`AP.NONE\`) | **${inv.resumo.total_com_hitl_obrigatorio}** com \`AP.HUMAN_REQUIRED\` / **${inv.resumo.total_com_ap_none}** com \`AP.NONE\` |
| Conectores externos autenticados em produção | **0 / 18 externos** (apenas \`T.DOCS.GENERATOR\` interno está activo com \`hasAuth: true\`) |
| Cenários profissionais preparados (AE-01) | **${scn.contagem_estados.cenarios_preparados}** (500 × 7 tipos; **0** executados com IA real no AE-01 por ausência de orçamento) |
| Casos empresariais prioritários de Angola | **${p15.casos.length}** (mapeados para funções exactas, com cálculos determinísticos de referência) |
| Funcionários aprovados profissionalmente (0–100) | **${inv.resumo.total_aprovados_profissionalmente_0_100} / 500** (**500** \`NAO_AVALIADO\`) |
| Matriz Oficial das 60 Melhorias (M01–M60) | **60 / 60** reconciliadas (ver tabela abaixo) |

## Distribuição das 60 Melhorias (M01–M60)

${matStatusTable}

## Decisão de Prontidão (Resumo)

- **Desenvolvimento:** \`APROVADO\`
- **Testes internos:** \`APROVADO\`
- **Homologação:** \`APROVADO_COM_RESTRICOES\`
- **Piloto com clientes:** \`APROVADO_COM_RESTRICOES\`
- **Produção (plena):** \`BLOQUEADO\`
- **Comercialização:** \`BLOQUEADO\`

## Recomendação Objectiva

**Executar um micro-ciclo AE-01.1 (hardening crítico)** antes de abrir autonomia funcional nos prompts AE-02 a AE-10:
1. Tornar \`PolicyEngine.evaluatePolicy()\` estritamente **fail-closed** para políticas desconhecidas (\`RSK-01\`).
2. Persistir \`ApprovalGateway\` directamente em PostgreSQL (\`RSK-02\`) com dupla aprovação \`decidedBy !== requestedBy\`.
3. Implementar kill-switch global por tenant (\`RSK-04\`) e limites financeiros configuráveis em **AOA**.
4. Fazer o Redeploy do PR #6 (\`34caf51\`) no Coolify para eliminar o \`TypeError\` intermitente em \`Conversas\` em produção.
`);

// Copy as RELATORIO_EXECUTIVO.md as well (exact filename required by Section 23)
writeDoc('RELATORIO_EXECUTIVO.md', fs.readFileSync(path.join(AE01_DIR, '01_RELATORIO_EXECUTIVO.md'), 'utf8'));
fs.unlinkSync(path.join(AE01_DIR, '01_RELATORIO_EXECUTIVO.md'));

// 02. AUDITORIA_TECNICA.md
writeDoc('AUDITORIA_TECNICA.md', `
# Auditoria Técnica Integral — Inventário de Componentes

- **Commit de referência:** \`${COMMIT}\`
- **Ambiente auditado:** Repositório local + evidências verificadas de produção (\`2970adc\`)

## Tabela Completa de Componentes (9 Atributos Obrigatórios)

| Nome | Finalidade | Localização | Estado Actual | Dependências | Problemas Encontrados | Riscos | Recomendação | Prioridade |
|---|---|---|---|---|---|---|---|---|
| **Monorepo npm workspaces** | Orquestrar apps e pacotes partilhados | \`package.json\` | Operacional (\`Node >=22\`, \`TS 5.9.3\`) | npm 10+, \`package-lock.json\` | \`build:web\` local afectado por sincronização OneDrive em \`node_modules/next\` | Falso negativo local | Manter CI Ubuntu como gate canónico de \`build:web\` | P3 |
| **Frontend Web (\`@ai-employee/web\`)** | Interface SaaS multi-módulo PT-PT | \`apps/web/\` | Operacional (\`Next.js 15.5.31\`, \`React 18.2\`, \`lucide-react\`, \`eslint 9\`) | API Express, \`@ai-employee/shared\`, \`@ai-employee/rolepack\` | PR #6 ainda pendente de Redeploy em produção; sem manifest PWA; telas estáticas em alguns módulos (\`daily_briefing\`, organograma) | Inconsistência UX e percepção de dados reais vs estáticos | Substituir métricas estáticas por API real; melhorar mobile \`360×800\` | P2 |
| **Backend API (\`@ai-employee/api\`)** | REST API multiempresa e orquestração | \`apps/api/src/\` | Operacional (\`Express 4.19.2\`, \`cors\`, \`qs 6.16\`) | PostgreSQL / SQLite, \`ModelGateway\`, pacotes internos | Rotas densas (\`employeeRoutes.ts\`); agendador roda em processo | Duplicação de rotinas se escalar réplicas | Extrair distributed lease e worker dedicado | P1 |
| **Motor de Catálogo (\`@ai-employee/rolepack\`)** | 500 RolePacks canónicos | \`packages/rolepack/\` | Operacional (500 únicos, 44 dept.) | \`@ai-employee/shared\` | 400 papéis com \`AP.NONE\`; templates partilhados | Execução excessivamente autónoma ou genérica | Diferenciar instruções individuais e endurecer \`AP.NONE\` | P1 |
| **Runtime & ModelGateway (\`@ai-employee/runtime\`)** | LLM Gateway, filas, engines legadas | \`packages/runtime/\` | Operacional (Gemini live com timeout 30s) | \`GEMINI_API_KEY\` / OpenAI / Anthropic | Custo blended único sem input/output; \`QueueManager\` em memória | Custos imprecisos e perda de jobs no restart | Preços por modelo/direcção + fila PostgreSQL \`SKIP LOCKED\` | P1 |
| **Motor de Políticas (\`@ai-employee/policies\`)** | Avaliação de risco, isolamento, sanitização | \`packages/policies/\` | Parcial (falha fail-open detectada) | \`@ai-employee/shared\` | Política desconhecida cai em \`POL_DEFAULT_ALLOW\`; limite fixo EUR 1 000 | **Autorização indevida (P0)** | Converter para fail-closed imediato e tectos em AOA | **P0** |
| **Gateway de Aprovações (\`@ai-employee/approvals\`)** | Controlo HITL com snapshot SHA-256 | \`packages/approvals/\` | Parcial (RAM volátil) | \`@ai-employee/policies\` | \`pendingApprovals\` em \`Map\` em memória RAM | **Perda de aprovações no restart (P0)** | Persistir directamente em PostgreSQL | **P0** |
| **Motor de Permissões (\`@ai-employee/permissions\`)** | Verificação de permissões de RolePack | \`packages/permissions/\` | Operacional local | \`@ai-employee/shared\` | Não cobre matriz dinâmica L0–L5 por tenant | Escopo pouco granular | Expandir para RBAC + autonomia L0–L5 no servidor | P1 |
| **SDK de Ferramentas (\`@ai-employee/tool-sdk\`)** | Registo de conectores (19 entradas) | \`packages/tool-sdk/\` | Parcial (0/18 externos com auth) | \`process.env\` global | Sem cofre OAuth per-tenant; mocks presentes | Impossibilita ligações multiempresa reais | Implementar CredentialVault AES-256-GCM por tenant | P1 |
| **Billing & Marketplace (\`@ai-employee/marketplace-billing\`)** | Planos, quotas, pagamentos ExpressPay/Stripe | \`packages/marketplace-billing/\` | Parcial (testado localmente) | Credenciais live EMIS/Stripe | Webhooks sem credenciais reais em produção | Monetização não automatizada | Activar sandbox/live ExpressPay e Stripe | P1 |
| **SDK de Avaliação (\`@ai-employee/evaluation-sdk\`)** | Blocking gates e runner base | \`packages/evaluation-sdk/\` | Parcial | Node test runner | Não persiste certificações 0–100 | Falta evidência contínua de qualidade | Integrar rubrica AE-01 (3 500 cenários) | P2 |
| **Base de Dados (\`DatabaseDriver\`)** | Persistência PostgreSQL 16 / SQLite WAL | \`packages/shared/src/db/dbDriver.ts\` | Operacional (28 tabelas lógicas) | \`pg\` (dinâmico) ou \`node:sqlite\` | Tudo numa única tabela JSONB \`platform_records\` sem RLS/FKs | **Escalabilidade e defesa em profundidade (P0)** | Normalizar tabelas críticas + RLS PostgreSQL | **P0** |
| **Exportação Documental** | PDF, DOCX, XLSX, TXT reais + gráficos | \`apps/api/src/services/documentExportService.ts\` | Operacional local e PDF em prod | \`node:zlib\`, \`chartBuilderService.ts\` | Sem exportador PowerPoint (\`.pptx\`); sem object storage S3 | Ficheiros binários em trânsito / falta PPTX | Adicionar PPTX e storage S3-compatível | P2 |
| **Autenticação & RBAC** | Registo, login, convites, \`scryptSync\` | \`apps/api/src/routes/authRoutes.ts\` | Operacional (validado em prod) | \`AUTH_SECRET\`, \`JWT_SECRET\` | Sem refresh token rotativo curto nem MFA | Maior exposição em tokens comprometidos | Adicionar refresh tokens + opção 2FA | P2 |
| **Agendador de Rotinas** | Tarefas periódicas persistidas | \`apps/api/src/services/routineSchedulerService.ts\` | Operacional (0 rotinas activas em prod) | \`DatabaseDriver\`, \`ModelGateway\` | Executa \`setInterval\` em-processo | Duplicação com >1 réplica API | Lock distribuído PostgreSQL | P1 |
| **Infraestrutura Hetzner/Coolify** | Alojamento Docker Compose + TLS | \`docker-compose.prod.yml\`, \`deploy/hetzner/\` | Em execução (\`2970adc\`) | Hetzner CX23, Coolify v4.7.13 | Redeploy manual; backup cron não verificado no servidor | Risco operacional de perda de dados | Activar auto-deploy CI + testar restore backup | P1 |
| **Monitorização & Logs** | Logs estruturados JSON + \`/health\` | \`apps/api/src/middleware/structuredLogger.ts\` | Operacional básico | Sem stack externa (Prometheus/Sentry) | Sem alertas automáticos de erro/downtime | Detecção lenta de falhas | Ligar alertas uptime + Sentry/Grafana | P2 |
| **GitHub Actions CI/CD** | 8 workflows (CI, evidência, piloto) | \`.github/workflows/\` | Operacional (CI verde nos PRs #3–#6) | GitHub Runners Ubuntu 22.x | Sem deploy automático pós-CI para Coolify | Drift entre \`master\` e produção | Configurar workflow de deploy com webhook seguro | P2 |
`);

// 03. AUDITORIA_FUNCIONAL.md
writeDoc('AUDITORIA_FUNCIONAL.md', `
# Auditoria Funcional — O que Opera Realmente vs Visual/Parcial

- **Commit auditado:** \`${COMMIT}\`

## Classificação Funcional Honesta por Área

| Módulo / Área | Estado Real | O que Funciona de Verdade | O que Ainda Não Está Completo |
|---|---|---|---|
| Autenticação & Multi-Empresa | **Operacional** | Registo, login, \`scryptSync\`, sessões \`ADMIN/APPROVER/OPERATOR/AUDITOR\`, isolamento por \`tenant_id\` | MFA, refresh token rotativo, RLS no PostgreSQL |
| Pack Angola & Demo 60s | **Operacional** | Carga de 5/5 normas Angola/CPLP e geração de 3 entregas Gemini reais (verificado em prod \`2970adc\`) | Onboarding fiscal inteligente (regime geral vs simplificado) |
| Conversas (Chatbox) | **Operacional c/ bugs menores** | Chat Gemini real, upload anexos, histórico PostgreSQL, botões Voz/Vídeo/Telefone | PR #6 (fix \`.configured\` e largura \`<textarea>\`) ainda aguarda Redeploy em prod |
| Estúdio de Documentos | **Parcial (Forte)** | Pré-visualização A4, PDF binário paginado em prod, DOCX/XLSX/TXT reais com selo SHA-256 | Sem PowerPoint (\`.pptx\`); toolbar modal ligeiramente cortada a \`1280×800\` |
| Motores Determinísticos | **Operacional** | EVEF (VAL/TIR/DSCR), Fiscal AGT/INSS, Engenharia BOQ/CPU/Gantt | Integrados a 266/500 funções; falta cobertura para outras áreas reguladas |
| Biblioteca de Conhecimento (RAG) | **Parcial** | Upload PDF/DOCX/XLSX/TXT/CSV e pesquisa lexical por tenant | Sem pesquisa vectorial/semântica nem currículo de formação |
| Central de Rotinas Agendadas | **Parcial** | CRUD e execução persistidos em PostgreSQL (\`GET /api/v1/routines\` 200) | Sem lock distribuído para múltiplas réplicas |
| Dashboard de Custos e ROI | **Operacional c/ ressalva** | Lê tarefas/tokens reais do PostgreSQL em produção | Fórmula heurística exclui assinatura e revisão humana (produz múltiplos irreais como \`7234x\`) |
| Daily Briefing / Organograma | **APENAS_INTERFACE** | Layout visual polido | Dados maioritariamente estáticos/sem backend dedicado |
| Multiagente / Delegação | **NAO_IMPLEMENTADO** | Apenas lista textual \`handoffRoles\` no prompt | Sem delegação automática, DAG, salas de reunião ou revisão cruzada |
| Integrações Externas (ERP/Bancos) | **NAO_IMPLEMENTADO / SIMULADO** | Adapters de pagamento locais e webhook WhatsApp pronto | 0/18 conectores externos autenticados em produção |
| Facturação SaaS Live | **Parcial** | Verificação criptográfica de webhooks testada localmente | Sem credenciais live ExpressPay/Stripe activas |
| App Móvel / PWA | **NAO_IMPLEMENTADO** | Web Next.js apenas | Sem manifest PWA, push notifications ou layout optimizado \`360×800\` |
`);

// 04. ARQUITECTURA_ACTUAL.md
writeDoc('ARQUITECTURA_ACTUAL.md', `
# Arquitectura Actual (Baseada Exclusivamente no Código Verificado)

- **Commit de referência:** \`${COMMIT}\`

## Diagrama da Arquitectura Actual

\`\`\`mermaid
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
\`\`\`

## Observações Factuais Críticas
1. **Resolução de API em runtime:** \`apps/web/lib/apiClient.ts\` (PR #5) resolve \`app.<domínio>\` → \`<protocol>//api.<domínio>\` sem depender de variáveis de build.
2. **Estado em memória volátil:** \`ApprovalGateway\` (\`pendingApprovals: Map\`) e \`QueueManager\` (\`mainQueue/dlq: []\`) não partilham estado com PostgreSQL.
3. **Persistência JSONB única:** Todas as 28 tabelas lógicas vivem em \`platform_records(table_name, id, data_json, created_at, updated_at)\`.
4. **Sem Redis em produção:** \`RedisQueueProvider.ts\` existe no código, mas \`docker-compose.prod.yml\` contém apenas \`postgres\`, \`api\`, \`web\` e \`caddy\` (perfil opcional).
`);

// 05. ARQUITECTURA_PROPOSTA.md (20 domains + 8 Mermaid diagrams)
writeDoc('ARQUITECTURA_PROPOSTA.md', `
# Arquitectura Proposta (Evolução Modular — AE-02 a AE-12)

## Justificação Arquitectural: Monólito Modular + Worker Durável (Sem Microsserviços Prematuros)

Com base na auditoria, **não se recomenda migrar para microsserviços**. A equipa e o estágio operacional beneficiam dramaticamente de manter um **monólito modular TypeScript** (Next.js + Express + **Worker separado** a ler fila PostgreSQL \`SKIP LOCKED\`) com fronteiras de domínio claras, migração gradual de \`platform_records\` para tabelas relacionais normalizadas com **PostgreSQL Row-Level Security (RLS)** e **object storage S3-compatível**.

Benefícios imediatos: menor custo de infraestrutura na Hetzner, transacções ACID nativas, depuração simples, rollback atómico e escalabilidade horizontal segura até **1 000+ empresas** antes de exigir separação física de serviços.

## Avaliação dos 20 Domínios Lógicos

| # | Domínio | Reutilizar | Corrigir | Novo | Persistência | APIs / Interfaces | Ordem |
|---|---|---|---|---|---|---|---|
| 01 | Gestão de empresas | \`companyRoutes\`, \`sectorPackService\` | Onboarding fiscal | Wizard 4 passos | \`companies\` (FKs/RLS) | \`/api/v1/companies/*\` | AE-10 |
| 02 | Gestão de utilizadores | \`authRoutes\` (\`scryptSync\`) | Refresh token/MFA | Sessões revogáveis | \`users\`, \`sessions\` | \`/api/v1/auth/*\` | AE-08 |
| 03 | Catálogo de funcionários | \`rolepack\` (500 únicos) | \`AP.NONE\` padrão | \`custom_rolepacks\` | \`custom_roles\` | \`/api/v1/catalog/*\` | AE-02/10 |
| 04 | Gestão de competências | \`rolePlaybookService\`, \`evaluation-sdk\` | 19→500 overrides | Rubrica 0–100 DB | \`evaluations\` | \`/api/v1/evaluations/*\` | AE-02/11 |
| 05 | Memória e conhecimento | \`documentParserService\`, \`knowledge_sources\` | Busca lexical | \`MemoryService\` + pgvector | \`memories\`, \`doc_chunks\` | \`/api/v1/memory/*\` | AE-02 |
| 06 | Orquestração multiagente | \`Orchestrator.ts\` | Sem delegação | \`DelegationEngine\`, DAG | \`workflows\`, \`subtasks\` | \`/api/v1/workflows/*\` | AE-03 |
| 07 | Gestão de tarefas | \`TaskStateMachine\`, \`employeeRoutes\` | Progresso em RAM | \`parentTaskId\`, checkpoints | \`tasks\` (normalizada) | \`/api/v1/tasks/*\` | AE-05 |
| 08 | Execução de ferramentas | \`tool-sdk\`, \`ConnectorRegistry\` | Env global | \`CredentialVault\` AES-256 | \`tenant_credentials\` | \`/api/v1/connectors/*\` | AE-04/09 |
| 09 | Gestão documental | \`documentExportService\`, \`chartBuilder\` | Falta PPTX | Export PPTX + S3 | \`documents\` + S3 | \`/api/v1/documents/*\` | AE-05 |
| 10 | Comunicação | \`taskDeliveryService\`, WhatsApp webhook | Inbound e-mail/TTS | Thread inbox | \`messages\`, \`threads\` | \`/api/v1/webhooks/*\` | AE-04/10 |
| 11 | Integrações | Adapters Gmail/ExpressPay/Stripe | Mocks/stubs | M365, Google, Primavera, ERP | \`integrations\` | \`/api/v1/integrations/*\` | AE-09 |
| 12 | Segurança e permissões | \`TenantIsolationGuard\`, \`PromptSanitizer\` | **Fail-open \`PolicyEngine\`** | L0–L5 + limites AOA + kill-switch | \`policies\`, \`limits\` | \`/api/v1/policies/*\` | **AE-08 (1.º)** |
| 13 | Aprovações | \`ApprovalGateway\` (SHA-256) | **RAM Map** | Persistência + two-person rule | \`approvals\` (normalizada) | \`/api/v1/approvals/*\` | **AE-08 (1.º)** |
| 14 | Auditoria | \`structuredLogger\`, \`audit_events\` | Sem hash-chain | Append-only + prevHash | \`audit_log\` | \`/api/v1/audit/*\` | **AE-08 (1.º)** |
| 15 | Custos e consumo | \`ModelGateway\`, \`growthRoutes\` ROI | Custo blended + câmbio 920 fixo | Ledger input/output/modelo | \`cost_ledger\`, \`fx_rates\` | \`/api/v1/analytics/roi\` | AE-07 |
| 16 | Gestão comercial | \`marketplace-billing\`, \`whitelabel\` | Sem checkout live | Checkout ExpressPay/Stripe | \`subscriptions\`, \`invoices\` | \`/api/v1/billing/*\` | AE-09/10 |
| 17 | Avaliação de desempenho | \`task_feedback\` | Sem scorecard | Scorecard individual & planos | \`scorecards\` | \`/api/v1/analytics/employees\` | AE-07 |
| 18 | Inteligência empresarial | \`feasibilityStudyService\`, \`fiscalValidation\` | Daily briefing estático | Tesouraria 90d + anomalias | \`briefings\`, \`anomalies\` | \`/api/v1/bi/*\` | AE-06 |
| 19 | Monitorização | \`/api/v1/health\`, JSON logs | Sem alertas | Métricas Prometheus/uptime | Time-series externo | \`/metrics\` (interno) | AE-12 |
| 20 | Recuperação e continuidade | \`backup-postgres.sh\`, \`IdempotencyManager\` | \`QueueManager\` RAM | Worker separado + restore drill | \`job_queue\`, off-site S3 | Worker CLI | AE-05/12 |

## 8 Diagramas Mermaid Obrigatórios

### 1. Arquitectura Actual
\`\`\`mermaid
flowchart LR
  Web["Next.js 15"] --> API["Express API + Scheduler In-Process"]
  API --> RAM["Map RAM: Approvals / Queue"]
  API --> PG["PostgreSQL 16 (JSONB unico)"]
  API --> LLM["ModelGateway (Gemini)"]
\`\`\`

### 2. Arquitectura Proposta
\`\`\`mermaid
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
\`\`\`

### 3. Fluxo de Execução de uma Tarefa
\`\`\`mermaid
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
\`\`\`

### 4. Colaboração entre Funcionários (Multiagente)
\`\`\`mermaid
flowchart TD
  DG["Director-Geral Digital (M10)"] -->|"Decompoe meta (maxDepth<=3)"| T1["Contabilista"]
  DG -->|"Paralelo"| T2["Consultor Fiscal"]
  T1 --> R["Revisor Independente / Auditor (M14)"]
  T2 --> R
  R -->|"Divergencia > limiar"| C["Registo de Conflito -> HITL (M15)"]
  R -->|"Sem conflito"| DG
  DG --> Out["Relatorio Consolidado Auditado"]
\`\`\`

### 5. Fluxo de Aprovação (HITL Persistente)
\`\`\`mermaid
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
\`\`\`

### 6. Fluxo de Memória e Conhecimento
\`\`\`mermaid
flowchart LR
  Input["Conversa / Doc / Correccao"] --> Scope["Etiqueta: tenantId + scope (Empresa/Dept/Cliente/Projecto)"]
  Scope --> Gate{"Correccao exige aprovacao?"}
  Gate -->|"Sim"| Human["Aprovacao Humana (M02)"]
  Human --> Store[("PostgreSQL + pgvector (RLS)")]
  Gate -->|"Nao"| Store
  Store --> Recall["Recuperacao Hibrida (Lexical + Vectorial) filtrada por tenantId"]
  Recall --> Prompt["ContextBuilder (com citacao [DOC#pag])"]
\`\`\`

### 7. Integrações Externas (Seguras por Tenant)
\`\`\`mermaid
flowchart LR
  Worker["Durable Worker"] --> Gate["ToolGate + Limites AOA"]
  Gate --> Vault["CredentialVault AES-256-GCM (per-tenant)"]
  Vault --> G["Google Workspace (OAuth2)"]
  Vault --> M["Microsoft 365 (Graph PKCE)"]
  Vault --> W["WhatsApp Business Cloud (HMAC)"]
  Vault --> ERP["Primavera / SAF-T AO / KwanzaControl"]
  Vault --> Pay["ExpressPay / Stripe (Webhook Constant-Time)"]
\`\`\`

### 8. Recuperação após Falha (Idempotência & Retry)
\`\`\`mermaid
flowchart TD
  Start["Job CLAIMED (lease 60s)"] --> Exec["Executar passo N"]
  Exec -->|"Crash / Timeout"| Lease["Lease expira"]
  Lease --> Retry{"Tentativas < max?"}
  Retry -->|"Sim"| Backoff["Backoff exponencial + retoma do ultimo checkpoint"]
  Backoff --> Start
  Retry -->|"Nao"| DLQ["Dead-Letter Queue + Alerta ADMIN"]
  Exec -->|"Sucesso"| Commit["Persistir checkpoint + audit event (idempotente)"]
\`\`\`
`);

// 08. DIAGNOSTICO_500_FUNCIONARIOS.md
const topSharedDepts = [...inv.departamentos]
  .sort((a, b) => b.total - a.total)
  .slice(0, 12)
  .map(d => `| ${d.departamento} | ${d.total} | ${d.hitl} | ${d.ap_none} | ${d.sop_dedicado} | ${d.motor_deterministico} |`)
  .join('\n');

const p15Table = p15.casos
  .map(c => `| ${c.ordem} | ${c.perfil_solicitado} | \`${c.role_key_mapeado}\` | ${c.departamento_catalogo} | ${c.nivel_risco} | \`${c.politica_aprovacao}\` | ${c.classificacao} |`)
  .join('\n');

writeDoc('DIAGNOSTICO_500_FUNCIONARIOS.md', `
# Diagnóstico dos 500 Funcionários Digitais

- **Commit de referência:** \`${COMMIT}\`
- **Fontes reconciliadas:** \`INVENTARIO_FUNCIONARIOS.json\`, \`INVENTARIO_FUNCIONARIOS.csv\`, \`CENARIOS_3500_FUNCIONARIOS.json\`, \`CASOS_15_PRIORITARIOS_ANGOLA.json\`

## Reconciliação Exacta

| Métrica | Valor |
|---|---:|
| Total anunciado na plataforma | **500** |
| Total encontrado no catálogo compilado | **${inv.resumo.total_encontrado}** |
| Identificadores (\`id\`) únicos / duplicados | **${inv.resumo.total_ids_unicos}** / **${inv.resumo.total_ids_duplicados}** |
| \`role_key\`s únicos / duplicados | **${inv.resumo.total_role_keys_unicos}** / **${inv.resumo.total_role_keys_duplicados}** |
| Departamentos | **${inv.resumo.total_departamentos}** |
| Activos no catálogo (\`lifecycle: certified\`) | **${inv.resumo.total_activos_no_catalogo}** |
| Inactivos | **${inv.resumo.total_inactivos}** |
| Com \`AP.HUMAN_REQUIRED\` (HITL) | **${inv.resumo.total_com_hitl_obrigatorio}** |
| Com \`AP.NONE\` | **${inv.resumo.total_com_ap_none}** |
| Com SOP departamental dedicado | **${inv.resumo.total_com_sop_departamental_dedicado}** |
| Com override individual em \`ROLE_OVERRIDES\` | **${inv.resumo.total_com_override_individual_playbook}** |
| Assinaturas distintas de template (\`dept+missão+entregáveis+tools\`) | **${inv.resumo.total_assinaturas_template_distintas}** (das quais **${inv.resumo.total_com_assinatura_template_unica}** são únicas 1:1) |
| Com motor determinístico associado | **${inv.resumo.total_com_motor_deterministico_associado}** |
| Smoke test histórico IA real (Fases 1–12) | **${inv.resumo.total_smoke_test_historico_relatorio}** *(não equivale a certificação 0–100)* |
| Aprovados profissionalmente (rubrica 0–100) | **${inv.resumo.total_aprovados_profissionalmente_0_100}** |
| **Não avaliados profissionalmente (0–100)** | **${inv.resumo.total_nao_avaliados_profissionalmente}** |

## Análise de Especialização vs Alteração de Nome

- **19 funcionários** (ex.: \`ceo_assistant\`, \`vat\`, \`corporate_tax\`, \`payroll_tax\`, \`bank_reconciliation\`, \`internal_audit\`, \`quantity_surveying\`, \`legal_document_employee\`) possuem **override individual explícito** em \`apps/api/src/services/rolePlaybookService.ts\`.
- Os restantes **481 funcionários** herdam um dos **44 templates departamentais** (agrupados em **63 assinaturas distintas** ao cruzar departamento + missão + entregáveis + ferramentas).
- **Diagnóstico honesto:** Não há duplicação de identificadores, mas existe **sobreposição elevada de comportamento-base intra-departamental**. Muitos funcionários diferem principalmente no nome/título, \`capabilities\` e \`role_key\`, partilhando o mesmo SOP e ferramentas. O mesmo modelo de IA (Gemini) não é motivo de duplicação — a ausência de checklists, critérios determinísticos e exemplos específicos é que exige evolução gradual (AE-02 e AE-11).

## Ferramentas e Capacidade Efectiva de Execução

Dos **${inv.resumo.total_conectores_registados_no_sdk}** conectores registados em \`ConnectorRegistry\`, **apenas 1 (\`T.DOCS.GENERATOR\`, gerador interno de documentos)** está activo com \`hasAuth: true\` sem credenciais externas. Assim, embora ${inv.resumo.total_com_ferramenta_externa_funcional_producao} funções referenciem esse gerador interno, **0 / 500 funcionários conseguem hoje operar APIs SaaS/ERP/fiscais externas em produção sem configuração prévia de credenciais**.

## Maiores Departamentos (Top 12)

| Departamento | Total | HITL | AP.NONE | SOP Dedicado | Motor Determ. |
|---|---:|---:|---:|---:|---:|
${topSharedDepts}

## 15 Funcionários Prioritários (Casos Empresariais Angola)

| Ordem | Perfil | \`role_key\` Mapeado | Departamento | Risco | Política | Avaliação 0–100 |
|---|---|---|---|---|---|---|
${p15Table}

> Nota: Os 15 casos incluem valores em AOA (\`1 250 000,00 Kz\`), cálculos determinísticos de referência e diplomas legais angolanos (Decreto 82/01 PGC, Lei 7/19 CIVA, DP 312/18 SAF-T AO, Lei 12/23 LGT, INSS 3%+8%, Lei 22/11 APD), marcando explicitamente qualquer taxa/tabela dinâmica (ex.: escalões IRT do OGE vigente) para validação humana.
`);

// 11. AUDITORIA_MULTIAGENTE.md
writeDoc('AUDITORIA_MULTIAGENTE.md', `
# Auditoria da Arquitectura Multiagente

- **Commit de referência:** \`${COMMIT}\`

## Capacidades Verificadas vs Em Falta

| Capacidade Multiagente | Estado Actual | Evidência |
|---|---|---|
| Comunicação entre funcionários | \`NAO_IMPLEMENTADO\` | Sem barramento agente→agente em \`apps/api\` |
| Delegação automática de tarefas | \`NAO_IMPLEMENTADO\` | \`handoffRoles\` em \`rolePlaybookService.ts\` é apenas texto consultivo |
| Execução paralela / sequencial DAG | \`NAO_IMPLEMENTADO\` | \`Orchestrator.ts\` executa apenas 1 RolePack por chamada |
| Dependências entre tarefas | \`NAO_IMPLEMENTADO\` | Sem \`parentTaskId\` nem grafo de dependências |
| Partilha controlada de documentos | \`PARCIAL\` | Documentos são partilhados ao nível do \`tenant_id\`, não por ACL de equipa |
| Revisão independente entre agentes | \`NAO_IMPLEMENTADO\` | Sem etapa produtor → revisor independente |
| Resolução de conflitos | \`NAO_IMPLEMENTADO\` | Inexistente |
| Coordenação por supervisor digital | \`PARCIAL\` | \`ceo_assistant\` redige orientações, mas não despacha subtarefas |
| Interrupção / pausa de execução | \`PARCIAL\` | Pausa de instância individual; sem cancelamento global de jobs em curso |
| Retoma após falha | \`PARCIAL\` | Retry interno no \`ModelGateway\`; \`QueueManager\` está em RAM |
| Registo de resultados / custos | \`VALIDADO_LOCALMENTE\` | Tarefas e tokens gravados em PostgreSQL |
| Limitação de ciclos de execução | \`NAO_IMPLEMENTADO\` | N/A enquanto não há loops agente→agente (obrigatório antes do AE-03) |

## Componentes Existentes vs Necessários (Evitando Duplicação)
- **Reutilizar:** \`Orchestrator.ts\`, \`TaskStateMachine.ts\`, \`PolicyEngine.ts\`, \`ApprovalGateway.ts\`, \`PermissionEngine.ts\`, \`AuditStream.ts\`, \`ModelGateway.ts\`.
- **Promover de RAM para PostgreSQL:** \`ApprovalGateway\`, \`QueueManager\`.
- **Criar no AE-03 (mínimo necessário):** \`DelegationEngine\` (com \`maxDepth <= 3\`, orçamento de tokens e verificação de permissões AE-08), \`PeerReviewStep\`, e \`ConflictRecord\`.
`);

// 12. AUDITORIA_MEMORIA.md
writeDoc('AUDITORIA_MEMORIA.md', `
# Auditoria de Memória e Aprendizagem

- **Commit de referência:** \`${COMMIT}\`

## Matriz de Cobertura de Memória

| Tipo / Âmbito | Estado | Comportamento Real |
|---|---|---|
| Memória da conversa | \`PARCIAL\` | \`chat_messages\` persistido em PostgreSQL; janela recente injectada no prompt |
| Memória de curto prazo | \`PARCIAL\` | Últimas mensagens da thread por \`roleKey\` e \`tenantId\` |
| Memória permanente estruturada | \`NAO_IMPLEMENTADO\` | Sem tabela de factos/decisões permanentes com validade |
| Memória por empresa | \`PARCIAL\` | \`company_branding\` e \`knowledge_sources\` por \`tenant_id\` |
| Memória por departamento / utilizador / cliente / projecto | \`NAO_IMPLEMENTADO\` | Não existem chaves estruturadas de escopo fino |
| Preferências do utilizador | \`PARCIAL\` | Apenas \`customName\` da instância |
| Procedimentos internos & RAG | \`PARCIAL\` | Upload + pesquisa lexical (\`documentParserService.ts\`); sem embeddings |
| Correcções aprovadas | \`PARCIAL\` | \`task_feedback\` guarda reacções, mas não altera regras futuras |
| Histórico de versões / eliminação autorizada | \`PARCIAL\` | \`knowledge_sources\` tem versão/expiração; falta gestão de esquecimento LGPD/APD |

## Comportamento Após Eventos Operacionais
- **Após F5 / fecho do browser / novo login / reinício do backend:** Histórico \`chat_messages\` e \`knowledge_sources\` sobrevivem em PostgreSQL. Aprovações pendentes em \`ApprovalGateway\` (RAM) e jobs em \`QueueManager\` (RAM) **não sobrevivem**.
- **Indisponibilidade LLM:** Fora de produção cai em simulador; em produção falha de modo fechado (\`MODEL_GATEWAY_UNAVAILABLE\`).
- **Isolamento entre empresas:** Filtrado em código JS por \`tenantId\`; recomenda-se RLS nativo PostgreSQL no AE-08.

## Distinção Rigorosa
A plataforma realiza hoje **recuperação lexical (RAG)** e **injecção de histórico** no prompt — **não realiza** memória episódica permanente nem treino/fine-tuning de modelos.
`);

// 13. AUDITORIA_INTERFACE.md
const vpRows = vpNote && Array.isArray(vpNote.viewports) && vpNote.viewports.length > 0
  ? vpNote.viewports.map(v => `| \`${v.size}\` | ${v.scrollWidth} / ${v.clientWidth} | ${v.overflow ? '**SIM (overflow)**' : 'Não'} | ${v.notes} |`).join('\n')
  : [
      '| `360 × 800` | NÃO TESTADO NO AE-01 | `NAO_VERIFICADO` | Requer teste visual após Redeploy PR #6 |',
      '| `390 × 844` | NÃO TESTADO NO AE-01 | `NAO_VERIFICADO` | Requer teste visual após Redeploy PR #6 |',
      '| `768 × 1024` | NÃO TESTADO NO AE-01 | `NAO_VERIFICADO` | Requer teste visual após Redeploy PR #6 |',
      '| `1280 × 800` | Testado em prod (`2970adc`) | **Parcial (PR #6 corrige `<textarea>`)** | Composer estreito (~30px) com *Painel Contexto* aberto; corrigido no commit `34caf51` |',
      '| `1366 × 768` | NÃO TESTADO NO AE-01 | `NAO_VERIFICADO` | Requer teste visual após Redeploy PR #6 |',
      '| `1920 × 1080` | NÃO TESTADO NO AE-01 | `NAO_VERIFICADO` | Requer teste visual após Redeploy PR #6 |'
    ].join('\n');

writeDoc('AUDITORIA_INTERFACE.md', `
# Auditoria do Chat e Experiência do Utilizador (UI/UX)

- **Commit auditado no código:** \`${COMMIT}\` (inclui PR #4, PR #5 e PR #6)
- **Commit actualmente em execução em produção:** \`2970adc\` *(PR #6 \`34caf51\` aguarda Redeploy manual no Coolify)*

## Revisão dos PRs #4, #5 e #6
- **PR #4 (\`fd40c3f\`):** Kit Hetzner/Coolify/Caddy e suporte \`SAME_ORIGIN\`.
- **PR #5 (\`2970adc\`):** Resolução dinâmica \`getApiBaseUrl()\` (\`app.*\` → \`api.*\`), remoção do \`<main>\` duplicado em \`DocumentPreviewModal.tsx\` (confirmado \`main.length === 1\` em produção), altura responsiva em \`ChatboxWorkspace.tsx\` e reset de scroll em \`page.tsx\`.
- **PR #6 (\`34caf51\`):** Correcção dos acessos \`?.configured\`/\`?.provider\`/\`?.risk?.level\` em \`ChatboxWorkspace.tsx\` (eliminando o \`TypeError\` intermitente observado no 1.º clique em *Conversas*) e largura mínima \`200px\` no \`<textarea>\` com *Painel Contexto* recolhido por omissão.

## Matriz de Resoluções

| Resolução | scrollWidth / clientWidth | Overflow Horizontal | Estado / Observação |
|---|---|---|---|
${vpRows}

## Evidências Reais Verificadas em Produção (\`1280×800\`, \`2970adc\`)
- Carregamento inicial: **API LIGADA**, 0 erros console, 0 pedidos \`localhost:4000\`.
- Registo, Pack Angola (5/5), Demo 60s, ROI (\`Custos\`), Gemini live (\`Conversas\`), PDF real paginado (\`iframe\`), Rotinas e Equipa: **todos confirmados**.
- Pontos UX residuais: toolbar do modal fullscreen ligeiramente recortada sob o cabeçalho sticky a \`1280×800\`; sobreposição menor de *Responsável:*/*Departamento:* na pré-visualização estreita; \`daily_briefing\` ainda mostra dados de exemplo; ausência de PWA/optimização móvel dedicada.
`);

// 14. AUDITORIA_DOCUMENTOS.md
writeDoc('AUDITORIA_DOCUMENTOS.md', `
# Auditoria da Produção de Documentos

- **Commit auditado:** \`${COMMIT}\`
- **Serviço principal:** \`apps/api/src/services/documentExportService.ts\` + \`chartBuilderService.ts\`

## Matriz de Formatos

| Formato | Estado | Criação Real | Abertura / Estrutura | Acentos PT-PT & AOA | Lacunas |
|---|---|---|---|---|---|
| **PDF** | **Operacional** | Sim (PDF 1.4 puro + gráficos vectoriais) | Validado em prod (\`2970adc\`, 7,3 kB) e local (\`%PDF-\`, \`%%EOF\`) | WinAnsi normalizado; \`1 250 000,00 Kz\` | Sem fontes TTF embutidas Unicode completas |
| **DOCX (Word)** | **Validado localmente** | Sim (OOXML ZIP via \`node:zlib\`) | Assinatura \`PK\` válida | UTF-8 nativo | Testar abertura em MS Word / LibreOffice em AE-11 |
| **XLSX (Excel)** | **Validado localmente** | Sim (OOXML ZIP + gráficos nativos) | Assinatura \`PK\` válida | UTF-8 nativo | Sem tabelas dinâmicas, estilos condicionais complexos nem preservação de macros |
| **TXT** | **Validado localmente** | Sim | UTF-8 limpo com selo SHA-256 | Confirmado (\`Reconciliação\`, \`1 250 000,00 Kz\`) | — |
| **PowerPoint (PPTX)** | **NAO_IMPLEMENTADO** | **Não** | Inexistente | — | Implementar exportador OOXML PPTX no AE-05 |
| **CSV** | **Parcial** | Exportação no frontend (\`WorkScreens.tsx\`, \`ModuleWorkspacePanel.tsx\`) | CSV simples | Confirmar BOM UTF-8 em todos os botões | Padronizar separador \`;\` e BOM para Excel PT |

## Referência Monetária
Os testes de caracterização AE-01 validaram explicitamente \`1 000,00 Kz\`, \`125 500,50 Kz\` e \`1 250 000,00 Kz\` com acentuação portuguesa em PDF, DOCX, XLSX e TXT.
`);

// 15. AUDITORIA_BASE_DADOS.md
writeDoc('AUDITORIA_BASE_DADOS.md', `
# Auditoria da Base de Dados e Persistência

- **Tecnologia em produção:** PostgreSQL 16 (\`postgres:16-alpine\`, volume \`pg_data\`)
- **Tecnologia local/fallback:** SQLite WAL (\`node:sqlite\`) e fallback memória em browser/testes
- **Ficheiro central:** \`packages/shared/src/db/dbDriver.ts\` (**28 tabelas lógicas**)

## Estrutura Actual & Crítica Arquitectural

\`\`\`sql
CREATE TABLE IF NOT EXISTS platform_records (
  table_name TEXT NOT NULL,
  id TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (table_name, id)
);
CREATE INDEX IF NOT EXISTS idx_platform_records_table ON platform_records (table_name);
\`\`\`

### Pontos Fortes
- Persistência real confirmada em produção (PostgreSQL 16 com latência ~4 ms).
- Isolamento local de testes com SQLite WAL validado no AE-01 (reabertura mantém dados).
- Simplicidade inicial de esquema para evolução rápida do MVP.

### Limitações Críticas (\`RSK-03 — P0\`)
1. **Sem integridade referencial (FKs):** Relações entre \`companies\`, \`users\`, \`tasks\`, \`approvals\` e \`billing_invoices\` não são impostas pelo PostgreSQL.
2. **Sem Row-Level Security (RLS):** O isolamento multiempresa depende 100% de filtros JavaScript (\`findWhere(table, d => d.tenantId === callerTenant)\`).
3. **Sem índice por \`tenant_id\` / \`created_at\`:** Consultas filtram \`data_json\` em memória à medida que o volume cresce.
4. **Sem sistema formal de migrações versionadas** (ex.: \`node-pg-migrate\` / Prisma / Drizzle / SQL migrations).
5. **Dependências em RAM:** \`ApprovalGateway\` e \`QueueManager\` ainda não persistem em PostgreSQL.

## Comparação de Alternativas (Fundamentada)

| Opção | Vantagens | Desvantagens | Recomendação |
|---|---|---|---|
| **Manter PostgreSQL 16 + normalizar tabelas críticas + RLS + pgvector** | Zero migração de infra, ACID, RLS nativo, busca vectorial futura, custo mínimo | Exige migrações cuidadosas em AE-05/AE-08 | **RECOMENDADA** |
| Manter JSONB único \`platform_records\` | Zero esforço imediato | Degrada acima de 50–100 empresas; risco de fuga por bug JS | Não recomendada para escala |
| Migrar para MongoDB / NoSQL | Esquema flexível | Perde transacções relacionais/FKs/RLS e exige nova infra | Não recomendada |
`);

// 16. AUDITORIA_SEGURANCA.md
writeDoc('AUDITORIA_SEGURANCA.md', `
# Auditoria de Segurança, Permissões e Autonomia

- **Commit auditado:** \`${COMMIT}\`

## Controlos Existentes Confirmados (Pontos Fortes)
- **Passwords:** \`scryptSync\` + \`timingSafeEqual\` com salt aleatório de 16 bytes (\`authRoutes.ts\`).
- **Segredos e CORS:** Fail-fast startup gate exige \`AUTH_SECRET\`/\`JWT_SECRET\` ≥ 32 chars; CORS fail-closed em produção; \`PUBLIC_TOKEN_ISSUER_DISABLED\` elimina emissão arbitrária de tokens.
- **Headers & Rate Limiting:** \`nosniff\`, \`DENY\`, \`HSTS\`, \`CSP\`, \`x-correlation-id\`; limitadores separados para geral (\`120/m\`), auth (\`20/m\`) e webhooks (\`60/m\`).
- **Webhooks de pagamento:** Verificação HMAC em tempo constante (\`verify:payments\` 5/5 PASS).
- **Snapshot HITL:** \`ApprovalGateway\` bloqueia execução com \`APPROVED_SNAPSHOT_MISMATCH\` se o payload mudar após aprovação.
- **Isolamento em camadas de serviço:** \`TenantIsolationGuard\` bloqueia acesso cross-tenant.

## Vulnerabilidades e Lacunas Identificadas

| ID | Severidade | Descrição | Evidência Verificada | Correcção Mínima |
|---|---|---|---|---|
| **RSK-01** | **P0** | **\`PolicyEngine.evaluatePolicy()\` é fail-open para políticas desconhecidas** — cai em \`POL_DEFAULT_ALLOW\` (\`requiresApproval: false\`). | \`packages/policies/src/PolicyEngine.ts\` + teste 6 de \`ae01-characterization.test.mjs\` | Inverter default para \`requiresApproval: true\` (\`POL_UNKNOWN_POLICY_FAIL_CLOSED\`). |
| **RSK-02** | **P0** | **\`ApprovalGateway\` armazena aprovações em \`Map\` RAM** — reinício perde pendências e não aplica \`decidedBy !== requestedBy\`. | \`packages/approvals/src/ApprovalGateway.ts:5\` | Persistir em PostgreSQL + validar dupla aprovação real. |
| **RSK-03** | **P0** | **Ausência de PostgreSQL RLS** — bug num filtro JS exporia dados entre tenants. | \`packages/shared/src/db/dbDriver.ts\` | Activar RLS nas tabelas críticas normalizadas. |
| **RSK-04** | **P0** | **Limite monetário hardcoded EUR 1 000 + falta kill-switch global por tenant**; 400/500 funções com \`AP.NONE\`. | \`PolicyEngine.ts:44\`, \`catalogDefinitions.ts\` | Limites configuráveis em **AOA** + flag \`tenant.emergencyStop\`. |
| **RSK-09** | **P1** | Sem refresh tokens curtos / MFA / cofre encriptado per-tenant para OAuth externo. | \`authRoutes.ts\`, \`tool-sdk\` | Refresh tokens rotativos + \`CredentialVault\` AES-256-GCM. |

## Modelo de Autonomia L0–L5 Recomendado (AE-08)

| Nível | Designação | Capacidade | Estado Actual no Código |
|---|---|---|---|
| **L0** | Observador | Consulta autorizada apenas de leitura | Tipo existe; não imposto no servidor por operação |
| **L1** | Consultor | Análise e recomendações | Tipo existe |
| **L2** | Assistente | Prepara rascunhos/trabalhos para aprovação | Usado em R4/R5 |
| **L3** | Executor Supervisionado | Executa operações previamente aprovadas | Default em não-R4/R5 (com \`AP.NONE\` demasiado permissivo) |
| **L4** | Autónomo Condicionado | Executa dentro de limites em AOA e regras autorizadas | Tipo existe; limites AOA inexistentes |
| **L5** | Gestor Digital | Coordena equipas e processos delegados | **Inexistente nos tipos/código** |

### Operações que Exigem SEMPRE Aprovação Humana (Independentemente do Nível)
1. Ordens de pagamento, transferências bancárias ou alterações de IBAN/beneficiário.
2. Submissão oficial de declarações fiscais ou legais (AGT, INSS, tribunais, portais públicos).
3. Contratação, alteração salarial, sanções disciplinares ou despedimentos.
4. Assinatura/envio vinculativo de contratos ou aceitação de dívida.
5. Alteração de permissões \`ADMIN\`, elevação de autonomia ou desactivação do botão de emergência.
6. Eliminação permanente de documentos, históricos ou registos de auditoria.
`);

// 17. AUDITORIA_INTEGRACOES.md
writeDoc('AUDITORIA_INTEGRACOES.md', `
# Auditoria das Integrações Externas

- **Conectores registados em \`ConnectorRegistry\`:** **19** (**1** interno activo: \`T.DOCS.GENERATOR\`; **18** externos com \`hasAuth: false\`)

## Inventário das 18 Integrações Avaliadas (Secção 16)

| Integração | Classificação AE-01 | Método / API Oficial | Autenticação | Permissões | Limitações / Dependência Externa |
|---|---|---|---|---|---|
| Microsoft 365 | Interface preparada / Inexistente | Microsoft Graph REST | OAuth2 PKCE (falta) | Delegated scopes | Requer registo Azure Entra ID |
| Google Workspace | Adaptador parcial / Simulada | Google REST APIs | OAuth2 (apenas SSO/env global) | Gmail/Drive/Sheets | Falta cofre per-tenant, Drive e Sheets |
| Gmail | Adaptador implementado (envio) | Gmail API v1 | \`GMAIL_OAUTH_TOKEN\` global | \`gmail.send\` | Sem inbound; fallback mock em dev |
| Outlook | Simulada (\`OUTLOOK.MOCK\`) | Microsoft Graph Mail | Nenhuma | — | Bloqueado em produção |
| Google Drive | Inexistente | Drive API v3 | — | — | Não implementado |
| OneDrive | Inexistente | Graph Drives API | — | — | Não implementado |
| Google Sheets | Inexistente | Sheets API v4 | — | — | Não implementado |
| Microsoft Excel (Online) | Interface / Export local | Graph Workbook API (ou OOXML local) | — | — | Export local XLSX funciona; online inexistente |
| WhatsApp Business Platform | Adaptador implementado (não validado) | Meta Cloud API + Webhook | \`WHATSAPP_TOKEN\` + HMAC | Mensagens/templates | Sem credenciais Meta em produção |
| Primavera ERP | Simulada / Bloqueada | WebAPI Primavera / SAF-T AO | — | Read-only (writes bloqueados) | Requer licença/API e piloto externo |
| Marvine Suite Fiscal | Inexistente | API oficial não confirmada | — | — | Dependente de documentação oficial parceiro |
| KwanzaControl ERP | Inexistente | API oficial não confirmada | — | — | Dependente de contrato OpenAPI / sandbox |
| FinCore 360 | Inexistente | API oficial não confirmada | — | — | Dependente de especificação técnica |
| Bella360 | Inexistente | API oficial não confirmada | — | — | Dependente de especificação técnica |
| MercadoPro 360 | Inexistente | API oficial não confirmada | — | — | Dependente de especificação técnica |
| Instituições bancárias | Inexistente | OFX/MT940 / Open Banking | — | Leitura extractos; pagamento HITL | Requer acordos bancários Angola |
| Serviços de pagamento | Testada localmente (webhook) | ExpressPay (EMIS) / Stripe | HMAC constant-time | Subscrições SaaS | Sem credenciais live em produção |
| Portais públicos autorizados | Adaptador parcial (\`AGT/INSS/DR/BNA\`) | HTTP público read-only | Nenhuma (sem contorno CAPTCHA) | Leitura apenas | Submissões oficiais sempre humanas (HITL) |

> **Aviso:** Não assumimos disponibilidade de APIs oficiais privadas (Marvine, KwanzaControl, FinCore 360, Bella360, MercadoPro 360, bancos angolanos) sem confirmação documental.
`);

// 18. AUDITORIA_INFRAESTRUTURA.md
writeDoc('AUDITORIA_INFRAESTRUTURA.md', `
# Auditoria de Infraestrutura e Produção

## Separação Rigorosa de Estados

| Camada | No Repositório | Efectivamente Implantado | Em Execução | Validado Operacionalmente |
|---|---|---|---|---|
| Hetzner VPS \`CX23\` (2 vCPU, 4 GB RAM, 40 GB SSD) | Documentado em \`docs/GUIA_DEPLOY_HETZNER_COOLIFY.md\` | Sim (\`178.105.123.147\`, Falkenstein) | Sim | Parcial (sem auditoria SSH directa no AE-01) |
| Coolify v4.7.13 | Compatível com \`docker-compose.prod.yml\` | Sim (porta \`8000\`) | Sim | Deploy manual; **auto-deploy não configurado** |
| Caddy / HTTPS | \`deploy/hetzner/Caddyfile\` (perfil opcional) | Proxy TLS gerido pelo Coolify | Sim | HTTPS válido em \`app.*\` e \`api.*\` (\`sslip.io\`) |
| \`web\` (Next.js :3001) | \`Dockerfile\` + \`docker-compose.prod.yml\` | Sim (**\`2970adc\`**) | Sim | Sim (\`API LIGADA\`; **PR #6 \`34caf51\` aguarda Redeploy**) |
| \`api\` (Express :4000) | \`Dockerfile\` + \`docker-compose.prod.yml\` | Sim (\`2970adc\`) | Sim | \`/api/v1/health\` 200 OK (\`llmConfigured: true\`) |
| \`postgres\` (16-alpine) | \`docker-compose.prod.yml\` + volume \`pg_data\` | Sim | Sim | 28 tabelas lógicas, latência ~4 ms |
| Redis / Worker separado | \`RedisQueueProvider.ts\` (código) | **Não** | **Não** | Inexistente em produção |
| Backups & Restore | \`deploy/hetzner/backup-postgres.sh\` | **Não verificado no servidor** | **Não verificado** | **Drill de restauro pendente** |
| Separação Dev / Staging / Prod | Apenas dev local e prod | Sem staging dedicado | — | Criar ambiente de homologação recomendado |

## Verificações Pendentes Directamente no Servidor (Fora do Escopo AE-01)
- Confirmar crontab do \`backup-postgres.sh\` e cópia **off-site** (ex.: Hetzner Storage Box / S3).
- Executar teste real de \`pg_restore\` num contentor isolado.
- Fechar ou restringir por IP a porta \`8000\` do Coolify após configuração de domínio próprio e SSL.
- Configurar domínio empresarial final (substituir \`sslip.io\`) e actualizar \`CORS_ALLOWED_ORIGINS\`.
`);

// 19. AUDITORIA_DESEMPENHO.md
writeDoc('AUDITORIA_DESEMPENHO.md', `
# Auditoria de Desempenho e Escalabilidade

## Capacidade Medida vs Estimada (Separação Obrigatória)

### 1. Capacidade Efectivamente Medida (Com Evidência)
- **Latência API healthcheck (PostgreSQL 16 em produção \`CX23\`):** ~\`4 ms\` (1 utilizador / carga mínima).
- **Latência real LLM Google Gemini (Fases 1–12, 495 chamadas):** min \`2 623 ms\`, mediana \`4 916 ms\`, média \`7 435 ms\`, p95 \`18 085 ms\`, max \`66 324 ms\` (22 retries recuperados após timeout).
- **Demo 60s em produção (\`2970adc\`):** 3 entregas Gemini com latência média de \`3,8 s\`.
- **Testes de carga sintéticos concorrentes:** **NÃO EXECUTADOS NO AE-01** (exigem homologação dedicada).

### 2. Capacidade Estimada (Projecções Teóricas — Não Comprovadas)

| Cenário | Empresas | Utilizadores Simult. (est. 10%) | Infraestrutura Recomendada | Gargalo Principal Previsto |
|---|---:|---:|---|---|
| Inicial | 10 | 5–15 | Actual CX23 (2 vCPU / 4 GB) | Rate limits Gemini / RAM em exports grandes |
| PME em crescimento | 50 | 25–50 | CX32/CPX31 (4 vCPU / 8 GB) + Worker | JSONB \`platform_records\` sem índices por tenant |
| Escala média | 100 | 50–100 | API 2 réplicas + PG dedicado 16 GB + S3 | \`setInterval\` scheduler duplicaria sem lock |
| Grande escala | 500 | 150–300 | Cluster PG gerido + Workers + Queue + CDN | Quotas API LLM (necessita pooling/multi-provider) |
| Enterprise | 1 000 | 300–600 | HA PG + réplicas leitura + S3 + observability | Custos e SLAs de fornecedores externos |
| Hiperescala | 5 000 | 1 500+ | Sharding/particionamento PG por \`tenant_id\` | Governação de quotas, billing e suporte |

**Hipóteses:** média de 10 funcionários contratados por empresa, 5–15 execuções/dia por empresa, ficheiros médios de 2 MB e chamadas Gemini com \`timeout = 30s\`.
`);

// 20. AUDITORIA_CUSTOS.md
writeDoc('AUDITORIA_CUSTOS.md', `
# Auditoria de Custos e Modelo Comercial (em AOA)

## Indicadores Reais vs Demonstração / Heurísticos

| Indicador | Origem Actual | Classificação |
|---|---|---|
| Tokens consumidos (Gemini) | \`usageMetadata\` em \`ModelGateway.ts\` | **Real** *(fallback \`100/50\` se ausente!)* |
| Custo USD / AOA por execução | Taxa blended única \`USD 0,0000025/tok\` e \`920 AOA/USD\` fixa | **Estimado / Aproximado** *(não separa input vs output nem modelo)* |
| Horas humanas poupadas | \`estimateHumanHoursForTask()\` (\`0,65h–4,5h\` fixa) | **Heurística fixa** *(não calibrada por cliente)* |
| ROI exibido (\`7 234x\` no teste demo) | Apenas custo LLM vs valor heurístico | **Incompleto / Superestimado** *(omite assinatura SaaS, infra e revisão humana)* |
| Receita MRR / ARR / Churn | \`CommerceScreens.tsx\` / adapters billing | **Simulação / Não activo** *(sem subscrições pagas live)* |
| White-label / Parceiros | \`whitelabel_configs\` em DB | **Estrutural** *(sem facturação automática de parceiros)* |

## Metodologia Completa de Custo Mensal em AOA (Configurável)

- **Taxa de câmbio interna de referência:** \`920,00 AOA / USD\` *(hardcoded em \`apps/api/src/routes/growthRoutes.ts:22\`; data/fonte BNA oficial não integrada — parametrizar com data e fonte!)*

| Componente de Custo | Parâmetro / Fonte | Valor de Referência / Estado |
|---|---|---|
| Tokens de entrada (LLM) | Preço oficial por modelo/milhão | **POR PREENCHER** (separar de output) |
| Tokens de saída (LLM) | Preço oficial por modelo/milhão | **POR PREENCHER** (tipicamente 4×–8× mais caro que input) |
| Processamento de documentos / OCR | CPU local ou serviço OCR externo | **POR PREENCHER** |
| Serviços de voz (STT / TTS / Twilio) | Por minuto Twilio / API | **POR PREENCHER** |
| Armazenamento (PG + S3 backups) | GB/mês Hetzner | **POR PREENCHER** |
| Infraestrutura VPS Hetzner CX23 | Factura Hetzner Cloud | Confirmar factura mensal actual |
| Reprocessamentos / retries | % histórico medido (~4,4% nas Fases 1–12) | Incluir margem de segurança de 10% |
| Suporte humano e onboarding | Horas/cliente/mês | **POR PREENCHER** |

**Fórmula recomendada de ROI real (AE-07):**
\`ROI (%) = ((Valor Horas Poupadas Calibradas - Custo Revisao Humana - Assinatura SaaS - Custos Directos IA/Integracoes) / (Assinatura SaaS + Custos Directos IA/Integracoes)) × 100\`
`);

// 21. MATRIZ_RISCOS.md
writeDoc('MATRIZ_RISCOS.md', `
# Matriz de Riscos (P0, P1, P2, P3)

| ID | Severidade | Descrição | Componente | Evidência | Impacto | Probabilidade | Recomendação | Prompt | Critério de Encerramento |
|---|---|---|---|---|---|---|---|---|---|
| **RSK-01** | **P0** | Política desconhecida em \`PolicyEngine\` cai em \`POL_DEFAULT_ALLOW\` (fail-open) | \`packages/policies/src/PolicyEngine.ts\` | Teste 6 \`ae01-characterization.test.mjs\` | Execução sem aprovação | Média | Inverter para fail-closed | **AE-08 / AE-01.1** | Teste prova bloqueio de política inválida |
| **RSK-02** | **P0** | \`ApprovalGateway\` mantém aprovações em \`Map\` RAM | \`packages/approvals/src/ApprovalGateway.ts\` | Leitura linha 5 | Perda de aprovações no restart | Alta | Persistir em PostgreSQL + \`decidedBy !== requestedBy\` | **AE-08 / AE-01.1** | Aprovação sobrevive a restart da API |
| **RSK-03** | **P0** | Todas as 28 tabelas em \`platform_records\` JSONB sem RLS nem FKs | \`packages/shared/src/db/dbDriver.ts\` | Leitura linhas 81–89 | Risco cross-tenant por bug JS e lentidão | Média | Normalizar tabelas críticas + RLS | **AE-08 / AE-05** | Teste DB bloqueia leitura cross-tenant |
| **RSK-04** | **P0** | Tecto monetário fixo EUR 1 000, 400 funções \`AP.NONE\` e sem kill-switch global | \`PolicyEngine.ts\`, \`catalogDefinitions.ts\` | Inventário AE-01 | Perda financeira ou incidente não travado | Alta | Limites em AOA + \`tenant.emergencyStop\` | **AE-08 / AE-01.1** | Excesso de 1 Kz bloqueado; kill-switch <1s |
| **RSK-05** | **P1** | \`QueueManager\` e progresso longo em memória; sem Redis em prod | \`QueueManager.ts\`, \`docker-compose.prod.yml\` | Leitura de ficheiros | Perda/duplicação de tarefas longas | Alta | Fila PostgreSQL \`SKIP LOCKED\` | **AE-05** | Crash test retoma sem duplicar |
| **RSK-06** | **P1** | Custo LLM blended fixo e ROI superestimado (sem subscrição/revisão) | \`ModelGateway.ts\`, \`growthRoutes.ts\` | Teste prod \`2970adc\` (\`7234x\`) | Preços errados e perda de credibilidade | Alta | Preço input/output por modelo + câmbio dinâmico | **AE-07** | Reconciliação exata com factura Google |
| **RSK-07** | **P1** | 0/18 conectores externos autenticados e sem cofre OAuth per-tenant | \`ConnectorRegistry.ts\` | Script inspecção SDK | Bloqueia execução externa real | Alta | \`CredentialVault\` AES-256-GCM | **AE-04 / AE-09** | 2 tenants ligados sem cruzamento |
| **RSK-08** | **P1** | Apenas 19/500 playbooks individuais; 0/500 certificados 0–100 | \`rolePlaybookService.ts\` | Inventário AE-01 | Respostas genéricas/erros em profissões | Alta | Playbooks + avaliação 15 prioritários Angola | **AE-02 / AE-11** | 15/15 ≥ 80/100 sem veto crítico |
| **RSK-09** | **P1** | Backup cron e restore no servidor Hetzner não verificados | \`deploy/hetzner/backup-postgres.sh\` | Auditoria infra | Perda irrecuperável de dados | Média | Activar off-site + drill restore | **AE-12 / Ops** | Restauro completo comprovado |
| **RSK-10** | **P1** | PR #6 (\`34caf51\`) ainda não redeployed em produção (\`2970adc\`) | Coolify produção | Screenshot deploy | Crash intermitente \`.configured\` em *Conversas* | Alta | Clicar Redeploy no Coolify | **Imediato (Ops)** | 0 erros console em *Conversas* |
| **RSK-11** | **P2** | Sem exportação PowerPoint (\`.pptx\`) nem object storage S3 | \`documentExportService.ts\` | Leitura exports | Promessa incompleta de formatos | Média | Exportador PPTX + S3 | **AE-05** | PPTX abre limpo em PowerPoint/LibreOffice |
| **RSK-12** | **P2** | Ausência de app móvel / PWA e optimização \`360×800\` | \`apps/web/\` | Auditoria UI | Baixa adopção por gestores móveis | Média | PWA + Web Push + CSS responsivo | **AE-10** | Sem overflow em \`360×800\` |
| **RSK-13** | **P2** | Ecrãs \`daily_briefing\` e organograma com dados estáticos | \`OverviewScreens.tsx\`, \`OrganizationScreens.tsx\` | Auditoria funcional | Confusão entre demo e real | Média | Ligar a endpoints reais PostgreSQL | **AE-03 / AE-06** | Zero placeholders enganosos |
| **RSK-14** | **P3** | Documentação antiga / relatórios dispersos e falta de auto-deploy CI | \`.github/workflows/\` | Inventário repo | Atrito operacional | Baixa | Workflow deploy Coolify pós-CI | **AE-12 / Ops** | Merge \`master\` → deploy automático |
`);

// 22. MATRIZ_DEPENDENCIAS.md
writeDoc('MATRIZ_DEPENDENCIAS.md', `
# Matriz de Dependências (Incluindo Pré-Condições de Segurança AE-08)

> **Regra obrigatória:** Nenhum prompt funcional que execute acções autónomas, integrações externas ou delegação entre agentes pode avançar para produção sem as pré-condições de segurança do **AE-08** (\`M41\`, \`M42\`, \`M43\`, \`M45\`, \`M48\`).

## Grafo de Ordem Recomendada

\`\`\`mermaid
flowchart LR
  AE01["AE-01 Auditoria (Concluido)"] --> AE011["AE-01.1 / AE-08 Core (M41,M42,M43,M45,M48)"]
  AE011 --> AE02["AE-02 Memoria & Especializacao (M01-M08)"]
  AE011 --> AE05["AE-05 Fila Duravel & Docs (M21-M24)"]
  AE02 --> AE03["AE-03 Multiagente (M09-M16)"]
  AE05 --> AE03
  AE011 --> AE04["AE-04 Email/WhatsApp/Excel (M17-M20)"]
  AE05 --> AE06["AE-06 BI & Proactividade (M25-M32)"]
  AE02 --> AE07["AE-07 Custos, ROI & Scorecards (M33-M40)"]
  AE04 --> AE09["AE-09 Integracoes ERP/Bancos (M49-M54)"]
  AE07 --> AE10["AE-10 Onboarding, Voz, PWA (M55-M60)"]
  AE03 --> AE11["AE-11 Validacao 500 Funcionarios"]
  AE06 --> AE11
  AE09 --> AE12["AE-12 Piloto Real & Prontidao Comercial"]
  AE10 --> AE12
  AE11 --> AE12
\`\`\`

## Pré-Condições Críticas Antecipadas
- **Antes de AE-03 (Delegação multiagente):** \`M41\` (L0–L5 fail-closed), \`M42\` (limites AOA), \`M43\` (HITL persistente), \`M45\` (kill-switch global).
- **Antes de AE-04 / AE-09 (Integrações externas):** \`M48\` (\`CredentialVault\` AES-256-GCM + RLS), \`M41\`, \`M42\`, \`M43\`.
- **Antes de AE-06 (Proactividade):** \`M24\` (fila PostgreSQL + lock distribuído para não duplicar rotinas).
`);

// 23. PLANO_AE02_A_AE12.md
writeDoc('PLANO_AE02_A_AE12.md', `
# Plano Técnico Detalhado — Prompts AE-02 a AE-12

| Prompt | Requisitos | Trabalho Principal | Preservar | Alterações DB Previstas | Testes & Aceitação | Complexidade | Bloqueios Externos |
|---|---|---|---|---|---|---|---|
| **AE-01.1 (Pré-AE-02)** | \`M41, M42, M43, M45\` *(antecipação AE-08)* | Tornar \`PolicyEngine\` fail-closed, persistir \`ApprovalGateway\` em PG, kill-switch global e limites em AOA | Endpoints existentes, SHA-256 snapshot | Tabelas \`approvals\`, \`tenant_policies\` | Restart mantém aprovações; política inválida bloqueia; excesso 1 Kz bloqueado | Média | Nenhum |
| **AE-02** | \`M01–M08\` | \`MemoryService\` multi-scope, promoção de correcções aprovadas, busca híbrida RAG, 15 playbooks Angola | \`chat_messages\`, Pack Angola 5/5 | \`memories\`, \`doc_chunks\`, \`approved_rules\` | Memória sobrevive a F5/restart; 0 fuga cross-tenant; rubrica 0–100 persistida | Alta | Orçamento IA p/ testes reais |
| **AE-03** | \`M09–M16\` | Organograma real, Director-geral digital, \`DelegationEngine\` (\`maxDepth<=3\`), equipas, peer-review, conflitos | \`ceo_assistant\`, \`Orchestrator\` | \`org_nodes\`, \`workflow_runs\`, \`conflicts\` | Delegação real auditada; revisor detecta erro deliberado | Alta | Requer AE-01.1 |
| **AE-04** | \`M17–M20\` | \`CredentialVault\` AES-256-GCM, e-mail inbound, validação WhatsApp oficial, Excel fórmulas vivas | \`taskDeliveryService\`, \`documentExportService\` | \`tenant_credentials\`, \`inbox_threads\` | 2 tenants isolados; Excel sem \`#REF!\` | Muito Alta | Credenciais Meta/OAuth |
| **AE-05** | \`M21–M24\` | Fila PostgreSQL \`SKIP LOCKED\`, Worker separado, PPTX real, S3 storage, formulários PDF, monitorização | Export PDF/DOCX/XLSX, \`publicSourcesMonitor\` | \`job_queue\`, \`job_checkpoints\`, \`documents\` | Crash test retoma sem duplicar; PPTX abre limpo | Alta | Bucket S3 (opcional) |
| **AE-06** | \`M25–M32\` | Scheduler com distributed lease, briefing diário real PG, tesouraria 90d, anomalias e what-if | \`routineSchedulerService\`, EVEF | \`briefings\`, \`anomalies\`, \`forecasts\` | 2 réplicas sem duplicar rotina; défice exacto detectado | Média-Alta | Dados reais p/ desperdícios |
| **AE-07** | \`M33–M40\` | Preços input/output por modelo, câmbio BNA configurável, scorecard individual, retrabalho, quotas tenant | \`ModelGateway\`, \`/analytics/roi\` | \`cost_ledger\`, \`fx_rates\`, \`scorecards\` | Soma individual == total empresa; ROI realista em AOA | Média | Preços oficiais fornecedores |
| **AE-08** | \`M41–M48\` | RLS PostgreSQL, audit hash-chain, refresh tokens/MFA, sandbox dry-run, compensação Saga | \`scryptSync\`, \`TenantIsolationGuard\` | RLS em todas tabelas, \`audit_log\` append-only | Red-team + tamper audit chain | Alta | Nenhum |
| **AE-09** | \`M49–M54\` | M365 Graph, Google Workspace, importador SAF-T AO + Primavera, avaliação APIs Marvine/KwanzaControl, bancos/ExpressPay | \`ExpressPayAdapter\`, \`StripeAdapter\` | \`integration_sync_logs\`, \`bank_statements\` | Sandbox OAuth + webhook pagamento real | Muito Alta | Contratos Azure/Google/EMIS/ERPs |
| **AE-10** | \`M55–M60\` | Entrevista contratação, \`custom_rolepacks\`, TTS voz, PWA + Web Push + mobile \`360×800\`, checkout marketplace, onboarding 4 passos | Sector Packs, Demo 60s | \`custom_roles\`, \`push_subscriptions\` | Onboarding <10 min; \`360×800\` sem overflow | Alta | Twilio (opcional) |
| **AE-11** | Integração geral | Execução dos 15 casos Angola + expansão aos 500 cenários com rubrica 0–100 + revisão humana | Todos os motores | \`certification_runs\` | 15/15 prioritários ≥ 80/100; 0 vetos críticos | Alta | Orçamento IA + revisores humanos |
| **AE-12** | Prontidão final | Auto-deploy CI→Coolify, staging, teste carga, restore backup off-site, piloto real assistido | Infra Hetzner/Coolify | — | Restore comprovado + carga 50 empresas + piloto pago | Alta | Servidores/clientes piloto |
`);

// 26. BLOQUEIOS_E_PENDENCIAS.md
writeDoc('BLOQUEIOS_E_PENDENCIAS.md', `
# Bloqueios e Pendências Externas

| Item | Tipo | Motivo Exacto | Impacto | Acção Necessária |
|---|---|---|---|---|
| **Redeploy PR #6 (\`34caf51\`)** | Operacional | Coolify ainda sem auto-deploy por webhook | Produção em \`2970adc\` (erro intermitente \`.configured\`) | Clicar *Redeploy* no Coolify ou configurar Option 1/2 webhook |
| **Execução dos 3 500 cenários com IA real** | Orçamental (Regra 14) | Ausência de orçamento autorizado (~USD 15,75 / 14 490 Kz estim.) | 500 funcionários permanecem \`NAO_AVALIADO\` (0–100) | Autorizar orçamento de certificação no AE-11 |
| **Credenciais WhatsApp Business (Meta)** | Externo | \`WHATSAPP_TOKEN\` / \`WHATSAPP_APP_SECRET\` não definidos | \`M19\` não validável com número real | Criar conta Meta Cloud API e configurar em homologação |
| **Credenciais OAuth Google / Microsoft** | Externo | Sem Client ID/Secret nem cofre per-tenant | \`M49\` e \`M50\` pendentes | Registar apps Azure Entra ID e Google Cloud |
| **APIs Primavera / Marvine / KwanzaControl / Bancos** | Comercial / Externo | Sem documentação oficial de parceiro nem sandbox no repo | \`M51–M54\` bloqueadas para escrita real | Obter contratos e especificações OpenAPI oficiais |
| **Billing Live (ExpressPay / Stripe)** | Comercial | Sem credenciais de comerciante activas | Checkout SaaS não monetiza automaticamente | Activar sandbox e chaves live |
| **Verificação SSH de Backups & Restore** | Acesso Servidor | Sem acesso SSH/cron neste prompt AE-01 | Risco \`RSK-09\` não encerrado | Confirmar cron \`backup-postgres.sh\`, off-site e drill \`pg_restore\` |
| **Build local \`apps/web\` (\`next build\`)** | Ambiente Windows | OneDrive afecta \`node_modules/next\` localmente | \`build:web\` executado via GitHub Actions CI Ubuntu | Manter CI como fonte autoritativa de build web |
`);

// 27. DECISAO_PRONTIDAO.md
writeDoc('DECISAO_PRONTIDAO.md', `
# Decisão Formal de Prontidão — AE-01

| Dimensão | Estado Oficial | Fundamentação Objectiva |
|---|---|---|
| **Prontidão para desenvolvimento** | \`APROVADO\` | Monorepo TypeScript limpo, scripts reproduzíveis, CI verde em Ubuntu 22.x e cobertura de inventário completa. |
| **Prontidão para testes internos** | \`APROVADO\` | 500 funções acessíveis, exports PDF/DOCX/XLSX/TXT reais, Gemini live e PostgreSQL 16 operacionais. |
| **Prontidão para homologação** | \`APROVADO_COM_RESTRICOES\` | Requer Redeploy do PR #6, correcção fail-closed de \`PolicyEngine\` (\`RSK-01\`), persistência de \`ApprovalGateway\` (\`RSK-02\`) e ambiente staging separado. |
| **Prontidão para piloto com clientes** | \`APROVADO_COM_RESTRICOES\` | Aceitável apenas em **piloto assistido com supervisão humana (HITL)** nas funções com motores determinísticos/override, sem integrações financeiras/fiscais autónomas e após AE-01.1. |
| **Prontidão para produção (plena)** | \`BLOQUEADO\` | Bloqueado por \`RSK-01..RSK-04\` (P0), fila em memória (\`RSK-05\`), ausência de drill de restore off-site (\`RSK-09\`) e falta de RLS PostgreSQL. |
| **Prontidão para comercialização** | \`BLOQUEADO\` | Bloqueado pela prontidão de produção plena + billing live (\`M54\`), calibração de ROI (\`M37\`), export PPTX (\`M21\`) e certificação profissional 0–100 dos 15 perfis prioritários Angola. |

> **Conclusão:** A conclusão da auditoria AE-01 **não** declara a plataforma pronta para produção plena. Avançar primeiro para um ciclo curto **AE-01.1** (fechar P0 de segurança) antes de executar AE-02 a AE-12.
`);

// 25. RELATORIO_TESTES.md (consumes RESULTADOS_TESTES.json when available)
if (testRes) {
  const rows = testRes.execucoes.map(e =>
    `| \`${e.comando}\` | ${e.ambiente} | ${e.resultado} | ${e.duracao_s} s | ${e.resumo} |`
  ).join('\n');
  writeDoc('RELATORIO_TESTES.md', `
# Relatório de Testes e Validações — AE-01

- **Commit verificado:** \`${testRes.metadata.commit_referencia}\`
- **Data da execução:** \`${testRes.metadata.executado_em}\`
- **Nota metodológica:** Testes locais/determinísticos, smoke tests históricos e testes com IA real estão estritamente separados.

## Contagem Consolidada

| Categoria | Quantidade |
|---|---:|
| Cenários profissionais preparados (\`CENARIOS_3500_FUNCIONARIOS.json\`) | **${scn.contagem_estados.cenarios_preparados}** |
| Testes/suites locais executados no AE-01 | **${testRes.resumo.total_suites_executadas}** |
| Suites aprovadas | **${testRes.resumo.total_suites_aprovadas}** |
| Suites reprovadas | **${testRes.resumo.total_suites_reprovadas}** |
| Suites bloqueadas / pendentes | **${testRes.resumo.total_suites_bloqueadas_ou_pendentes}** |
| Cenários executados com IA real no AE-01 | **0** *(Regra 14: orçamento não autorizado)* |
| Cenários não executados (IA real pendente AE-11) | **${scn.contagem_estados.cenarios_nao_executados}** |

## Detalhe das Execuções

| Comando | Ambiente | Resultado | Duração | Resumo |
|---|---|---|---:|---|
${rows}

## Limitações Registadas
- \`npm run build:web\` não é corrido localmente no Windows/OneDrive devido à interferência de sincronização em \`node_modules/next\`; é verificado no runner limpo **Ubuntu 22.x do GitHub Actions** no Draft PR.
- Testes de carga concorrentes e validação de backups no servidor Hetzner permanecem pendentes de ambiente de homologação/acesso SSH.
`);
}

// 28. MANIFESTO_EVIDENCIAS.json (SHA-256 of every deliverable in docs/ai-employees/AE-01)
const filesNow = fs.readdirSync(AE01_DIR)
  .filter(f => f !== 'MANIFESTO_EVIDENCIAS.json' && f !== 'VIEWPORT_AUDIT_NOTE.json')
  .sort();

const manifesto = {
  metadata: {
    prompt: 'AE-01',
    gerado_em: new Date().toISOString(),
    commit_referencia: COMMIT,
    total_ficheiros: filesNow.length
  },
  evidencias: filesNow.map(name => {
    const buf = fs.readFileSync(path.join(AE01_DIR, name));
    return {
      ficheiro: `docs/ai-employees/AE-01/${name}`,
      tamanho_bytes: buf.length,
      sha256: crypto.createHash('sha256').update(buf).digest('hex')
    };
  })
};

fs.writeFileSync(
  path.join(AE01_DIR, 'MANIFESTO_EVIDENCIAS.json'),
  JSON.stringify(manifesto, null, 2),
  'utf8'
);

console.log(`[AE-01] Relatórios gerados (${filesNow.length} ficheiros + MANIFESTO_EVIDENCIAS.json).`);
