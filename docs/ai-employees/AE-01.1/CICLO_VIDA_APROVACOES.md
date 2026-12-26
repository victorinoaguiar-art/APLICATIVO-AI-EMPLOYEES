# Ciclo de Vida das Aprovações e Vinculação Criptográfica

## Estados Implementados (13 estados de referência + compatibilidade `MODIFIED`)

| Estado | Descrição |
|---|---|
| `DRAFT` | Rascunho inicial. |
| `PENDING` | Aguarda decisão de aprovação. |
| `PARTIALLY_APPROVED` | Recebeu aprovação parcial; aguarda aprovações adicionais. |
| `APPROVED` | Aprovado e elegível para revalidação e execução. |
| `REJECTED` | Rejeitado por aprovador autorizado. |
| `EXPIRED` | Prazo de validade ultrapassado. |
| `CANCELLED` | Cancelado pelo solicitante ou administrador. |
| `REVOKED` | Aprovação revogada antes da execução. |
| `EXECUTING` | Execução em curso (bloqueio transaccional). |
| `EXECUTED` | Operação concluída com sucesso (imutável). |
| `FAILED` | Falha comprovada antes de efeito externo conclusivo. |
| `SUSPENDED` | Execução travada por suspensão de emergência. |
| `RECONCILIATION_REQUIRED` | Resultado externo incerto; reserva mantida prudencialmente até reconciliação. |
| `MODIFIED` | Compatibilidade com `ApprovalGateway` legado quando snapshot é adulterado. |

## Vinculação Criptográfica (`SnapshotHasher`)

- Serialização JSON canónica recursiva com ordenação determinística de chaves + comparação em tempo constante (`timingSafeEqual`).
- Elementos vinculados: empresa, funcionário, solicitante, beneficiário, destinatário, valor, moeda, conta de origem/destino, documento, versão, objectivo, validade, condições e versão da política.
- Qualquer alteração de valor (ex.: `100 000,00 Kz → 150 000,00 Kz`), beneficiário ou documento invalida automaticamente o snapshot e exige nova aprovação (`T31–T33`).
- Transições inválidas, reexecução de pedidos concluídos ou execução de pedidos rejeitados/expirados/cancelados/revogados são bloqueadas no servidor.
