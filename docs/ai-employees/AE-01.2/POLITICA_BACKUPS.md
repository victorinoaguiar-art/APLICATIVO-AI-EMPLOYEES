# Política de Backups (Configuração Proposta — Sem Activação em Produção)

- **Estratégia 3-2-1:** 3 cópias, 2 sistemas de armazenamento, 1 cópia externa (pendente de configuração de bucket S3/B2 em produção).
- **Retenção inicial proposta (`Africa/Luanda`):** Diária **14 dias**, Semanal **8 semanas**, Mensal **12 meses**, execução proposta `02:00 Africa/Luanda`.
- **Encriptação:** AES-256-GCM via `BACKUP_ENCRYPTION_KEY` (nunca commitada no repositório).
- **Estados rigorosos:** `BACKUP_COMPLETO`, `BACKUP_PARCIAL`, `BACKUP_FALHOU`, `BACKUP_EM_EXECUCAO`, `BACKUP_NAO_VERIFICADO`, `BACKUP_RESTAURADO_E_VALIDADO`.
