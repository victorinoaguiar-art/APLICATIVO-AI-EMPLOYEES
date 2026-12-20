# Complemento documental final da verificação da Etapa A

A conclusão anterior é tecnicamente plausível e bem sustentada, mas a Etapa B permanece **não autorizada**.

Execute somente um complemento documental da auditoria anterior. Não altere código, configurações, workflows ou artefactos. Não crie commits, não repita a Etapa A e não execute a Etapa B.

## 1. Registo integral dos comandos

Apresente, pela ordem de execução, os comandos completos realmente utilizados para:

1. autenticar no GitHub CLI, ocultando tokens e outros segredos;
2. consultar os metadados do run `35456975350`;
3. consultar o artefacto `10589608457`;
4. descarregar o ZIP bruto;
5. calcular o SHA-256 do ZIP;
6. extrair o ZIP com proteção contra caminhos inseguros;
7. listar integralmente o conteúdo extraído;
8. identificar todos os índices e sidecars;
9. recalcular os hashes dos ficheiros;
10. reconciliar cada ficheiro com o respetivo índice;
11. identificar ficheiros não indexados;
12. consultar o `pilot.db`;
13. comprovar o vínculo com o Intake;
14. comprovar a origem temporal do artefacto na tentativa 3.

Não apresente pseudocomandos, comandos reconstruídos posteriormente ou apenas descrições narrativas.

## 2. Listagem integral do ZIP

Apresente todos os ficheiros existentes no ZIP, sem omissões, contendo:

- caminho canónico relativo;
- tamanho em bytes;
- SHA-256 recalculado;
- índice ou sidecar que autentica o ficheiro;
- estado da verificação;
- indicação explícita caso o próprio ficheiro seja um índice ou sidecar.

A quantidade total apresentada deve coincidir exatamente com a quantidade física de ficheiros extraídos.

## 3. Mapeamento completo dos índices

Produza uma tabela com as seguintes colunas:

| Ficheiro físico | SHA-256 recalculado | Fonte do hash | Caminho declarado no índice | Resultado |
|---|---|---|---|---|

Devem ser incluídos, entre outros, os ficheiros utilizados como prova:

- `pilot.db`;
- `intake-artifact-api-response.json`;
- `intake-run-api-response.json`;
- `original-package.tar.gz`;
- `original-package.sha256`;
- `branch-protection-api-response.json`;
- `branch-protection-api-response.json.sha256`;
- `environment-api-response.json`;
- `environment-api-response.json.sha256`;
- `input-package.sha256`;
- `evidence/pilot-evidence-manifest.json`;
- `evidence/pilot-evidence-files.sha256`.

Para cada ficheiro, identifique exatamente qual índice ou sidecar o autentica. Não utilize comparação por basename.

Rejeite documentalmente qualquer:

- ficheiro utilizado como prova mas não indexado;
- caminho divergente;
- linha de índice malformada;
- hash ausente ou malformado;
- hash divergente;
- fonte duplicada contraditória;
- referência a ficheiro inexistente.

A afirmação `ficheiros não indexados: 0` somente poderá ser repetida se resultar da comparação entre a listagem física integral e todos os índices aplicáveis.

## 4. Prova exclusiva da tentativa 3

Demonstre que o artefacto `10589608457` foi criado exclusivamente durante a tentativa 3 do run `35456975350`.

Apresente:

- `run_attempt`;
- `run_started_at`;
- `updated_at`;
- hora de criação do artefacto;
- hora de atualização do artefacto;
- metadados do job da tentativa 3;
- hora do passo de upload;
- listagem dos artefactos associados às tentativas 1 e 2, ou prova equivalente de que não produziram o artefacto validado;
- reconciliação temporal entre início da tentativa 3, upload e criação do artefacto.

Não conclua exclusividade apenas porque o artefacto está atualmente associado ao mesmo `run_id`.

## 5. Resultado do complemento

Conclua utilizando apenas uma das seguintes classificações.

Se toda a prova for completa, coerente e reproduzível:

```text
STAGE_A_FORENSIC_COMPLEMENT_COMPLETE
ARTIFACT_EXCLUSIVELY_LINKED_TO_ATTEMPT_3
PROCESS_EXCEPTION_RECORDED
STAGE_B_AWAITING_EXPLICIT_HUMAN_DECISION
```

Se qualquer elemento estiver ausente, contraditório ou não puder ser comprovado:

```text
STAGE_A_FORENSIC_COMPLEMENT_INCOMPLETE
STAGE_B_BLOCKED
```

A aceitação da exceção processual e a autorização da Etapa B não fazem parte desta execução. Pare imediatamente após entregar o complemento documental.
