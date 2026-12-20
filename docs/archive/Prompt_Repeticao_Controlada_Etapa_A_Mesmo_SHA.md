# Prompt — Repetição Controlada da Etapa A no Mesmo SHA

## Contexto

A validação DEMO foi iniciada no commit:

```text
75691c237bfbae3366742c81260795c2595ea41d
```

O Intake terminou correctamente:

```text
workflow: Operational Pilot - Intake de Pacote Externo
run_id: 35456624597
status: completed
conclusion: success
artifact_id: 10588123474
artifact_name: aetf-pilot-intake-75691c237bfbae3366742c81260795c2595ea41d
artifact_size_bytes: 7324
artifact_expired: false
artifact_digest: sha256:70ca84a768638a50729e8f3b54de378df6c70e344a82eed0d1b18830e6c812e7
repository_id: 1363667011
head_repository_id: 1363667011
head_branch: master
head_sha: 75691c237bfbae3366742c81260795c2595ea41d
```

A Etapa A falhou antes de consumir o artefacto, no passo:

```text
Verify Clean Security Audit
comando: npm audit --omit=dev
exit code: 1
```

Uma nova execução independente do mesmo comando encontrou zero vulnerabilidades. A falha aparenta ser transitória, mas deve continuar a ser tratada de forma fail-closed.

---

## 1. Escopo autorizado

Não altere código neste momento.

Está autorizada apenas uma repetição controlada da Etapa A, mantendo:

```text
execution_mode = DEMO
source_sha = 75691c237bfbae3366742c81260795c2595ea41d
intake_run_id = 35456624597
input_artifact_id = 10588123474
input_artifact_name = aetf-pilot-intake-75691c237bfbae3366742c81260795c2595ea41d
intake_head_sha = 75691c237bfbae3366742c81260795c2595ea41d
```

É proibido:

- alterar ficheiros;
- criar commit ou fazer push;
- reiniciar o Intake;
- substituir o artefacto do Intake;
- usar outro run ou artefacto;
- iniciar a Etapa B antes do sucesso comprovado da Etapa A;
- iniciar a atestação da cadeia;
- usar mocks;
- mudar para `OPERATIONAL_PILOT`;
- ignorar ou neutralizar o `npm audit`.

---

## 2. Verificações prévias

Antes da repetição:

1. confirme que `master` continua exactamente em:

   ```text
   75691c237bfbae3366742c81260795c2595ea41d
   ```

2. confirme que a CI desse SHA permanece `completed/success`;
3. confirme pela API que o Intake `35456624597` permanece `completed/success`;
4. confirme que o artefacto `10588123474`:
   - existe;
   - não expirou;
   - tem tamanho superior a zero;
   - pertence ao run `35456624597`;
   - tem `repository_id = 1363667011`;
   - tem `head_repository_id = 1363667011`;
   - tem `head_branch = master`;
   - tem o SHA autorizado;
5. confirme que não existe Etapa A, Etapa B ou atestação ainda em execução;
6. execute uma única verificação diagnóstica com timeout:

   ```bash
   timeout 60s npm audit --omit=dev --json
   ```

Não execute consultas de rede sem timeout.

Se o diagnóstico revelar vulnerabilidade real, pare. Não repita a Etapa A.

Se houver erro de rede, DNS, proxy, registo npm ou timeout, reporte o erro exacto e pare. Não transforme indisponibilidade em sucesso.

---

## 3. Repetição da Etapa A

Prefira utilizar no GitHub Actions:

```text
Re-run failed jobs
```

no run:

```text
35456975350
```

Isto deve preservar os mesmos inputs e criar um novo `run_attempt` no mesmo run.

Antes de confirmar a repetição, verifique que os inputs preservados correspondem exactamente a:

```text
execution_mode = DEMO
intake_run_id = 35456624597
input_artifact_id = 10588123474
input_artifact_name = aetf-pilot-intake-75691c237bfbae3366742c81260795c2595ea41d
intake_head_sha = 75691c237bfbae3366742c81260795c2595ea41d
tenant_id = DEMO_TENANT_ALFA_001
task_id = DEMO_TASK_SAME_SHA_75691C2_001
```

