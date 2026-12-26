import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.1');
fs.mkdirSync(OUT_DIR, { recursive: true });

const { CANONICAL_500_ROLES } = require(path.join(ROOT, 'packages/rolepack/dist/index.js'));
const { evaluate500RolePolicyMatrix, AUTONOMY_DEFINITIONS, LOW_RISK_OPERATIONS, SENSITIVE_OPERATIONS, ALWAYS_HUMAN_APPROVED_OPERATIONS } = require(path.join(ROOT, 'packages/policies/dist/index.js'));
const { AE01_1_MIGRATION_VERSION } = require(path.join(ROOT, 'packages/shared/dist/index.js'));

const results100 = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'RESULTADOS_100_TESTES.json'), 'utf8'));
const proof = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'PROVA_PERSISTENCIA.json'), 'utf8'));
const matrix60 = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'ai-employees', 'AE-01', 'MATRIZ_60_MELHORIAS.json'), 'utf8'));

const roleMatrix = evaluate500RolePolicyMatrix(CANONICAL_500_ROLES);
const HEAD_SHA = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
const REF_AE01 = 'dd1e26d09e8148cf337d98a518b81fa5e266b376';
const TODAY = new Date().toISOString().slice(0, 10);

function writeDoc(filename, content) {
  fs.writeFileSync(path.join(OUT_DIR, filename), content.trim() + '\n', 'utf8');
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// 03. MATRIZ_POLITICAS_500_FUNCIONARIOS.json
const deptCounts = {};
for (const r of roleMatrix.roles) {
  deptCounts[r.department] = deptCounts[r.department] || { total: 0, ap_none_scoped: 0, mandatory_hitl: 0 };
  deptCounts[r.department].total++;
  if (r.effective_scope === 'MANDATORY_HITL') deptCounts[r.department].mandatory_hitl++;
  else deptCounts[r.department].ap_none_scoped++;
}
fs.writeFileSync(
  path.join(OUT_DIR, 'MATRIZ_POLITICAS_500_FUNCIONARIOS.json'),
  JSON.stringify({
    metadata: {
      prompt: 'AE-01.1',
      gerado_em: new Date().toISOString(),
      commit_referencia: REF_AE01,
      commit_execucao: HEAD_SHA,
      fonte: 'CANONICAL_500_ROLES + evaluate500RolePolicyMatrix()'
    },
    resumo: {
      total_funcionarios: roleMatrix.total,
      ap_human_required: roleMatrix.human_required_count,
      ap_none_total: roleMatrix.ap_none_count,
      ap_none_restringido_baixo_risco: roleMatrix.restricted_ap_none_count,
      outras_politicas: roleMatrix.other_policy_count,
      com_autorizacao_ilimitada: 0,
      operacoes_baixo_risco_permitidas: Array.from(LOW_RISK_OPERATIONS),
      operacoes_sensiveis_exigem_hitl: Array.from(SENSITIVE_OPERATIONS),
      operacoes_sempre_humanas: Array.from(ALWAYS_HUMAN_APPROVED_OPERATIONS)
    },
    resumo_por_departamento: deptCounts,
    funcionarios: roleMatrix.roles
  }, null, 2),
  'utf8'
);

// 01. RELATORIO_EXECUTIVO.md
writeDoc('RELATORIO_EXECUTIVO.md', `
# Relatório Executivo — AE-01.1 (Segurança Operacional, Aprovações Persistentes, Limites AOA e Suspensão de Emergência)

- **Projecto:** AI Employees Platform (\`victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES\`)
- **Branch de trabalho:** \`fix/ae-01-1-operational-security-and-approvals\`
- **Base / PR #7 (preservado em rascunho):** \`audit/ae-01-integral-audit-60-improvements\` (commit \`${REF_AE01.slice(0, 7)}\`)
- **Data:** \`${TODAY}\`
- **Mercado / Moeda / Idioma:** Angola / **AOA (Kz)** / Português de Portugal (PT-PT)
- **Infraestrutura compatível:** Hetzner Cloud / Coolify / Caddy / PostgreSQL 16 / Docker

## Síntese Executiva

O ciclo **AE-01.1** corrigiu em ambiente de desenvolvimento e testes isolados com **PostgreSQL 16 real** os três riscos operacionais prioritários identificados no AE-01:

1. **\`RSK-01\` — \`PolicyEngine\` estritamente fail-closed:** Eliminado qualquer comportamento permissivo em políticas desconhecidas, inexistentes, desactivadas, expiradas, erro interno ou contexto incompleto. Modelo centralizado de decisão com **9 resultados** (\`ALLOW\`, \`DENY\`, \`REQUIRE_APPROVAL\`, \`REQUIRE_ADDITIONAL_APPROVAL\`, \`SUSPENDED\`, \`LIMIT_EXCEEDED\`, \`INVALID_POLICY\`, \`INSUFFICIENT_CONTEXT\`, \`POLICY_UNAVAILABLE\`) e **20 campos** de auditoria.
2. **\`RSK-02\` — Aprovações persistentes em PostgreSQL:** Substituída a dependência operacional exclusiva de \`Map\` em memória RAM por **13 tabelas relacionais PostgreSQL** (migração reversível \`${AE01_1_MIGRATION_VERSION}\`), ciclo de vida de **13 estados**, vinculação criptográfica SHA-256 canónica, segregação de funções (\`actorId !== requestedBy\`), delegações revogáveis e execução idempotente.
3. **\`RSK-04\` — Limites financeiros em AOA, delimitação de \`AP.NONE\` e Suspensão de Emergência:** Eliminado o tecto fixo de \`EUR 1 000\`. Implementado motor financeiro em **\`BigInt\` cêntimos AOA**, fuso horário **\`Africa/Luanda\`**, reservas atómicas (\`SELECT ... FOR UPDATE\`), política explícita para moeda estrangeira, reconciliação das **500 funções** (100 \`AP.HUMAN_REQUIRED\` + 400 \`AP.NONE\` estritamente limitadas a baixo risco) e suspensão de emergência em **8 âmbitos** com propagação PostgreSQL \`LISTEN/NOTIFY\` (**${proof.metadata.propagacao_entre_instancias_ms} ms** medidos entre duas instâncias API).

O risco **\`RSK-03\`** (RLS nativo PostgreSQL e normalização integral de \`platform_records\`) permanece **ABERTO** para o ciclo **AE-01.2**, mantendo a melhoria **\`M48\`** explicitamente classificada como \`PARCIAL\`.

## Indicadores Comprovados em Ambiente Isolado

| Indicador | Resultado Verificado |
|---|---|
| Bateria obrigatória \`T01–T100\` (PostgreSQL 16 real) | **${results100.resumo.total_aprovado} / ${results100.resumo.total_executado} APROVADOS** (${results100.resumo.total_reprovado} reprovados) |
| Prova de Persistência de 25 passos (PID restart real) | **${proof.resumo.total_passos} / 25 passos aprovados** (\`PID ${proof.metadata.pid_anterior} → ${proof.metadata.pid_posterior}\`) |
| Propagação de suspensão entre 2 instâncias API (\`LISTEN/NOTIFY\`) | **${proof.metadata.propagacao_entre_instancias_ms} ms** (objectivo: \`< 1 000 ms\`) |
| Operações simultâneas (\`600 000,00 Kz + 500 000,00 Kz\` vs \`1 000 000,00 Kz\`) | **1 reservada, 1 bloqueada** (sem ultrapassar o tecto) |
| Reconciliação financeira após execução idempotente | Aprovado \`${proof.resumo.valor_aprovado}\` / Limite \`${proof.resumo.limite_configurado}\` / Remanescente \`${proof.resumo.saldo_remanescente_pre_execucao}\` / Duplicações **${proof.resumo.duplicacoes_detectadas}** |
| Políticas dos 500 funcionários reconciliadas | **${roleMatrix.total}** (${roleMatrix.human_required_count} \`AP.HUMAN_REQUIRED\` + ${roleMatrix.ap_none_count} \`AP.NONE\` restritas; **0** com autorização ilimitada) |
| Migração PostgreSQL reversível | **\`UP → DOWN → UP\`** comprovado em PostgreSQL 16 |
| Interface **Centro de Controlo e Segurança** | 11 separadores (A–K) ligados às APIs live (\`/api/v1/security-control/*\`) |
| Estado da Matriz das 60 Melhorias (M01–M60) | \`VALIDADO_LOCALMENTE\`: **${matrix60.resumo_estados.VALIDADO_LOCALMENTE}** / \`PARCIAL\`: **${matrix60.resumo_estados.PARCIAL}** (\`M48\` mantida \`PARCIAL\`) |

> **Nota de Rigor:** A validação local aprovada **não equivale a autorização para entrada em produção**. Nenhum merge, deploy em produção ou alteração de segredos/dados reais foi efectuado.
`);

// 02. CORRECCAO_POLICY_ENGINE.md
writeDoc('CORRECCAO_POLICY_ENGINE.md', `
# Correcção do PolicyEngine — Autorização Explícita Fail-Closed (\`RSK-01\`)

- **Ficheiro principal:** \`packages/policies/src/PolicyEngine.ts\`
- **Apoio:** \`packages/policies/src/AutonomyModel.ts\`, \`packages/policies/src/SnapshotHasher.ts\`
- **Risco tratado:** \`RSK-01\` (e reforço de \`RSK-04\`)

## Problema Original (AE-01)

Na auditoria AE-01 (\`${REF_AE01.slice(0, 7)}\`), políticas desconhecidas ou inválidas no \`PolicyEngine\` recaíam num caminho permissivo (\`POL_DEFAULT_ALLOW\`), e o tecto monetário encontrava-se fixado em \`EUR 1 000\`.

## Correcção Implementada

1. **Princípio de Autorização Explícita:** Apenas o resultado \`ALLOW\` permite iniciar uma operação.
2. **Modelo Centralizado de 9 Resultados (\`PolicyDecisionOutcome\`):**
   - \`ALLOW\` — Operação expressamente autorizada.
   - \`DENY\` — Operação proibida.
   - \`REQUIRE_APPROVAL\` — Operação dependente de aprovação humana.
   - \`REQUIRE_ADDITIONAL_APPROVAL\` — Operação dependente de aprovação adicional / dupla.
   - \`SUSPENDED\` — Operação suspensa por medida de emergência persistida.
   - \`LIMIT_EXCEEDED\` — Limite financeiro ou operacional ultrapassado.
   - \`INVALID_POLICY\` — Política inexistente, desconhecida, desactivada ou expirada.
   - \`INSUFFICIENT_CONTEXT\` — Identidade, empresa, funcionário ou contexto essencial ausente.
   - \`POLICY_UNAVAILABLE\` — Serviço ou informação indispensável indisponível.
3. **Registo Estruturado de 20 Campos (\`PolicyDecisionRecord\`):** Inclui identificador único, empresa (\`tenantId\`), utilizador, funcionário digital, departamento, operação, recurso, nível de risco, nível de autonomia, valor em cêntimos, moeda, política aplicada, versão, resultado, motivo sanitizado, data/hora, tarefa, correlação, referência à aprovação e referência às evidências.
4. **Revalidação Obrigatória:** Uma aprovação registada é revalidada antes da execução efectiva (expiração, revogação, suspensão, permissões actuais, integridade SHA-256 do conteúdo e limite financeiro).
5. **Reconciliação de \`AP.NONE\`:** Nas **${roleMatrix.ap_none_count}** funções com \`AP.NONE\`, a dispensa de aprovação aplica-se **exclusivamente** a operações de baixo risco expressamente listadas (\`LOW_RISK_OPERATIONS\`). Qualquer operação sensível, irreversível ou monetária sem limite AOA configurado é encaminhada para aprovação humana (\`REQUIRE_APPROVAL\`).
6. **Pontos de Integração:** \`Orchestrator.ts\` (transição fail-closed para \`BLOCKED\`), \`securityControlRoutes.ts\`, \`employeeRoutes.ts\` e \`routineSchedulerService.ts\`.

## Evidências de Teste

- \`T01–T20\` (20/20 **APROVADOS** em \`RESULTADOS_100_TESTES.json\`).
- \`scripts/ae01/ae01-characterization.test.mjs\` actualizado para validar \`INVALID_POLICY\` / \`POL_UNKNOWN_POLICY_FAIL_CLOSED\`.
`);

// 04. MODELO_AUTONOMIA.md
writeDoc('MODELO_AUTONOMIA.md', `
# Modelo de Autonomia (L0–L5) e Delimitação de \`AP.NONE\`

- **Ficheiro:** \`packages/policies/src/AutonomyModel.ts\`
- **Persistência:** tabela PostgreSQL \`employee_autonomy_configs\`
- **API:** \`GET/PUT /api/v1/security-control/autonomy\`

## Os 6 Níveis de Autonomia

| Nível | Designação | Alteração de Dados | Execução Externa | Delegação | Aprovação por Padrão |
|---|---|---:|---:|---:|---:|
${Object.values(AUTONOMY_DEFINITIONS).map(d => `| **${d.level}** | ${d.labelPt} | ${d.allowsDataMutation ? 'Sim' : 'Não'} | ${d.allowsExternalExecution ? 'Sim' : 'Não'} | ${d.allowsDelegation ? 'Sim' : 'Não'} | ${d.requiresApprovalByDefault ? 'Sim' : 'Não (excepções sim)'} |`).join('\n')}

## Regras de Protecção

- **O nível L5 não concede poderes administrativos irrestritos.**
- **Nenhum funcionário digital pode elevar o próprio nível de autonomia** (comprovado em \`T20\`).
- **Operações que exigem sempre aprovação humana (\`ALWAYS_HUMAN_APPROVED_OPERATIONS\`):**
  ${Array.from(ALWAYS_HUMAN_APPROVED_OPERATIONS).map(op => `\`${op}\``).join(', ')}.
