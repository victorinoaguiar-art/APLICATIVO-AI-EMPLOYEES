# Relatório de Testes — AE-C02

- **Suíte PG16 AE-C02 (`ae_app_runtime`):** **10/10 PASSED**
- **Browser E2E (Chrome CDP, reinício PID `16692 → 6244`):** **4/4 PASSED** · `0` React #418

| Check ID | Área | Descrição | Estado |
| --- | --- | --- | --- |
| `AEC02-CAT-01` | §2-§3 | Catálogo universal (>=135 produtos), pesquisa, instalação, teste, suspensão e zero N4/N5 falsos | **APROVADO** |
| `AEC02-CAI-01` | §5 | ContaAI P0: PGC, bloqueio desequilibrado (400), dedup SHA-256, SoD (403), aprovação humana, Balancete/Balanço/DR e isolamento RLS | **APROVADO** |
| `AEC02-PRI-01` | §6 | Primavera multiversão (V6–V10 + Cegid Cloud) descoberta e bloqueio escrita proprietária (403) | **APROVADO** |
| `AEC02-AGT-01` | §9 | Agente local seguro: bloqueia shell/ops não autorizadas (403), cifra payload AES-256-GCM, idempotência e revogação | **APROVADO** |
| `AEC02-BNK-01` | §10 | Parsers bancários CSV, MT940 e CAMT.053 reconciliam movimentos e recusam credenciais pessoais (400) | **APROVADO** |
| `AEC02-E2E-12` | §20 | Fluxo integrado de 12 etapas (recepção → ContaAI → aprovação humana → banco → Excel AOA) | **APROVADO** |
| `AEC02-VOX-01` | §15 | Voz M57: catálogo PT-AO/PT-PT, bloqueio visual 428 para pagamento, confirmação e interrupção | **APROVADO** |
| `AEC02-MKT-01` | §17 | Marketplace M59: publicar, sandbox try, checkout teste, bloqueio ferramenta externa (403) e avaliação | **APROVADO** |
| `AEC02-RES-01` | §18-§20 | Resiliência: revogação de credencial, conflito 409, reinício real PID distinto e backup/restauro PG16 preservam ContaAI | **APROVADO** |
| `AEC02-REG-01` | §1 | Regressões M55 (entrevista), M56 (personalizados), M60 (20 pacotes) e AE-C01 (guardião) | **APROVADO** |