# Relatório de Testes Executados — AE-C01

- **Suíte PG16 AE-C01 (`ae_app_runtime`):** **8/8 PASSED**
- **15 Documentos Físicos Abertos e Validados (§11):** **15/15 OK**
- **Nova Execução dos 3 500 Cenários (`aec01_scn_eed917c73a58`):** **1665/1665 determinísticos aprovados** · **1835 pendentes de IA real paga**
- **Browser E2E (F5 + logout/login + reinício PID `34428` → `13648`):** **4/4 APROVADO** · `0` React #418

| Check ID | Área | Descrição | Estado |
| --- | --- | --- | --- |
| `AEC01-JUR-01` | §6 | Regras jurisdicionais AO versionadas (>=25) e bloqueio fail-closed em POR_CONFIRMAR / EXIGE_VALIDACAO_HUMANA | **APROVADO** |
| `AEC01-CLM-01` | §7 | Guardião bloqueia declarações falsas sem recibo e aceita com recibo verificado | **APROVADO** |
| `AEC01-SOD-01` | §9 | Segregação de funções (403 papel/utilizador) e fluxo multidisciplinar de 9 etapas (aprovação humana vs arquivo) | **APROVADO** |
| `AEC01-MEM-01` | §8 | Memória empresarial persistente isolada (Beta vê 0 segredos da Alfa) | **APROVADO** |
| `AEC01-EP3-01` | §4 | Execução runtime real de 40 funções distintas (3 tarefas × 2 datasets + info insuficiente) | **APROVADO** |
| `AEC01-RST-01` | §12 | Persistência comprovada após reinício real da API com PID distinto | **APROVADO** |
| `AEC01-DOC-01` | §11 | 15 tipos de documentos profissionais gerados e abertos/validados fisicamente (PDF/DOCX/XLSX/PPTX/CSV/JSON) | **APROVADO** |
| `AEC01-BKP-01` | §12 | Backup encriptado e restauro isolado preservam memórias e dados AE-C01 | **APROVADO** |