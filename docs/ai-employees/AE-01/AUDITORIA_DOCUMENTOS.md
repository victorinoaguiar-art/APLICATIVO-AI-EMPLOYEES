# Auditoria da Produção de Documentos

- **Commit auditado:** `34caf51a15774912ecca302105c2ceb23dc4ac23`
- **Serviço principal:** `apps/api/src/services/documentExportService.ts` + `chartBuilderService.ts`

## Matriz de Formatos

| Formato | Estado | Criação Real | Abertura / Estrutura | Acentos PT-PT & AOA | Lacunas |
|---|---|---|---|---|---|
| **PDF** | **Operacional** | Sim (PDF 1.4 puro + gráficos vectoriais) | Validado em prod (`2970adc`, 7,3 kB) e local (`%PDF-`, `%%EOF`) | WinAnsi normalizado; `1 250 000,00 Kz` | Sem fontes TTF embutidas Unicode completas |
| **DOCX (Word)** | **Validado localmente** | Sim (OOXML ZIP via `node:zlib`) | Assinatura `PK` válida | UTF-8 nativo | Testar abertura em MS Word / LibreOffice em AE-11 |
| **XLSX (Excel)** | **Validado localmente** | Sim (OOXML ZIP + gráficos nativos) | Assinatura `PK` válida | UTF-8 nativo | Sem tabelas dinâmicas, estilos condicionais complexos nem preservação de macros |
| **TXT** | **Validado localmente** | Sim | UTF-8 limpo com selo SHA-256 | Confirmado (`Reconciliação`, `1 250 000,00 Kz`) | — |
| **PowerPoint (PPTX)** | **NAO_IMPLEMENTADO** | **Não** | Inexistente | — | Implementar exportador OOXML PPTX no AE-05 |
| **CSV** | **Parcial** | Exportação no frontend (`WorkScreens.tsx`, `ModuleWorkspacePanel.tsx`) | CSV simples | Confirmar BOM UTF-8 em todos os botões | Padronizar separador `;` e BOM para Excel PT |

## Referência Monetária
Os testes de caracterização AE-01 validaram explicitamente `1 000,00 Kz`, `125 500,50 Kz` e `1 250 000,00 Kz` com acentuação portuguesa em PDF, DOCX, XLSX e TXT.
