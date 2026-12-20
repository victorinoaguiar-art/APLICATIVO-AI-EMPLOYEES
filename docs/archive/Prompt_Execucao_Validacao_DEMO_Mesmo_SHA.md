# Prompt — Execução Controlada da Validação DEMO no Mesmo SHA

## Autorização limitada

Está autorizada exclusivamente a execução da cadeia controlada em modo `DEMO` no commit:

```text
75691c237bfbae3366742c81260795c2595ea41d
```

Repositório canónico:

```text
victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES
repository.id = 1363667011
```

Esta autorização não inclui o piloto real, alterações de código, novos commits, reutilização de artefactos antigos ou execução em modo `OPERATIONAL_PILOT`.

Classificação inicial:

```text
READY_FOR_SAME_SHA_DEMO_VALIDATION
REAL_PILOT_BLOCKED
```

---

## 1. Pré-condições obrigatórias

Antes de iniciar qualquer workflow:

1. confirme que `master` continua exactamente no SHA autorizado;
2. confirme que o SHA completo é:

   ```text
   75691c237bfbae3366742c81260795c2595ea41d
   ```

3. confirme que a CI principal desse SHA está:

   ```text
   status: completed
   conclusion: success
   ```

4. confirme que os dois jobs obrigatórios da CI terminaram com sucesso;
5. confirme a identidade canónica do repositório pela API;
6. confirme que não existe execução anterior da cadeia ainda activa;
7. confirme que não será usado qualquer mock por argumento, variável de ambiente, fixture ou resposta simulada da API;
8. confirme que todos os workflows serão iniciados com `ref=master` enquanto `master` ainda aponta para o SHA autorizado.

Se `master` tiver avançado para outro commit, pare imediatamente. Não execute a cadeia num SHA diferente e não crie commit para contornar a divergência.

---

## 2. Regras de execução

A cadeia deve ser executada uma única vez e nesta ordem:

```text
1. Intake DEMO
2. Etapa A DEMO consumindo o Intake exacto
3. Etapa B DEMO consumindo a Etapa A exacta
4. Atestação Independente da Cadeia
```

Cada etapa seguinte só pode começar depois de a anterior terminar com:

```text
status: completed
conclusion: success
```

É proibido:

- iniciar etapas em paralelo;
- seleccionar “o run mais recente” sem vínculo físico;
- reutilizar run ID ou artifact ID de execução anterior;
- procurar artefactos apenas pelo nome;
- substituir IDs ausentes por constantes;
- alterar ficheiros, workflows ou código durante a execução;
- fazer commit ou push;
- repetir automaticamente uma etapa que falhou;
- mudar para `OPERATIONAL_PILOT`;
- declarar revisão humana real;
- declarar piloto real autorizado.

Qualquer falha deve encerrar a sequência e ser reportada. Não tente reparar a execução em curso.

---

## 3. Etapa 1 — Intake DEMO

Execute:

```text
Operational Pilot - Intake de Pacote Externo
```

Inputs obrigatórios:

```text
execution_mode = DEMO
source_artifact_id = vazio
expected_package_sha256 = vazio
tenant_id = DEMO_TENANT_ALFA_001
task_id = DEMO_TASK_SAME_SHA_75691C2_001
ref = master
```

Após a conclusão, consulte directamente pela API:

- workflow run individual;
- lista de artefactos do run;
- endpoint individual do artefacto seleccionado.

Registe, sem inferir:

```text
intake_run_id
intake_artifact_id
intake_artifact_name
intake_head_sha
intake_repository_id
intake_head_repository_id
intake_status
intake_conclusion
input_package_sha256
```

Exija:

```text
intake_head_sha = 75691c237bfbae3366742c81260795c2595ea41d
repository.id = 1363667011
head_repository.id = 1363667011
head_branch = master
status = completed
conclusion = success
expired = false
artifact.size_in_bytes > 0
artifact.workflow_run.id = intake_run_id
artifact.workflow_run.head_sha = intake_head_sha
```

Descarregue o artefacto exacto e preserve o ZIP bruto. Calcule o SHA-256 dos bytes descarregados e valide a extracção com o extractor seguro do repositório.

Não prossiga se qualquer campo estiver ausente ou divergente.

---

## 4. Etapa 2 — Etapa A DEMO ligada ao Intake

