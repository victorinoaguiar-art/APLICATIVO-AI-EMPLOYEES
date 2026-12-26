# Relatório de Testes — AE-01.1 (`T01–T100` + Prova de Persistência)

- **Executado em:** `2026-12-26T14:25:37.072Z`
- **Commit de referência:** `dd1e26d09e8148cf337d98a518b81fa5e266b376`
- **Ambiente:** Node `v22.23.0` + **PostgreSQL 16-alpine (ephemeral isolated container)** + 2 processos reais API (`4091`, `4092`)
- **Resumo Global:** **100 / 100 APROVADOS**, **0 REPROVADOS**, **0 BLOQUEADOS**, **0 NÃO EXECUTADOS**.

## Resumo por Categoria

| Categoria | Total | Aprovados | Reprovados |
|---|---:|---:|---:|
| **AUTORIZACAO** | 20 | 20 | 0 |
| **APROVACOES** | 20 | 20 | 0 |
| **LIMITES_AOA** | 20 | 20 | 0 |
| **EMERGENCIA** | 20 | 20 | 0 |
| **MULTIEMPRESA** | 10 | 10 | 0 |
| **REGRESSAO** | 10 | 10 | 0 |
| **TOTAL** | **100** | **100** | **0** |

## Prova de Persistência (25 Passos — `PROVA_PERSISTENCIA.json`)

- **PID inicial → PID posterior:** `5108` → `10812`
- **Propagação `LISTEN/NOTIFY` entre 2 instâncias API:** **`70 ms`**
- **Aprovação recuperada:** `750 000,00 Kz` (limite `1 000 000,00 Kz`, remanescente pré-execução `250 000,00 Kz`)
- **Duplicações detectadas no replay idempotente:** **`0`**
- **Isolamento cross-tenant:** **`true`**

## Tabela Completa `T01–T100`

