# Plano de Rollback (§27)

1. Reverter contentor API/Web no Coolify para imagem anterior.
2. Para schema: `010_ae04_integrations_commercial_marketplace_mobile.down.sql` reversível sem afectar migrações `001–009`.
3. Restauro PITR ou backup AES-256-GCM verificado.