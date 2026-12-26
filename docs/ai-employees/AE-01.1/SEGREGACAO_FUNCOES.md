# Segregação de Funções e Delegações

- **Serviço:** `packages/approvals/src/PersistentApprovalService.ts`

## Papéis e Separação Obrigatória

- **Solicitante** (`requestedBy`), **Aprovador** (`APPROVER` / `ADMIN`), **Executor**, **Auditor** (`AUDITOR`) e **Administrador** (`ADMIN` / `SUPER_ADMIN`).
- Nas operações sujeitas a aprovação independente, `actorId === requestedBy` é **bloqueado** (`T29`).
- Aprovação duplicada pelo mesmo aprovador no mesmo pedido é **bloqueada** tanto em código como via restrição única no PostgreSQL (`T30`).
- Para empresas com um único responsável, o modo explícito `SELF_CONFIRMED_NOT_INDEPENDENT` distingue claramente uma confirmação reforçada individual de uma aprovação independente de duas pessoas.

## Modos de Aprovação Suportados

- Aprovação simples.
- Aprovação dupla (`requiredApprovals = 2`, transição `PENDING → PARTIALLY_APPROVED → APPROVED`, comprovado em `T23`).
- Aprovação sequencial por nível/ordem.
- Aprovação por montante e por departamento.

## Delegações Temporárias (`approval_delegations`)

Cada delegação regista responsável original, delegado, empresa, competências delegadas, limite monetário, início/término, motivo e auditoria, permitindo revogação imediata sem apagar histórico. Delegação sem competência suficiente é bloqueada (`T18`).
