# Relatório de Segurança e Protecção de Dados (§24)

- Migração `010`: `ENABLE` + `FORCE ROW LEVEL SECURITY` em 22 tabelas.
- Cofre AES-256-GCM sem segredos em texto simples nem exposição ao frontend.
- RBAC `403` comprovado em todas as mutações administrativas.
- Invariantes DB (`CHECK`): zero pagamentos reais, zero escrita proprietária ERP, zero emissão fiscal fora do ERP, zero publicação automática, zero certificação falsa de entrevista simulada.
- Elementos preparados para revisão jurídica da Lei n.º 22/11 (sem declarar conformidade jurídica definitiva sem revisão profissional).