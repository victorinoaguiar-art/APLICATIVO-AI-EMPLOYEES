# Matriz de Implementação e Validação — M01 a M16 (AE-02)

Commit de referência: `2444d3119db47342b4a1e736cfb9ebb7910ff9d5` · IA paga externa: **0,00 Kz**

| Módulo | Nome | Estado | Notas / Limitações |
| --- | --- | --- | --- |
| **M01** | Memória profissional permanente | `VALIDADO_LOCALMENTE` | PostgreSQL FORCE RLS multi-scope, LEXICAL_LOCAL, histórico/uso append-only, exportação, revogação, persistência pós-reinício e backup/restauro validados. Embeddings semânticos externos permanecem opcionais e desligados por defeito (0,00 Kz). |
| **M02** | Aprendizagem por correcções supervisionadas | `VALIDADO_LOCALMENTE` | Ciclo proposta -> detecção de contradição -> RBAC APPROVER/ADMIN -> aprovação/promoção -> métricas -> reversão com revogação da memória -> bloqueio de adulteração global (403). |
| **M03** | Centro de formação personalizada | `VALIDADO_LOCALMENTE` | Upload, validação de formato/tamanho, duplicado SHA-256, sinalização de prompt-injection, capítulos, pesquisa RAG lexical e programas com avaliação inicial->final. Explicitamente distinto de treino de pesos. |
| **M04** | Avaliação contínua e periódica | `VALIDADO_LOCALMENTE` | Agendamento periódico persistido em PostgreSQL (`evaluation_schedules_rel`) integrado com `ProfessionalMaturityEngine`. |
| **M05** | Especialização progressiva por empresa/sector | `VALIDADO_LOCALMENTE` | Versionamento por empresa/sector/país com invariante DB `permissions_elevated = FALSE`. |
| **M06** | Reconhecimento prévio de limitações | `VALIDADO_LOCALMENTE` | Verificação pré-tarefa de campos em falta, ferramentas indisponíveis, jurisdição e aprovação humana. |
| **M07** | Fundamentação e citações verificáveis | `VALIDADO_LOCALMENTE` | Persistência de citações tipificadas (`FACTO_DOCUMENTAL`, `CALCULO`, `ESTIMATIVA`, `PRESSUPOSTO`, `RECOMENDACAO`, `INFORMACAO_PENDENTE`) integrada na execução do chat. |
| **M08** | Personalidade e comunicação configuráveis | `VALIDADO_LOCALMENTE` | Perfis por empresa/função com garantia programática de preservação factual/numérica. |
| **M09** | Organograma interactivo empresa/equipas | `VALIDADO_LOCALMENTE` | Nós hierárquicos em PostgreSQL com detecção DFS de ciclos (`409 HIERARCHY_CYCLE_DETECTED`), pesquisa e exportação JSON/CSV. |
| **M10** | Director-Geral Digital (orquestração) | `VALIDADO_LOCALMENTE` | Orquestra equipa multidisciplinar, delegações, relatórios individuais, revisões independentes e conflitos sobre os 3 dossiers sintéticos da MARVINE TESTE DIGITAL (0,00 Kz IA paga). |
| **M11** | Delegação automática e manual | `VALIDADO_LOCALMENTE` | Detecção de ciclos multi-salto (BFS), limite de profundidade e tecto estrito de autonomia (`delegated_autonomy_rank <= max_autonomy_rank`). |
| **M12** | Equipas multidisciplinares digitais | `VALIDADO_LOCALMENTE` | Equipas permanentes e temporárias com participantes, modo de execução, orçamento em AOA e isolamento RLS. |
| **M13** | Reuniões entre funcionários digitais | `VALIDADO_LOCALMENTE` | Agenda, pareceres profissionais sem raciocínio privado, decisões, tarefas de acompanhamento e acta persistida com SHA-256. |
| **M14** | Revisão independente (SoD) | `VALIDADO_LOCALMENTE` | Invariante DB e API `preparer_role_key <> reviewer_role_key` (`409 SOD_VIOLATION`) e escalonamento automático em erro crítico. |
| **M15** | Gestão de conflitos e divergências | `VALIDADO_LOCALMENTE` | Invariante DB `majority_auto_decision_blocked = TRUE`, comparação de pressupostos/valores e resolução humana restrita a APPROVER/ADMIN. |
| **M16** | Substituição automática segura | `VALIDADO_LOCALMENTE` | Idempotência, preservação de contexto e bloqueio absoluto de contorno de suspensão de emergência (`409`). |