Se não for possível comprovar os inputs preservados, não use a repetição automática. Nesse caso, inicie uma única nova execução manual da Etapa A com esses valores exactos e `ref=master`.

Não use o modo DEMO isolado. Os campos `intake_run_id` e `input_artifact_id` devem ser enviados para obrigar o consumo físico do Intake existente.

---

## 4. Monitorização

Acompanhe a repetição até ao estado terminal, sem executar sondagens indefinidas.

Todas as consultas devem ter timeout máximo. Se utilizar `curl`, aplique:

```bash
--connect-timeout 10 --max-time 30
```

Registe:

```text
run_id
run_attempt
head_sha
head_branch
repository.id
head_repository.id
status
conclusion
início e fim de cada passo
```

Se o passo `Verify Clean Security Audit` voltar a falhar, recolha e reporte:

- saída integral do `npm audit`;
- exit code;
- eventual código HTTP;
- mensagem de rede, DNS, proxy ou registo;
- versão de Node e npm;
- `run_attempt`;
- hora exacta da falha.

Não tente uma segunda repetição automática.

---

## 5. Evidência obrigatória se a Etapa A passar

Só considere a Etapa A válida se terminar com:

```text
status = completed
conclusion = success
```

e produzir exactamente um artefacto canónico:

```text
aetf-pilot-stage-a-75691c237bfbae3366742c81260795c2595ea41d
```

Consulte directamente pela API:

1. o run individual da Etapa A;
2. a lista de artefactos do run;
3. o endpoint individual do artefacto seleccionado.

Exija:

```text
repository.id = 1363667011
head_repository.id = 1363667011
head_branch = master
head_sha = 75691c237bfbae3366742c81260795c2595ea41d
artifact.expired = false
artifact.size_in_bytes > 0
artifact.workflow_run.id = stage_a_run_id
artifact.workflow_run.head_sha = 75691c237bfbae3366742c81260795c2595ea41d
```

Descarregue o artefacto exacto, preserve o ZIP bruto e calcule o seu SHA-256.

Confirme dentro da evidência da Etapa A:

- `intake_run_id = 35456624597`;
- `intake_artifact_id = 10588123474`;
- nome exacto do artefacto do Intake;
- SHA do Intake igual ao SHA autorizado;
- hash do pacote consumido igual ao pacote publicado pelo Intake;
- `challenge_id` presente e válido;
- classificação DEMO coerente;
- `is_simulation = true`;
- ausência de classificação operacional real.

---

## 6. Condições de paragem

Pare imediatamente se ocorrer:

- alteração de `master` para outro SHA;
- divergência do run ou artefacto do Intake;
- nova falha do `npm audit`;
- vulnerabilidade real;
- indisponibilidade do registo npm;
- ausência ou duplicação do artefacto da Etapa A;
- artefacto vazio ou expirado;
- falha na ligação física ao Intake;
- hash ausente ou divergente;
- uso de mocks;
- classificação incompatível com DEMO.

Não inicie a Etapa B durante esta tarefa, mesmo que a Etapa A passe. Aguarde nova auditoria e autorização separada.

---

## 7. Relatório final

Apresente:

1. confirmação de que nenhum código foi alterado;
2. resultado do diagnóstico `npm audit` com timeout;
3. link do run e número do `run_attempt`;
4. estado e conclusão da Etapa A;
5. resultado de cada passo;
6. IDs e metadados do artefacto produzido;
7. SHA-256 integral do ZIP da Etapa A;
8. prova da ligação ao Intake `35456624597 / 10588123474`;
9. hash reconciliado do pacote;
10. `challenge_id` emitido;
11. confirmação de ausência de mocks;
12. confirmação de que Etapa B e atestação não foram iniciadas.

Se passar, utilize apenas:

```text
STAGE_A_DEMO_RETRY_VALIDATED
READY_FOR_STAGE_B_DEMO_AUTHORISATION
SAME_SHA_DEMO_VALIDATION_INCOMPLETE
REAL_PILOT_BLOCKED
```

Se falhar novamente, utilize:

```text
STAGE_A_DEMO_RETRY_FAILED
CHAIN_STOPPED_FAIL_CLOSED
SAME_SHA_DEMO_VALIDATION_INCOMPLETE
REAL_PILOT_BLOCKED
```
