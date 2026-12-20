# Prompt — Executar uma nova Etapa A do piloto operacional

## Objectivo

Executar **somente uma nova Etapa A** do piloto operacional no repositório `victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES`, usando o estado actual da branch canónica e preservando evidências verificáveis da execução.

O ambiente protegido já tem o revisor independente configurado. Esta execução deve apenas gerar e preservar um novo desafio válido para revisão humana. **Não executar, autorizar, aprovar nem simular a Etapa B.**

## Regras obrigatórias

1. Trabalhar sobre a branch canónica actualmente usada pelo projecto e identificar o `commit_sha` completo antes da execução.
2. Não alterar código, workflows, relatórios, manifestos ou evidências versionadas apenas para fazer a execução passar.
3. Não reutilizar desafios, artefactos, bases de dados, autorizações ou identificadores de execuções anteriores.
4. Confirmar no workflow o nome exacto do ambiente GitHub utilizado. Não criar um segundo ambiente por diferença entre o nome apresentado em português e o identificador definido no YAML.
5. Confirmar antes da execução que o ambiente aplicável mantém:
   - o revisor independente em **Revisores necessários**;
   - **Impedir a autoavaliação** activo;
   - bypass administrativo desactivado.
6. Usar apenas dados inequivocamente classificados como `DEMO` ou `SIMULATION`. Não utilizar dados empresariais reais.
7. Falhar de forma fechada se faltar qualquer input, segredo, autorização, fonte, SHA, configuração ou condição exigida pela Etapa A.
8. Não introduzir fallbacks, valores inventados, segredos temporários, aprovações automáticas ou correcções manuais na evidência.

## Execução

1. Inspeccionar o workflow existente da Etapa A e identificar:
   - nome e caminho do workflow;
   - branch autorizada;
   - SHA exacto;
   - inputs obrigatórios;
   - ambiente referenciado;
   - classificação permitida para esta execução.
2. Executar uma única nova Etapa A pelo mecanismo oficial já implementado no repositório.
3. Acompanhar a execução até ao estado terminal.
4. Exigir `status: completed` e `conclusion: success` directamente da resposta da API do GitHub referente à nova execução.
5. Confirmar que a Etapa A:
   - criou um novo `challenge_id`;
   - registou correctamente `issued_at` e `expires_at`;
   - vinculou o desafio ao mesmo repositório, workflow, `run_id`, `run_attempt`, artefacto e `commit_sha` da execução;
   - produziu o artefacto e a base SQLite esperados;
   - não emitiu aprovação, assinatura, decisão ou evento de consumo;
   - não iniciou a Etapa B.
6. Descarregar e verificar o artefacto da Etapa A pelo fluxo oficial, sem alterar o seu conteúdo.
7. Reconciliar os identificadores e hashes entre:
   - resposta física da API da execução;
   - metadados do artefacto;
   - desafio emitido;
   - recibos físicos;
   - registos SQLite;
   - SHA do commit executado.
8. Confirmar que o desafio continua válido no momento da entrega do resultado. Se tiver expirado, declarar a execução inadequada para revisão e não mascarar a expiração.

## Evidências mínimas a apresentar

Apresentar no resultado, sem expor segredos:

- repositório canónico e `repository_id`;
- branch executada;
- `commit_sha` completo;
- nome e ficheiro do workflow;
- `workflow_id`;
- `run_id` e `run_attempt`;
- URL da execução;
- `status` e `conclusion` obtidos da API;
- hora de início e conclusão;
- `artifact_id`, nome e hash do artefacto;
- `challenge_id`, `issued_at` e `expires_at`;
- resultado da reconciliação com SQLite e recibos;
- confirmação expressa de que a Etapa B não foi iniciada;
- tempo restante para o revisor actuar.

Preservar as respostas físicas da API e os recibos no local de artefactos não versionados já adoptado pelo projecto. Não criar um commit documental posterior apenas para declarar sucesso.

## Critérios de aceitação

A tarefa só pode ser classificada como concluída se:

1. a nova Etapa A terminar com sucesso no GitHub Actions;
2. todas as provas corresponderem ao mesmo SHA e à mesma execução;
3. o artefacto for descarregado, validado e reconciliado sem mutações;
4. o novo desafio estiver activo e associado à execução correcta;
5. não existir qualquer evento de aprovação, assinatura, aceitação ou consumo;
6. a Etapa B permanecer não executada e não autorizada;
7. a árvore Git permanecer limpa.

## Resultado final esperado

Emitir um resumo curto com uma destas classificações:

- `NEW_STAGE_A_COMPLETED — ARTIFACT_RECONCILED — CHALLENGE_ACTIVE — INDEPENDENT_REVIEW_PENDING — STAGE_B_NOT_STARTED`
- `NEW_STAGE_A_FAILED — NO_VALID_CHALLENGE — STAGE_B_NOT_STARTED`

Não declarar o piloto real concluído, aprovado ou arquivado. Terminar informando ao utilizador que o próximo acto pertence exclusivamente ao revisor independente no GitHub.