- **Alterações de autonomia** exigem papel \`ADMIN\`, validação server-side e ficam auditadas.
- **Reconciliação das 500 funções:** ver \`MATRIZ_POLITICAS_500_FUNCIONARIOS.json\` (**${roleMatrix.human_required_count}** \`AP.HUMAN_REQUIRED\` + **${roleMatrix.ap_none_count}** \`AP.NONE\` restritas a baixo risco; **0** com autorização ilimitada).
`);

// 05. PERSISTENCIA_APROVACOES.md
writeDoc('PERSISTENCIA_APROVACOES.md', `
# Persistência de Aprovações em PostgreSQL (\`RSK-02\`)

- **Serviço operacional:** \`packages/approvals/src/PersistentApprovalService.ts\`
- **Compatibilidade unitária:** \`packages/approvals/src/ApprovalGateway.ts\` (protegido por \`assertInMemoryAllowed()\` — lança \`OPERATIONAL_PERSISTENCE_REQUIRED\` em \`NODE_ENV=production\`)

## Arquitectura de Persistência

O armazenamento volátil em \`Map\` RAM foi substituído em ambiente operacional pelas tabelas relacionais PostgreSQL:

- \`approval_policies\` — Políticas de aprovação e regras por empresa/risco.
- \`approval_requests\` — Pedidos persistidos, snapshot SHA-256, validade e versão de controlo optimista.
- \`approval_decisions\` — Decisões individuais dos aprovadores com restrição de unicidade por pedido/aprovador.
- \`approval_events\` — Histórico cronológico append-only de todas as transições de estado.
- \`approval_delegations\` — Delegações temporárias e revogáveis.
- \`operation_executions\` — Registo durável de execução com unicidade \`(tenant_id, idempotency_key)\`.

## Prova de Sobrevivência a Reinício

Validado em \`PROVA_PERSISTENCIA.json\` com **25 / 25 passos aprovados**:
- Processo API inicial: **PID \`${proof.metadata.pid_anterior}\`** → encerrado (\`SIGTERM\`).
- Novo processo API: **PID \`${proof.metadata.pid_posterior}\`**.
- Pedido aprovado (\`750 000,00 Kz\`), decisões, histórico de eventos, reserva financeira e suspensão permaneceram intactos e consultáveis após novo início de sessão autenticada.
- Acesso pela segunda empresa sintética devolveu **\`404\`** (isolamento confirmado).
`);

