# Bloqueios e Pendências — AE-01.1.1

| ID | Descrição | Impacto | Fase |
|---|---|---|---|
| **BLK-01** | `RSK-03`: RLS PostgreSQL nativo e migração estrutural de `platform_records` | Mantém `M48` em `PARCIAL` e bloqueia produção plena | **AE-01.2** |
| **BLK-02** | `Minified React error #418 (args[]=HTML)` ainda observado 1x por reload no bundle `next start` (não reproduziu em `next dev`: 0 logs) | A investigar sem silenciar erros | **AE-01.2** |
| **BLK-03** | Homologação em Coolify/Hetzner multi-contentor | Validação local não equivale a homologação/produção | **Ops / AE-12** |
| **BLK-04** | Testes com IA real (Gemini live) em `T91` | `T91` utilizou `TEST_DETERMINISTIC_CONTROLLED` para evitar custos | **AE-11** |
