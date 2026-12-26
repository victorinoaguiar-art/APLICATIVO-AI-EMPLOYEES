# Fluxo de Aprovação Persistente e Estados PT-PT

`UTILIZADOR → FUNCIONÁRIO DIGITAL → ORQUESTRADOR → PERMISSÕES → AUTONOMIA → SUSPENSÃO → LIMITES AOA → PERSISTÊNCIA POSTGRESQL → DECISÃO HUMANA → REVALIDAÇÃO → EXECUÇÃO ÚNICA → ACTUALIZAÇÃO DE LIMITES → AUDITORIA → RESULTADO`

Todas as etapas partilham `correlationId` e actualizam `OperationalTaskStatus` (15 estados PT-PT definidos em `packages/shared/src/types/index.ts`) e `chat_messages` através de `syncLinkedTaskAndChatOnDecision()`.
