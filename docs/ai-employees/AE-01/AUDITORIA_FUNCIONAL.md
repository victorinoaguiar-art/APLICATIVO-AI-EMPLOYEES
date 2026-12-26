# Auditoria Funcional — O que Opera Realmente vs Visual/Parcial

- **Commit auditado:** `34caf51a15774912ecca302105c2ceb23dc4ac23`

## Classificação Funcional Honesta por Área

| Módulo / Área | Estado Real | O que Funciona de Verdade | O que Ainda Não Está Completo |
|---|---|---|---|
| Autenticação & Multi-Empresa | **Operacional** | Registo, login, `scryptSync`, sessões `ADMIN/APPROVER/OPERATOR/AUDITOR`, isolamento por `tenant_id` | MFA, refresh token rotativo, RLS no PostgreSQL |
| Pack Angola & Demo 60s | **Operacional** | Carga de 5/5 normas Angola/CPLP e geração de 3 entregas Gemini reais (verificado em prod `2970adc`) | Onboarding fiscal inteligente (regime geral vs simplificado) |
| Conversas (Chatbox) | **Operacional c/ bugs menores** | Chat Gemini real, upload anexos, histórico PostgreSQL, botões Voz/Vídeo/Telefone | PR #6 (fix `.configured` e largura `<textarea>`) ainda aguarda Redeploy em prod |
| Estúdio de Documentos | **Parcial (Forte)** | Pré-visualização A4, PDF binário paginado em prod, DOCX/XLSX/TXT reais com selo SHA-256 | Sem PowerPoint (`.pptx`); toolbar modal ligeiramente cortada a `1280×800` |
| Motores Determinísticos | **Operacional** | EVEF (VAL/TIR/DSCR), Fiscal AGT/INSS, Engenharia BOQ/CPU/Gantt | Integrados a 266/500 funções; falta cobertura para outras áreas reguladas |
| Biblioteca de Conhecimento (RAG) | **Parcial** | Upload PDF/DOCX/XLSX/TXT/CSV e pesquisa lexical por tenant | Sem pesquisa vectorial/semântica nem currículo de formação |
| Central de Rotinas Agendadas | **Parcial** | CRUD e execução persistidos em PostgreSQL (`GET /api/v1/routines` 200) | Sem lock distribuído para múltiplas réplicas |
| Dashboard de Custos e ROI | **Operacional c/ ressalva** | Lê tarefas/tokens reais do PostgreSQL em produção | Fórmula heurística exclui assinatura e revisão humana (produz múltiplos irreais como `7234x`) |
| Daily Briefing / Organograma | **APENAS_INTERFACE** | Layout visual polido | Dados maioritariamente estáticos/sem backend dedicado |
| Multiagente / Delegação | **NAO_IMPLEMENTADO** | Apenas lista textual `handoffRoles` no prompt | Sem delegação automática, DAG, salas de reunião ou revisão cruzada |
| Integrações Externas (ERP/Bancos) | **NAO_IMPLEMENTADO / SIMULADO** | Adapters de pagamento locais e webhook WhatsApp pronto | 0/18 conectores externos autenticados em produção |
| Facturação SaaS Live | **Parcial** | Verificação criptográfica de webhooks testada localmente | Sem credenciais live ExpressPay/Stripe activas |
| App Móvel / PWA | **NAO_IMPLEMENTADO** | Web Next.js apenas | Sem manifest PWA, push notifications ou layout optimizado `360×800` |
