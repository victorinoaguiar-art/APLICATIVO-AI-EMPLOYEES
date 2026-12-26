# Desempenho e Escalabilidade do PostgreSQL — Benchmark Controlado (Local)

> **Distinção metodológica:** os valores abaixo foram **medidos localmente** num contentor `postgres:16-alpine` com 25 consultas RLS reais (`withTenantContext` sob `ae_app_runtime`) por patamar. Não representam capacidade comprovada de produção nem utilizadores simultâneos massivos.

| Empresas Cadastradas | Registos (tenants+tasks) | Volume BD (MB) | Latência Média RLS (ms) | p95 RLS (ms) | p99 RLS (ms) | RAM / CPU Contentor | Erros | Tipo |
|---:|---:|---:|---:|---:|---:|---|---:|---|
| 10 | 20 | 9.21 | 27.44 | 45.99 | 55.7 | `41.91MiB / 7.621GiB|0.15%` | 0 | MEDIDO_LOCALMENTE |
| 50 | 100 | 9.21 | 27.73 | 54.05 | 59.46 | `42.11MiB / 7.621GiB|1.84%` | 0 | MEDIDO_LOCALMENTE |
| 100 | 200 | 9.27 | 24.55 | 54.45 | 96.56 | `42.55MiB / 7.621GiB|0.76%` | 0 | MEDIDO_LOCALMENTE |
| 500 | 1000 | 9.63 | 22.45 | 40.74 | 51.39 | `40.45MiB / 7.621GiB|10.72%` | 0 | MEDIDO_LOCALMENTE |
| 1000 | 2000 | 9.91 | 26.44 | 38.42 | 45.06 | `41.45MiB / 7.621GiB|0.06%` | 0 | MEDIDO_LOCALMENTE |
