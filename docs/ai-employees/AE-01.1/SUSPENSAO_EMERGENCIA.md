# Suspensão de Emergência Persistente e Propagação Multi-Instância (`RSK-04`)

- **Serviço:** `packages/approvals/src/EmergencySuspensionService.ts`
- **Tabela:** `emergency_suspensions`
- **Canal PostgreSQL:** `LISTEN/NOTIFY ae_emergency_suspension`

## Os 8 Âmbitos de Suspensão

1. `EMPLOYEE` — Funcionário digital individual.
2. `DEPARTMENT` — Departamento inteiro da empresa.
3. `TENANT` — Empresa inteira (apenas `ADMIN` da própria empresa ou `SUPER_ADMIN`).
4. `TOOL` — Ferramenta específica.
5. `INTEGRATION` — Integração externa específica.
6. `OPERATION_TYPE` — Tipo de operação.
7. `AUTOMATION` — Tarefa agendada / processo automático.
8. `PLATFORM` — Plataforma global (**exclusivo `SUPER_ADMIN`**; `ADMIN` local recebe `403` — `T64`, `T88`).

## Desempenho e Persistência Comprovados

- **Propagação entre duas instâncias reais da API (`4091` ↔ `4092`):** **70 ms** (objectivo: `< 1 000 ms`).
- **Persistência após reinício real (`PID 5108 → 10812`):** suspensão manteve-se activa após encerramento e reinício do servidor (`T71–T73`).
- **Fluxo de reactivação:** `requestReactivation()` → `authorizeReactivation()` (com bloqueio `403` para `OPERATOR` — `T75`). A reactivação **não** dispara automaticamente tarefas pendentes; cada tarefa é revalidada antes de executar (`T77`).
- **Operações irreversíveis já concluídas (`T80`):** permanecem `EXECUTED` no histórico e não são falsamente marcadas como canceladas.
- **Pontos integrados:** `securityControlRoutes.ts`, `employeeRoutes.ts` e `routineSchedulerService.ts`.
