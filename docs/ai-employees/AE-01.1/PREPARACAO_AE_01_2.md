# Preparação Técnica — AE-01.2 (Isolamento Multiempresa & RLS PostgreSQL — `RSK-03`)

## Objectivo do AE-01.2

Fechar definitivamente o risco crítico **`RSK-03`** e elevar **`M48`** (*Protecção de dados empresariais*) de `PARCIAL` para `VALIDADO_LOCALMENTE`, garantindo isolamento multiempresa em **todas as camadas** (HTTP, Serviço e Base de Dados).

## Âmbito Recomendado

1. **PostgreSQL Row-Level Security (RLS):**
   - Activar `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY` nas **12 tabelas de negócio** criadas no AE-01.1 e nas tabelas legadas de `platform_records`.
   - Definir contexto transaccional seguro `SET LOCAL app.current_tenant_id = $1` em cada ligação/transacção de tenant (sem permitir `bypass` em conexões normais da API).
2. **Normalização Incremental de `platform_records`:**
   - Priorizar extracção/indexação das entidades mais sensíveis (`companies`, `company_instances`, `tasks`, `chat_messages`, `knowledge_sources`, `audit_events`).
   - Preservar compatibilidade retroactiva e migração idempotente sem perda de dados existentes.
3. **Protecção Adicional de Dados (Lei n.º 22/11 — APD Angola):**
   - Refresh tokens curtos + rotação/revogação segura.
   - Encriptação AES-256-GCM para segredos de integrações por tenant.
   - Scanner/mascaramento de PII em logs de auditoria.
4. **QA Visual da UI:**
   - Capturas reais em browser da interface **Centro de Controlo e Segurança** nas 5 resoluções (`360×800` a `1920×1080`).
5. **Critério de Aceitação Principal:**
   - Teste directo em SQL com papel não-superuser prova que `SELECT`/`UPDATE`/`DELETE` sem `app.current_tenant_id` correspondente retorna **0 linhas** / falha bloqueada pela base de dados.
