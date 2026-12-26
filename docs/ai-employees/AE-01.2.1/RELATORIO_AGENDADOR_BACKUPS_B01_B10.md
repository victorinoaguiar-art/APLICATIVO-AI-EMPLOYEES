# Agendador Persistente de Backups (Cenários B01–B10)

| Cenário | Resultado |
| --- | --- |
| B01 Execução agendada | `MISSED_RECOVERED` |
| B02 Persistência após reinício | `true` |
| B03 Recuperação de execução interrompida | Órfão → `BACKUP_FALHOU`, próximo → `COMPLETED` |
| B04 Execução perdida recuperada | `MISSED_RECOVERED` |
| B05 Falha temporária controlada | `FAILED` |
| B06 Retry recuperado | `COMPLETED` |
| B07 Pós-restauro | `COMPLETED` |
| B08 Advisory lock concorrente | `{"a":"COMPLETED","b":"SKIPPED_LOCKED","preventedOverlap":true}` |
| B09 Documento ausente | `BACKUP_PARCIAL` |
| B10 Retenção preserva última cópia | `true` |