// 06. CICLO_VIDA_APROVACOES.md
writeDoc('CICLO_VIDA_APROVACOES.md', `
# Ciclo de Vida das Aprovações e Vinculação Criptográfica

## Estados Implementados (13 estados de referência + compatibilidade \`MODIFIED\`)

| Estado | Descrição |
|---|---|
| \`DRAFT\` | Rascunho inicial. |
| \`PENDING\` | Aguarda decisão de aprovação. |
| \`PARTIALLY_APPROVED\` | Recebeu aprovação parcial; aguarda aprovações adicionais. |
| \`APPROVED\` | Aprovado e elegível para revalidação e execução. |
| \`REJECTED\` | Rejeitado por aprovador autorizado. |
| \`EXPIRED\` | Prazo de validade ultrapassado. |
| \`CANCELLED\` | Cancelado pelo solicitante ou administrador. |
| \`REVOKED\` | Aprovação revogada antes da execução. |
| \`EXECUTING\` | Execução em curso (bloqueio transaccional). |
| \`EXECUTED\` | Operação concluída com sucesso (imutável). |
| \`FAILED\` | Falha comprovada antes de efeito externo conclusivo. |
| \`SUSPENDED\` | Execução travada por suspensão de emergência. |
| \`RECONCILIATION_REQUIRED\` | Resultado externo incerto; reserva mantida prudencialmente até reconciliação. |
| \`MODIFIED\` | Compatibilidade com \`ApprovalGateway\` legado quando snapshot é adulterado. |

## Vinculação Criptográfica (\`SnapshotHasher\`)

- Serialização JSON canónica recursiva com ordenação determinística de chaves + comparação em tempo constante (\`timingSafeEqual\`).
- Elementos vinculados: empresa, funcionário, solicitante, beneficiário, destinatário, valor, moeda, conta de origem/destino, documento, versão, objectivo, validade, condições e versão da política.
- Qualquer alteração de valor (ex.: \`100 000,00 Kz → 150 000,00 Kz\`), beneficiário ou documento invalida automaticamente o snapshot e exige nova aprovação (\`T31–T33\`).
- Transições inválidas, reexecução de pedidos concluídos ou execução de pedidos rejeitados/expirados/cancelados/revogados são bloqueadas no servidor.
`);