Execute:

```text
Operational Pilot - Etapa A (Preparacao e Desafio)
```

Inputs obrigatórios, obtidos exclusivamente da Etapa 1:

```text
execution_mode = DEMO
intake_run_id = <ID real da Etapa 1>
input_artifact_id = <ID real do artefacto da Etapa 1>
input_artifact_name = <nome exacto do artefacto da Etapa 1>
input_package_sha256 = <hash físico comprovado na Etapa 1>
intake_head_sha = 75691c237bfbae3366742c81260795c2595ea41d
tenant_id = DEMO_TENANT_ALFA_001
task_id = DEMO_TASK_SAME_SHA_75691C2_001
ref = master
```

Não permita que a Etapa A gere entrada sintética isolada. Ela deve consumir fisicamente o artefacto exacto produzido pelo Intake desta execução.

Após a conclusão, registe pela API:

```text
stage_a_run_id
stage_a_artifact_id
stage_a_artifact_name
stage_a_head_sha
stage_a_repository_id
stage_a_head_repository_id
stage_a_status
stage_a_conclusion
challenge_id
input_package_sha256 consumido
```

Exija:

- mesmo SHA autorizado;
- branch `master`;
- repositório e head repository canónicos;
- run `completed/success`;
- exactamente um artefacto canónico não expirado;
- `artifact.workflow_run.id` igual ao run da Etapa A;
- `artifact.workflow_run.head_sha` igual ao SHA autorizado;
- ligação autenticada ao `intake_run_id` e `intake_artifact_id` da Etapa 1;
- hash consumido igual ao hash físico publicado pelo Intake;
- `challenge_id` presente e válido.

Descarregue e preserve o ZIP bruto da Etapa A e calcule o seu SHA-256.

---

## 5. Etapa 3 — Etapa B DEMO ligada à Etapa A

Execute:

```text
Operational Pilot - Etapa B (Decisao Humana e Fecho)
```

Inputs obrigatórios:

```text
execution_mode = DEMO
stage_a_run_id = <ID real da Etapa 2>
stage_a_artifact_id = <ID real do artefacto da Etapa 2>
stage_a_head_sha = 75691c237bfbae3366742c81260795c2595ea41d
challenge_id = <challenge_id exacto emitido pela Etapa A>
event_signed_at = <timestamp RFC 3339 criado para esta execução>
decision = APPROVED
tenant_id = DEMO_TENANT_ALFA_001
task_id = DEMO_TASK_SAME_SHA_75691C2_001
reviewer_id = DEMO_REVIEWER_INDEPENDENT_001
ref = master
```

Em modo DEMO, qualquer aprovação deve permanecer explicitamente sintética. Não transforme o revisor DEMO em prova de revisão humana real.

Após a conclusão, registe:

```text
stage_b_run_id
stage_b_artifact_id
stage_b_artifact_name
stage_b_head_sha
stage_b_repository_id
stage_b_head_repository_id
stage_b_status
stage_b_conclusion
challenge_id consumido
classification
execution_mode
is_simulation
independence_evidence_type
independence_verified
github_environment_approval_id
```

Exija para DEMO:

```text
execution_mode = DEMO
is_simulation = true
independence_evidence_type = SYNTHETIC_DEMO
independence_verified = false
github_environment_approval_id = null
```

Rejeite qualquer recibo DEMO que declare:

```text
OPERATIONAL_PILOT_VALIDATED
revisão humana real
independence_verified = true
real_pilot_authorised = true
```

Descarregue e preserve o ZIP bruto da Etapa B e calcule o SHA-256.

---

## 6. Etapa 4 — Atestação independente

O workflow:

```text
Operational Pilot - Atestação Independente da Cadeia
```

deve ser disparado automaticamente após a Etapa B ou, se o disparo automático não ocorrer, manualmente com:

```text
stage_b_run_id = <ID real da Etapa 3>
ref = master
```

Não altere o workflow para o fazer passar.

O verificador final deve operar sem mocks e deve descarregar directamente os três artefactos desta execução.

Exija que a atestação demonstre:

