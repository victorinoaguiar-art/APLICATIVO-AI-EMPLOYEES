# Controlo de Concorrência, Reservas Atómicas e Idempotência

## Garantias Implementadas

1. **Reservas Financeiras Atómicas:** `FinancialLimitEngine.reserveLimitAtomic()` executa dentro de transacção PostgreSQL com bloqueio `SELECT ... FOR UPDATE` sobre a política de limite aplicável.
   - **Prova `T52`:** Limite diário de `1 000 000,00 Kz`. Operação A (`600 000,00 Kz`) e Operação B (`500 000,00 Kz`) disparadas em paralelo (`Promise.all`): **exactamente 1 reservada e 1 rejeitada**.
   - **Fraccionamento (`T57`):** Múltiplas operações menores acumuladas são bloqueadas quando a soma de `utilizado + reservado + pendente` ultrapassa o limite diário/semanal/mensal.
2. **Idempotência Transaccional (`operation_executions`):**
   - Índice único parcial `(tenant_id, idempotency_key)`.
   - Payload hash SHA-256 verificado em cada replay: mesma chave + mesmo payload → devolve `200 { replayed: true, execution }` sem duplicar execução (`Passo 24` da Prova de Persistência); mesma chave + payload diferente → rejeita com `409 IDEMPOTENCY_KEY_PAYLOAD_CONFLICT` (`T36`).
3. **Aprovações Concorrentes (`T34`):** `SELECT ... FOR UPDATE` sobre `approval_requests` impede dupla transição ou sobreposição de decisões.
4. **Resultados Externos Incertos (`T56`):** Quando o desfecho externo não é determinável, o estado transita para `RECONCILIATION_REQUIRED` e a reserva permanece retida prudencialmente até reconciliação humana/externa. Nunca se repete automaticamente uma operação financeira incerta.
5. **Libertação de Reservas (`T54–T55`):** Cancelamento, rejeição ou expiração libertam automaticamente a reserva associada.
