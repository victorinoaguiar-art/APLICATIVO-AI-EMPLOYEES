# Auditoria da Arquitectura Multiagente

- **Commit de referência:** `34caf51a15774912ecca302105c2ceb23dc4ac23`

## Capacidades Verificadas vs Em Falta

| Capacidade Multiagente | Estado Actual | Evidência |
|---|---|---|
| Comunicação entre funcionários | `NAO_IMPLEMENTADO` | Sem barramento agente→agente em `apps/api` |
| Delegação automática de tarefas | `NAO_IMPLEMENTADO` | `handoffRoles` em `rolePlaybookService.ts` é apenas texto consultivo |
| Execução paralela / sequencial DAG | `NAO_IMPLEMENTADO` | `Orchestrator.ts` executa apenas 1 RolePack por chamada |
| Dependências entre tarefas | `NAO_IMPLEMENTADO` | Sem `parentTaskId` nem grafo de dependências |
| Partilha controlada de documentos | `PARCIAL` | Documentos são partilhados ao nível do `tenant_id`, não por ACL de equipa |
| Revisão independente entre agentes | `NAO_IMPLEMENTADO` | Sem etapa produtor → revisor independente |
| Resolução de conflitos | `NAO_IMPLEMENTADO` | Inexistente |
| Coordenação por supervisor digital | `PARCIAL` | `ceo_assistant` redige orientações, mas não despacha subtarefas |
| Interrupção / pausa de execução | `PARCIAL` | Pausa de instância individual; sem cancelamento global de jobs em curso |
| Retoma após falha | `PARCIAL` | Retry interno no `ModelGateway`; `QueueManager` está em RAM |
| Registo de resultados / custos | `VALIDADO_LOCALMENTE` | Tarefas e tokens gravados em PostgreSQL |
| Limitação de ciclos de execução | `NAO_IMPLEMENTADO` | N/A enquanto não há loops agente→agente (obrigatório antes do AE-03) |

## Componentes Existentes vs Necessários (Evitando Duplicação)
- **Reutilizar:** `Orchestrator.ts`, `TaskStateMachine.ts`, `PolicyEngine.ts`, `ApprovalGateway.ts`, `PermissionEngine.ts`, `AuditStream.ts`, `ModelGateway.ts`.
- **Promover de RAM para PostgreSQL:** `ApprovalGateway`, `QueueManager`.
- **Criar no AE-03 (mínimo necessário):** `DelegationEngine` (com `maxDepth <= 3`, orçamento de tokens e verificação de permissões AE-08), `PeerReviewStep`, e `ConflictRecord`.
