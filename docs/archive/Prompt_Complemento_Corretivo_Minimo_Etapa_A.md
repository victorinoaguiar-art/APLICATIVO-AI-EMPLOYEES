# Complemento corretivo mínimo da verificação forense da Etapa A

Não altere código, configurações, workflows ou artefactos. Não crie commits, não repita a Etapa A e não execute a Etapa B.

A finalidade deste trabalho é somente corrigir as lacunas documentais do relatório anterior.

## 1. Apresentar os comandos omitidos

Apresente os comandos completos realmente executados para:

- calcular o SHA-256 dos 38 ficheiros;
- validar todas as linhas dos índices e sidecars;
- reconciliar caminhos canónicos exatos;
- identificar ficheiros não indexados;
- comparar as duplicações da raiz com os ficheiros em `evidence/`;
- consultar os metadados e jobs das três tentativas;
- verificar a ausência de upload nas tentativas 1 e 2.

Não substitua comandos por descrições narrativas, pseudocódigo ou referências genéricas a scripts.

## 2. Utilizar o mesmo ZIP autenticado

Toda a análise deve incidir exclusivamente sobre:

```text
scratch/stage_a.zip
```

Procedimento obrigatório:

1. recalcular o SHA-256 de `stage_a.zip`;
2. compará-lo com o digest publicado pela API para o artefacto `10589608457`;
3. extrair diretamente esse mesmo ficheiro;
4. executar sobre o conteúdo resultante todas as validações, inventários e consultas.

Não utilize `gh run download` para gerar uma segunda cópia durante esta verificação. Não misture resultados provenientes de downloads diferentes.

## 3. Demonstrar a extração segura

Antes de extrair, inspecione todas as entradas do ZIP e rejeite:

- caminhos absolutos;
- segmentos `..`;
- caminhos que escapem do diretório de destino;
- links simbólicos;
- colisões de caminhos;
- entradas duplicadas;
- nomes vazios ou inválidos;
- ficheiros especiais;
- qualquer escrita fora do diretório autorizado.

Apresente:

- o comando ou script completo utilizado;
- o número total de entradas examinadas;
- o resultado de cada regra de segurança;
- o diretório canónico de destino;
- a confirmação de que todos os caminhos resolvidos permanecem dentro desse diretório.

## 4. Corrigir a autenticação do `pilot.db`

Não trate automaticamente:

```text
sqlite://pilot.db:8a833794b351b569
```

como equivalente ao SHA-256 físico:

```text
f399d7fe84f5e205176a6827ffeb57b041e97230c4c25c2cd343d84aa575e044
```

Determine e documente:

- o significado e o algoritmo do `persistence_fingerprint`;
- os bytes ou valores utilizados para produzi-lo;
- se ele autentica o ficheiro SQLite completo ou somente um estado lógico;
- se existe no artefacto algum índice que contenha o SHA-256 físico integral do `pilot.db`.

Se não existir uma fonte criptográfica autenticada para o hash físico do `pilot.db`, classifique-o honestamente como:

```text
PHYSICALLY_HASHED_BUT_NOT_CRYPTOGRAPHICALLY_INDEXED
```

Não atribua `PASS` sem uma cadeia de autenticação demonstrável.

## 5. Corrigir a classificação dos metadados, duplicados e índices

### 5.1 Ficheiros `.meta.json`

Para:

- `intake-artifact-api-response.meta.json`;
- `intake-run-api-response.meta.json`;

não considere `fetchAndPreserveGhApi` como fonte criptográfica. Identifique um índice ou sidecar que contenha o respetivo hash físico. Se não existir, classifique como:

```text
PRESENT_BUT_NOT_CRYPTOGRAPHICALLY_INDEXED
```

### 5.2 Ficheiros duplicados

Para ficheiros da raiz que tenham cópias em `evidence/`:

- apresente o comando de comparação;
- recalcule o SHA-256 de ambas as cópias;
- confirme a igualdade byte a byte;
- indique qual cópia está efetivamente indexada.

A igualdade com uma cópia indexada deve ser descrita como prova derivada, não como indexação direta.

### 5.3 Índices e sidecars sem raiz criptográfica

Para cada `.sha256`, manifesto ou índice mestre, informe se ele:

- está autenticado por outro índice;
- funciona como raiz de confiança do pacote;
- ou está presente sem autenticação externa.

Não marque automaticamente como `PASS` um índice cuja própria integridade não esteja autenticada. Utilize classificações explícitas:

```text
AUTHENTICATED_BY_PARENT_INDEX
PACKAGE_TRUST_ROOT
UNAUTHENTICATED_INDEX
```

## 6. Conclusão obrigatória

Se todas as lacunas forem corrigidas e nenhuma afirmação exceder a prova disponível:

```text
STAGE_A_FORENSIC_DOCUMENTATION_CORRECTED
ARTIFACT_EXCLUSIVELY_LINKED_TO_ATTEMPT_3
PROCESS_EXCEPTION_RECORDED
STAGE_B_AWAITING_EXPLICIT_HUMAN_DECISION
```

Se permanecer qualquer divergência ou cadeia de autenticação não demonstrada:

```text
STAGE_A_FORENSIC_DOCUMENTATION_INCOMPLETE
STAGE_B_BLOCKED
```

Limitações históricas do artefacto devem ser registadas honestamente; não devem ser corrigidas por alteração retroativa, novo artefacto ou nova execução.

A Etapa B continua sem autorização. Pare imediatamente após entregar este complemento.
