# Matriz de Riscos Actualizada — AE-01.1

> O registo histórico da auditoria inicial permanece preservado em `docs/ai-employees/AE-01/MATRIZ_RISCOS.md`. Esta tabela reflecte a reavaliação baseada nas evidências do AE-01.1.

| ID | Sev. | Risco | Estado AE-01 (`dd1e26d`) | Estado AE-01.1 (Local) | Evidência / Próximo Passo |
|---|---|---|---|---|---|
| **RSK-01** | P0 | Política desconhecida em `PolicyEngine` cai em `POL_DEFAULT_ALLOW` | ABERTO | **MITIGADO_LOCALMENTE** | Fail-closed (9 outcomes) + `T01–T20` PASS. Falta validação em homologação/produção. |
| **RSK-02** | P0 | `ApprovalGateway` mantém aprovações em `Map` RAM | ABERTO | **MITIGADO_LOCALMENTE** | `PersistentApprovalService` PG + `T21–T40` + Prova PID restart 25/25. Falta homologação. |
| **RSK-03** | **P0** | 28 tabelas legadas em `platform_records` JSONB sem RLS nem FKs | ABERTO | **ABERTO (AE-01.2)** | Novas tabelas AE-01.1 usam índices/FKs por `tenant_id`, mas sem RLS nativo. `M48` mantida `PARCIAL`. |
| **RSK-04** | P0 | Tecto fixo EUR 1 000, 400 `AP.NONE` amplas e sem kill-switch global | ABERTO | **MITIGADO_LOCALMENTE** | Motor AOA `BigInt`, `AP.NONE` restrita, 8 âmbitos de suspensão + `LISTEN/NOTIFY` (70 ms) + `T41–T80` PASS. Falta homologação. |
| **RSK-05..14** | P1–P3 | Fila em memória, custos LLM, conectores OAuth, playbooks, backup Hetzner, PR #6 redeploy, PPTX, PWA, telas estáticas, CI deploy | ABERTOS | **INALTERADOS** | Tratados nos ciclos AE-02 a AE-12 / Ops conforme `PLANO_AE02_A_AE12.md`. |
