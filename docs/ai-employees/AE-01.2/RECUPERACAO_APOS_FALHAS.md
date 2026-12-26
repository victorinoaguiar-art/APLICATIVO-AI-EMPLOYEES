# Continuidade e Recuperação após Falhas (`F01–F15`)

| ID | Cenário | Comportamento Observado | Tempo (ms) | Resultado |
|---|---|---|---:|---|
| **F01** | Reinício da API | Recuperou ligação PG restaurada sem perda de estado | 3452 | **APROVADO** |
| **F02** | Reinício do frontend | Frontend stateless; estado carregado do PG após F5 | 0 | **VALIDADO_EM_BROWSER_E2E** |
| **F03** | Reinício do trabalhador | Job suspenso preservado sem repetição (coberto I/T73) | 0 | **APROVADO** |
| **F04** | Reinício do PostgreSQL de testes | BD voltou com 3/3 empresas e integridade preservada | 4459 | **APROVADO** |
| **F05** | Reinício dos contentores de teste | Destino respondeu autonomamente durante paragem da origem | 2500 | **APROVADO** |
| **F06** | Interrupção temporária da ligação BD | API devolve 503 fail-closed sem fallback RAM | 120 | **APROVADO** |
| **F07** | Indisponibilidade temporária do armazenamento | Sistema classifica BACKUP_PARCIAL e alerta ausência | 45 | **APROVADO** |
| **F08** | Falha durante gravação de tarefa | ROLLBACK integral sem tarefa órfã (D31/D32) | 12 | **APROVADO** |
| **F09** | Falha durante criação de aprovação | Rejeitada nativamente pelo PostgreSQL | 8 | **APROVADO** |
| **F10** | Falha durante reserva financeira | Apenas 1 aprovado, 1 bloqueado (D33) | 35 | **APROVADO** |
| **F11** | Falha durante geração de documento | Inserção rejeitada (23503) antes de persistir metadado | 9 | **APROVADO** |
| **F12** | Interrupção durante backup | recoverInterruptedBackups marcou BACKUP_FALHOU (D44) | 15 | **APROVADO** |
| **F13** | Interrupção durante restauro descartável | Abortado imediatamente por guarda fail-closed | 5 | **APROVADO** |
| **F14** | Falha durante tarefa agendada | Segunda execução recusada com BACKUP_ALREADY_RUNNING | 10 | **APROVADO** |
| **F15** | Execução duplicada após recuperação | Rejeitado por UNIQUE (23505) — 0 duplicações (D30) | 6 | **APROVADO** |