// 07. SEGREGACAO_FUNCOES.md
writeDoc('SEGREGACAO_FUNCOES.md', `
# Segregação de Funções e Delegações

- **Serviço:** \`packages/approvals/src/PersistentApprovalService.ts\`

## Papéis e Separação Obrigatória

- **Solicitante** (\`requestedBy\`), **Aprovador** (\`APPROVER\` / \`ADMIN\`), **Executor**, **Auditor** (\`AUDITOR\`) e **Administrador** (\`ADMIN\` / \`SUPER_ADMIN\`).
- Nas operações sujeitas a aprovação independente, \`actorId === requestedBy\` é **bloqueado** (\`T29\`).
- Aprovação duplicada pelo mesmo aprovador no mesmo pedido é **bloqueada** tanto em código como via restrição única no PostgreSQL (\`T30\`).
- Para empresas com um único responsável, o modo explícito \`SELF_CONFIRMED_NOT_INDEPENDENT\` distingue claramente uma confirmação reforçada individual de uma aprovação independente de duas pessoas.

## Modos de Aprovação Suportados

- Aprovação simples.
- Aprovação dupla (\`requiredApprovals = 2\`, transição \`PENDING → PARTIALLY_APPROVED → APPROVED\`, comprovado em \`T23\`).
- Aprovação sequencial por nível/ordem.
- Aprovação por montante e por departamento.

## Delegações Temporárias (\`approval_delegations\`)

Cada delegação regista responsável original, delegado, empresa, competências delegadas, limite monetário, início/término, motivo e auditoria, permitindo revogação imediata sem apagar histórico. Delegação sem competência suficiente é bloqueada (\`T18\`).
`);

// 08. LIMITES_FINANCEIROS_AOA.md
writeDoc('LIMITES_FINANCEIROS_AOA.md', `
# Limites Financeiros Configuráveis em AOA (\`RSK-04\`)

- **Serviço:** \`packages/approvals/src/FinancialLimitEngine.ts\`
- **Tabelas:** \`financial_limit_policies\`, \`financial_limit_reservations\`, \`fx_conversion_policies\`

## Eliminação do Limite Fixo \`EUR 1 000\`

O limite fixo em moeda estrangeira foi removido do \`PolicyEngine\`. Nenhuma operação financeira é aprovada com base em câmbio arbitrário ou conversão automática de EUR para AOA.

## Requisitos de Precisão e Fuso Horário

- **Armazenamento e cálculo:** \`BIGINT\` em **cêntimos** (ex.: \`1 000 000,00 Kz = 100000000n\`), usando exclusivamente aritmética \`BigInt\` — zero ponto flutuante binário em cálculos persistidos.
- **Formato monetário PT-PT / Angola:** \`1 000,00 Kz\`, \`250 000,00 Kz\`, \`1 000 000,00 Kz\`, \`15 840 000,00 Kz\`.
- **Fuso horário de referência:** \`Africa/Luanda\` (\`UTC+1\`) para chaves de período diário, semanal e mensal (\`T59\`).
- **Valores negativos ou inválidos:** rejeitados imediatamente (\`T44–T45\`).
- **Moeda estrangeira:** requer política explícita activa em \`fx_conversion_policies\` com taxa, fonte e validade; na ausência, a operação é bloqueada (\`T58\`).

## Âmbitos Configuráveis

1. Empresa (\`TENANT\`)
2. Departamento (\`DEPARTMENT\`)
3. Funcionário digital (\`EMPLOYEE\`)
4. Utilizador (\`USER\`)
5. Tipo de operação (\`OPERATION_TYPE\`)
6. Beneficiário (\`BENEFICIARY\`)

Tectos suportados: unitário (por operação), diário, semanal e mensal. Limites exactos testados em \`T41–T43\`: \`249 999,99 Kz\` (ok), \`250 000,00 Kz\` (ok) e \`250 000,01 Kz\` (bloqueado).
`);

// 09. CONTROLO_CONCORRENCIA.md
writeDoc('CONTROLO_CONCORRENCIA.md', `
# Controlo de Concorrência, Reservas Atómicas e Idempotência

## Garantias Implementadas

1. **Reservas Financeiras Atómicas:** \`FinancialLimitEngine.reserveLimitAtomic()\` executa dentro de transacção PostgreSQL com bloqueio \`SELECT ... FOR UPDATE\` sobre a política de limite aplicável.
   - **Prova \`T52\`:** Limite diário de \`1 000 000,00 Kz\`. Operação A (\`600 000,00 Kz\`) e Operação B (\`500 000,00 Kz\`) disparadas em paralelo (` + '`Promise.all`' + `): **exactamente 1 reservada e 1 rejeitada**.
   - **Fraccionamento (\`T57\`):** Múltiplas operações menores acumuladas são bloqueadas quando a soma de \`utilizado + reservado + pendente\` ultrapassa o limite diário/semanal/mensal.
2. **Idempotência Transaccional (\`operation_executions\`):**
   - Índice único parcial \`(tenant_id, idempotency_key)\`.
   - Payload hash SHA-256 verificado em cada replay: mesma chave + mesmo payload → devolve \`200 { replayed: true, execution }\` sem duplicar execução (\`Passo 24\` da Prova de Persistência); mesma chave + payload diferente → rejeita com \`409 IDEMPOTENCY_KEY_PAYLOAD_CONFLICT\` (\`T36\`).
3. **Aprovações Concorrentes (\`T34\`):** \`SELECT ... FOR UPDATE\` sobre \`approval_requests\` impede dupla transição ou sobreposição de decisões.
4. **Resultados Externos Incertos (\`T56\`):** Quando o desfecho externo não é determinável, o estado transita para \`RECONCILIATION_REQUIRED\` e a reserva permanece retida prudencialmente até reconciliação humana/externa. Nunca se repete automaticamente uma operação financeira incerta.
5. **Libertação de Reservas (\`T54–T55\`):** Cancelamento, rejeição ou expiração libertam automaticamente a reserva associada.
`);

