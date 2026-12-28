# Relatório de Desempenho e Escalabilidade (§22)

Ensaio controlado em ambiente local isolado (Docker PG16):

| Empresas DB | Sondas | Duração ms | Mediana ms | p95 ms | p99 ms | Erros % |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 20 | 521.54 | 475.09 | 513.7 | 519.65 | 0% |
| 50 | 20 | 325.48 | 279.07 | 316.75 | 321.49 | 0% |
| 100 | 20 | 346.47 | 285.99 | 341.57 | 343.59 | 0% |
| 500 | 20 | 310.5 | 281.73 | 306.85 | 307.26 | 0% |
| 1000 | 20 | 309.22 | 281.67 | 304.95 | 305.85 | 0% |

> Ensaio controlado em ambiente local isolado (Docker PG16); não substitui teste de carga em homologação Hetzner nem declara capacidade de produção.