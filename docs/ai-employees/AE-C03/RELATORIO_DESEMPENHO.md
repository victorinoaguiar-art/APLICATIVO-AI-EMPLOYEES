# Relatório de Desempenho e Escalabilidade — AE-C03

- **Tipo:** `MEASURED_LOCAL` (container PG16 + API Node.js únicos; não inclui latência de IA externa paga).

| Concorrência | Média (ms) | p50 (ms) | p95 (ms) | p99 (ms) | RPS | Erros (%) |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 152.69 | 197.62 | 225.31 | 225.31 | 44 | 0 |
| 50 | 198.98 | 200.15 | 244.74 | 248.32 | 171.5 | 0 |
| 100 | 285.12 | 292.1 | 389.8 | 393.22 | 229 | 0 |
| 250 | 557.1 | 567.59 | 806.34 | 830.7 | 274 | 0 |
| 500 | 1036.67 | 1065.6 | 1352.34 | 1378.97 | 320.6 | 0 |
