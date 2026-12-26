# Integridade Transaccional

- Operações multi-entidade encapsuladas em `BEGIN ... COMMIT / ROLLBACK` via `withTenantContext()`.
- **D26–D33 comprovados:** criação atómica de tarefa/etapa e aprovação/evento; reserva financeira atómica `FOR UPDATE` (concorrência 500k + 500k sobre 750k disponíveis aprova apenas 1); falha parcial por CHECK constraint executa `ROLLBACK` completo com **0 registos órfãos**; `UNIQUE (tenant_id, idempotency_key)` impede execuções duplicadas (`23505`).
