# Auditoria de Desempenho e Escalabilidade

## Capacidade Medida vs Estimada (Separação Obrigatória)

### 1. Capacidade Efectivamente Medida (Com Evidência)
- **Latência API healthcheck (PostgreSQL 16 em produção `CX23`):** ~`4 ms` (1 utilizador / carga mínima).
- **Latência real LLM Google Gemini (Fases 1–12, 495 chamadas):** min `2 623 ms`, mediana `4 916 ms`, média `7 435 ms`, p95 `18 085 ms`, max `66 324 ms` (22 retries recuperados após timeout).
- **Demo 60s em produção (`2970adc`):** 3 entregas Gemini com latência média de `3,8 s`.
- **Testes de carga sintéticos concorrentes:** **NÃO EXECUTADOS NO AE-01** (exigem homologação dedicada).

### 2. Capacidade Estimada (Projecções Teóricas — Não Comprovadas)

| Cenário | Empresas | Utilizadores Simult. (est. 10%) | Infraestrutura Recomendada | Gargalo Principal Previsto |
|---|---:|---:|---|---|
| Inicial | 10 | 5–15 | Actual CX23 (2 vCPU / 4 GB) | Rate limits Gemini / RAM em exports grandes |
| PME em crescimento | 50 | 25–50 | CX32/CPX31 (4 vCPU / 8 GB) + Worker | JSONB `platform_records` sem índices por tenant |
| Escala média | 100 | 50–100 | API 2 réplicas + PG dedicado 16 GB + S3 | `setInterval` scheduler duplicaria sem lock |
| Grande escala | 500 | 150–300 | Cluster PG gerido + Workers + Queue + CDN | Quotas API LLM (necessita pooling/multi-provider) |
| Enterprise | 1 000 | 300–600 | HA PG + réplicas leitura + S3 + observability | Custos e SLAs de fornecedores externos |
| Hiperescala | 5 000 | 1 500+ | Sharding/particionamento PG por `tenant_id` | Governação de quotas, billing e suporte |

**Hipóteses:** média de 10 funcionários contratados por empresa, 5–15 execuções/dia por empresa, ficheiros médios de 2 MB e chamadas Gemini com `timeout = 30s`.
