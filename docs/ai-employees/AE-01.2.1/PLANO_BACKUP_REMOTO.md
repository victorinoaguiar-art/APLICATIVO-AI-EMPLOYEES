# Plano de Backup Remoto (Hetzner Cloud + Armazenamento Independente S3/B2)

## Comparação de Ferramentas de Referência
| Critério | **pgBackRest** (Recomendada) | WAL-G |
| --- | --- | --- |
| Suporte PG16 + PITR | Excelente (nativo, delta/incremental, paralelo) | Bom (binário único Go) |
| Encriptação AES-256-CBC/GCM | Nativa em trânsito e repouso | Nativa (PGP/libsodium) |
| Armazenamento S3/B2 | Nativo (Backblaze B2, Wasabi, Hetzner Object Storage) | Nativo |
| Verificação automática de integridade | `pgbackrest verify` completo | Limitada |

**Distinção obrigatória:** Os ensaios deste prompt comprovaram PITR e restauro em contentores Docker **locais**. A activação de cópia geograficamente independente em produção (regra 3-2-1 com Backblaze B2 ou Object Storage externo) exige credenciais e aprovação operacional fora do âmbito do AE-01.2.1.
