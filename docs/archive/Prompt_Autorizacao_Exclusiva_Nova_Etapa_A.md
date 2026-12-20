# Prompt Único — Aceitação da Exceção Processual e Autorização Exclusiva da Nova Etapa A

## Contexto e decisão humana

Aceito expressamente a exceção processual relativa à tentativa 3 do run `35456975350`, executado no commit `75691c237bfbae3366742c81260795c2595ea41d`.

Esta aceitação reconhece que a terceira tentativa ultrapassou a autorização original, sem invalidar a integridade técnica e forense já demonstrada.

Esta decisão:

- não apaga, altera ou reclassifica o histórico das tentativas anteriores;
- não modifica retroativamente qualquer artefacto ou base de dados;
- não reabre nem permite reutilizar o desafio expirado;
- não constitui autorização para executar a Etapa B.

## Única operação autorizada

Está autorizada exclusivamente uma nova execução controlada da Etapa A, em modo `DEMO`, destinada a produzir um novo artefacto e emitir um novo desafio.

Utilizar rigorosamente:

- `workflow`: `operational-pilot-stage-a.yml`
- `branch`: `master`
- `expected_head_sha`: `75691c237bfbae3366742c81260795c2595ea41d`
- `repository_id`: `1363667011`
- `intake_run_id`: `35456624597`
- `intake_artifact_id`: `10588123474`
- `task_id`: `DEMO_TASK_SAME_SHA_75691C2_001`
- `execution_mode`: `DEMO`

Não criar commits nem alterar código, workflows, configurações ou artefactos históricos.

Se a infraestrutura existente não permitir realizar esta operação sem alteração de código ou configuração, interromper a execução e comunicar o bloqueio. Não improvisar uma solução alternativa.

## Verificação obrigatória do novo run

Imediatamente depois do início do novo run, consultar diretamente a API do GitHub e confirmar:

```text
head_branch == "master"
head_sha == "75691c237bfbae3366742c81260795c2595ea41d"
repository.id == 1363667011
head_repository.id == 1363667011
```

Depois da conclusão, confirmar:

```text
status == "completed"
conclusion == "success"
```

O nome do branch e os inputs usados no despacho não substituem a verificação do `head_sha` e dos identificadores reais devolvidos pela API.

Qualquer ausência, erro, indisponibilidade ou divergência deve produzir bloqueio `fail-closed`. Nesse caso, não prosseguir nem emitir declaração de sucesso.

## Nova cadeia de evidência

A execução deve criar, sem substituir ou sobrescrever elementos anteriores:

- novo `stage_a_run_id`;
- novo `stage_a_artifact_id`;
- novo digest SHA-256 físico do artefacto;
- novo `challenge_id`;
- novo `issued_at`;
- novo `expires_at`;
- novo registo de proveniência;
- nova ligação verificável entre Intake, run, workflow, SHA, artefacto e desafio.

O desafio expirado da tentativa 3 deve permanecer preservado como evidência histórica. Não pode ser reutilizado, reativado, renovado, substituído ou modificado.

O novo run e o novo artefacto não devem ser apresentados como continuação física ou alteração do artefacto da tentativa 3. Devem possuir identidade e proveniência próprias.

## Evidência obrigatória a apresentar

Após a conclusão da nova Etapa A, apresentar num relatório único:

1. URL e ID do novo run;
2. número do run e `run_attempt`;
3. evento que originou a execução;
4. `head_branch` real;
5. `head_sha` real;
6. `repository.id`;
7. `head_repository.id`;
8. workflow ID, nome e caminho;
9. `status` e `conclusion` do run;
10. hora de criação, início e conclusão do run;
11. ID, nome, tamanho e estado do novo artefacto;
12. digest SHA-256 fornecido pelo GitHub;
13. hash SHA-256 recalculado sobre os bytes descarregados;
14. prova de igualdade entre os dois hashes;
15. prova de que o artefacto pertence ao novo run e ao workflow correto;
16. `challenge_id` novo;
17. `issued_at` e `expires_at` do novo desafio;
18. estado atual do desafio;
19. tempo restante de validade no momento da apresentação;
20. reconciliação com o Intake run `35456624597` e o artefacto `10588123474`;
21. confirmação de que nenhum commit foi criado;
22. confirmação de que nenhum código, workflow ou configuração foi alterado;
23. confirmação de que a Etapa B não foi disparada nem executada;
24. identidade do responsável pela execução e identidade prevista para a revisão independente, sem fabricar aprovação ainda inexistente.

Todos os valores devem ser obtidos de fontes reais e identificadas. Não utilizar valores fixos, mocks, inferências ou declarações sem prova.

## Proibições expressas

Não está autorizado:

- executar, agendar ou disparar a Etapa B;
- conceder autorização condicional automática à Etapa B;
- reutilizar o desafio expirado;
- alterar o `pilot.db` anterior;
- substituir ou sobrescrever o artefacto da tentativa 3;
- alterar evidências históricas;
- fabricar recibos, aprovações, identidades ou valores de proveniência;
- utilizar mocks, fixtures ou respostas simuladas;
- criar commits;
- alterar código, workflows, branch protection, ambientes ou configurações;
- interpretar a conclusão bem-sucedida da nova Etapa A como autorização da Etapa B.

## Ponto obrigatório de paragem

Concluída a nova Etapa A, interromper a execução e entregar as evidências para auditoria independente.

Não executar a Etapa B, mesmo que o novo desafio esteja válido e próximo de expirar. Se o desafio expirar durante a auditoria, registar honestamente a caducidade e aguardar nova decisão. A pressão da janela de 60 minutos não substitui a autorização humana.

## Classificação final obrigatória

A resposta final deve utilizar somente os estados efetivamente comprovados:

```text
ATTEMPT_3_PROCESS_EXCEPTION_HUMAN_ACCEPTED
NEW_STAGE_A_RUN_AUTHORISED
NEW_STAGE_A_RUN_COMPLETED | NEW_STAGE_A_RUN_FAILED | NEW_STAGE_A_RUN_BLOCKED
NEW_CHALLENGE_ISSUED | NEW_CHALLENGE_NOT_ISSUED
NEW_CHALLENGE_ACTIVE | NEW_CHALLENGE_EXPIRED | NEW_CHALLENGE_STATUS_UNVERIFIED
STAGE_B_NOT_EXECUTED
STAGE_B_NOT_AUTHORISED
AWAITING_INDEPENDENT_REVIEW
```

Não declarar simultaneamente estados incompatíveis.

## Condições futuras para eventual autorização da Etapa B

A Etapa B continuará bloqueada até que ocorram, cumulativamente:

1. auditoria independente da nova Etapa A;
2. validação da integridade e proveniência do novo artefacto;
3. confirmação de que o novo desafio permanece ativo;
4. confirmação da identidade e independência do revisor humano;
5. prova de que não existe autoaprovação;
6. nova autorização humana expressa, específica e separada para a Etapa B.

Se qualquer condição não estiver comprovada, manter:

```text
STAGE_B_NOT_AUTHORISED
```
