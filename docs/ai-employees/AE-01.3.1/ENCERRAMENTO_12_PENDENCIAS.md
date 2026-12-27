# Encerramento das 12 Pendências do AE-01.3.1

| # | Pendência | Correcção | Evidência | Estado |
| --- | --- | --- | --- | --- |
| 01 | Atribuição automática EP2 | Removida de `roleSpecializer.ts`; calculada por `ProfessionalMaturityEngine` | `MATRIZ_MATURIDADE_500_FUNCIONARIOS.json` | ENCERRADO |
| 02 | Promoção automática EP3 nos 15 prioritários | Eliminada do gerador; EP3 exige >=3 tarefas, >=2 dossiers, runtime, info insuficiente e persistência | `RECONCILIACAO_MATURIDADE_ANTES_DEPOIS.json` | ENCERRADO |
| 03 | Contagens artificiais de cenários executados | Eliminadas; derivadas de `professional_scenario_runs_global` | `EXECUCOES_INDIVIDUAIS_CENARIOS.json` | ENCERRADO |
| 04 | Execução individual dos cenários determinísticos | 1665/1665 executados em 17 lotes com dedup | `EXECUCOES_INDIVIDUAIS_CENARIOS.json` | ENCERRADO |
| 05 | Diferenciação material dos 500 perfis | Análise sem tokens superficiais de nome/título/dept | `MATRIZ_SOBREPOSICOES_PROFISSIONAIS.json` | ENCERRADO |
| 06 | Cenários genéricos `290 000,00 Kz` | 500 substituídos por cenários de domínio (0 restantes) | `DIAGNOSTICO_CENARIOS_GENERICOS.md` | ENCERRADO |
| 07 | Dossier Horizonte dinâmico | Dispatcher e motores calculam exclusivamente a partir dos dados fornecidos | `DOSSIER_HORIZONTE.md` | ENCERRADO |
| 08 | Dossiers Atlântico e Kilamba | 3 empresas sintéticas + oráculos independentes separados | `DOSSIER_ATLANTICO.md`, `DOSSIER_KILAMBA.md` | ENCERRADO |
| 09 | 15 profissionais pelo fluxo da aplicação | 45/45 API runtime + 15/15 browser | `RESULTADOS_45_COMBINACOES.json` | ENCERRADO |
| 10 | Reforço P43, P45, P49, P73, P75 | P73 ciclo financeiro completo + reinício; P75 build limpo + react418=0 | `CORRECCAO_P43_P45_P49_P73_P75.md` | ENCERRADO |
| 11 | Correspondência original V46–V50 | Restaurada; autotestes separados como `GEN-01..GEN-07` | `CORRECCAO_V46_V50.md` | ENCERRADO |
| 12 | Uniformização PG/API/UI/Relatórios | `professional_maturity_state_global` é a fonte única oficial | `VALIDACAO_INTERFACE.md` | ENCERRADO |
