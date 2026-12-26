# Encerramento das 6 Pendências Residuais do AE-01.2.1

| # | Pendência | Resolução | Evidência | Estado |
| --- | --- | --- | --- | --- |
| 3.1 | Reconciliação financeira com etapas reutilizadas | Substituída por 6 medições independentes (Etapa 3: decrypt + parse COPY `database.sql.enc`; Etapa 5: SQL após arranque API C; Etapa 6: GET `/api/v1/security-control/financial-limits` cruzado com SQL fresco) | `RECONCILIACAO_FINANCEIRA_INDEPENDENTE.json` | ENCERRADO |
| 3.2 | `{ passed: true }` hardcoded em V46–V50 | Removido; `test-generator-integrity.mjs` grava JSON real (7/7) e `generate-ae01-2-1-deliverables.mjs` lê exclusivamente o JSON | `VALIDACAO_GERADOR_EVIDENCIAS.json` | ENCERRADO |
| 3.3 | Identificadores originais V01–V50 | Reconciliados com mapa explícito + suplementares `VA01/VA02` | `RASTREABILIDADE_TESTES.md` | ENCERRADO |
| 3.4 | Separação de resultados históricos vs commit actual | `MATRIZ_310_TESTES.json` separa `EXECUTADO_AE01_3`, `REVALIDADO_AE01_3` e `HISTORICO_REUTILIZADO` | `MATRIZ_310_TESTES.json` | ENCERRADO |
| 3.5 | Rastreabilidade do gerador de evidências | Commits distintos registados no manifesto e relatório | `MANIFESTO_EVIDENCIAS.json` | ENCERRADO |
| 3.6 | Download real pela interface (PDF/DOCX/XLSX/TXT) | Modal de **Pré-visualizar** + clique real no botão **Descarregar** em Chrome CDP com `Browser.setDownloadBehavior` para disco e SHA-256 byte-a-byte nas 5 empresas | `resultados/browser_e2e_ae01_3_results.json` | ENCERRADO |