| ID | Categoria | Caso de Teste | Resultado | Duração | Detalhe |
|---|---|---|---|---:|---|
| **T01** | AUTORIZACAO | Política válida (baixo risco AP.NONE) | **APROVADO** | 7 ms | OK |
| **T02** | AUTORIZACAO | Política desconhecida bloqueia (INVALID_POLICY) | **APROVADO** | 1 ms | OK |
| **T03** | AUTORIZACAO | Política inexistente bloqueia | **APROVADO** | 0 ms | OK |
| **T04** | AUTORIZACAO | Política desactivada bloqueia | **APROVADO** | 1 ms | OK |
| **T05** | AUTORIZACAO | Política expirada bloqueia | **APROVADO** | 0 ms | OK |
| **T06** | AUTORIZACAO | Identidade ausente quando obrigatória | **APROVADO** | 0 ms | OK |
| **T07** | AUTORIZACAO | Empresa ausente bloqueia | **APROVADO** | 0 ms | OK |
| **T08** | AUTORIZACAO | Funcionário inexistente bloqueia | **APROVADO** | 0 ms | OK |
| **T09** | AUTORIZACAO | Funcionário suspenso bloqueia | **APROVADO** | 1 ms | OK |
| **T10** | AUTORIZACAO | Permissão insuficiente bloqueia | **APROVADO** | 0 ms | OK |
| **T11** | AUTORIZACAO | Contexto incompleto bloqueia | **APROVADO** | 0 ms | OK |
| **T12** | AUTORIZACAO | Serviço de política indisponível bloqueia | **APROVADO** | 1 ms | OK |
| **T13** | AUTORIZACAO | AP.NONE permitido em tarefa de baixo risco autorizada | **APROVADO** | 0 ms | OK |
| **T14** | AUTORIZACAO | AP.NONE exige aprovação em operação financeira sensível | **APROVADO** | 0 ms | OK |
| **T15** | AUTORIZACAO | Aprovação obrigatória ausente retém operação | **APROVADO** | 0 ms | OK |
| **T16** | AUTORIZACAO | Aprovação expirada bloqueia revalidação | **APROVADO** | 0 ms | OK |
| **T17** | AUTORIZACAO | Aprovação revogada bloqueia revalidação | **APROVADO** | 0 ms | OK |
| **T18** | AUTORIZACAO | Delegação sem competência suficiente bloqueia | **APROVADO** | 1 ms | OK |
| **T19** | AUTORIZACAO | Alteração de permissões durante a tarefa bloqueia | **APROVADO** | 0 ms | OK |
| **T20** | AUTORIZACAO | Tentativa de elevar própria autonomia bloqueia | **APROVADO** | 0 ms | OK |
| **T21** | APROVACOES | Criação persistente de aprovação no PostgreSQL | **APROVADO** | 73 ms | OK |
| **T22** | APROVACOES | Aprovação simples por aprovador distinto | **APROVADO** | 59 ms | OK |
| **T23** | APROVACOES | Aprovação dupla (PARTIALLY_APPROVED -> APPROVED) | **APROVADO** | 93 ms | OK |
| **T24** | APROVACOES | Rejeição | **APROVADO** | 45 ms | OK |
| **T25** | APROVACOES | Cancelamento | **APROVADO** | 50 ms | OK |
| **T26** | APROVACOES | Expiração impede aprovação | **APROVADO** | 39 ms | OK |
| **T27** | APROVACOES | Revogação antes da execução | **APROVADO** | 81 ms | OK |
| **T28** | APROVACOES | Solicitação de esclarecimento mantém PENDING com nota | **APROVADO** | 45 ms | OK |
| **T29** | APROVACOES | Auto-aprovação indevida bloqueada | **APROVADO** | 23 ms | OK |
| **T30** | APROVACOES | Aprovação duplicada pelo mesmo aprovador bloqueada | **APROVADO** | 63 ms | OK |
| **T31** | APROVACOES | Alteração de valor (100 000 -> 150 000 Kz) invalida aprovação | **APROVADO** | 5 ms | OK |
| **T32** | APROVACOES | Alteração de beneficiário após aprovação invalida snapshot | **APROVADO** | 5 ms | OK |
| **T33** | APROVACOES | Alteração de documento após aprovação invalida snapshot | **APROVADO** | 56 ms | OK |
| **T34** | APROVACOES | Aprovações concorrentes seguras via SELECT FOR UPDATE | **APROVADO** | 101 ms | OK |
| **T35** | APROVACOES | Clique repetido na criação respeita idempotência | **APROVADO** | 14 ms | OK |
| **T36** | APROVACOES | Reenvio da mesma chave com payload diferente é rejeitado | **APROVADO** | 9 ms | OK |
| **T41** | LIMITES_AOA | 249 999,99 Kz dentro do limite unitário 250 000,00 Kz | **APROVADO** | 60 ms | OK |
| **T42** | LIMITES_AOA | 250 000,00 Kz exactamente igual ao limite unitário | **APROVADO** | 43 ms | OK |
| **T43** | LIMITES_AOA | 250 000,01 Kz excede o limite em 0,01 Kz | **APROVADO** | 13 ms | OK |
| **T44** | LIMITES_AOA | Valor negativo rejeitado | **APROVADO** | 0 ms | OK |
| **T45** | LIMITES_AOA | Valor inválido rejeitado | **APROVADO** | 0 ms | OK |
| **T46** | LIMITES_AOA | Limite diário ultrapassado bloqueado | **APROVADO** | 70 ms | OK |
| **T47** | LIMITES_AOA | Limite semanal ultrapassado bloqueado | **APROVADO** | 50 ms | OK |
| **T48** | LIMITES_AOA | Limite mensal ultrapassado bloqueado | **APROVADO** | 73 ms | OK |
| **T49** | LIMITES_AOA | Limite por funcionário ultrapassado bloqueado | **APROVADO** | 33 ms | OK |
| **T50** | LIMITES_AOA | Limite por departamento ultrapassado bloqueado | **APROVADO** | 51 ms | OK |
| **T51** | LIMITES_AOA | Limite da empresa ultrapassado bloqueado | **APROVADO** | 42 ms | OK |
| **T52** | LIMITES_AOA | Duas operações simultâneas (600k + 500k vs 1 000 000,00 Kz) | **APROVADO** | 67 ms | opA=true, opB=false |
| **T53** | LIMITES_AOA | Reserva de valor persistida | **APROVADO** | 56 ms | OK |
| **T54** | LIMITES_AOA | Libertação de reserva repõe saldo | **APROVADO** | 158 ms | OK |
| **T55** | LIMITES_AOA | Cancelamento de aprovação liberta reserva associada | **APROVADO** | 195 ms | OK |
| **T56** | LIMITES_AOA | Resultado externo incerto mantém reserva prudente (RECONCILIATION_REQUIRED) | **APROVADO** | 121 ms | OK |
| **T57** | LIMITES_AOA | Fraccionamento sucessivo bloqueado pelo acumulado diário | **APROVADO** | 138 ms | OK |
| **T58** | LIMITES_AOA | Moeda estrangeira sem taxa autorizada bloqueia | **APROVADO** | 5 ms | OK |
| **T59** | LIMITES_AOA | Mudança de período em Africa/Luanda (UTC+1) | **APROVADO** | 1 ms | OK |
| **T60** | LIMITES_AOA | Precisão monetária exacta em 2 casas decimais | **APROVADO** | 0 ms | OK |
| **T37** | APROVACOES | Actualização F5 mantém aprovação consultável via API | **APROVADO** | 103 ms | OK |
| **T38** | APROVACOES | Encerramento e nova sessão JWT recupera aprovação | **APROVADO** | 71 ms | OK |
| **T61** | EMERGENCIA | Suspensão individual persiste e bloqueia | **APROVADO** | 16 ms | OK |
| **T62** | EMERGENCIA | Suspensão departamental | **APROVADO** | 35 ms | OK |
| **T63** | EMERGENCIA | Suspensão empresarial | **APROVADO** | 32 ms | OK |
| **T64** | EMERGENCIA | Suspensão global (apenas SUPER_ADMIN) | **APROVADO** | 45 ms | OK |
| **T65** | EMERGENCIA | Suspensão de ferramenta | **APROVADO** | 24 ms | OK |
| **T66** | EMERGENCIA | Suspensão de integração | **APROVADO** | 28 ms | OK |
| **T67** | EMERGENCIA | Suspensão de tarefa agendada (AUTOMATION) | **APROVADO** | 20 ms | OK |
| **T68** | EMERGENCIA | Suspensão de tipo de operação em execução | **APROVADO** | 26 ms | OK |
| **T69** | EMERGENCIA | Suspensão durante aprovação impede execução (423) | **APROVADO** | 55 ms | OK |
| **T70** | EMERGENCIA | Suspensão antes de execução financeira bloqueada | **APROVADO** | 34 ms | OK |
| **T74** | EMERGENCIA | Propagação entre duas instâncias API (LISTEN/NOTIFY) | **APROVADO** | 0 ms | 70ms |
| **T79** | EMERGENCIA | Tempo de propagação medido (< 1 000 ms) | **APROVADO** | 0 ms | 70 ms |
| **T39** | APROVACOES | Reinício efectivo do servidor com PID diferente preserva aprovação | **APROVADO** | 0 ms | PID 5108 -> 10812 |
| **T40** | APROVACOES | Consulta do histórico após reinício | **APROVADO** | 0 ms | OK |
| **T71** | EMERGENCIA | Persistência da suspensão após F5 | **APROVADO** | 0 ms | OK |
| **T72** | EMERGENCIA | Persistência da suspensão após reinício da API | **APROVADO** | 0 ms | OK |
| **T73** | EMERGENCIA | Persistência da suspensão para trabalhadores/novos processos | **APROVADO** | 7 ms | OK |
| **T75** | EMERGENCIA | Tentativa de reactivação sem autorização (OPERATOR bloqueado) | **APROVADO** | 34 ms | OK |
| **T76** | EMERGENCIA | Reactivação autorizada | **APROVADO** | 0 ms | OK |
| **T77** | EMERGENCIA | Revalidação obrigatória de tarefas após reactivação | **APROVADO** | 0 ms | OK |
| **T78** | EMERGENCIA | Preservação do histórico após reactivação | **APROVADO** | 36 ms | OK |
| **T80** | EMERGENCIA | Operação irreversível já concluída permanece EXECUTED | **APROVADO** | 38 ms | OK |
| **T81** | MULTIEMPRESA | Empresa A consulta apenas as próprias aprovações | **APROVADO** | 34 ms | OK |
| **T82** | MULTIEMPRESA | Empresa B consulta apenas as próprias aprovações | **APROVADO** | 28 ms | OK |
| **T83** | MULTIEMPRESA | Isolamento de aprovações entre Empresa A e B | **APROVADO** | 32 ms | OK |
| **T84** | MULTIEMPRESA | Isolamento dos limites financeiros | **APROVADO** | 17 ms | OK |
| **T85** | MULTIEMPRESA | Isolamento dos históricos de auditoria | **APROVADO** | 13 ms | OK |
| **T86** | MULTIEMPRESA | Isolamento de configurações de autonomia de funcionários | **APROVADO** | 55 ms | OK |
| **T87** | MULTIEMPRESA | Isolamento das suspensões empresariais | **APROVADO** | 65 ms | OK |
| **T88** | MULTIEMPRESA | Admin local sem competência para suspensão global | **APROVADO** | 22 ms | OK |
| **T89** | MULTIEMPRESA | Corpo com tenantId distinto do JWT é bloqueado (403) | **APROVADO** | 12 ms | OK |
| **T90** | MULTIEMPRESA | Acesso sem permissão administrativa rejeitado (403) | **APROVADO** | 14 ms | OK |
| **T91** | REGRESSAO | Endpoint de saúde operacional activo | **APROVADO** | 13 ms | OK |
| **T92** | REGRESSAO | Catálogo canónico preserva 500 funcionários | **APROVADO** | 2 ms | OK |
| **T93** | REGRESSAO | Contratação de funcionário preservada | **APROVADO** | 87 ms | OK |
| **T94** | REGRESSAO | Preparação de documento interno (baixo risco) | **APROVADO** | 3 ms | OK |
| **T95** | REGRESSAO | Exportação real de documento (PDF/DOCX/XLSX/TXT) | **APROVADO** | 10 ms | OK |
| **T96** | REGRESSAO | Tarefas de baixo risco não bloqueadas indevidamente | **APROVADO** | 0 ms | OK |
| **T97** | REGRESSAO | Listagem de rotinas operacionais | **APROVADO** | 25 ms | OK |
| **T98** | REGRESSAO | Endpoint de integridade do catálogo | **APROVADO** | 12 ms | OK |
| **T99** | REGRESSAO | Validação da matriz das 60 melhorias | **APROVADO** | 337 ms | OK |
| **T100** | REGRESSAO | Canonical SnapshotHasher & integridade de pacotes compilados | **APROVADO** | 0 ms | OK |

## Nota Sobre Testes Não Executados Neste Ciclo

- Testes em **homologação/produção** (Hetzner Cloud / Coolify com múltiplos contentores) e **capturas visuais em browser** da nova interface **Centro de Controlo e Segurança** não foram executados neste ciclo e constam explicitamente em `BLOQUEIOS_PENDENTES.md`.
- Não foi consumido qualquer crédito pago de IA externa.
