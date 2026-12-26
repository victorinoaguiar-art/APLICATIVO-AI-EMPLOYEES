# Relatório de Validação Real de Documentos (`T95` / `I22`)

Dados de referência: **Serviço A** `450 000,00 Kz`, **Serviço B** `325 000,00 Kz`, **Serviço C** `475 000,00 Kz`, **Total** `1 250 000,00 Kz`.

| Formato | Ficheiro | Tamanho | Validações Confirmadas |
|---|---|---:|---|
| **PDF** | `documentos_teste/exemplo_ae01_1_1.pdf` | 4840 B | `%PDF-`, 1 página(s), texto extraível, valores `450 000,00` e `1 250 000,00` |
| **DOCX** | `documentos_teste/exemplo_ae01_1_1.docx` | 6469 B | ZIP/XML válido, tabela `<w:tbl>`, acentuação PT-PT, total `1 250 000,00` |
| **XLSX** | `documentos_teste/exemplo_ae01_1_1.xlsx` | 5793 B | ZIP/XML válido, células numéricas `[450000, 325000, 475000]`, fórmula `SUM`, `customWidth="1"`, total `1 250 000` |
| **TXT** | `documentos_teste/exemplo_ae01_1_1.txt` | 1253 B | Codificação `UTF-8`, acentuação PT-PT, valores e total `1 250 000,00 Kz` |
