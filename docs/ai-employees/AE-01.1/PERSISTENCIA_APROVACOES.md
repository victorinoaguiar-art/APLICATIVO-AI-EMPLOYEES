# Persistência de Aprovações em PostgreSQL (`RSK-02`)

- **Serviço operacional:** `packages/approvals/src/PersistentApprovalService.ts`
- **Compatibilidade unitária:** `packages/approvals/src/ApprovalGateway.ts` (protegido por `assertInMemoryAllowed()` — lança `OPERATIONAL_PERSISTENCE_REQUIRED` em `NODE_ENV=production`)

## Arquitectura de Persistência

O armazenamento volátil em `Map` RAM foi substituído em ambiente operacional pelas tabelas relacionais PostgreSQL:

- `approval_policies` — Políticas de aprovação e regras por empresa/risco.
- `approval_requests` — Pedidos persistidos, snapshot SHA-256, validade e versão de controlo optimista.
- `approval_decisions` — Decisões individuais dos aprovadores com restrição de unicidade por pedido/aprovador.
- `approval_events` — Histórico cronológico append-only de todas as transições de estado.
- `approval_delegations` — Delegações temporárias e revogáveis.
- `operation_executions` — Registo durável de execução com unicidade `(tenant_id, idempotency_key)`.

## Prova de Sobrevivência a Reinício

Validado em `PROVA_PERSISTENCIA.json` com **25 / 25 passos aprovados**:
- Processo API inicial: **PID `5108`** → encerrado (`SIGTERM`).
- Novo processo API: **PID `10812`**.
- Pedido aprovado (`750 000,00 Kz`), decisões, histórico de eventos, reserva financeira e suspensão permaneceram intactos e consultáveis após novo início de sessão autenticada.
- Acesso pela segunda empresa sintética devolveu **`404`** (isolamento confirmado).