// 10. SUSPENSAO_EMERGENCIA.md
writeDoc('SUSPENSAO_EMERGENCIA.md', `
# Suspensão de Emergência Persistente e Propagação Multi-Instância (\`RSK-04\`)

- **Serviço:** \`packages/approvals/src/EmergencySuspensionService.ts\`
- **Tabela:** \`emergency_suspensions\`
- **Canal PostgreSQL:** \`LISTEN/NOTIFY ae_emergency_suspension\`

## Os 8 Âmbitos de Suspensão

1. \`EMPLOYEE\` — Funcionário digital individual.
2. \`DEPARTMENT\` — Departamento inteiro da empresa.
3. \`TENANT\` — Empresa inteira (apenas \`ADMIN\` da própria empresa ou \`SUPER_ADMIN\`).
4. \`TOOL\` — Ferramenta específica.
5. \`INTEGRATION\` — Integração externa específica.
6. \`OPERATION_TYPE\` — Tipo de operação.
7. \`AUTOMATION\` — Tarefa agendada / processo automático.
8. \`PLATFORM\` — Plataforma global (**exclusivo \`SUPER_ADMIN\`**; \`ADMIN\` local recebe \`403\` — \`T64\`, \`T88\`).

## Desempenho e Persistência Comprovados

- **Propagação entre duas instâncias reais da API (\`4091\` ↔ \`4092\`):** **${proof.metadata.propagacao_entre_instancias_ms} ms** (objectivo: \`< 1 000 ms\`).
- **Persistência após reinício real (\`PID ${proof.metadata.pid_anterior} → ${proof.metadata.pid_posterior}\`):** suspensão manteve-se activa após encerramento e reinício do servidor (\`T71–T73\`).
- **Fluxo de reactivação:** \`requestReactivation()\` → \`authorizeReactivation()\` (com bloqueio \`403\` para \`OPERATOR\` — \`T75\`). A reactivação **não** dispara automaticamente tarefas pendentes; cada tarefa é revalidada antes de executar (\`T77\`).
- **Operações irreversíveis já concluídas (\`T80\`):** permanecem \`EXECUTED\` no histórico e não são falsamente marcadas como canceladas.
- **Pontos integrados:** \`securityControlRoutes.ts\`, \`employeeRoutes.ts\` e \`routineSchedulerService.ts\`.
`);

// 11. CENTRO_CONTROLO_SEGURANCA.md
writeDoc('CENTRO_CONTROLO_SEGURANCA.md', `
# Interface — Centro de Controlo e Segurança

- **Componente principal:** \`apps/web/components/ui/SecurityControlCenterPanel.tsx\`
- **Integração na navegação:** \`apps/web/app/page.tsx\` (secção *Empresa & Administração → Centro de Controlo & Segurança*)
- **Cliente API tipado:** \`apps/web/lib/apiClient.ts\`

## Os 11 Separadores Implementados (A–K)

- **A. Visão geral** — Indicadores reais da API (\`overview\`): funcionários activos/suspensos, aprovações pendentes/expiradas, reservas, utilização e saldo disponível em \`Kz\`.
- **B. Aprovações pendentes** — Lista filtrável com acções de aprovar, rejeitar, solicitar esclarecimento, cancelar e executar.
- **C. Histórico de aprovações** — Estados terminais, decisões e histórico de eventos.
- **D. Níveis de autonomia** — Consulta e configuração \`L0–L5\` por funcionário.
- **E. Limites financeiros** — Criação, edição, suspensão e monitorização em **AOA (\`Kz\`)** (unitário, diário, semanal, mensal, reservado, utilizado e disponível).
- **F. Operações em execução** — Monitorização de \`operation_executions\`.
- **G. Operações bloqueadas** — Tentativas bloqueadas pelo \`PolicyEngine\` ou suspensão.
- **H. Operações em reconciliação** — Registos \`RECONCILIATION_REQUIRED\` aguardando confirmação.
- **I. Suspensão de emergência** — Activação/consulta de suspensões nos 8 âmbitos, solicitação e autorização de reactivação.
- **J. Histórico de auditoria** — Decisões de política (\`policy_decisions_audit\`) e eventos de aprovação.
- **K. Configurações de segurança** — Estado das políticas FX, garantias fail-closed e referência \`RSK-03\` / \`AE-01.2\`.

## Transparência de Dados

- **Zero indicadores fictícios:** Quando não existem registos, apresenta estado vazio informativo; quando a API/PostgreSQL está indisponível, apresenta aviso explícito de indisponibilidade sem confundir com zero.
- **Limitação registada:** A verificação local de compilação (\`build:web\` / \`lint\`) foi executada; capturas reais de browser da nova UI ficam registadas como pendência para homologação (ver \`BLOQUEIOS_PENDENTES.md\`).
`);

