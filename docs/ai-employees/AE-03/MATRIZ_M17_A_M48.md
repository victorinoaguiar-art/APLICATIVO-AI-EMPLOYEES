# Matriz de Requisitos — M17 a M48 (AE-03)

Commit: `c9d4728d28177ac2650a51103ee3bfe4b4f737fc` · IA paga externa: **0,00 Kz**

| ID | Requisito | Estado | Notas / Limitações |
| --- | --- | --- | --- |
| **M17** | Operação de aplicações empresariais | `VALIDADO_LOCALMENTE` | Catálogo de operações registadas; bloqueia operações não registadas (403). |
| **M18** | Gestão inteligente de e-mails | `PARCIAL` | Classificação, dedup SHA-256, firewall prompt-injection, aprovação e envio via TEST_ADAPTER (sem conta SMTP/IMAP real em produção). |
| **M19** | WhatsApp Business oficial | `PARCIAL` | Adaptador oficial Cloud API em TEST_ADAPTER com consentimento e opt-out (409); aguarda credenciais Meta em produção. |
| **M20** | Operação avançada de Excel | `VALIDADO_LOCALMENTE` | 11 modelos angolanos, exportação .xlsx editável AOA e bloqueio de macros/.xlsm (400). |
| **M21** | Gestão documental automática | `VALIDADO_LOCALMENTE` | Lote com resultado individual por ficheiro, dedup SHA-256, extracção NIF/valor/vencimento. |
| **M22** | Preenchimento de formulários | `VALIDADO_LOCALMENTE` | 11 tipos, validação, diff, separação preenchimento (PREVIEWED) vs submissão teste (SUBMITTED_TEST). |
| **M23** | Monitorização de portais autorizados | `PARCIAL` | Importação manual / read-only oficial com bloqueio de passwords em texto simples (400); sem scraping nem submissões reais. |
| **M24** | Continuidade e retoma automática | `VALIDADO_LOCALMENTE` | Checkpoints append-only + retoma pós-reinício (PID distinto) sem repetir etapas com efeito lateral (P08). |
| **M25** | Funcionários proactivos | `VALIDADO_LOCALMENTE` | Regras configuráveis, anti-spam dedup/agrupamento e horários comerciais. |
| **M26** | Diagnóstico empresarial periódico | `VALIDADO_LOCALMENTE` | Fórmulas auditáveis sem índices arbitrários nem invenção de dados em falta. |
| **M27** | Detecção de desperdícios | `VALIDADO_LOCALMENTE` | Fingerprint único (sem dupla contagem) e 4 estágios (ESTIMATED/POTENTIAL/APPROVED/REALIZED). |
| **M28** | Previsão de tesouraria | `VALIDADO_LOCALMENTE` | Horizontes 7–90d/12m, 3 cenários, detecção de ruptura em AOA e exportação XLSX/PDF. |
| **M29** | Detecção de anomalias | `VALIDADO_LOCALMENTE` | Invariante DB is_confirmed_fraud=FALSE; investigação e encerramento justificado. |
| **M30** | Identificação de oportunidades | `VALIDADO_LOCALMENTE` | Exige fonte interna autorizada (groundedSourceRef); não inventa mercado externo. |
| **M31** | Simulação de decisões | `VALIDADO_LOCALMENTE` | Invariante DB mutates_official_books=FALSE; cenários independentes. |
| **M32** | Relatório diário do administrador | `VALIDADO_LOCALMENTE` | Agregação real da BD PostgreSQL com drill-down e custo IA = 0,00 Kz. |
| **M33** | Avaliação individual de desempenho | `VALIDADO_LOCALMENTE` | Snapshots persistidos em PostgreSQL com fórmulas explícitas. |
| **M34** | Medição de produtividade | `VALIDADO_LOCALMENTE` | Taxa de conclusão e poupança de tempo com guarda de denominador zero. |
| **M35** | Taxa de erros e retrabalho | `VALIDADO_LOCALMENTE` | Cálculo rigoroso com null quando denominador = 0 (nunca NaN). |
| **M36** | Custo individual por funcionário | `VALIDADO_LOCALMENTE` | Custo por trabalho aceite em cêntimos AOA. |
| **M37** | Retorno do investimento (ROI) | `VALIDADO_LOCALMENTE` | Distingue benefício ESTIMATED vs PROVEN; divisor zero tratado. |
| **M38** | Gestão da carga de trabalho | `VALIDADO_LOCALMENTE` | Contagem de carga activa integrada nos snapshots e organograma. |
| **M39** | Histórico profissional | `VALIDADO_LOCALMENTE` | Histórico append-only por funcionário em PostgreSQL. |
| **M40** | Plano individual de melhoria | `VALIDADO_LOCALMENTE` | Ligação directa ao Centro de Formação M03 do AE-02. |
| **M41** | Níveis de autonomia configuráveis | `VALIDADO_LOCALMENTE` | Gating proporcional via PolicyEngine integrado no motor central. |
| **M42** | Limites financeiros e operacionais | `VALIDADO_LOCALMENTE` | Reutiliza FinancialLimitEngine em AOA. |
| **M43** | Aprovação por excepção | `VALIDADO_LOCALMENTE` | Baixo risco autónomo; R4/R5 exigem aprovação humana (P01). |
| **M44** | Auditoria integral | `VALIDADO_LOCALMENTE` | Histórico, checkpoints e reversões append-only. |
| **M45** | Suspensão de emergência | `VALIDADO_LOCALMENTE` | Verificação live antes de cada etapa trava imediatamente em SUSPENDED (P11). |
| **M46** | Ambiente de simulação | `VALIDADO_LOCALMENTE` | Sandboxes isolados com etiqueta SIMULATION e reset controlado. |
| **M47** | Reversão e compensação | `VALIDADO_LOCALMENTE` | Reversão/estorno append-only preservando registo original; RBAC APPROVER/ADMIN (P12). |
| **M48** | Protecção de dados empresariais | `VALIDADO_LOCALMENTE` | FORCE RLS nas 24 tabelas da migração 009 + backup/restauro isolado comprovado. |