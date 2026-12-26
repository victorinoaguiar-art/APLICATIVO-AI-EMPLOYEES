# Indicadores de RPO e RTO (Análise Honesta)

| Métrica | Meta Inicial de Engenharia | Configuração Implementada | Capacidade Efectivamente Medida | Estado |
|---|---|---|---|---|
| **RPO** (Perda máxima de dados) | ≤ 15 minutos | Backup completo diário (`02:00 Africa/Luanda`) + manual | **NÃO atingido 15 min sem WAL/PITR contínuo** (janela actual: até 24h em execução diária) | **PENDENTE (Requer WAL archiving / S3)** |
| **RTO** (Tempo de recuperação) | ≤ 60 minutos | Restauro automatizado `run-restore.mjs` + verificação SHA-256 | **4.27 s** medidos em ambiente local isolado (3 empresas, 30 docs) | **MEDIDO LOCALMENTE** |

> **Nota explícita:** não se declara RPO de 15 minutos como atingido porque a plataforma ainda não possui arquivamento contínuo de WAL/PITR nem réplica externa activa em produção. Para atingir RPO ≤ 15 min na Hetzner/Coolify será necessário configurar `archive_mode=on` + WAL-G/pgBackRest para object storage externo (custo operacional adicional estimado mínimo).