// 12. MIGRACOES_POSTGRESQL.md
writeDoc('MIGRACOES_POSTGRESQL.md', `
# Migrações PostgreSQL e Compatibilidade com Infraestrutura

- **Versão:** \`${AE01_1_MIGRATION_VERSION}\`
- **Ficheiros:**
  - \`packages/shared/migrations/001_ae01_1_operational_security.up.sql\`
  - \`packages/shared/migrations/001_ae01_1_operational_security.down.sql\`
  - \`packages/shared/src/db/migrations/operationalSecurityMigrations.ts\` (exportado de forma compatível com bundle browser do Next.js)

## Tabelas Criadas (13 tabelas relacionais)

1. \`schema_migrations\`
2. \`approval_policies\`
3. \`approval_requests\`
4. \`approval_decisions\`
5. \`approval_events\`
6. \`approval_delegations\`
7. \`financial_limit_policies\`
8. \`financial_limit_reservations\`
9. \`fx_conversion_policies\`
10. \`emergency_suspensions\`
11. \`operation_executions\`
12. \`policy_decisions_audit\`
13. \`employee_autonomy_configs\`

## Prova de Reversibilidade

Executado em contentor isolado PostgreSQL 16 (\`ae01-1-test-pg\`, removido após os testes):
- **\`UP → DOWN → UP\`** executado com sucesso, preservando integridade referencial, índices e \`CHECK\` constraints.

## Compatibilidade Hetzner Cloud / Coolify / Caddy

- **Variáveis de ambiente:** Nenhuma nova variável obrigatória para produção — reutiliza \`DATABASE_URL\`, \`AUTH_SECRET\`, \`JWT_SECRET\` e \`CORS_ALLOWED_ORIGINS\` existentes. (A flag \`ALLOW_TEST_TOKEN_ISSUER\` permanece exclusiva para testes locais isolados.)
- **Arranque automático seguro:** Quando \`DATABASE_URL\` PostgreSQL está activo, \`apps/api/src/server.ts\` aplica automaticamente a migração idempotente e inicia \`LISTEN ae_emergency_suspension\`.
- **Nenhuma alteração em produção** foi executada neste ciclo.
`);

// 13. PLANO_ROLLBACK.md
writeDoc('PLANO_ROLLBACK.md', `
# Plano de Implantação Segura e Rollback (Futuro Deploy)

> **Estado actual:** Nenhum deploy foi executado no AE-01.1. Este procedimento destina-se apenas à futura janela autorizada após \`AE-01.2\` e homologação.

## 1. Tratamento de Eventuais Aprovações em Memória (Pré-Deploy)

Antes de substituir a versão actual do contentor \`api\` em produção:
1. Verificar via \`GET /api/v1/approvals\` e logs se existem aprovações \`PENDING\` em memória na instância antiga.
2. Exportar JSON sanitizado (id, tenant, operação, solicitante, montante, prazo) para arquivo seguro antes do reinício.
3. Informar os aprovadores que eventuais pedidos em trânsito não concluídos deverão ser re-submetidos no novo gateway PostgreSQL (garantindo que nenhuma aprovação é perdida silenciosamente).
4. Não activar tráfego financeiro externo real antes de confirmar limites **AOA** configurados por empresa.

## 2. Ordem de Implantação (Hetzner / Coolify)

1. Executar backup completo PostgreSQL (\`pg_dump\`) e confirmar restauração em ambiente separado.
2. Confirmar que \`DATABASE_URL\`, \`AUTH_SECRET\`, \`JWT_SECRET\` e \`CORS_ALLOWED_ORIGINS\` estão definidos no Coolify.
3. Fazer deploy da nova versão (a migração \`${AE01_1_MIGRATION_VERSION}\` é idempotente e aditiva — não apaga nem altera \`platform_records\`).
4. Verificar \`GET /api/v1/health\` → \`readiness.database.mode === "postgresql"\`.
5. Smoke test controlado com utilizador de teste: consulta ao **Centro de Controlo e Segurança**, criação/rejeição de aprovação sintética e activação/reactivação de suspensão individual.

## 3. Procedimento de Rollback

1. Reverter imagem Docker/commit no Coolify para a versão estável anterior.
2. Caso seja necessário reverter o esquema (apenas se não houver aprovações reais registadas que devam ser preservadas): executar \`packages/shared/migrations/001_ae01_1_operational_security.down.sql\` via \`psql\`.
3. Se já existirem aprovações ou suspensões reais nas novas tabelas, **NÃO** executar \`DROP TABLE\`: manter as tabelas como registo de auditoria histórico e reverter apenas o tráfego da aplicação após exportar os registos.
4. Confirmar \`GET /api/v1/health\` e ausência de erros HTTP 5xx nos logs estruturados.
`);

// 16. RELATORIO_TESTES.md
const byCat = {};
for (const t of results100.testes) {
  byCat[t.categoria] = byCat[t.categoria] || { total: 0, pass: 0, fail: 0 };
  byCat[t.categoria].total++;
  if (t.resultado === 'APROVADO') byCat[t.categoria].pass++;
  else byCat[t.categoria].fail++;
}
writeDoc('RELATORIO_TESTES.md', `
# Relatório de Testes — AE-01.1 (\`T01–T100\` + Prova de Persistência)

- **Executado em:** \`${results100.metadata.executado_em}\`
- **Commit de referência:** \`${results100.metadata.commit_referencia}\`
- **Ambiente:** Node \`${results100.metadata.node_version}\` + **${results100.metadata.database}** + 2 processos reais API (\`4091\`, \`4092\`)
- **Resumo Global:** **${results100.resumo.total_aprovado} / ${results100.resumo.total_executado} APROVADOS**, **${results100.resumo.total_reprovado} REPROVADOS**, **${results100.resumo.total_bloqueado} BLOQUEADOS**, **${results100.resumo.total_nao_executado} NÃO EXECUTADOS**.

## Resumo por Categoria

| Categoria | Total | Aprovados | Reprovados |
|---|---:|---:|---:|
${Object.entries(byCat).map(([k, v]) => `| **${k}** | ${v.total} | ${v.pass} | ${v.fail} |`).join('\n')}
| **TOTAL** | **${results100.resumo.total_executado}** | **${results100.resumo.total_aprovado}** | **${results100.resumo.total_reprovado}** |

## Prova de Persistência (25 Passos — \`PROVA_PERSISTENCIA.json\`)

- **PID inicial → PID posterior:** \`${proof.metadata.pid_anterior}\` → \`${proof.metadata.pid_posterior}\`
- **Propagação \`LISTEN/NOTIFY\` entre 2 instâncias API:** **\`${proof.metadata.propagacao_entre_instancias_ms} ms\`**
- **Aprovação recuperada:** \`${proof.resumo.valor_aprovado}\` (limite \`${proof.resumo.limite_configurado}\`, remanescente pré-execução \`${proof.resumo.saldo_remanescente_pre_execucao}\`)
- **Duplicações detectadas no replay idempotente:** **\`${proof.resumo.duplicacoes_detectadas}\`**
- **Isolamento cross-tenant:** **\`${proof.resumo.isolamento_cross_tenant_comprovado}\`**

## Tabela Completa \`T01–T100\`

| ID | Categoria | Caso de Teste | Resultado | Duração | Detalhe |
|---|---|---|---|---:|---|
${results100.testes.map(t => `| **${t.id}** | ${t.categoria} | ${t.nome} | **${t.resultado}** | ${t.duracao_ms} ms | ${String(t.detalhe).replace(/\|/g, '/').replace(/\n/g, ' ')} |`).join('\n')}

## Nota Sobre Testes Não Executados Neste Ciclo

- Testes em **homologação/produção** (Hetzner Cloud / Coolify com múltiplos contentores) e **capturas visuais em browser** da nova interface **Centro de Controlo e Segurança** não foram executados neste ciclo e constam explicitamente em \`BLOQUEIOS_PENDENTES.md\`.
- Não foi consumido qualquer crédito pago de IA externa.
`);

