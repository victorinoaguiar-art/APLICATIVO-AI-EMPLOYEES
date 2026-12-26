# Plano de Implantação Segura e Rollback (Futuro Deploy)

> **Estado actual:** Nenhum deploy foi executado no AE-01.1. Este procedimento destina-se apenas à futura janela autorizada após `AE-01.2` e homologação.

## 1. Tratamento de Eventuais Aprovações em Memória (Pré-Deploy)

Antes de substituir a versão actual do contentor `api` em produção:
1. Verificar via `GET /api/v1/approvals` e logs se existem aprovações `PENDING` em memória na instância antiga.
2. Exportar JSON sanitizado (id, tenant, operação, solicitante, montante, prazo) para arquivo seguro antes do reinício.
3. Informar os aprovadores que eventuais pedidos em trânsito não concluídos deverão ser re-submetidos no novo gateway PostgreSQL (garantindo que nenhuma aprovação é perdida silenciosamente).
4. Não activar tráfego financeiro externo real antes de confirmar limites **AOA** configurados por empresa.

## 2. Ordem de Implantação (Hetzner / Coolify)

1. Executar backup completo PostgreSQL (`pg_dump`) e confirmar restauração em ambiente separado.
2. Confirmar que `DATABASE_URL`, `AUTH_SECRET`, `JWT_SECRET` e `CORS_ALLOWED_ORIGINS` estão definidos no Coolify.
3. Fazer deploy da nova versão (a migração `001_ae01_1_operational_security` é idempotente e aditiva — não apaga nem altera `platform_records`).
4. Verificar `GET /api/v1/health` → `readiness.database.mode === "postgresql"`.
5. Smoke test controlado com utilizador de teste: consulta ao **Centro de Controlo e Segurança**, criação/rejeição de aprovação sintética e activação/reactivação de suspensão individual.

## 3. Procedimento de Rollback

1. Reverter imagem Docker/commit no Coolify para a versão estável anterior.
2. Caso seja necessário reverter o esquema (apenas se não houver aprovações reais registadas que devam ser preservadas): executar `packages/shared/migrations/001_ae01_1_operational_security.down.sql` via `psql`.
3. Se já existirem aprovações ou suspensões reais nas novas tabelas, **NÃO** executar `DROP TABLE`: manter as tabelas como registo de auditoria histórico e reverter apenas o tráfego da aplicação após exportar os registos.
4. Confirmar `GET /api/v1/health` e ausência de erros HTTP 5xx nos logs estruturados.
