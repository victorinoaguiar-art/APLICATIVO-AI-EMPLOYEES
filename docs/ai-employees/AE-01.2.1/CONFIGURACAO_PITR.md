# Configuração de Referência PITR (PostgreSQL 16)

- `wal_level = replica`
- `archive_mode = on`
- `archive_timeout = 300` (produção) / `2` (ensaio local acelerado)
- `archive_command` enviando WAL encriptado para bucket S3/B2 geograficamente independente
- `pg_basebackup` diário + retenção 14 dias / 8 semanas / 12 meses (`Africa/Luanda`)

## Evidência do Ensaio Local Executado
- **WAL arquivados:** 7 (100667730 bytes)
- **Duração `pg_basebackup`:** 7902 ms
- **Duração recuperação até Momento C:** 4890 ms
- **Perda efectiva até Momento C:** 0 registos perdidos até Momento C