```text
source_sha = 75691c237bfbae3366742c81260795c2595ea41d
execution_mode = DEMO
same_sha_chain_verified = true
canonical_repository_chain_verified = true
intake_package_hash_verified = true
stage_a_input_hash_verified = true
stage_b_preserved_hash_verified = true
cross_stage_package_hash_reconciled = true
api_response_hashes_verified = true
evidence_index_hashes_verified = true
artifact_zip_hashes_computed = true
ci_verified = true
intake_verified = true
stage_a_verified = true
stage_b_verified = true
cross_stages_reconciled = true
real_pilot_authorised = false
classification = SAME_SHA_DEMO_CHAIN_INDEPENDENTLY_ATTESTED
```

Todos esses valores devem ser calculados pelo código de produção. Nenhum pode ser inserido manualmente no relatório.

---

## 7. Reconciliação forense obrigatória

Produza uma matriz única contendo:

| Etapa | Workflow | Run ID | Artifact ID | Workflow Run ID | Head SHA | Repo ID | Head Repo ID | ZIP SHA-256 | Pacote SHA-256 | Status |
|---|---|---:|---:|---:|---|---:|---:|---|---|---|
| CI |  |  | N/A | N/A |  |  |  | N/A | N/A |  |
| Intake |  |  |  |  |  |  |  |  |  |  |
| Etapa A |  |  |  |  |  |  |  |  |  |  |
| Etapa B |  |  |  |  |  |  |  |  |  |  |
| Atestação |  |  |  |  |  |  |  |  |  |  |

Comprove directamente:

```text
CI.head_sha
= Intake.head_sha
= Etapa A.head_sha
= Etapa B.head_sha
= 75691c237bfbae3366742c81260795c2595ea41d
```

E:

```text
hash físico publicado pelo Intake
= hash físico consumido pela Etapa A
= hash físico preservado pela Etapa B
```

Inclua também:

- lista exacta das fontes de hash autenticadas;
- caminhos canónicos dessas fontes;
- resultado da validação dos índices;
- resultado dos sidecars das respostas da API;
- IDs do Intake e da Etapa A encontrados dentro dos pacotes seguintes;
- `challenge_id` emitido e consumido;
- hash da atestação final;
- link de cada workflow run;
- link de cada artefacto, quando disponível.

---

## 8. Condições de falha

Interrompa e classifique a execução como falhada se ocorrer qualquer uma destas situações:

- SHA diferente do autorizado;
- branch diferente de `master`;
- `repository.id` ou `head_repository.id` ausente ou divergente;
- CI ausente, incompleta ou sem sucesso;
- run, artefacto ou workflow incompatível;
- artefacto ausente, duplicado, expirado ou vazio;
- pacote de qualquer etapa ausente;
- hash ausente, malformado ou divergente;
- fonte de hash não indexada;
- fonte duplicada inválida ou contraditória;
- caminho não canónico;
- qualquer mock detectado;
- reutilização de artefacto antigo;
- Intake, Etapa A ou Etapa B sem ligação física;
- `challenge_id` ausente ou divergente;
- classificação operacional real dentro de DEMO;
- qualquer estado obrigatório diferente de `true`;
- ausência da atestação final.

Não reinicie automaticamente e não crie um novo commit durante esta execução.

---

## 9. Relatório final obrigatório

Apresente:

1. SHA completo validado;
2. links dos cinco runs relevantes: CI, Intake, Etapa A, Etapa B e atestação;
3. IDs exactos dos runs e artefactos;
4. estado e conclusão de cada run;
5. matriz de reconciliação preenchida;
6. hashes integrais dos três ZIPs;
7. hash físico do pacote reconciliado nas três etapas;
8. `challenge_id` reconciliado;
9. campos completos da atestação final;
10. lista de fontes e caminhos canónicos validados;
11. confirmação de ausência de mocks;
12. confirmação de que nenhum código foi alterado;
13. confirmação de que todos os artefactos pertencem exclusivamente a esta execução;
14. lacunas ou falhas encontradas, sem as corrigir durante o mesmo ciclo.

Se tudo passar, use apenas:

```text
SAME_SHA_DEMO_VALIDATED
OPERATIONAL_VALIDATION_READY_FOR_SEPARATE_AUTHORISATION
REAL_PILOT_BLOCKED
```

Não utilize:

```text
REAL_PILOT_AUTHORISED
PRODUCTION_READY
OPERATIONAL_PILOT_VALIDATED
```

O piloto real permanece bloqueado até nova auditoria externa da execução DEMO e autorização humana expressa separada.