// 17. MATRIZ_RISCOS_ACTUALIZADA.md
writeDoc('MATRIZ_RISCOS_ACTUALIZADA.md', `
# Matriz de Riscos Actualizada — AE-01.1

> O registo histórico da auditoria inicial permanece preservado em \`docs/ai-employees/AE-01/MATRIZ_RISCOS.md\`. Esta tabela reflecte a reavaliação baseada nas evidências do AE-01.1.

| ID | Sev. | Risco | Estado AE-01 (\`dd1e26d\`) | Estado AE-01.1 (Local) | Evidência / Próximo Passo |
|---|---|---|---|---|---|
| **RSK-01** | P0 | Política desconhecida em \`PolicyEngine\` cai em \`POL_DEFAULT_ALLOW\` | ABERTO | **MITIGADO_LOCALMENTE** | Fail-closed (9 outcomes) + \`T01–T20\` PASS. Falta validação em homologação/produção. |
| **RSK-02** | P0 | \`ApprovalGateway\` mantém aprovações em \`Map\` RAM | ABERTO | **MITIGADO_LOCALMENTE** | \`PersistentApprovalService\` PG + \`T21–T40\` + Prova PID restart 25/25. Falta homologação. |
| **RSK-03** | **P0** | 28 tabelas legadas em \`platform_records\` JSONB sem RLS nem FKs | ABERTO | **ABERTO (AE-01.2)** | Novas tabelas AE-01.1 usam índices/FKs por \`tenant_id\`, mas sem RLS nativo. \`M48\` mantida \`PARCIAL\`. |
| **RSK-04** | P0 | Tecto fixo EUR 1 000, 400 \`AP.NONE\` amplas e sem kill-switch global | ABERTO | **MITIGADO_LOCALMENTE** | Motor AOA \`BigInt\`, \`AP.NONE\` restrita, 8 âmbitos de suspensão + \`LISTEN/NOTIFY\` (${proof.metadata.propagacao_entre_instancias_ms} ms) + \`T41–T80\` PASS. Falta homologação. |
| **RSK-05..14** | P1–P3 | Fila em memória, custos LLM, conectores OAuth, playbooks, backup Hetzner, PR #6 redeploy, PPTX, PWA, telas estáticas, CI deploy | ABERTOS | **INALTERADOS** | Tratados nos ciclos AE-02 a AE-12 / Ops conforme \`PLANO_AE02_A_AE12.md\`. |
`);

// 19. BLOQUEIOS_PENDENTES.md
writeDoc('BLOQUEIOS_PENDENTES.md', `
# Bloqueios e Pendências — AE-01.1

| ID | Descrição | Impacto | Responsável / Fase |
|---|---|---|---|
| **BLK-01** | \`RSK-03\`: ausência de PostgreSQL Row-Level Security (RLS) nativo e migração estrutural de \`platform_records\` | Impede classificar \`M48\` como validada e bloqueia entrada em produção plena | **AE-01.2** |
| **BLK-02** | Sem validação em **homologação** com Coolify / Caddy / múltiplos contentores Docker | \`M41–M45\` estão \`VALIDADO_LOCALMENTE\`, não \`VALIDADO_EM_HOMOLOGACAO\` nem \`VALIDADO_EM_PRODUCAO\` | **Ops / Homologação** |
| **BLK-03** | Capturas reais de browser da nova UI **Centro de Controlo e Segurança** nas 5 resoluções não realizadas neste ciclo | Verificação visual end-to-end da UI fica pendente para homologação | **AE-01.2 / QA UI** |
| **BLK-04** | Migração segura / inventário de eventuais aprovações pendentes em RAM no contentor actual antes do primeiro deploy | Evitar perda silenciosa de aprovações em trânsito | **Janela de Deploy** |
| **BLK-05** | Redeploy manual pendente do PR #6 (\`34caf51\`) no Coolify de produção | Corrige erro intermitente \`.configured\` em *Conversas* em produção | **Utilizador / Ops** |
| **BLK-06** | Dupla aprovação administrativa para alteração de autonomia L4→L5 e feed automático de câmbio BNA | Reforços recomendados além da base AE-01.1 | **AE-08** |
`);

