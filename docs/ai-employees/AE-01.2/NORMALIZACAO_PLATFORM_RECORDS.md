# Normalização Progressiva de `platform_records`

| # | Entidade | Origem | Destino / Estratégia |
|---|---|---|---|
| 01 | Empresas | platform_records[companies] (JSONB) | tenants (relacional + RLS) |
| 02 | Utilizadores | platform_records[users] (JSONB) + SQLite auth_identity.db | users_rel (relacional) + users legacy |
| 03 | Associações user-empresa | Inexistente (1:1) | user_tenant_memberships (N:N + RLS + revogação) |
| 04 | Perfis (roles) | JSON array em users | CHECK constraint em user_tenant_memberships |
| 05 | Permissões | JSON array em JWT/users | permissions_json por associação empresarial |
| 06 | Departamentos | Texto livre | departments (relacional + RLS) |
| 07 | Catálogo 500 funcionários | Código estático RolePackRegistry | Catálogo global partilhado (preservado: 500) |
| 08 | Funcionários contratados | platform_records[company_instances] | hired_employees (relacional + UNIQUE + RLS) |
| 09 | Conversas | Inexistente (implícito por roleKey) | conversations (relacional + RLS) |
| 10 | Mensagens | platform_records[chat_messages] | chat_messages_rel (FK composta + RLS) |
| 11 | Tarefas | platform_records[tasks] | tasks_rel (relacional + BIGINT + RLS) |
| 12 | Etapas de tarefas | Inexistente | task_steps (FK composta + RLS) |
| 13 | Execuções | operation_executions (001) | operation_executions (001 + RLS) |
| 14 | Documentos | platform_records[uploaded_documents] | documents (FK composta + SHA-256 + RLS) |
| 15 | Versões de documentos | Inexistente | document_versions (FK composta + RLS) |
| 16 | Aprovações | approval_requests (001) | approval_requests (001 + RLS) |
| 17 | Decisões | approval_decisions (001) | approval_decisions (001 + RLS + sem DELETE runtime) |
| 18 | Limites financeiros | financial_limit_policies (001) | financial_limit_policies (001 + RLS) |
| 19 | Reservas financeiras | financial_limit_reservations (001) | financial_limit_reservations (001 + RLS) |
| 20 | Consumos financeiros | Reservas CONSUMED em 001 | Reservas CONSUMED (BIGINT cêntimos AOA) |
| 21 | Suspensões | emergency_suspensions (001) | emergency_suspensions (001 + RLS c/ leitura PLATFORM) |
| 22 | Delegações | approval_delegations (001) | approval_delegations (001 + RLS) |
| 23 | Notificações | Toast RAM frontend | Plano AE-03 (não crítico RSK-03) |
| 24 | Integrações | ConnectorRegistry Map | Plano AE-09 (cofre OAuth por tenant) |
| 25 | Configurações empresariais | platform_records[company_branding/whitelabel] | Mantido em platform_records com tenant_id + RLS |
| 26 | Subscrições | platform_records[subscriptions] | Mantido em platform_records com tenant_id + RLS (plano AE-09) |
| 27 | Consumo de recursos | platform_records[ledger_events] | Mantido em platform_records com tenant_id + RLS (plano AE-06) |
| 28 | Eventos de auditoria | platform_records[audit_events] + policy_decisions_audit | audit_events_rel + policy_decisions_audit (RLS + sem UPDATE/DELETE) |
| 29 | Filas de trabalho | worker_queue_jobs (002) | worker_queue_jobs (002 + RLS) |
| 30 | Tarefas agendadas | platform_records[scheduled_routines/routine_runs] | Mantido em platform_records com tenant_id + RLS (plano AE-04) |
