# Bloqueios e Pendências — AE-01.1

| ID | Descrição | Impacto | Responsável / Fase |
|---|---|---|---|
| **BLK-01** | `RSK-03`: ausência de PostgreSQL Row-Level Security (RLS) nativo e migração estrutural de `platform_records` | Impede classificar `M48` como validada e bloqueia entrada em produção plena | **AE-01.2** |
| **BLK-02** | Sem validação em **homologação** com Coolify / Caddy / múltiplos contentores Docker | `M41–M45` estão `VALIDADO_LOCALMENTE`, não `VALIDADO_EM_HOMOLOGACAO` nem `VALIDADO_EM_PRODUCAO` | **Ops / Homologação** |
| **BLK-03** | Capturas reais de browser da nova UI **Centro de Controlo e Segurança** nas 5 resoluções não realizadas neste ciclo | Verificação visual end-to-end da UI fica pendente para homologação | **AE-01.2 / QA UI** |
| **BLK-04** | Migração segura / inventário de eventuais aprovações pendentes em RAM no contentor actual antes do primeiro deploy | Evitar perda silenciosa de aprovações em trânsito | **Janela de Deploy** |
| **BLK-05** | Redeploy manual pendente do PR #6 (`34caf51`) no Coolify de produção | Corrige erro intermitente `.configured` em *Conversas* em produção | **Utilizador / Ops** |
| **BLK-06** | Dupla aprovação administrativa para alteração de autonomia L4→L5 e feed automático de câmbio BNA | Reforços recomendados além da base AE-01.1 | **AE-08** |