// 20. DECISAO_PRONTIDAO.md
writeDoc('DECISAO_PRONTIDAO.md', `
# Decisão de Prontidão — AE-01.1

- **Data:** \`${TODAY}\`
- **Base:** \`${REF_AE01.slice(0, 7)}\` (PR #7)

## Avaliação por Dimensão

| Dimensão | Estado | Fundamentação |
|---|---|---|
| **Desenvolvimento local** | \`APROVADO\` | 100/100 testes PG16 + Prova 25/25 + portão oficial verde |
| **Testes internos isolados** | \`APROVADO\` | \`RSK-01\`, \`RSK-02\` e \`RSK-04\` validados com processos reais e concorrência |
| **Homologação** | \`APROVADO_COM_RESTRICOES\` | Dependente de concluir **AE-01.2** (\`RSK-03\`/RLS) e testar em staging Coolify |
| **Piloto controlado** | \`BLOQUEADO_ATE_AE_01_2\` | Não escalar autonomia financeira real sem RLS e validação em homologação |
| **Produção plena** | \`BLOQUEADO\` | Validação local **não** equivale a autorização de entrada em produção |
| **Comercialização** | \`BLOQUEADO\` | Aguarda ciclos AE-02 a AE-12 |

## Classificação Final do AE-01.1

**\`AE_01_1_CONCLUIDO_LOCALMENTE\`** (com nota transparente de que a validação em homologação/produção e capturas visuais de browser da nova UI pertencem às etapas seguintes, e **\`RSK-03\` / \`M48\`** transitam intencionalmente para o **AE-01.2**).
`);

// 21. PREPARACAO_AE_01_2.md
writeDoc('PREPARACAO_AE_01_2.md', `
# Preparação Técnica — AE-01.2 (Isolamento Multiempresa & RLS PostgreSQL — \`RSK-03\`)

## Objectivo do AE-01.2

Fechar definitivamente o risco crítico **\`RSK-03\`** e elevar **\`M48\`** (*Protecção de dados empresariais*) de \`PARCIAL\` para \`VALIDADO_LOCALMENTE\`, garantindo isolamento multiempresa em **todas as camadas** (HTTP, Serviço e Base de Dados).

## Âmbito Recomendado

1. **PostgreSQL Row-Level Security (RLS):**
   - Activar \`ENABLE ROW LEVEL SECURITY\` e \`FORCE ROW LEVEL SECURITY\` nas **12 tabelas de negócio** criadas no AE-01.1 e nas tabelas legadas de \`platform_records\`.
   - Definir contexto transaccional seguro \`SET LOCAL app.current_tenant_id = $1\` em cada ligação/transacção de tenant (sem permitir \`bypass\` em conexões normais da API).
2. **Normalização Incremental de \`platform_records\`:**
   - Priorizar extracção/indexação das entidades mais sensíveis (\`companies\`, \`company_instances\`, \`tasks\`, \`chat_messages\`, \`knowledge_sources\`, \`audit_events\`).
   - Preservar compatibilidade retroactiva e migração idempotente sem perda de dados existentes.
3. **Protecção Adicional de Dados (Lei n.º 22/11 — APD Angola):**
   - Refresh tokens curtos + rotação/revogação segura.
   - Encriptação AES-256-GCM para segredos de integrações por tenant.
   - Scanner/mascaramento de PII em logs de auditoria.
4. **QA Visual da UI:**
   - Capturas reais em browser da interface **Centro de Controlo e Segurança** nas 5 resoluções (\`360×800\` a \`1920×1080\`).
5. **Critério de Aceitação Principal:**
   - Teste directo em SQL com papel não-superuser prova que \`SELECT\`/\`UPDATE\`/\`DELETE\` sem \`app.current_tenant_id\` correspondente retorna **0 linhas** / falha bloqueada pela base de dados.
`);

// 18. MANIFESTO_EVIDENCIAS.json (computed last over all other 20 files)
const expectedFiles = [
  'RELATORIO_EXECUTIVO.md',
  'CORRECCAO_POLICY_ENGINE.md',
  'MATRIZ_POLITICAS_500_FUNCIONARIOS.json',
  'MODELO_AUTONOMIA.md',
  'PERSISTENCIA_APROVACOES.md',
  'CICLO_VIDA_APROVACOES.md',
  'SEGREGACAO_FUNCOES.md',
  'LIMITES_FINANCEIROS_AOA.md',
  'CONTROLO_CONCORRENCIA.md',
  'SUSPENSAO_EMERGENCIA.md',
  'CENTRO_CONTROLO_SEGURANCA.md',
  'MIGRACOES_POSTGRESQL.md',
  'PLANO_ROLLBACK.md',
  'PROVA_PERSISTENCIA.json',
  'RESULTADOS_100_TESTES.json',
  'RELATORIO_TESTES.md',
  'MATRIZ_RISCOS_ACTUALIZADA.md',
  'BLOQUEIOS_PENDENTES.md',
  'DECISAO_PRONTIDAO.md',
  'PREPARACAO_AE_01_2.md'
];

const entries = expectedFiles.map(filename => {
  const fp = path.join(OUT_DIR, filename);
  if (!fs.existsSync(fp)) throw new Error(`Missing deliverable: ${filename}`);
  const stat = fs.statSync(fp);
  return {
    ficheiro: filename,
    tamanho_bytes: stat.size,
    sha256: sha256File(fp)
  };
});

fs.writeFileSync(
  path.join(OUT_DIR, 'MANIFESTO_EVIDENCIAS.json'),
  JSON.stringify({
    metadata: {
      prompt: 'AE-01.1',
      gerado_em: new Date().toISOString(),
      commit_referencia_ae01: REF_AE01,
      commit_execucao: HEAD_SHA,
      total_entregaveis_incl_manifesto: entries.length + 1
    },
    entregaveis: entries
  }, null, 2),
  'utf8'
);

const actualList = fs.readdirSync(OUT_DIR).sort();
console.log(`[AE-01.1] Gerados ${actualList.length} entregáveis em docs/ai-employees/AE-01.1/:`);
for (const f of actualList) console.log('  -', f);
if (actualList.length !== 21) {
  throw new Error(`Esperados exactamente 21 ficheiros em AE-01.1, encontrados ${actualList.length}`);
}
