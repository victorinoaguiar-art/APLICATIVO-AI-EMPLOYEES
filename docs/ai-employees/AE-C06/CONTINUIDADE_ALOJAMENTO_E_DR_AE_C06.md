# Continuidade, Alojamento e Recuperação de Desastres — AE-C06 (§3)

- **Commit base:** `423eeaa921bf29f2d8f594be4430e5566d2da7e2`
- **Fornecedores alterados / recursos pagos criados:** **Nenhum** (custo **0,00 Kz**).

## Inventário de Dependências Externas
| Fornecedor | Lock-in Runtime | Ficheiros / Evidência | Estado e Lacunas |
| --- | --- | --- | --- |
| **Render** | Não | `render.yaml` | Blueprint opcional Frankfurt; falta volume persistente p/ docs/backups e vars `DATABASE_RUNTIME_URL`, `INTEGRATION_VAULT_KEY`, `REDIS_URL`. |
| **Supabase** | Não | `0` pacotes `@supabase/*` | Zero dependências; PostgreSQL 16 puro (`pg`), migrações `001–011`, `FORCE RLS`. |
| **Cloudflare** | Não | `0` `wrangler`/Workers/D1/R2 | Zero dependências de runtime; TLS portável via Caddy 2. |

## Comparação Arquitectural
| Ambiente / Alvo | Host | Base de Dados | Documentos | Backup / WAL | Lock-in |
| --- | --- | --- | --- | --- | --- |
| Actual (docker-compose.prod.yml) | Hetzner Cloud / Coolify / Caddy | PG16 volume local | Volume api_data | Não configurado no compose prod | Baixo |
| Staging proposto (infra/environments/docker-compose.staging.yml) | Docker / Caddy 2 | PG16 (wal_level=replica + archive_mode=on) + ae_app_runtime | staging_documents | staging_wal_archive + staging_backups + Redis 7 AOF | Nenhum |
| Render Blueprint (render.yaml) | Render Frankfurt | Render PG16 basic-1gb | Efêmero (lacuna) | Gerido pelo fornecedor | Baixo/Médio (config) |
| Supabase PG / Cloudflare (opcional futuro) | Gerido externo | PG16 compatível (sem SDK) | R2/S3 (requer adaptador) | PITR pago opcional | Nenhum no estado actual |

## Resultados Reais do Ensaio de Falha e Recuperação Independente (Descartável)
| Métrica | `audit1` | `audit2` (Sessão Limpa) |
| --- | ---: | ---: |
| Tempo de backup encriptado | 5806 ms | 2991 ms |
| **RTO observado** (novo PG16 + restauro + API) | **80881 ms** | **31516 ms** |
| **RPO observado** (após backup) | **0 s** | **0 s** |
| Divergências de linhas (`approval_requests`) | 0 | 0 |
| Documentos SHA-256 verificados | 3/3 | 3/3 |
| Rollback transaccional limpo | Sim | Sim |
| PID API (antes → após DR) | `3984 → 36252` | `19908 → 34580` |

## Procedimento de Reversão (Rollback)
1. Parar workers/API e activar suspensão de emergência se necessário.
2. Reverter para a tag/imagem anterior (nenhuma migração destrutiva aplicada).
3. Em falha total de BD, provisionar contentor PG16 limpo e pré-criar os 4 perfis de cluster (ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role) antes do psql/restore.
4. Executar restoreBackupToIsolatedTarget() com encryptionKeyHex válido e allowIsolatedRestore=true.
5. Reaplicar GRANT CONNECT ON DATABASE / GRANT USAGE ON SCHEMA public / GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES (pg_dump de base única não inclui grants de cluster/BD).
6. Validar /api/v1/health (200), FORCE RLS, limites financeiros AOA e SHA-256 dos documentos.
