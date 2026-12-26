# Correcção do PolicyEngine — Autorização Explícita Fail-Closed (`RSK-01`)

- **Ficheiro principal:** `packages/policies/src/PolicyEngine.ts`
- **Apoio:** `packages/policies/src/AutonomyModel.ts`, `packages/policies/src/SnapshotHasher.ts`
- **Risco tratado:** `RSK-01` (e reforço de `RSK-04`)

## Problema Original (AE-01)

Na auditoria AE-01 (`dd1e26d`), políticas desconhecidas ou inválidas no `PolicyEngine` recaíam num caminho permissivo (`POL_DEFAULT_ALLOW`), e o tecto monetário encontrava-se fixado em `EUR 1 000`.

## Correcção Implementada

1. **Princípio de Autorização Explícita:** Apenas o resultado `ALLOW` permite iniciar uma operação.
2. **Modelo Centralizado de 9 Resultados (`PolicyDecisionOutcome`):**
   - `ALLOW` — Operação expressamente autorizada.
   - `DENY` — Operação proibida.
   - `REQUIRE_APPROVAL` — Operação dependente de aprovação humana.
   - `REQUIRE_ADDITIONAL_APPROVAL` — Operação dependente de aprovação adicional / dupla.
   - `SUSPENDED` — Operação suspensa por medida de emergência persistida.
   - `LIMIT_EXCEEDED` — Limite financeiro ou operacional ultrapassado.
   - `INVALID_POLICY` — Política inexistente, desconhecida, desactivada ou expirada.
   - `INSUFFICIENT_CONTEXT` — Identidade, empresa, funcionário ou contexto essencial ausente.
   - `POLICY_UNAVAILABLE` — Serviço ou informação indispensável indisponível.
3. **Registo Estruturado de 20 Campos (`PolicyDecisionRecord`):** Inclui identificador único, empresa (`tenantId`), utilizador, funcionário digital, departamento, operação, recurso, nível de risco, nível de autonomia, valor em cêntimos, moeda, política aplicada, versão, resultado, motivo sanitizado, data/hora, tarefa, correlação, referência à aprovação e referência às evidências.
4. **Revalidação Obrigatória:** Uma aprovação registada é revalidada antes da execução efectiva (expiração, revogação, suspensão, permissões actuais, integridade SHA-256 do conteúdo e limite financeiro).
5. **Reconciliação de `AP.NONE`:** Nas **400** funções com `AP.NONE`, a dispensa de aprovação aplica-se **exclusivamente** a operações de baixo risco expressamente listadas (`LOW_RISK_OPERATIONS`). Qualquer operação sensível, irreversível ou monetária sem limite AOA configurado é encaminhada para aprovação humana (`REQUIRE_APPROVAL`).
6. **Pontos de Integração:** `Orchestrator.ts` (transição fail-closed para `BLOCKED`), `securityControlRoutes.ts`, `employeeRoutes.ts` e `routineSchedulerService.ts`.

## Evidências de Teste

- `T01–T20` (20/20 **APROVADOS** em `RESULTADOS_100_TESTES.json`).
- `scripts/ae01/ae01-characterization.test.mjs` actualizado para validar `INVALID_POLICY` / `POL_UNKNOWN_POLICY_FAIL_CLOSED`.
